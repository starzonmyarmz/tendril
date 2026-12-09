use std::collections::BTreeSet;
use std::sync::mpsc;
use std::sync::Mutex;
use std::time::Duration;

use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::library::sketch_dir;

const WATCHED: &[&str] = &["sketch.js", "style.css", "data.json", "blocks.json"];
const DEBOUNCE: Duration = Duration::from_millis(150);

#[derive(Default)]
pub struct SketchWatch(Mutex<Option<RecommendedWatcher>>);

#[derive(Clone, Serialize)]
struct SketchChanged {
    id: String,
    file: String,
}

#[tauri::command]
pub fn watch_sketch(
    app: AppHandle,
    state: State<'_, SketchWatch>,
    id: Option<String>,
) -> Result<(), String> {
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    *slot = None;
    let Some(id) = id else {
        return Ok(());
    };
    let dir = sketch_dir(&id)?;
    let (tx, rx) = mpsc::channel::<String>();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        let Ok(event) = res else { return };
        if event.kind.is_access() {
            return;
        }
        for path in event.paths {
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                if WATCHED.contains(&name) {
                    let _ = tx.send(name.to_string());
                }
            }
        }
    })
    .map_err(|e| e.to_string())?;
    watcher
        .watch(&dir, RecursiveMode::NonRecursive)
        .map_err(|e| e.to_string())?;

    std::thread::spawn(move || {
        while let Ok(first) = rx.recv() {
            let mut files = BTreeSet::from([first]);
            loop {
                match rx.recv_timeout(DEBOUNCE) {
                    Ok(name) => {
                        files.insert(name);
                    }
                    Err(mpsc::RecvTimeoutError::Timeout) => break,
                    Err(mpsc::RecvTimeoutError::Disconnected) => return,
                }
            }
            for file in files {
                let _ = app.emit(
                    "sketch-changed",
                    SketchChanged {
                        id: id.clone(),
                        file,
                    },
                );
            }
        }
    });

    *slot = Some(watcher);
    Ok(())
}
