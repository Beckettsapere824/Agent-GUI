use rmcp::{
    model::CallToolRequestParams,
    service::ServiceExt,
    transport::TokioChildProcess,
    RmcpError,
};
use serde::Serialize;
use serde_json::Value;
use tokio::process::Command;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpToolInfo {
    pub name: String,
    pub description: Option<String>,
    pub input_schema: Value,
}

fn validate(executable: &str, args: &[String]) -> Result<(), String> {
    if executable.trim().is_empty() || executable.contains('\0') {
        return Err("MCP executable is required".into());
    }
    if args.iter().any(|arg| arg.contains('\0')) {
        return Err("MCP arguments cannot contain NUL".into());
    }
    Ok(())
}

async fn connect(executable: String, args: Vec<String>, cwd: Option<String>) -> Result<rmcp::service::RunningService<rmcp::RoleClient, ()>, String> {
    let mut command = Command::new(&executable);
    command.args(&args);
    if let Some(dir) = cwd {
        command.current_dir(dir);
    }
    let transport = TokioChildProcess::new(command)
        .map_err(|error| RmcpError::transport_creation::<TokioChildProcess>(error))
        .map_err(|error| error.to_string())?;
    ()
        .serve(transport)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn mcp_list_tools(executable: String, args: Vec<String>, cwd: Option<String>) -> Result<Vec<McpToolInfo>, String> {
    validate(&executable, &args)?;
    let client = connect(executable, args, cwd).await?;
    let result = client.list_tools(Default::default()).await.map_err(|error| error.to_string())?;
    let tools = result
        .tools
        .into_iter()
        .map(|tool| McpToolInfo {
            name: tool.name.to_string(),
            description: tool.description.map(|description| description.to_string()),
            input_schema: serde_json::to_value(tool.input_schema).unwrap_or(Value::Null),
        })
        .collect();
    let _ = client.cancel().await;
    Ok(tools)
}

#[tauri::command]
pub async fn mcp_call_tool(
    executable: String,
    args: Vec<String>,
    cwd: Option<String>,
    name: String,
    arguments: Value,
) -> Result<Value, String> {
    validate(&executable, &args)?;
    if name.trim().is_empty() {
        return Err("MCP tool name is required".into());
    }
    if !arguments.is_object() {
        return Err("MCP tool arguments must be an object".into());
    }
    let client = connect(executable, args, cwd).await?;
    let result = client
        .call_tool(
            CallToolRequestParams::new(name)
                .with_arguments(arguments.as_object().cloned().unwrap_or_default()),
        )
        .await
        .map_err(|error| error.to_string())?;
    let value = serde_json::to_value(result).map_err(|error| error.to_string())?;
    let _ = client.cancel().await;
    Ok(value)
}

#[tauri::command]
pub fn mcp_probe(executable: String) -> bool {
    if executable.trim().is_empty() || executable.contains('\0') {
        return false;
    }
    let path = std::path::Path::new(&executable);
    if path.components().count() > 1 {
        return path.is_file();
    }
    std::env::var_os("PATH")
        .map(|paths| {
            std::env::split_paths(&paths).any(|dir| {
                #[cfg(windows)]
                let names = [format!("{executable}.exe"), format!("{executable}.cmd")];
                #[cfg(not(windows))]
                let names = [executable.clone()];
                names.iter().any(|name| dir.join(name).is_file())
            })
        })
        .unwrap_or(false)
}
