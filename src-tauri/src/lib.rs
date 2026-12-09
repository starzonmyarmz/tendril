mod editors;
mod export;
mod library;
mod watch;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(export::VideoSessions::default())
        .manage(watch::SketchWatch::default())
        .invoke_handler(tauri::generate_handler![
            library::library_dir,
            library::list_sketches,
            library::read_sketch,
            library::write_sketch_files,
            library::remove_sketch_file,
            library::create_sketch,
            library::delete_sketch,
            library::write_sketch_thumb,
            library::write_binary_file,
            library::write_text_file,
            library::read_text_file,
            export::find_ffmpeg,
            export::video_start,
            export::video_frame,
            export::video_finish,
            export::video_cancel,
            export::open_codepen,
            editors::list_editors,
            editors::open_in_editor,
            watch::watch_sketch,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tendril");
}
