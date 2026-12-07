use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::allowlist;
use crate::{LiveProc, lock_children};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProcessLine {
    session_id: String,
    stream: String,
    line: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProcessEnd {
    session_id: String,
    code: i32,
    duration_ms: u128,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutableProbe {
    found: bool,
    path: Option<String>,
}

fn executable_candidates(name: &str) -> Vec<std::path::PathBuf> {
    let path = std::path::Path::new(name);
    if path.components().count() > 1 {
        return vec![path.to_path_buf()];
    }
    let mut names = vec![name.to_string()];
    if name == "agent" {
        names.push("cursor-agent".into());
    }
    let mut candidates = Vec::new();
    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            for candidate in &names {
                candidates.push(dir.join(candidate));
            }
        }
    }
    if let Some(home) = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")) {
        for candidate in &names {
            candidates.push(std::path::PathBuf::from(&home).join(".local/bin").join(candidate));
        }
    }
    candidates
}

#[tauri::command]
pub fn probe_executable(name: String) -> ExecutableProbe {
    for candidate in executable_candidates(name.trim()) {
        if candidate.is_file() {
            return ExecutableProbe {
                found: true,
                path: Some(candidate.display().to_string()),
            };
        }
    }
    ExecutableProbe {
        found: false,
        path: None,
    }
}

/// Starts an argv process without a shell. The caller owns the session id.
#[tauri::command]
pub fn start_process(
    app: AppHandle,
    session_id: String,
    executable: String,
    args: Vec<String>,
    cwd: Option<String>,
) -> Result<(), String> {
    if session_id.trim().is_empty() {
        return Err("session id is required".into());
    }
    if executable.trim().is_empty() || executable.contains('\0') {
        return Err("executable is required".into());
    }
    if args.iter().any(|arg| arg.contains('\0')) {
        return Err("arguments cannot contain NUL".into());
    }
    if lock_children().contains_key(&session_id) {
        return Err(format!("process {session_id} already exists"));
    }

    let resolved = executable_candidates(&executable)
        .into_iter()
        .find(|candidate| candidate.is_file())
        .ok_or_else(|| format!("executable not found: {executable}"))?;
    std::thread::spawn(move || {
        let start = Instant::now();
        let mut command = Command::new(resolved);
        command
            .args(&args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        if let Some(dir) = &cwd {
            command.current_dir(dir);
        }
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            command.process_group(0);
        }
        let mut child: Child = match command.spawn() {
            Ok(child) => child,
            Err(error) => {
                let _ = app.emit(
                    "agent-gui://process-line",
                    ProcessLine {
                        session_id: session_id.clone(),
                        stream: "stderr".into(),
                        line: format!("could not start {executable}: {error}"),
                    },
                );
                let _ = app.emit(
                    "agent-gui://process-end",
                    ProcessEnd {
                        session_id,
                        code: -1,
                        duration_ms: 0,
                    },
                );
                return;
            }
        };
        let stdin = child.stdin.take();
        let readers = Arc::new(AtomicUsize::new(0));
        if let Some(stdout) = child.stdout.take() {
            let app = app.clone();
            let sid = session_id.clone();
            let readers = readers.clone();
            readers.fetch_add(1, Ordering::SeqCst);
            std::thread::spawn(move || pump(app, sid, "stdout", stdout, readers));
        }
        if let Some(stderr) = child.stderr.take() {
            let app = app.clone();
            let sid = session_id.clone();
            let readers = readers.clone();
            readers.fetch_add(1, Ordering::SeqCst);
            std::thread::spawn(move || pump(app, sid, "stderr", stderr, readers));
        }
        lock_children().insert(
            session_id.clone(),
            LiveProc {
                child,
                stdin,
            },
        );
        loop {
            std::thread::sleep(Duration::from_millis(40));
            let done = {
                let mut children = lock_children();
                match children.get_mut(&session_id) {
                    Some(process) => match process.child.try_wait() {
                        Ok(Some(status)) => Some(status.code().unwrap_or(-1)),
                        Ok(None) => None,
                        Err(_) => Some(-1),
                    },
                    None => Some(-1),
                }
            };
            if let Some(code) = done {
                while readers.load(Ordering::SeqCst) > 0 {
                    std::thread::sleep(Duration::from_millis(10));
                }
                lock_children().remove(&session_id);
                let _ = app.emit(
                    "agent-gui://process-end",
                    ProcessEnd {
                        session_id,
                        code,
                        duration_ms: start.elapsed().as_millis(),
                    },
                );
                break;
            }
        }
    });
    Ok(())
}

fn pump<R: std::io::Read + Send + 'static>(
    app: AppHandle,
    session_id: String,
    stream: &str,
    reader: R,
    readers: Arc<AtomicUsize>,
) {
    for line in BufReader::new(reader).lines().flatten() {
        let _ = app.emit(
            "agent-gui://process-line",
            ProcessLine {
                session_id: session_id.clone(),
                stream: stream.into(),
                line: allowlist::cap_line(&line),
            },
        );
    }
    readers.fetch_sub(1, Ordering::SeqCst);
}

#[tauri::command]
pub fn write_process_stdin(session_id: String, line: String) -> Result<(), String> {
    if line.contains('\n') || line.contains('\r') {
        return Err("write one JSON-RPC line at a time".into());
    }
    let mut children = lock_children();
    let process = children
        .get_mut(&session_id)
        .ok_or_else(|| format!("no process for session {session_id}"))?;
    let stdin: &mut ChildStdin = process
        .stdin
        .as_mut()
        .ok_or_else(|| "process stdin is closed".to_string())?;
    writeln!(stdin, "{line}").map_err(|error| error.to_string())?;
    stdin.flush().map_err(|error| error.to_string())
}

#[tauri::command]
pub fn stop_process(session_id: String) -> Result<(), String> {
    let mut process = lock_children()
        .remove(&session_id)
        .ok_or_else(|| format!("no process for session {session_id}"))?;
    drop(process.stdin.take());
    #[cfg(unix)]
    {
        let _ = std::process::Command::new("kill")
            .arg("-TERM")
            .arg(format!("-{}", process.child.id()))
            .status();
        for _ in 0..20 {
            if matches!(process.child.try_wait(), Ok(Some(_))) {
                return Ok(());
            }
            std::thread::sleep(Duration::from_millis(25));
        }
    }
    let _ = process.child.kill();
    let _ = process.child.wait();
    Ok(())
}
