use serde::Serialize;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Instant;
use tauri::{AppHandle, Emitter};

const MAX_LINES: usize = 10_000;
const MAX_LINE_BYTES: usize = 64 * 1024;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeExecutableResult {
    path: String,
    executable: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProcessLineEvent {
    session_id: String,
    stream: String,
    line: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProcessEndEvent {
    session_id: String,
    code: i32,
    duration_ms: u128,
}

struct LiveProcess {
    child: Child,
    stdin: Arc<Mutex<Option<ChildStdin>>>,
    state: Arc<std::sync::atomic::AtomicU8>,
    pid: u32,
}

fn process_map() -> &'static Mutex<HashMap<String, LiveProcess>> {
    static MAP: OnceLock<Mutex<HashMap<String, LiveProcess>>> = OnceLock::new();
    MAP.get_or_init(|| Mutex::new(HashMap::new()))
}

fn lock_processes() -> std::sync::MutexGuard<'static, HashMap<String, LiveProcess>> {
    process_map().lock().unwrap_or_else(|poison| poison.into_inner())
}

fn close_stdin(session_id: &str) {
    let mut map = lock_processes();
    if let Some(process) = map.get_mut(session_id) {
        process.state.store(1, std::sync::atomic::Ordering::SeqCst);
        process.stdin.lock().unwrap_or_else(|poison| poison.into_inner()).take();
    }
}

pub fn kill_all_processes() {
    let mut children = Vec::new();
    {
        let mut map = lock_processes();
        for (_, process) in map.drain() {
            process.state.store(1, std::sync::atomic::Ordering::SeqCst);
            children.push((process.pid, process.child));
        }
    }
    for (pid, mut child) in children {
        kill_group(pid);
        let _ = child.kill();
        let _ = child.wait();
    }
}

fn is_executable(path: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        path.is_file() && path.metadata().map(|meta| meta.permissions().mode() & 0o111 != 0).unwrap_or(false)
    }
    #[cfg(not(unix))]
    {
        path.is_file()
    }
}

fn executable_names(executable: &str) -> Vec<String> {
    #[cfg(windows)]
    {
        let path = Path::new(executable);
        if path.extension().is_some() {
            vec![executable.to_string()]
        } else {
            ["exe", "cmd", "bat"]
                .iter()
                .map(|extension| format!("{executable}.{extension}"))
                .collect()
        }
    }
    #[cfg(not(windows))]
    {
        vec![executable.to_string()]
    }
}

fn resolve_executable(executable: &str) -> Result<PathBuf, String> {
    let executable = executable.trim();
    if executable.is_empty() {
        return Err("empty executable".into());
    }
    if executable.contains('\0') {
        return Err("executable contains a null byte".into());
    }
    let requested = Path::new(executable);
    if requested.is_absolute() || executable.starts_with('.') {
        if is_executable(requested) {
            return Ok(requested.to_path_buf());
        }
        return Err(format!("executable is not a runnable file: {executable}"));
    }

    let mut candidates = Vec::new();
    if let Some(paths) = std::env::var_os("PATH") {
        candidates.extend(std::env::split_paths(&paths).map(|directory| directory.join(executable)));
    }
    if let Some(home) = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")) {
        candidates.push(PathBuf::from(home).join(".local/bin").join(executable));
    }

    for candidate in candidates {
        for name in executable_names(&candidate.to_string_lossy()) {
            let path = PathBuf::from(name);
            if is_executable(&path) {
                return Ok(path);
            }
        }
    }
    Err(format!("executable not found on PATH or ~/.local/bin: {executable}"))
}

fn cap_line(line: &str) -> String {
    if line.len() <= MAX_LINE_BYTES {
        return line.to_string();
    }
    let mut end = MAX_LINE_BYTES;
    while end > 0 && !line.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}… [truncated {} bytes]", &line[..end], line.len() - end)
}

enum OutputLine {
    Text(String),
    Overlong,
}

/// None is EOF.
fn read_line(reader: &mut impl BufRead, cap: usize) -> Option<OutputLine> {
    let mut bytes = Vec::new();
    loop {
        match reader.read_until(b'\n', &mut bytes) {
            Ok(0) if bytes.is_empty() => return None,
            Ok(_) => {}
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => return None,
        }
        if bytes.len() > cap {
            return Some(OutputLine::Overlong);
        }
        while bytes.last() == Some(&b'\n') || bytes.last() == Some(&b'\r') {
            bytes.pop();
        }
        return Some(OutputLine::Text(cap_line(&String::from_utf8_lossy(&bytes))));
    }
}

#[cfg(unix)]
fn kill_group(pid: u32) {
    if pid == 0 {
        return;
    }
    let result = unsafe { libc::kill(-(pid as i32), libc::SIGKILL) };
    if result != 0 {
        let _ = unsafe { libc::kill(pid as i32, libc::SIGKILL) };
    }
}

#[cfg(not(unix))]
fn kill_group(pid: u32) {
    let _ = pid;
}

fn configure_child(command: &mut Command) {
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
}

#[tauri::command]
pub fn probe_executable(executable: String) -> Result<ProbeExecutableResult, String> {
    match resolve_executable(&executable) {
        Ok(path) => Ok(ProbeExecutableResult {
            path: path.display().to_string(),
            executable: true,
        }),
        Err(_) => Ok(ProbeExecutableResult {
            path: executable,
            executable: false,
        }),
    }
}

#[tauri::command]
pub fn start_process(
    app: AppHandle,
    session_id: String,
    executable: String,
    args: Vec<String>,
    cwd: Option<String>,
) -> Result<(), String> {
    let resolved = resolve_executable(&executable)?;
    let mut command = Command::new(&resolved);
    command
        .args(&args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(directory) = cwd.as_deref().filter(|directory| !directory.trim().is_empty()) {
        command.current_dir(directory);
    }
    configure_child(&mut command);
    let mut child = command
        .spawn()
        .map_err(|error| format!("spawn {}: {error}", resolved.display()))?;
    let pid = child.id();
    let stdin = Arc::new(Mutex::new(child.stdin.take()));
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let state = Arc::new(std::sync::atomic::AtomicU8::new(0));
    {
        let mut map = lock_processes();
        if let Some(mut previous) = map.remove(&session_id) {
            previous.state.store(1, std::sync::atomic::Ordering::SeqCst);
            previous.stdin.lock().unwrap_or_else(|poison| poison.into_inner()).take();
            kill_group(previous.pid);
            let _ = previous.child.kill();
            let _ = previous.child.wait();
        }
        map.insert(
            session_id.clone(),
            LiveProcess {
                child,
                stdin,
                state: state.clone(),
                pid,
            },
        );
    }

    let (reader_tx, reader_rx) = mpsc::channel::<(String, OutputLine)>();
    let start = Instant::now();
    std::thread::spawn(move || {
        let mut readers = Vec::new();
        if let Some(stdout) = stdout {
            let tx = reader_tx.clone();
            readers.push(std::thread::spawn(move || {
                let mut reader = BufReader::new(stdout);
                while let Some(line) = read_line(&mut reader, MAX_LINE_BYTES) {
                    if tx.send(("stdout".into(), line)).is_err() {
                        return;
                    }
                }
            }));
        }
        if let Some(stderr) = stderr {
            let tx = reader_tx.clone();
            readers.push(std::thread::spawn(move || {
                let mut reader = BufReader::new(stderr);
                while let Some(line) = read_line(&mut reader, MAX_LINE_BYTES) {
                    if tx.send(("stderr".into(), line)).is_err() {
                        return;
                    }
                }
            }));
        }
        drop(reader_tx);

        let mut total = 0usize;
        let mut end: Option<i32> = None;
        let mut drain_deadline: Option<Instant> = None;
        let mut stopped = false;
        let mut output_closed = false;
        loop {
            if !stopped && state.load(std::sync::atomic::Ordering::SeqCst) & 1 != 0 {
                stopped = true;
                state.store(2, std::sync::atomic::Ordering::SeqCst);
                close_stdin(&session_id);
                kill_group(pid);
            }
            match reader_rx.recv_timeout(std::time::Duration::from_millis(20)) {
                Ok((stream, line)) => {
                    total += 1;
                    if total <= MAX_LINES {
                        let line = match line {
                            OutputLine::Text(line) => line,
                            OutputLine::Overlong => "[overlong line omitted]".to_string(),
                        };
                        let _ = app.emit("agent-os://process-line", ProcessLineEvent {
                            session_id: session_id.clone(),
                            stream,
                            line,
                        });
                    }
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    if end.is_none() {
                        let mut map = lock_processes();
                        let exited = match map.get_mut(&session_id) {
                            Some(process) => match process.child.try_wait() {
                                Ok(Some(status)) => Some(status.code().unwrap_or(-1)),
                                Ok(None) => None,
                                Err(_) => Some(-1),
                            },
                            None => Some(-1),
                        };
                        if let Some(code) = exited {
                            map.remove(&session_id);
                            end = Some(code);
                            drain_deadline = Some(Instant::now() + std::time::Duration::from_secs(2));
                        }
                    }
                    if drain_deadline.is_some_and(|deadline| Instant::now() >= deadline) {
                        kill_group(pid);
                        break;
                    }
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    output_closed = true;
                    break;
                }
            }
        }
        for reader in readers {
            let _ = reader.join();
        }
        if output_closed {
            let mut map = lock_processes();
            if let Some(process) = map.get_mut(&session_id) {
                end = Some(match process.child.try_wait() {
                    Ok(Some(status)) => status.code().unwrap_or(-1),
                    _ => -1,
                });
                map.remove(&session_id);
            }
        }
        if total >= MAX_LINES {
            let _ = app.emit("agent-os://process-line", ProcessLineEvent {
                session_id: session_id.clone(),
                stream: "stderr".into(),
                line: format!("process output capped at {MAX_LINES} lines"),
            });
        }
        let _ = app.emit("agent-os://process-end", ProcessEndEvent {
            session_id,
            code: end.unwrap_or(-1),
            duration_ms: start.elapsed().as_millis(),
        });
    });
    Ok(())
}

#[tauri::command]
pub fn write_process_stdin(session_id: String, text: String) -> Result<(), String> {
    if text.contains('\n') || text.contains('\r') {
        return Err("write one JSON-RPC line at a time".into());
    }
    let mut map = lock_processes();
    let process = map
        .get_mut(&session_id)
        .ok_or_else(|| format!("no process for session {session_id}"))?;
    let mut stdin = process.stdin.lock().unwrap_or_else(|poison| poison.into_inner());
    let stdin = stdin.as_mut().ok_or_else(|| "process stdin is closed".to_string())?;
    writeln!(stdin, "{text}\n").map_err(|error| format!("stdin write: {error}"))?;
    stdin.flush().map_err(|error| format!("stdin flush: {error}"))
}

#[tauri::command]
pub fn stop_process(session_id: String) -> Result<(), String> {
    let process = {
        let mut map = lock_processes();
        map.remove(&session_id)
    };
    if let Some(mut process) = process {
        process.state.store(2, std::sync::atomic::Ordering::SeqCst);
        process.stdin.lock().unwrap_or_else(|poison| poison.into_inner()).take();
        kill_group(process.pid);
        let _ = process.child.kill();
        let _ = process.child.wait();
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_home_bin_even_when_path_omits_it() {
        let executable = format!("agent-os-probe-{}", std::process::id());
        let home = std::env::temp_dir().join(format!("agent-os-home-{}", std::process::id()));
        let bin = home.join(".local/bin");
        std::fs::create_dir_all(&bin).unwrap();
        let path = bin.join(&executable);
        std::fs::write(&path, "#!/bin/sh\nexit 0\n").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        let previous_home = std::env::var_os("HOME");
        let previous_path = std::env::var_os("PATH");
        std::env::set_var("HOME", &home);
        std::env::set_var("PATH", "");
        let resolved = resolve_executable(&executable).unwrap();
        std::env::set_var("HOME", previous_home.unwrap_or_default());
        std::env::set_var("PATH", previous_path.unwrap_or_default());
        assert_eq!(resolved, path);
        let _ = std::fs::remove_dir_all(home);
    }

    #[test]
    fn caps_line_bytes_without_splitting_utf8() {
        let line = "é".repeat(MAX_LINE_BYTES / 2 + 1);
        let capped = cap_line(&line);
        let suffix = "… [truncated 2 bytes]";
        assert!(capped.ends_with(suffix));
        let prefix = &capped[..capped.len() - suffix.len()];
        assert!(!prefix.is_empty());
        assert!(prefix.chars().all(|character| character == 'é'));
    }
}
