use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

use tauri::{State, Window};
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder, FilePath};

/// The files and folders picked in a dialog since the app started. Outside the library, the page can only read and write these.
#[derive(Default)]
pub struct Picked(Mutex<Vec<PathBuf>>);

impl Picked {
    fn add(&self, path: PathBuf) {
        if let Ok(mut picked) = self.0.lock() {
            if !picked.contains(&path) {
                picked.push(path);
            }
        }
    }

    /// Passes a path that was picked, or is inside a folder that was.
    pub fn check(&self, path: &str) -> Result<PathBuf, String> {
        let path = PathBuf::from(path);
        let picked = self.0.lock().map_err(|e| e.to_string())?;
        let climbs = path.components().any(|c| c == Component::ParentDir);
        if climbs || !picked.iter().any(|p| path.starts_with(p)) {
            return Err("Choose where that file is first.".into());
        }
        Ok(path)
    }

    fn keep(&self, picked: Option<FilePath>) -> Result<Option<String>, String> {
        let Some(picked) = picked else {
            return Ok(None);
        };
        let path = picked.simplified().into_path().map_err(|e| e.to_string())?;
        self.add(path.clone());
        Ok(Some(path_text(&path)))
    }
}

fn path_text(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// Without a parent on Linux, as in the dialog plugin's own `open`.
fn open_dialog(window: &Window) -> FileDialogBuilder<tauri::Wry> {
    let dialog = window.dialog().file();
    if cfg!(target_os = "linux") {
        dialog
    } else {
        dialog.set_parent(window)
    }
}

// The dialogs block, so these are async to stay off the main thread.

#[tauri::command]
pub async fn pick_save_path(
    window: Window,
    picked: State<'_, Picked>,
    name: String,
    label: String,
    extension: String,
) -> Result<Option<String>, String> {
    let path = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_file_name(name)
        .add_filter(label, &[&extension])
        .blocking_save_file();
    picked.keep(path)
}

#[tauri::command]
pub async fn pick_folder(
    window: Window,
    picked: State<'_, Picked>,
    title: String,
) -> Result<Option<String>, String> {
    picked.keep(open_dialog(&window).set_title(title).blocking_pick_folder())
}

#[tauri::command]
pub async fn pick_file(
    window: Window,
    picked: State<'_, Picked>,
    label: String,
    extensions: Vec<String>,
) -> Result<Option<String>, String> {
    let extensions: Vec<&str> = extensions.iter().map(String::as_str).collect();
    let path = open_dialog(&window)
        .add_filter(label, &extensions)
        .blocking_pick_file();
    picked.keep(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn picked(paths: &[&str]) -> Picked {
        let picked = Picked::default();
        for p in paths {
            picked.add(PathBuf::from(p));
        }
        picked
    }

    #[test]
    fn nothing_passes_until_something_is_picked() {
        assert!(Picked::default().check("/art/moss.png").is_err());
    }

    #[test]
    fn a_picked_file_passes_but_its_neighbors_do_not() {
        let picked = picked(&["/art/moss.png"]);
        assert_eq!(
            picked.check("/art/moss.png"),
            Ok(PathBuf::from("/art/moss.png"))
        );
        for path in ["/art/fern.png", "/art", "/art/moss.png.sh", "moss.png", ""] {
            assert!(picked.check(path).is_err(), "{path}");
        }
    }

    #[test]
    fn everything_inside_a_picked_folder_passes() {
        let picked = picked(&["/art/frames"]);
        for path in ["/art/frames/frame-0001.png", "/art/frames/moss/index.html"] {
            assert!(picked.check(path).is_ok(), "{path}");
        }
        for path in ["/art/frames-old/a.png", "/art/frames/../secret.txt"] {
            assert!(picked.check(path).is_err(), "{path}");
        }
    }
}
