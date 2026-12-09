use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use tauri_plugin_opener::OpenerExt;

use crate::export::candidate_dirs;
use crate::library::sketch_dir;

struct EditorDef {
    id: &'static str,
    name: &'static str,
    mac_apps: &'static [&'static str],
    clis: &'static [&'static str],
    windows_paths: &'static [&'static str],
}

const EDITORS: &[EditorDef] = &[
    EditorDef {
        id: "zed",
        name: "Zed",
        mac_apps: &["Zed.app", "Zed Preview.app"],
        clis: &["zed", "zeditor"],
        windows_paths: &[r"Programs\Zed\Zed.exe"],
    },
    EditorDef {
        id: "vscode",
        name: "VS Code",
        mac_apps: &["Visual Studio Code.app"],
        clis: &["code"],
        windows_paths: &[r"Programs\Microsoft VS Code\bin\code.cmd"],
    },
    EditorDef {
        id: "cursor",
        name: "Cursor",
        mac_apps: &["Cursor.app"],
        clis: &["cursor"],
        windows_paths: &[r"Programs\cursor\resources\app\bin\cursor.cmd"],
    },
    EditorDef {
        id: "sublime",
        name: "Sublime Text",
        mac_apps: &["Sublime Text.app"],
        clis: &["subl"],
        windows_paths: &[],
    },
];

enum Launcher {
    MacApp(PathBuf),
    Cli(PathBuf),
}

#[derive(Serialize)]
pub struct Editor {
    id: &'static str,
    name: &'static str,
}

fn find(def: &EditorDef) -> Option<Launcher> {
    if cfg!(target_os = "macos") {
        let mut roots = vec![PathBuf::from("/Applications")];
        if let Some(home) = dirs::home_dir() {
            roots.push(home.join("Applications"));
        }
        for root in &roots {
            for app in def.mac_apps {
                let p = root.join(app);
                if p.exists() {
                    return Some(Launcher::MacApp(p));
                }
            }
        }
    }
    if cfg!(windows) {
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            for rel in def.windows_paths {
                let p = PathBuf::from(&local).join(rel);
                if p.is_file() {
                    return Some(Launcher::Cli(p));
                }
            }
        }
    }
    let exts: &[&str] = if cfg!(windows) {
        &[".cmd", ".exe", ""]
    } else {
        &[""]
    };
    for dir in candidate_dirs() {
        for cli in def.clis {
            for ext in exts {
                let p = dir.join(format!("{cli}{ext}"));
                if p.is_file() {
                    return Some(Launcher::Cli(p));
                }
            }
        }
    }
    None
}

fn launch(launcher: &Launcher, dir: &Path) -> bool {
    let mut cmd = match launcher {
        Launcher::MacApp(app) => {
            let mut c = Command::new("open");
            c.arg("-a").arg(app);
            c
        }
        Launcher::Cli(cli) if cfg!(windows) && cli.extension().is_some_and(|e| e == "cmd") => {
            let mut c = Command::new("cmd");
            c.arg("/C").arg(cli);
            c
        }
        Launcher::Cli(cli) => Command::new(cli),
    };
    cmd.arg(dir);
    crate::export::hide_console(&mut cmd);
    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    match cmd.spawn() {
        Ok(_) => true,
        Err(_) => false,
    }
}

/// Code editors installed on this computer, in Tendril's order of preference.
#[tauri::command]
pub fn list_editors() -> Vec<Editor> {
    EDITORS
        .iter()
        .filter(|d| find(d).is_some())
        .map(|d| Editor {
            id: d.id,
            name: d.name,
        })
        .collect()
}

/// Opens the sketch folder in `editor` (or the first installed editor). Returns the
/// editor's id, or "folder" when none was found and the folder opened instead.
#[tauri::command]
pub async fn open_in_editor(
    app: tauri::AppHandle,
    id: String,
    editor: Option<String>,
) -> Result<String, String> {
    let dir = sketch_dir(&id)?;
    let preferred = editor.as_deref();
    let ordered = EDITORS
        .iter()
        .filter(|d| Some(d.id) == preferred)
        .chain(EDITORS.iter().filter(|d| Some(d.id) != preferred));
    for def in ordered {
        if let Some(l) = find(def) {
            if launch(&l, &dir) {
                return Ok(def.id.into());
            }
        }
    }
    app.opener()
        .open_path(dir.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())?;
    Ok("folder".into())
}
