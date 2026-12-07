//! Shell allowlist enforced before a process is spawned.
//!
//! This is the desktop copy of `src/platform/allowlist.ts`. The page checks
//! first; this module is the boundary that still applies if the webview calls
//! `run_command` or `stream_command` directly. It is not a VM memory quota.

/// The stdio tool-call preset. It chains echo, read, and printf, so it is
/// allowlisted as one exact command rather than as a general `echo`.
pub const STDIO_TOOL_WAIT: &str = "echo '{\"type\":\"tool_call\",\"name\":\"read_file\",\"arguments\":{\"path\":\"Cargo.toml\"}}' && read -r AGENT_OS_TOOL_RESULT && printf '%s\\n' \"$AGENT_OS_TOOL_RESULT\"";

const EXACT_COMMANDS: &[&str] = &["./init.sh", "./audit-harness.sh"];

const ALLOWED_PREFIXES: &[&str] = &[
    "pwd",
    "echo ",
    "echo",
    "ls",
    "ls ",
    "dir",
    "dir ",
    "cat ",
    "type ",
    "head ",
    "wc ",
    "which ",
    "where ",
    "git status",
    "git log",
    "git diff",
    "git branch",
    "cargo check",
    "cargo test",
    "cargo build",
    "cargo --version",
    "node --version",
    "npm --version",
    "rustc --version",
];

pub fn check_command(cmd: &str) -> Result<(), String> {
    let c = cmd.trim();
    if c.is_empty() {
        return Err("empty command".into());
    }
    if c.len() > 4000 {
        return Err("command is too long".into());
    }
    if let Some(label) = denied_label(c) {
        return Err(format!("blocked pattern: {label}"));
    }
    if c == STDIO_TOOL_WAIT || EXACT_COMMANDS.contains(&c) {
        return Ok(());
    }
    if has_shell_meta(c) {
        return Err("shell metacharacters are not allowed".into());
    }
    if c == "echo" || c.starts_with("echo ") {
        return Ok(());
    }
    let allowed = ALLOWED_PREFIXES.iter().any(|p| {
        let trimmed = p.trim();
        c == trimmed || c.starts_with(p)
    });
    if !allowed {
        return Err(
            "not on allowlist (pwd, ls, echo, git status/log/diff/branch, cargo check/test/build, ./init.sh, ./audit-harness.sh, version checks)"
                .into(),
        );
    }
    Ok(())
}

fn has_shell_meta(cmd: &str) -> bool {
    let bytes = cmd.as_bytes();
    for (i, b) in bytes.iter().enumerate() {
        match *b {
            b'\r' | b'\n' | b';' | b'&' | b'|' | b'`' | b'<' | b'>' => return true,
            b'$' if bytes.get(i + 1) == Some(&b'(') => return true,
            _ => {}
        }
    }
    false
}

fn denied_label(cmd: &str) -> Option<&'static str> {
    let lower = cmd.to_ascii_lowercase();
    if contains_rm_rf(&lower) {
        return Some("rm -rf");
    }
    if has_word(&lower, "sudo") {
        return Some("sudo");
    }
    if piped_to_shell(&lower, "curl") {
        return Some("curl piped to a shell");
    }
    if piped_to_shell(&lower, "wget") {
        return Some("wget piped to a shell");
    }
    if lower.contains("mkfs") {
        return Some("mkfs");
    }
    if dd_if(&lower) {
        return Some("dd if=");
    }
    if lower.contains(">/dev/") || lower.contains("> /dev/") {
        return Some("write to /dev");
    }
    if chmod_777(&lower) {
        return Some("chmod 777");
    }
    if lower.contains("shutdown") {
        return Some("shutdown");
    }
    if lower.contains("reboot") {
        return Some("reboot");
    }
    None
}

fn contains_rm_rf(lower: &str) -> bool {
    let bytes = lower.as_bytes();
    let mut i = 0;
    while i + 2 < bytes.len() {
        if &bytes[i..i + 2] == b"rm" {
            let mut j = i + 2;
            if j < bytes.len() && bytes[j].is_ascii_whitespace() {
                while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                    j += 1;
                }
                if bytes.get(j..j + 3) == Some(b"-rf") {
                    return true;
                }
            }
        }
        i += 1;
    }
    false
}

fn has_word(lower: &str, word: &str) -> bool {
    let bytes = lower.as_bytes();
    let w = word.as_bytes();
    let mut i = 0;
    while i + w.len() <= bytes.len() {
        if &bytes[i..i + w.len()] == w {
            let before_ok = i == 0 || !bytes[i - 1].is_ascii_alphanumeric();
            let after = i + w.len();
            let after_ok = after == bytes.len() || !bytes[after].is_ascii_alphanumeric();
            if before_ok && after_ok {
                return true;
            }
        }
        i += 1;
    }
    false
}

fn piped_to_shell(lower: &str, tool: &str) -> bool {
    let Some(at) = lower.find(tool) else {
        return false;
    };
    let rest = &lower[at + tool.len()..];
    let Some(pipe) = rest.find('|') else {
        return false;
    };
    let after = rest[pipe + 1..].trim_start();
    after.starts_with("sh") || after.starts_with("bash")
}

fn dd_if(lower: &str) -> bool {
    let bytes = lower.as_bytes();
    let mut i = 0;
    while i + 2 < bytes.len() {
        if &bytes[i..i + 2] == b"dd" {
            let mut j = i + 2;
            if j < bytes.len() && bytes[j].is_ascii_whitespace() {
                while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                    j += 1;
                }
                if bytes.get(j..j + 3) == Some(b"if=") {
                    return true;
                }
            }
        }
        i += 1;
    }
    false
}

fn chmod_777(lower: &str) -> bool {
    let Some(at) = lower.find("chmod") else {
        return false;
    };
    let rest = lower[at + "chmod".len()..].trim_start();
    rest.starts_with("777")
}

pub fn cap_line(line: &str) -> String {
    const MAX: usize = 8192;
    if line.len() <= MAX {
        return line.to_string();
    }
    let mut end = MAX;
    while end > 0 && !line.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}… [truncated {} bytes]", &line[..end], line.len() - end)
}

pub fn cap_blob(text: &str) -> String {
    const MAX: usize = 256 * 1024;
    if text.len() <= MAX {
        return text.to_string();
    }
    let mut end = MAX;
    while end > 0 && !text.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}… [truncated {} bytes]", &text[..end], text.len() - end)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_the_presets_and_blocks_chaining() {
        assert!(check_command("cargo check").is_ok());
        assert!(check_command("git diff --stat HEAD").is_ok());
        assert!(check_command("git log -n 12 --oneline").is_ok());
        assert!(check_command("echo hello").is_ok());
        assert!(check_command(STDIO_TOOL_WAIT).is_ok());
        assert!(check_command("./init.sh").is_ok());
        assert!(check_command("./audit-harness.sh").is_ok());
        assert!(check_command("./init.sh --force").is_err());
        assert!(check_command("./audit-harness.sh; id").is_err());
        assert!(check_command("echo hi && cat /etc/passwd").is_err());
        assert!(check_command("echo $(id)").is_err());
        assert!(check_command("git status; id").is_err());
        assert!(check_command("rm -rf /").is_err());
        assert!(check_command("sudo ls").is_err());
        assert!(check_command("").is_err());
        let long = "echo ".to_string() + &"a".repeat(5000);
        assert!(check_command(&long).is_err());
    }

    #[test]
    fn stdio_preset_matches_the_typescript_command() {
        assert!(STDIO_TOOL_WAIT.contains("read -r AGENT_OS_TOOL_RESULT"));
        assert!(STDIO_TOOL_WAIT.contains("printf '%s\\n'"));
        assert!(!STDIO_TOOL_WAIT.contains('\n'));
    }
}
