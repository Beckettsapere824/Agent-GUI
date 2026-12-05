//! Desktop HTTP path for https://api.x.ai.
//!
//! A packaged window has no Vite server, so `/__agent-os/xai` is not a proxy.
//! This module calls the Responses API from the Rust process instead.
//! The host is fixed. The key is the request value, else `XAI_API_KEY`, else
//! the first line of `~/.agent-os/xai_api_key`. It is not logged.

use serde::Serialize;
use std::path::PathBuf;
use std::time::Duration;

pub const XAI_ORIGIN: &str = "https://api.x.ai";
pub const ROUND_TIMEOUT: Duration = Duration::from_secs(600);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KeySource {
    Request,
    Env,
    File,
}

impl KeySource {
    pub fn as_str(self) -> &'static str {
        match self {
            KeySource::Request => "request",
            KeySource::Env => "env",
            KeySource::File => "file",
        }
    }
}

#[derive(Debug)]
pub struct PreparedXai {
    pub method: &'static str,
    pub path: &'static str,
    pub key: String,
    pub source: KeySource,
}

pub fn allow_xai_path(path: &str) -> Result<(&'static str, &'static str), String> {
    let p = path.trim().trim_start_matches('/');
    match p {
        "models" | "v1/models" => Ok(("GET", "/v1/models")),
        "responses" | "v1/responses" => Ok(("POST", "/v1/responses")),
        _ => Err("Only /v1/models and /v1/responses are called from this app.".into()),
    }
}

pub fn resolve_key(
    request: &str,
    env: Option<&str>,
    file: Option<&str>,
) -> Result<(String, KeySource), &'static str> {
    let request = request.trim();
    if !request.is_empty() {
        return Ok((request.to_string(), KeySource::Request));
    }
    if let Some(value) = nonempty(env) {
        return Ok((value, KeySource::Env));
    }
    if let Some(raw) = file {
        if let Some(line) = raw.lines().map(str::trim).find(|line| !line.is_empty() && !line.starts_with('#'))
        {
            return Ok((line.to_string(), KeySource::File));
        }
    }
    Err("key_missing")
}

fn nonempty(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

pub fn key_status(env: Option<&str>, file: Option<&str>) -> &'static str {
    match resolve_key("", env, file) {
        Ok((_, source)) => source.as_str(),
        Err(_) => "missing",
    }
}

pub fn prepare_call(
    path: &str,
    request_key: &str,
    env: Option<&str>,
    file: Option<&str>,
    body: Option<&str>,
) -> Result<PreparedXai, String> {
    let (method, upstream) = allow_xai_path(path)?;
    if method == "POST" {
        match body {
            Some(text) if text.len() > 1_000_000 => {
                return Err("request body is too large".into());
            }
            Some(_) => {}
            None => return Err("responses requires a body".into()),
        }
    }
    let (key, source) = resolve_key(request_key, env, file).map_err(|e| e.to_string())?;
    Ok(PreparedXai {
        method,
        path: upstream,
        key,
        source,
    })
}

pub fn redact_secret(text: &str, secret: &str) -> String {
    if secret.len() < 4 {
        return text.to_string();
    }
    text.replace(secret, "[redacted]")
}

pub fn key_file_path(home: Option<PathBuf>) -> Option<PathBuf> {
    home.map(|dir| dir.join(".agent-os").join("xai_api_key"))
}

pub fn read_key_file(path: &std::path::Path) -> Option<String> {
    std::fs::read_to_string(path).ok()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct XaiFetchResult {
    pub status: u16,
    pub text: String,
    pub content_type: String,
    pub retry_after: Option<String>,
    pub key_source: String,
    pub cancelled: bool,
    pub timed_out: bool,
}

pub async fn execute(
    prepared: PreparedXai,
    body: Option<String>,
    cancelled: std::sync::Arc<std::sync::atomic::AtomicBool>,
    on_chunk: impl Fn(&str) + Send + 'static,
) -> Result<XaiFetchResult, String> {
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .timeout(ROUND_TIMEOUT)
        .build()
        .map_err(|_| "Could not start the desktop HTTP client.".to_string())?;
    let url = format!("{XAI_ORIGIN}{}", prepared.path);
    let mut req = match prepared.method {
        "GET" => client.get(url),
        _ => client.post(url),
    };
    req = req
        .header("Authorization", format!("Bearer {}", prepared.key))
        .header("Accept", "text/event-stream, application/json")
        .header("User-Agent", "agent-os");
    if prepared.method == "POST" {
        req = req
            .header("Content-Type", "application/json")
            .body(body.unwrap_or_default());
    }
    let response = req.send().await.map_err(|err| {
        if err.is_timeout() {
            "timeout".to_string()
        } else {
            let public = redact_secret(&err.to_string(), &prepared.key);
            format!("network: {}", public.chars().take(180).collect::<String>())
        }
    })?;
    let status = response.status().as_u16();
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    let retry_after = response
        .headers()
        .get(reqwest::header::RETRY_AFTER)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let mut response = response;
    let mut full = String::new();
    loop {
        if cancelled.load(std::sync::atomic::Ordering::Relaxed) {
            return Ok(XaiFetchResult {
                status,
                text: redact_secret(&full, &prepared.key),
                content_type,
                retry_after,
                key_source: prepared.source.as_str().to_string(),
                cancelled: true,
                timed_out: false,
            });
        }
        let next = response.chunk().await.map_err(|err| {
            if err.is_timeout() {
                "timeout".to_string()
            } else {
                "network".to_string()
            }
        })?;
        let Some(chunk) = next else { break };
        if full.len() + chunk.len() > 2_000_000 {
            return Err("xAI response exceeded 2 MB. The shell stayed open.".into());
        }
        let text = String::from_utf8_lossy(&chunk).to_string();
        let redacted = redact_secret(&text, &prepared.key);
        on_chunk(&redacted);
        full.push_str(&text);
    }
    Ok(XaiFetchResult {
        status,
        text: redact_secret(&full, &prepared.key),
        content_type,
        retry_after,
        key_source: prepared.source.as_str().to_string(),
        cancelled: false,
        timed_out: false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths_and_keys_do_not_touch_the_network() {
        assert_eq!(allow_xai_path("responses").unwrap(), ("POST", "/v1/responses"));
        assert_eq!(allow_xai_path("/models").unwrap(), ("GET", "/v1/models"));
        assert!(allow_xai_path("/chat/completions").is_err());
        assert!(allow_xai_path("https://example.com").is_err());

        let (key, source) = resolve_key(" pasted ", Some("env-key"), Some("file-key")).unwrap();
        assert_eq!(key, "pasted");
        assert_eq!(source, KeySource::Request);

        let (key, source) = resolve_key("  ", Some(" env-key "), Some("file-key")).unwrap();
        assert_eq!(key, "env-key");
        assert_eq!(source, KeySource::Env);

        let (key, source) = resolve_key("", None, Some("# comment\nfile-key\n")).unwrap();
        assert_eq!(key, "file-key");
        assert_eq!(source, KeySource::File);
        assert_eq!(key_status(None, None), "missing");
        assert!(prepare_call("responses", "", None, None, Some("{}")).is_err());
        let prepared = prepare_call("models", "", Some("abc"), None, None).unwrap();
        assert_eq!(prepared.path, "/v1/models");
        assert_eq!(prepared.method, "GET");
        assert_eq!(XAI_ORIGIN, "https://api.x.ai");
    }

    #[test]
    fn redacts_the_key_and_ignores_short_strings() {
        assert_eq!(redact_secret("bad sk-test-value here", "sk-test-value"), "bad [redacted] here");
        assert_eq!(redact_secret("ab", "ab"), "ab");
    }
}
