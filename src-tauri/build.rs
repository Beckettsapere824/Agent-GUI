fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "host_info",
                "list_dir",
                "read_text_file",
                "file_meta",
                "write_text_file",
                "run_command",
                "stream_command",
                "write_stream_stdin",
                "kill_stream_command",
                "watch_path_native",
                "unwatch_path_native",
                "save_project_blob",
                "load_project_blob",
                "xai_key_status",
                "xai_fetch",
                "xai_cancel",
            ]),
        ),
    )
    .expect("failed to run tauri-build");
}
