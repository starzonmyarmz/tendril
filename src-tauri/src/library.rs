use base64::Engine;
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use tauri::State;

use crate::picked::Picked;

const TEXT_FILES: &[&str] = &[
    "index.html",
    "sketch.js",
    "style.css",
    "tendril.json",
    "blocks.json",
    "data.json",
    "data.js",
];

/// Keeps a listing, which runs off the main thread, from reading a file that's half written.
static SKETCH_FILES: Mutex<()> = Mutex::new(());

fn lock_sketch_files() -> MutexGuard<'static, ()> {
    SKETCH_FILES.lock().unwrap_or_else(|e| e.into_inner())
}

#[derive(Serialize)]
pub struct SketchSummary {
    pub id: String,
    pub path: String,
    pub meta: serde_json::Value,
    pub modified: u64,
}

#[derive(Serialize)]
pub struct SketchFiles {
    pub id: String,
    pub path: String,
    pub files: HashMap<String, String>,
}

pub fn library_root() -> Result<PathBuf, String> {
    let base = dirs::document_dir()
        .or_else(dirs::home_dir)
        .ok_or("Couldn’t find your Documents folder")?;
    let dir = base.join("Tendril").join("Sketches");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

pub fn sketch_dir(id: &str) -> Result<PathBuf, String> {
    sketch_dir_in(&library_root()?, id)
}

fn is_plain_name(name: &str) -> bool {
    !name.is_empty() && !name.starts_with('.') && !name.contains(['/', '\\', ':'])
}

fn sketch_dir_in(root: &Path, id: &str) -> Result<PathBuf, String> {
    if !is_plain_name(id) {
        return Err(format!("Invalid sketch id: {id}"));
    }
    Ok(root.join(id))
}

fn check_file_name(name: &str) -> Result<(), String> {
    if is_plain_name(name) {
        Ok(())
    } else {
        Err(format!("Invalid file name: {name}"))
    }
}

fn modified_secs(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn thumb_data_url(dir: &Path) -> Option<String> {
    let bytes = fs::read(dir.join("thumb.png")).ok()?;
    Some(format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}

pub fn slugify(name: &str) -> String {
    let mut slug = String::new();
    let mut dash = false;
    for c in name.trim().chars() {
        if c.is_ascii_alphanumeric() {
            slug.push(c.to_ascii_lowercase());
            dash = false;
        } else if !dash && !slug.is_empty() {
            slug.push('-');
            dash = true;
        }
    }
    let slug = slug.trim_end_matches('-').to_string();
    if slug.is_empty() {
        "sketch".into()
    } else {
        slug
    }
}

#[tauri::command]
pub fn library_dir() -> Result<String, String> {
    Ok(library_root()?.to_string_lossy().into_owned())
}

#[tauri::command(async)]
pub fn list_sketches() -> Result<Vec<SketchSummary>, String> {
    list_sketches_in(&library_root()?)
}

fn list_sketches_in(root: &Path) -> Result<Vec<SketchSummary>, String> {
    let mut out = Vec::new();
    for entry in fs::read_dir(root).map_err(|e| e.to_string())?.flatten() {
        let path = entry.path();
        if !path.is_dir() || !path.join("sketch.js").exists() {
            continue;
        }
        let id = entry.file_name().to_string_lossy().into_owned();
        let json = {
            let _lock = lock_sketch_files();
            fs::read_to_string(path.join("tendril.json"))
        };
        let meta = json
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or(serde_json::json!({ "title": id }));
        let modified =
            modified_secs(&path.join("sketch.js")).max(modified_secs(&path.join("tendril.json")));
        out.push(SketchSummary {
            id,
            path: path.to_string_lossy().into_owned(),
            meta,
            modified,
        });
    }
    out.sort_by_key(|s| std::cmp::Reverse(s.modified));
    Ok(out)
}

#[tauri::command(async)]
pub fn read_sketch_thumb(id: String) -> Result<Option<String>, String> {
    Ok(thumb_data_url(&sketch_dir(&id)?))
}

#[tauri::command]
pub fn read_sketch(id: String) -> Result<SketchFiles, String> {
    read_sketch_in(&library_root()?, id)
}

fn read_sketch_in(root: &Path, id: String) -> Result<SketchFiles, String> {
    let dir = sketch_dir_in(root, &id)?;
    let mut files = HashMap::new();
    for name in TEXT_FILES {
        if let Ok(s) = fs::read_to_string(dir.join(name)) {
            files.insert((*name).to_string(), s);
        }
    }
    if !files.contains_key("sketch.js") {
        return Err(format!("Sketch {id} has no sketch.js"));
    }
    Ok(SketchFiles {
        id,
        path: dir.to_string_lossy().into_owned(),
        files,
    })
}

// Keep commands that write on the main thread: it runs them in order.
#[tauri::command]
pub fn write_sketch_files(id: String, files: HashMap<String, String>) -> Result<(), String> {
    write_sketch_files_in(&library_root()?, &id, files)
}

fn write_sketch_files_in(
    root: &Path,
    id: &str,
    files: HashMap<String, String>,
) -> Result<(), String> {
    let dir = sketch_dir_in(root, id)?;
    for name in files.keys() {
        check_file_name(name)?;
    }
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let _lock = lock_sketch_files();
    for (name, contents) in files {
        fs::write(dir.join(&name), contents).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn remove_sketch_file(id: String, name: String) -> Result<(), String> {
    remove_sketch_file_in(&library_root()?, &id, &name)
}

fn remove_sketch_file_in(root: &Path, id: &str, name: &str) -> Result<(), String> {
    check_file_name(name)?;
    let path = sketch_dir_in(root, id)?.join(name);
    if path.exists() {
        fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn create_sketch(name: String, files: HashMap<String, String>) -> Result<String, String> {
    create_sketch_in(&library_root()?, &name, files)
}

fn create_sketch_in(
    root: &Path,
    name: &str,
    files: HashMap<String, String>,
) -> Result<String, String> {
    let base = slugify(name);
    let mut id = base.clone();
    let mut n = 2;
    while root.join(&id).exists() {
        id = format!("{base}-{n}");
        n += 1;
    }
    write_sketch_files_in(root, &id, files)?;
    Ok(id)
}

#[tauri::command]
pub fn delete_sketch(id: String) -> Result<(), String> {
    delete_sketch_in(&library_root()?, &id, move_to_trash)
}

fn delete_sketch_in(
    root: &Path,
    id: &str,
    trash: impl Fn(&Path) -> Result<(), String>,
) -> Result<(), String> {
    let dir = sketch_dir_in(root, id)?;
    if !dir.is_dir() {
        return Err(format!("Sketch {id} is already gone"));
    }
    trash(&dir)
}

fn move_to_trash(dir: &Path) -> Result<(), String> {
    #[allow(unused_mut)]
    let mut trash = trash::TrashContext::new();
    // The default asks Finder, which needs the person's permission to control it.
    #[cfg(target_os = "macos")]
    {
        use trash::macos::{DeleteMethod, TrashContextExtMacos};
        trash.set_delete_method(DeleteMethod::NsFileManager);
    }
    trash.delete(dir).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn write_sketch_thumb(id: String, base64_png: String) -> Result<(), String> {
    let bytes = decode_b64(&base64_png)?;
    fs::write(sketch_dir(&id)?.join("thumb.png"), bytes).map_err(|e| e.to_string())
}

pub fn decode_b64(s: &str) -> Result<Vec<u8>, String> {
    let raw = s.split_once(',').map(|(_, b)| b).unwrap_or(s);
    base64::engine::general_purpose::STANDARD
        .decode(raw)
        .map_err(|e| e.to_string())
}

fn write_picked(picked: &Picked, path: &str, contents: &[u8]) -> Result<(), String> {
    let path = picked.check(path)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(path, contents).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn write_binary_file(
    picked: State<'_, Picked>,
    path: String,
    base64_data: String,
) -> Result<(), String> {
    write_picked(&picked, &path, &decode_b64(&base64_data)?)
}

#[tauri::command]
pub fn write_text_file(
    picked: State<'_, Picked>,
    path: String,
    contents: String,
) -> Result<(), String> {
    write_picked(&picked, &path, contents.as_bytes())
}

#[tauri::command]
pub fn read_text_file(picked: State<'_, Picked>, path: String) -> Result<String, String> {
    fs::read_to_string(picked.check(&path)?).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn files(pairs: &[(&str, &str)]) -> HashMap<String, String> {
        pairs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect()
    }

    fn root() -> TempDir {
        tempfile::tempdir().unwrap()
    }

    #[test]
    fn slugify_lowercases_and_dashes() {
        assert_eq!(slugify("My Cool Sketch!"), "my-cool-sketch");
        assert_eq!(slugify("  --Hello   World--  "), "hello-world");
        assert_eq!(slugify("a_b.c"), "a-b-c");
    }

    #[test]
    fn slugify_falls_back_to_sketch() {
        assert_eq!(slugify(""), "sketch");
        assert_eq!(slugify("***"), "sketch");
        assert_eq!(slugify("日本語"), "sketch");
    }

    #[test]
    fn sketch_dir_rejects_unsafe_ids() {
        let root = root();
        for id in ["", ".hidden", "..", "a/b", "a\\b", "C:evil", "C:"] {
            assert!(sketch_dir_in(root.path(), id).is_err(), "{id:?}");
        }
        assert_eq!(
            sketch_dir_in(root.path(), "ok").unwrap(),
            root.path().join("ok")
        );
    }

    #[test]
    fn create_writes_files_into_a_slugged_folder() {
        let root = root();
        let id = create_sketch_in(
            root.path(),
            "My Sketch",
            files(&[("sketch.js", "draw()"), ("tendril.json", "{}")]),
        )
        .unwrap();
        assert_eq!(id, "my-sketch");
        assert_eq!(
            fs::read_to_string(root.path().join("my-sketch/sketch.js")).unwrap(),
            "draw()"
        );
        assert!(root.path().join("my-sketch/tendril.json").is_file());
    }

    #[test]
    fn create_picks_a_unique_id_when_the_name_is_taken() {
        let root = root();
        let make = || create_sketch_in(root.path(), "Dup", files(&[("sketch.js", "")])).unwrap();
        assert_eq!(make(), "dup");
        assert_eq!(make(), "dup-2");
        assert_eq!(make(), "dup-3");
    }

    #[test]
    fn write_overwrites_existing_files_and_keeps_others() {
        let root = root();
        write_sketch_files_in(
            root.path(),
            "s",
            files(&[("sketch.js", "a"), ("style.css", "b")]),
        )
        .unwrap();
        write_sketch_files_in(root.path(), "s", files(&[("sketch.js", "c")])).unwrap();
        let read = read_sketch_in(root.path(), "s".into()).unwrap();
        assert_eq!(read.files["sketch.js"], "c");
        assert_eq!(read.files["style.css"], "b");
    }

    #[test]
    fn write_rejects_file_names_that_escape_the_folder() {
        let root = root();
        for name in ["../evil.js", "a/b.js", "a\\b.js", ".hidden"] {
            let err = write_sketch_files_in(root.path(), "s", files(&[(name, "x")])).unwrap_err();
            assert!(err.contains("Invalid file name"), "{name:?}");
        }
        assert!(!root.path().join("evil.js").exists());
    }

    #[test]
    fn write_checks_every_name_before_writing_anything() {
        let root = root();
        let err = write_sketch_files_in(
            root.path(),
            "s",
            files(&[("sketch.js", "x"), ("../evil.js", "x")]),
        )
        .unwrap_err();
        assert!(err.contains("Invalid file name"));
        assert!(!root.path().join("s").exists());
    }

    #[test]
    fn remove_deletes_a_file_from_the_sketch() {
        let root = root();
        write_sketch_files_in(root.path(), "s", files(&[("data.json", "[]")])).unwrap();
        remove_sketch_file_in(root.path(), "s", "data.json").unwrap();
        assert!(!root.path().join("s/data.json").exists());
        remove_sketch_file_in(root.path(), "s", "data.json").unwrap();
    }

    #[test]
    fn remove_rejects_file_names_that_escape_the_folder() {
        let root = root();
        write_sketch_files_in(root.path(), "t", files(&[("sketch.js", "keep")])).unwrap();
        for name in ["../t/sketch.js", "..\\t\\sketch.js", ".hidden", "C:evil"] {
            let err = remove_sketch_file_in(root.path(), "s", name).unwrap_err();
            assert!(err.contains("Invalid file name"), "{name:?}");
        }
        assert!(root.path().join("t/sketch.js").is_file());
    }

    #[test]
    fn read_returns_known_text_files_only() {
        let root = root();
        write_sketch_files_in(
            root.path(),
            "s",
            files(&[
                ("sketch.js", "js"),
                ("blocks.json", "[]"),
                ("notes.txt", "ignored"),
            ]),
        )
        .unwrap();
        let read = read_sketch_in(root.path(), "s".into()).unwrap();
        assert_eq!(read.id, "s");
        assert_eq!(read.path, root.path().join("s").to_string_lossy());
        let mut names: Vec<_> = read.files.keys().cloned().collect();
        names.sort();
        assert_eq!(names, ["blocks.json", "sketch.js"]);
    }

    #[test]
    fn read_fails_without_sketch_js_or_folder() {
        let root = root();
        write_sketch_files_in(root.path(), "s", files(&[("style.css", "")])).unwrap();
        let err = read_sketch_in(root.path(), "s".into()).err().unwrap();
        assert!(err.contains("no sketch.js"));
        assert!(read_sketch_in(root.path(), "missing".into()).is_err());
        assert!(read_sketch_in(root.path(), "../s".into()).is_err());
    }

    #[test]
    fn list_skips_folders_without_sketch_js_and_loose_files() {
        let root = root();
        write_sketch_files_in(root.path(), "real", files(&[("sketch.js", "")])).unwrap();
        write_sketch_files_in(root.path(), "empty", files(&[("style.css", "")])).unwrap();
        fs::write(root.path().join("stray.txt"), "").unwrap();
        let list = list_sketches_in(root.path()).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, "real");
    }

    #[test]
    fn list_uses_tendril_json_as_meta_with_a_title_fallback() {
        let root = root();
        write_sketch_files_in(
            root.path(),
            "with-meta",
            files(&[("sketch.js", ""), ("tendril.json", r#"{"title":"Pretty"}"#)]),
        )
        .unwrap();
        write_sketch_files_in(
            root.path(),
            "bad-meta",
            files(&[("sketch.js", ""), ("tendril.json", "not json")]),
        )
        .unwrap();
        write_sketch_files_in(root.path(), "no-meta", files(&[("sketch.js", "")])).unwrap();
        let list = list_sketches_in(root.path()).unwrap();
        let meta = |id: &str| list.iter().find(|s| s.id == id).unwrap().meta.clone();
        assert_eq!(meta("with-meta")["title"], "Pretty");
        assert_eq!(meta("bad-meta")["title"], "bad-meta");
        assert_eq!(meta("no-meta")["title"], "no-meta");
    }

    #[test]
    fn thumb_is_a_data_url_when_there_is_one() {
        let root = root();
        write_sketch_files_in(root.path(), "s", files(&[("sketch.js", "")])).unwrap();
        let dir = root.path().join("s");
        assert!(thumb_data_url(&dir).is_none());
        fs::write(dir.join("thumb.png"), [1u8, 2, 3]).unwrap();
        assert_eq!(
            thumb_data_url(&dir).as_deref(),
            Some("data:image/png;base64,AQID")
        );
    }

    #[test]
    fn list_sorts_most_recently_modified_first() {
        let root = root();
        write_sketch_files_in(root.path(), "old", files(&[("sketch.js", "")])).unwrap();
        write_sketch_files_in(root.path(), "new", files(&[("sketch.js", "")])).unwrap();
        let day = std::time::Duration::from_secs(86_400);
        let old = fs::File::options()
            .write(true)
            .open(root.path().join("old/sketch.js"))
            .unwrap();
        old.set_modified(std::time::SystemTime::now() - day)
            .unwrap();
        let ids: Vec<_> = list_sketches_in(root.path())
            .unwrap()
            .into_iter()
            .map(|s| s.id)
            .collect();
        assert_eq!(ids, ["new", "old"]);
    }

    #[test]
    fn delete_moves_the_whole_folder_to_the_trash() {
        let root = root();
        let trashed = root.path().join(".trash");
        let trash = |dir: &Path| fs::rename(dir, &trashed).map_err(|e| e.to_string());
        write_sketch_files_in(root.path(), "s", files(&[("sketch.js", "draw()")])).unwrap();
        delete_sketch_in(root.path(), "s", trash).unwrap();
        assert!(!root.path().join("s").exists());
        assert_eq!(
            fs::read_to_string(trashed.join("sketch.js")).unwrap(),
            "draw()"
        );
    }

    #[test]
    fn delete_refuses_missing_sketches_and_unsafe_ids() {
        let root = root();
        let trash = |dir: &Path| -> Result<(), String> { panic!("trashed {dir:?}") };
        for id in ["missing", "../s", ""] {
            assert!(delete_sketch_in(root.path(), id, trash).is_err(), "{id:?}");
        }
    }

    #[test]
    #[ignore = "puts a folder in this computer’s real Trash"]
    fn move_to_trash_takes_the_folder_away() {
        let root = root();
        write_sketch_files_in(
            root.path(),
            "tendril-trash-test",
            files(&[("sketch.js", "")]),
        )
        .unwrap();
        let dir = root.path().join("tendril-trash-test");
        move_to_trash(&dir).unwrap();
        assert!(!dir.exists());
    }

    #[test]
    fn decode_b64_accepts_data_urls_and_plain_base64() {
        assert_eq!(decode_b64("AQID").unwrap(), [1, 2, 3]);
        assert_eq!(decode_b64("data:image/png;base64,AQID").unwrap(), [1, 2, 3]);
        assert!(decode_b64("!!!").is_err());
    }
}
