//! Crash and exit hygiene for child processes and project files.
//!
//! Release builds abort on panic, which skips destructors. The panic hook
//! kills stdio children first. Project writes go to a temp file and rename
//! so a crash mid-write does not leave a half JSON snapshot.

use std::fs;
use std::io::Write;
use std::path::Path;
use std::process::Child;

pub fn write_atomic(path: &Path, data: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
    }
    let name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("blob");
    let tmp = path.with_file_name(format!(".{name}.{}.tmp", std::process::id()));
    {
        let mut file = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        file.write_all(data).map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
    }
    #[cfg(windows)]
    {
        let _ = fs::remove_file(path);
    }
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e.to_string()
    })
}

pub fn kill_children(children: impl IntoIterator<Item = Child>) {
    for mut child in children {
        let _ = child.kill();
        let _ = child.wait();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn atomic_write_replaces_the_destination() {
        let dir = std::env::temp_dir().join(format!("agent-os-atomic-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("project.json");
        write_atomic(&path, b"{\"ok\":1}").unwrap();
        write_atomic(&path, b"{\"ok\":2}").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "{\"ok\":2}");
        assert!(fs::read_dir(&dir).unwrap().all(|entry| {
            entry
                .ok()
                .map(|e| !e.file_name().to_string_lossy().ends_with(".tmp"))
                .unwrap_or(true)
        }));
        let _ = fs::remove_dir_all(&dir);
    }
}
