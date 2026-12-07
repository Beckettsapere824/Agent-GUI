use rmcp::{
    ServiceExt,
    model::{CallToolRequestParams, JsonObject, ServerPeerInfo},
    transport::{ConfigureCommandExt, TokioChildProcess},
};
use serde::Serialize;
use serde_json::Value;
use std::{path::Path, time::Duration};
use tokio::{process::Command, time::timeout};

const REQUEST_TIMEOUT: Duration = Duration::from_secs(20);
const CANCEL_TIMEOUT: Duration = Duration::from_secs(4);

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpToolInfo {
    pub name: String,
    pub description: Option<String>,
    pub input_schema: Value,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpProbeResult {
    pub ok: bool,
    pub server: Option<ServerPeerInfo>,
    pub tools: Vec<McpToolInfo>,
    pub error: Option<String>,
}

impl McpProbeResult {
    fn from_error(error: String) -> Self {
        Self {
            ok: false,
            server: None,
            tools: Vec::new(),
            error: Some(error),
        }
    }
}

fn resolve_executable(command: &str) -> Result<std::path::PathBuf, String> {
    if command.trim().is_empty() {
        return Err("MCP command is empty".into());
    }
    if command.contains('\0') {
        return Err("MCP command contains a null byte".into());
    }
    let path = Path::new(command);
    if path.is_absolute() || path.components().count() > 1 {
        if !path.is_file() {
            return Err(format!("MCP executable does not exist or is not a file: {command}"));
        }
        return Ok(path.to_path_buf());
    }

    let path_var = std::env::var_os("PATH").ok_or_else(|| "PATH is not set".to_string())?;
    for dir in std::env::split_paths(&path_var) {
        let candidate = dir.join(path);
        if candidate.is_file() {
            return Ok(candidate);
        }
    }
    Err(format!("MCP executable was not found on PATH: {command}"))
}

fn child_command(command: &str, args: &[String]) -> Result<Command, String> {
    if args.iter().any(|arg| arg.contains('\0')) {
        return Err("MCP argument contains a null byte".into());
    }
    let executable = resolve_executable(command)?;
    Ok(Command::new(executable).configure(|cmd| {
        cmd.args(args);
    }))
}

async fn probe(command: String, args: Vec<String>) -> Result<McpProbeResult, String> {
    let transport = TokioChildProcess::new(child_command(&command, &args)?)
        .map_err(|error| format!("Could not start MCP server {command}: {error}"))?;
    let client = timeout(REQUEST_TIMEOUT, ().serve(transport))
        .await
        .map_err(|_| "MCP initialization timed out".to_string())?
        .map_err(|error| format!("MCP initialization failed: {error}"))?;
    let info = client.peer_info().map(|info| (*info).clone());
    let listed = timeout(REQUEST_TIMEOUT, client.list_tools(Default::default())).await;
    let list = match listed {
        Ok(Ok(list)) => Ok(list),
        Ok(Err(error)) => Err(format!("MCP tools/list failed: {error}")),
        Err(_) => Err("MCP tools/list timed out".into()),
    };
    timeout(CANCEL_TIMEOUT, client.cancel())
        .await
        .map_err(|_| "MCP shutdown timed out".to_string())?
        .map_err(|error| format!("MCP shutdown failed: {error}"))?;
    let tools = list?
        .tools
        .into_iter()
        .map(tool_info)
        .collect();
    Ok(McpProbeResult {
        ok: true,
        server: info,
        tools,
        error: None,
    })
}

async fn list_tools(command: String, args: Vec<String>) -> Result<Vec<McpToolInfo>, String> {
    let transport = TokioChildProcess::new(child_command(&command, &args)?)
        .map_err(|error| format!("Could not start MCP server {command}: {error}"))?;
    let client = timeout(REQUEST_TIMEOUT, ().serve(transport))
        .await
        .map_err(|_| "MCP initialization timed out".to_string())?
        .map_err(|error| format!("MCP initialization failed: {error}"))?;
    let listed = timeout(REQUEST_TIMEOUT, client.list_tools(Default::default())).await;
    let list = match listed {
        Ok(Ok(list)) => Ok(list),
        Ok(Err(error)) => Err(format!("MCP tools/list failed: {error}")),
        Err(_) => Err("MCP tools/list timed out".into()),
    };
    timeout(CANCEL_TIMEOUT, client.cancel())
        .await
        .map_err(|_| "MCP shutdown timed out".to_string())?
        .map_err(|error| format!("MCP shutdown failed: {error}"))?;
    Ok(list?.tools.into_iter().map(tool_info).collect::<Vec<_>>())
}

fn tool_info(tool: rmcp::model::Tool) -> McpToolInfo {
    McpToolInfo {
        name: tool.name.into_owned(),
        description: tool.description.map(|description| description.into_owned()),
        input_schema: Value::Object((*tool.input_schema).clone()),
    }
}

fn argument_object(value: Value) -> Result<JsonObject, String> {
    match value {
        Value::Object(object) => Ok(object),
        _ => Err("MCP tool arguments must be a JSON object".into()),
    }
}

async fn call_tool(
    command: String,
    args: Vec<String>,
    name: String,
    arguments: Value,
) -> Result<Value, String> {
    if name.trim().is_empty() {
        return Err("MCP tool name is empty".into());
    }
    let arguments = argument_object(arguments)?;
    let transport = TokioChildProcess::new(child_command(&command, &args)?)
        .map_err(|error| format!("Could not start MCP server {command}: {error}"))?;
    let client = timeout(REQUEST_TIMEOUT, ().serve(transport))
        .await
        .map_err(|_| "MCP initialization timed out".to_string())?
        .map_err(|error| format!("MCP initialization failed: {error}"))?;
    let called = timeout(
        REQUEST_TIMEOUT,
        client.call_tool(CallToolRequestParams::new(name).with_arguments(arguments)),
    )
    .await;
    let result = match called {
        Ok(Ok(result)) => Ok(result),
        Ok(Err(error)) => Err(format!("MCP tools/call failed: {error}")),
        Err(_) => Err("MCP tools/call timed out".into()),
    };
    timeout(CANCEL_TIMEOUT, client.cancel())
        .await
        .map_err(|_| "MCP shutdown timed out".to_string())?
        .map_err(|error| format!("MCP shutdown failed: {error}"))?;
    serde_json::to_value(result?)
        .map_err(|error| format!("Could not serialize MCP tool result: {error}"))
}

#[tauri::command]
pub async fn mcp_probe(command: String, args: Vec<String>) -> Result<McpProbeResult, String> {
    match timeout(REQUEST_TIMEOUT + CANCEL_TIMEOUT, probe(command, args)).await {
        Ok(result) => result,
        Err(_) => Ok(McpProbeResult::from_error("MCP probe timed out".into())),
    }
}

#[tauri::command]
pub async fn mcp_list_tools(command: String, args: Vec<String>) -> Result<Vec<McpToolInfo>, String> {
    match timeout(REQUEST_TIMEOUT + CANCEL_TIMEOUT, list_tools(command, args)).await {
        Ok(result) => result,
        Err(_) => Err("MCP tools listing timed out".into()),
    }
}

#[tauri::command]
pub async fn mcp_call_tool(
    command: String,
    args: Vec<String>,
    name: String,
    arguments: Value,
) -> Result<Value, String> {
    match timeout(REQUEST_TIMEOUT + CANCEL_TIMEOUT, call_tool(command, args, name, arguments)).await {
        Ok(result) => result,
        Err(_) => Err("MCP tool call timed out".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_absolute_executables_and_rejects_missing_files() {
        let path = std::env::current_exe().expect("current exe");
        assert_eq!(resolve_executable(path.to_str().expect("utf8 path")).ok(), Some(path));
        assert!(resolve_executable("/definitely/missing/mcp-server").is_err());
        assert!(resolve_executable(" ").is_err());
        assert!(resolve_executable("bad\0command").is_err());
    }

    #[test]
    fn arguments_must_be_json_objects() {
        assert!(argument_object(serde_json::json!({"path": "."})).is_ok());
        assert!(argument_object(serde_json::json!([])).is_err());
        assert!(argument_object(Value::Null).is_err());
        assert!(argument_object(serde_json::json!("text")).is_err());
    }
}
