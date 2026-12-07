mod allowlist;
mod crash;
mod mcp;
mod process;
mod xai;

use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant};
use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct HostInfo {
    kind: String,
    os: String,
    arch: String,
    cwd: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DirEntry {
    name: String,
    path: String,
    kind: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RunCommandResult {
    code: i32,
    stdout: String,
    stderr: String,
    duration_ms: u128,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FileMeta {
    path: String,
    len: u64,
    modified_ms: Option<u64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct StdioLineEvent {
    session_id: String,
    stream: String,
    line: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct StdioEndEvent {
    session_id: String,
    code: i32,
    duration_ms: u128,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct FsNativeEvent {
    watch_id: String,
    path: String,
    kind: String,
}

struct LiveProc {
    child: Child,
    stdin: Option<ChildStdin>,
}

fn child_map() -> &'static Mutex<HashMap<String, LiveProc>> {
    static MAP: OnceLock<Mutex<HashMap<String, LiveProc>>> = OnceLock::new();
    MAP.get_or_init(|| Mutex::new(HashMap::new()))
}

fn lock_children() -> MutexGuard<'static, HashMap<String, LiveProc>> {
    child_map().lock().unwrap_or_else(|poison| poison.into_inner())
}

fn cancel_map() -> &'static Mutex<HashMap<String, Arc<AtomicBool>>> {
    static MAP: OnceLock<Mutex<HashMap<String, Arc<AtomicBool>>>> = OnceLock::new();
    MAP.get_or_init(|| Mutex::new(HashMap::new()))
}

fn kill_all_children() {
    let mut map = lock_children();
    let mut children = Vec::new();
    for (_, mut proc) in map.drain() {
        drop(proc.stdin.take());
        children.push(proc.child);
    }
    crash::kill_children(children);
}

fn install_crash_hook() {
    let default = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        process::kill_all_processes();
        kill_all_children();
        default(info);
    }));
}

fn watcher_map() -> &'static Mutex<HashMap<String, RecommendedWatcher>> {
    static MAP: OnceLock<Mutex<HashMap<String, RecommendedWatcher>>> = OnceLock::new();
    MAP.get_or_init(|| Mutex::new(HashMap::new()))
}

fn resolve_path(path: &str) -> PathBuf {
    let p = Path::new(path);
    if p.is_absolute() {
        p.to_path_buf()
    } else {
        std::env::current_dir()
            .unwrap_or_else(|_| PathBuf::from("."))
            .join(p)
    }
}

#[tauri::command]
fn host_info() -> HostInfo {
    HostInfo {
        kind: "tauri".into(),
        os: std::env::consts::OS.into(),
        arch: std::env::consts::ARCH.into(),
        cwd: std::env::current_dir()
            .map(|p| p.display().to_string())
            .unwrap_or_else(|_| ".".into()),
    }
}

#[tauri::command]
fn list_dir(path: String) -> Result<Vec<DirEntry>, String> {
    let dir = resolve_path(&path);
    let rd = fs::read_dir(&dir).map_err(|e| format!("list_dir {}: {}", dir.display(), e))?;
    let mut out = Vec::new();
    for entry in rd.flatten() {
        let meta = entry.metadata().ok();
        let is_dir = meta.as_ref().map(|m| m.is_dir()).unwrap_or(false);
        let name = entry.file_name().to_string_lossy().to_string();
        let full = entry.path();
        let path_str = if is_dir {
            format!("{}/{}", full.display().to_string().trim_end_matches('/'), "")
                .trim_end_matches('/')
                .to_string()
                + "/"
        } else {
            full.display().to_string()
        };
        let display_path = if path.ends_with('/') || path == "." || path.is_empty() {
            if path.is_empty() || path == "." {
                name.clone() + if is_dir { "/" } else { "" }
            } else {
                format!("{}{}{}", path.trim_end_matches('/'), "/", name) + if is_dir { "/" } else { "" }
            }
        } else {
            path_str
        };
        out.push(DirEntry {
            name,
            path: display_path,
            kind: if is_dir { "dir".into() } else { "file".into() },
        });
    }
    out.sort_by(|a, b| match (a.kind.as_str(), b.kind.as_str()) {
        ("dir", "file") => std::cmp::Ordering::Less,
        ("file", "dir") => std::cmp::Ordering::Greater,
        _ => a.name.cmp(&b.name),
    });
    Ok(out)
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    let p = resolve_path(&path);
    fs::read_to_string(&p).map_err(|e| format!("read {}: {}", p.display(), e))
}

#[tauri::command]
fn file_meta(path: String) -> Result<FileMeta, String> {
    let p = resolve_path(&path);
    let meta = fs::metadata(&p).map_err(|e| format!("meta {}: {}", p.display(), e))?;
    let modified_ms = meta.modified().ok().and_then(|t| {
        t.duration_since(std::time::UNIX_EPOCH)
            .ok()
            .map(|d| d.as_millis() as u64)
    });
    Ok(FileMeta {
        path: p.display().to_string(),
        len: meta.len(),
        modified_ms,
    })
}

#[tauri::command]
fn write_text_file(path: String, content: String) -> Result<(), String> {
    let p = resolve_path(&path);
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    crash::write_atomic(&p, content.as_bytes()).map_err(|e| format!("write {}: {e}", p.display()))
}

#[tauri::command]
fn run_command(cmd: String, cwd: Option<String>) -> Result<RunCommandResult, String> {
    if let Err(reason) = allowlist::check_command(&cmd) {
        return Ok(RunCommandResult {
            code: 126,
            stdout: String::new(),
            stderr: format!("allowlist: {reason}\n"),
            duration_ms: 0,
        });
    }
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    let output = {
        let mut c = Command::new("cmd");
        c.args(["/C", &cmd]);
        if let Some(dir) = &cwd {
            c.current_dir(dir);
        }
        c.output()
    };
    #[cfg(not(target_os = "windows"))]
    let output = {
        let mut c = Command::new("sh");
        c.args(["-c", &cmd]);
        if let Some(dir) = &cwd {
            c.current_dir(dir);
        }
        c.output()
    };

    let output = output.map_err(|e| e.to_string())?;
    Ok(RunCommandResult {
        code: output.status.code().unwrap_or(-1),
        stdout: allowlist::cap_blob(&String::from_utf8_lossy(&output.stdout)),
        stderr: allowlist::cap_blob(&String::from_utf8_lossy(&output.stderr)),
        duration_ms: start.elapsed().as_millis(),
    })
}

#[tauri::command]
fn stream_command(
    app: AppHandle,
    session_id: String,
    cmd: String,
    cwd: Option<String>,
) -> Result<(), String> {
    if let Err(reason) = allowlist::check_command(&cmd) {
        let _ = app.emit(
            "agent-os://stdio-line",
            StdioLineEvent {
                session_id: session_id.clone(),
                stream: "stderr".into(),
                line: format!("allowlist: {reason}"),
            },
        );
        let _ = app.emit(
            "agent-os://stdio-end",
            StdioEndEvent {
                session_id,
                code: 126,
                duration_ms: 0,
            },
        );
        return Ok(());
    }
    let session_id_thread = session_id.clone();
    std::thread::spawn(move || {
        let start = Instant::now();

        let spawn_result = {
            #[cfg(target_os = "windows")]
            {
                let mut c = Command::new("cmd");
                c.args(["/C", &cmd])
                    .stdin(Stdio::piped())
                    .stdout(Stdio::piped())
                    .stderr(Stdio::piped());
                if let Some(dir) = &cwd {
                    c.current_dir(dir);
                }
                c.spawn()
            }
            #[cfg(not(target_os = "windows"))]
            {
                let mut c = Command::new("sh");
                c.args(["-c", &cmd])
                    .stdin(Stdio::piped())
                    .stdout(Stdio::piped())
                    .stderr(Stdio::piped());
                if let Some(dir) = &cwd {
                    c.current_dir(dir);
                }
                c.spawn()
            }
        };

        let mut child = match spawn_result {
            Ok(ch) => ch,
            Err(e) => {
                let _ = app.emit(
                    "agent-os://stdio-line",
                    StdioLineEvent {
                        session_id: session_id_thread.clone(),
                        stream: "stderr".into(),
                        line: e.to_string(),
                    },
                );
                let _ = app.emit(
                    "agent-os://stdio-end",
                    StdioEndEvent {
                        session_id: session_id_thread,
                        code: -1,
                        duration_ms: start.elapsed().as_millis(),
                    },
                );
                return;
            }
        };

        let stdin = child.stdin.take();

        if let Some(out) = child.stdout.take() {
            let app2 = app.clone();
            let sid = session_id_thread.clone();
            std::thread::spawn(move || {
                let reader = BufReader::new(out);
                for line in reader.lines().flatten() {
                    let _ = app2.emit(
                        "agent-os://stdio-line",
                        StdioLineEvent {
                            session_id: sid.clone(),
                            stream: "stdout".into(),
                            line: allowlist::cap_line(&line),
                        },
                    );
                }
            });
        }
        if let Some(err) = child.stderr.take() {
            let app2 = app.clone();
            let sid = session_id_thread.clone();
            std::thread::spawn(move || {
                let reader = BufReader::new(err);
                for line in reader.lines().flatten() {
                    let _ = app2.emit(
                        "agent-os://stdio-line",
                        StdioLineEvent {
                            session_id: sid.clone(),
                            stream: "stderr".into(),
                            line: allowlist::cap_line(&line),
                        },
                    );
                }
            });
        }

        {
            let mut map = lock_children();
            map.insert(
                session_id_thread.clone(),
                LiveProc {
                    child,
                    stdin,
                },
            );
        }

        loop {
            std::thread::sleep(std::time::Duration::from_millis(50));
            let mut map = lock_children();
            let done = match map.get_mut(&session_id_thread) {
                Some(proc) => match proc.child.try_wait() {
                    Ok(Some(status)) => Some(status.code().unwrap_or(-1)),
                    Ok(None) => None,
                    Err(_) => Some(-1),
                },
                None => Some(-1),
            };
            if let Some(code) = done {
                map.remove(&session_id_thread);
                drop(map);
                let _ = app.emit(
                    "agent-os://stdio-end",
                    StdioEndEvent {
                        session_id: session_id_thread,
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

#[tauri::command]
fn write_stream_stdin(session_id: String, line: String) -> Result<(), String> {
    let mut map = lock_children();
    let proc = map
        .get_mut(&session_id)
        .ok_or_else(|| "no stdio process for this session".to_string())?;
    let stdin = proc
        .stdin
        .as_mut()
        .ok_or_else(|| "stdin is not open".to_string())?;
    writeln!(stdin, "{line}").map_err(|e| format!("stdin write: {e}"))?;
    stdin.flush().map_err(|e| format!("stdin flush: {e}"))?;
    Ok(())
}

#[tauri::command]
fn kill_stream_command(session_id: String) -> Result<(), String> {
    let mut map = lock_children();
    if let Some(mut proc) = map.remove(&session_id) {
        drop(proc.stdin.take());
        let _ = proc.child.kill();
        let _ = proc.child.wait();
    }
    Ok(())
}

/// OS-level path watch via `notify`. Emits `agent-os://fs-event`.
///
/// A file is watched through its parent, non-recursively, and events for
/// other names are dropped. A directory is not walked recursively: a tail of
/// a project root must not subscribe to every nested write. The webview falls
/// back to polling when this returns an error or emits `error:…`.
#[tauri::command]
fn watch_path_native(app: AppHandle, path: String, watch_id: String) -> Result<(), String> {
    if path.trim().is_empty() {
        return Err("empty watch path".into());
    }
    let path_buf = resolve_path(&path);
    let filter_name = if path_buf.is_dir() {
        None
    } else {
        path_buf.file_name().map(|s| s.to_os_string())
    };
    let watch_target = if path_buf.is_dir() {
        path_buf.clone()
    } else {
        path_buf
            .parent()
            .filter(|p| !p.as_os_str().is_empty())
            .map(Path::to_path_buf)
            .unwrap_or_else(|| path_buf.clone())
    };
    if !watch_target.exists() {
        return Err(format!("watch {}: path is not there", watch_target.display()));
    }
    let wid = watch_id.clone();
    let (tx, rx) = mpsc::channel();

    let mut watcher = RecommendedWatcher::new(
        move |res: Result<notify::Event, notify::Error>| {
            let _ = tx.send(res);
        },
        notify::Config::default(),
    )
    .map_err(|e| e.to_string())?;

    watcher
        .watch(&watch_target, RecursiveMode::NonRecursive)
        .map_err(|e| format!("watch {}: {}", watch_target.display(), e))?;

    {
        let mut map = watcher_map().lock().unwrap_or_else(|p| p.into_inner());
        map.insert(watch_id.clone(), watcher);
    }

    std::thread::spawn(move || {
        let mut last: Option<(String, String, Instant)> = None;
        while let Ok(res) = rx.recv() {
            match res {
                Ok(event) => {
                    let kind = match event.kind {
                        EventKind::Create(_) => "create",
                        EventKind::Modify(_) => "modify",
                        EventKind::Remove(_) => "remove",
                        _ => "unknown",
                    };
                    for p in event.paths {
                        if let Some(name) = &filter_name {
                            if p.file_name() != Some(name.as_os_str()) {
                                continue;
                            }
                        }
                        let path_text = p.display().to_string();
                        let now = Instant::now();
                        if let Some((prev_path, prev_kind, prev_at)) = &last {
                            if prev_path == &path_text
                                && prev_kind == kind
                                && now.duration_since(*prev_at) < Duration::from_millis(75)
                            {
                                continue;
                            }
                        }
                        last = Some((path_text.clone(), kind.to_string(), now));
                        let _ = app.emit(
                            "agent-os://fs-event",
                            FsNativeEvent {
                                watch_id: wid.clone(),
                                path: path_text,
                                kind: kind.into(),
                            },
                        );
                    }
                }
                Err(e) => {
                    let _ = app.emit(
                        "agent-os://fs-event",
                        FsNativeEvent {
                            watch_id: wid.clone(),
                            path: String::new(),
                            kind: format!("error:{e}"),
                        },
                    );
                }
            }
        }
    });
    Ok(())
}

#[tauri::command]
fn unwatch_path_native(watch_id: String) -> Result<(), String> {
    let mut map = watcher_map().lock().unwrap_or_else(|p| p.into_inner());
    map.remove(&watch_id);
    Ok(())
}

fn project_blob_path(key: &str) -> Result<PathBuf, String> {
    let base = dirs_next_data().ok_or_else(|| "no data dir".to_string())?;
    Ok(base.join("agent-os").join(format!("{}.json", key)))
}

fn dirs_next_data() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .map(|h| h.join(".agent-os"))
}

#[tauri::command]
fn save_project_blob(key: String, json: String) -> Result<(), String> {
    let path = project_blob_path(&key)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    crash::write_atomic(&path, json.as_bytes())
}

#[tauri::command]
fn load_project_blob(key: String) -> Result<Option<String>, String> {
    let path = project_blob_path(&key)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(&path)
        .map(Some)
        .map_err(|e| e.to_string())
}

fn host_key_parts() -> (Option<String>, Option<String>) {
    let env = std::env::var("XAI_API_KEY").ok();
    let file = xai::key_file_path(
        std::env::var_os("HOME")
            .or_else(|| std::env::var_os("USERPROFILE"))
            .map(PathBuf::from),
    )
    .and_then(|path| xai::read_key_file(&path));
    (env, file)
}

#[tauri::command]
fn xai_key_status() -> String {
    let (env, file) = host_key_parts();
    xai::key_status(env.as_deref(), file.as_deref()).to_string()
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct XaiChunkEvent {
    request_id: String,
    chunk: String,
}

#[tauri::command]
async fn xai_fetch(
    app: AppHandle,
    request_id: String,
    path: String,
    key: String,
    body: Option<String>,
) -> Result<xai::XaiFetchResult, String> {
    let (env, file) = host_key_parts();
    let prepared = xai::prepare_call(&path, &key, env.as_deref(), file.as_deref(), body.as_deref())?;
    let flag = Arc::new(AtomicBool::new(false));
    {
        let mut map = cancel_map().lock().unwrap_or_else(|p| p.into_inner());
        map.insert(request_id.clone(), flag.clone());
    }
    let rid = request_id.clone();
    let app_emit = app.clone();
    let result = xai::execute(prepared, body, flag, move |chunk| {
        let _ = app_emit.emit(
            "agent-os://xai-chunk",
            XaiChunkEvent {
                request_id: rid.clone(),
                chunk: chunk.to_string(),
            },
        );
    })
    .await;
    {
        let mut map = cancel_map().lock().unwrap_or_else(|p| p.into_inner());
        map.remove(&request_id);
    }
    result
}

#[tauri::command]
fn xai_cancel(request_id: String) -> Result<(), String> {
    let map = cancel_map().lock().unwrap_or_else(|p| p.into_inner());
    if let Some(flag) = map.get(&request_id) {
        flag.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    install_crash_hook();
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            host_info,
            list_dir,
            read_text_file,
            file_meta,
            write_text_file,
            run_command,
            stream_command,
            write_stream_stdin,
            kill_stream_command,
            process::probe_executable,
            process::start_process,
            process::write_process_stdin,
            process::stop_process,
            watch_path_native,
            unwatch_path_native,
            save_project_blob,
            load_project_blob,
            xai_key_status,
            xai_fetch,
            xai_cancel,
            mcp::mcp_probe,
            mcp::mcp_list_tools,
            mcp::mcp_call_tool,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                process::kill_all_processes();
                kill_all_children();
            }
        });
}
