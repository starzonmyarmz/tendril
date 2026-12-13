use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, Runtime, Theme};

fn theme_file<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    Ok(dir.join("theme"))
}

fn read(file: &Path) -> Option<Theme> {
    match fs::read_to_string(file).ok()?.trim() {
        "light" => Some(Theme::Light),
        "dark" => Some(Theme::Dark),
        _ => None,
    }
}

fn write(file: &Path, theme: Option<Theme>) -> std::io::Result<()> {
    let Some(theme) = theme else {
        return match fs::remove_file(file) {
            Err(e) if e.kind() != ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        };
    };
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir)?;
    }
    fs::write(file, theme.to_string())
}

/// Applies the saved theme. Called before the first window draws, so it never flashes the other one.
pub fn restore<R: Runtime>(app: &AppHandle<R>) {
    if let Some(theme) = saved_theme(app.clone()) {
        app.set_theme(Some(theme));
    }
}

/// The theme chosen in Settings, or none to follow the system.
#[tauri::command]
pub fn saved_theme<R: Runtime>(app: AppHandle<R>) -> Option<Theme> {
    read(&theme_file(&app).ok()?)
}

#[tauri::command]
pub fn set_theme<R: Runtime>(app: AppHandle<R>, theme: Option<Theme>) -> Result<(), String> {
    app.set_theme(theme);
    write(&theme_file(&app)?, theme).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_saved_theme_reads_back() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("config").join("theme");
        for theme in [Theme::Light, Theme::Dark] {
            write(&file, Some(theme)).unwrap();
            assert_eq!(read(&file), Some(theme));
        }
    }

    #[test]
    fn following_the_system_forgets_the_theme() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("theme");
        write(&file, None).unwrap();
        write(&file, Some(Theme::Dark)).unwrap();
        write(&file, None).unwrap();
        assert_eq!(read(&file), None);
    }

    #[test]
    fn an_unknown_theme_follows_the_system() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("theme");
        fs::write(&file, "sepia").unwrap();
        assert_eq!(read(&file), None);
    }
}
