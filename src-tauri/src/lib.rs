mod editors;
mod export;
mod library;
mod menu;
mod picked;
mod theme;
mod watch;

pub fn run() {
    tauri::Builder::default()
        .menu(menu::build)
        .on_menu_event(menu::on_event)
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(export::VideoSessions::default())
        .manage(picked::Picked::default())
        .manage(watch::SketchWatch::default())
        .setup(|app| {
            theme::restore(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            library::library_dir,
            library::list_sketches,
            library::read_sketch_thumb,
            library::read_sketch,
            library::write_sketch_files,
            library::remove_sketch_file,
            library::create_sketch,
            library::delete_sketch,
            library::write_sketch_thumb,
            library::write_binary_file,
            library::write_text_file,
            library::read_text_file,
            picked::pick_save_path,
            picked::pick_folder,
            picked::pick_file,
            export::find_ffmpeg,
            export::video_start,
            export::video_frame,
            export::video_finish,
            export::video_cancel,
            editors::list_editors,
            editors::open_in_editor,
            watch::watch_sketch,
            menu::open_reference,
            theme::saved_theme,
            theme::set_theme,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tendril");
}
