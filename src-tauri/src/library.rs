use base64::Engine;
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

const TEXT_FILES: &[&str] = &[
    "index.html",
    "sketch.js",
    "style.css",
    "tendril.json",
    "blocks.json",
    "data.json",
];

#[derive(Serialize)]
pub struct SketchSummary {
    pub id: String,
    pub path: String,
    pub meta: serde_json::Value,
    pub modified: u64,
    pub thumb: Option<String>,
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
        .ok_or("Couldn't find your Documents folder")?;
    let dir = base.join("Tendril").join("Sketches");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

pub fn sketch_dir(id: &str) -> Result<PathBuf, String> {
    sketch_dir_in(&library_root()?, id)
}

fn sketch_dir_in(root: &Path, id: &str) -> Result<PathBuf, String> {
    if id.is_empty() || id.contains('/') || id.contains('\\') || id.starts_with('.') {
        return Err(format!("Invalid sketch id: {id}"));
    }
    Ok(root.join(id))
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

#[tauri::command]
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
        let meta = fs::read_to_string(path.join("tendril.json"))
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
            thumb: thumb_data_url(&path),
        });
    }
    out.sort_by_key(|s| std::cmp::Reverse(s.modified));
    Ok(out)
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
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    for (name, contents) in files {
        if name.contains('/') || name.contains('\\') || name.starts_with('.') {
            return Err(format!("Invalid file name: {name}"));
        }
        fs::write(dir.join(&name), contents).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn remove_sketch_file(id: String, name: String) -> Result<(), String> {
    let path = sketch_dir(&id)?.join(&name);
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
    delete_sketch_in(&library_root()?, &id)
}

fn delete_sketch_in(root: &Path, id: &str) -> Result<(), String> {
    let dir = sketch_dir_in(root, id)?;
    fs::remove_dir_all(dir).map_err(|e| e.to_string())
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

#[tauri::command]
pub fn write_binary_file(path: String, base64_data: String) -> Result<(), String> {
    let bytes = decode_b64(&base64_data)?;
    if let Some(parent) = Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(path, bytes).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn write_text_file(path: String, contents: String) -> Result<(), String> {
    if let Some(parent) = Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(path, contents).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(path).map_err(|e| e.to_string())
}
