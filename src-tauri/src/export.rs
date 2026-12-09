use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};

use tauri::ipc::{InvokeBody, Request};
use tauri::State;
use tauri_plugin_opener::OpenerExt;

struct Session {
    child: Child,
    stdin: Option<ChildStdin>,
    stderr: Arc<Mutex<String>>,
    reader: Option<std::thread::JoinHandle<()>>,
    path: PathBuf,
}

#[derive(Default)]
pub struct VideoSessions {
    next: AtomicU32,
    sessions: Mutex<HashMap<u32, Arc<Mutex<Session>>>>,
}

fn exe_name() -> &'static str {
    if cfg!(windows) {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    }
}

pub(crate) fn candidate_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).collect())
        .unwrap_or_default();
    if cfg!(windows) {
        dirs.push(PathBuf::from(r"C:\ffmpeg\bin"));
        for var in ["ProgramFiles", "ProgramFiles(x86)"] {
            if let Some(p) = std::env::var_os(var) {
                dirs.push(PathBuf::from(p).join("ffmpeg").join("bin"));
            }
        }
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            let local = PathBuf::from(local);
            dirs.push(local.join("Microsoft").join("WinGet").join("Links"));
            let packages = local.join("Microsoft").join("WinGet").join("Packages");
            for pkg in std::fs::read_dir(&packages).into_iter().flatten().flatten() {
                if !pkg
                    .file_name()
                    .to_string_lossy()
                    .to_lowercase()
                    .contains("ffmpeg")
                {
                    continue;
                }
                for inner in std::fs::read_dir(pkg.path())
                    .into_iter()
                    .flatten()
                    .flatten()
                {
                    dirs.push(inner.path().join("bin"));
                }
            }
        }
        let choco = std::env::var_os("ChocolateyInstall")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(r"C:\ProgramData\chocolatey"));
        dirs.push(choco.join("bin"));
        if let Some(home) = dirs::home_dir() {
            dirs.push(home.join("scoop").join("shims"));
        }
    } else {
        for d in [
            "/opt/homebrew/bin",
            "/usr/local/bin",
            "/opt/local/bin",
            "/usr/bin",
            "/snap/bin",
        ] {
            dirs.push(PathBuf::from(d));
        }
        if let Some(home) = dirs::home_dir() {
            dirs.push(home.join(".local").join("bin"));
            dirs.push(home.join("bin"));
        }
    }
    dirs
}

fn locate_ffmpeg() -> Option<PathBuf> {
    candidate_dirs()
        .into_iter()
        .map(|d| d.join(exe_name()))
        .find(|p| p.is_file())
}

pub(crate) fn hide_console(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    #[cfg(not(windows))]
    let _ = cmd;
}

#[tauri::command]
pub fn find_ffmpeg() -> Option<String> {
    locate_ffmpeg().map(|p| p.to_string_lossy().into_owned())
}

fn output_args(format: &str) -> Result<Vec<&'static str>, String> {
    let even = "scale=trunc(iw/2)*2:trunc(ih/2)*2";
    Ok(match format {
        "mp4" => vec![
            "-vf", even, "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
        ],
        "webm" => vec![
            "-vf", even, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "30", "-row-mt", "1", "-pix_fmt", "yuv420p",
        ],
        "gif" => vec![
            "-vf",
            "split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle",
            "-loop",
            "0",
        ],
        other => return Err(format!("Unknown video format: {other}")),
    })
}

#[tauri::command]
pub fn video_start(
    state: State<'_, VideoSessions>,
    path: String,
    fps: u32,
    format: String,
) -> Result<u32, String> {
    let ffmpeg = locate_ffmpeg().ok_or("Couldn't find ffmpeg.")?;
    let mut cmd = Command::new(ffmpeg);
    cmd.args(["-y", "-hide_banner", "-loglevel", "error", "-nostats"])
        .args(["-f", "image2pipe", "-c:v", "png", "-framerate"])
        .arg(fps.max(1).to_string())
        .args(["-i", "-"])
        .args(output_args(&format)?)
        .arg(&path)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    hide_console(&mut cmd);
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Couldn't start ffmpeg: {e}"))?;
    let stdin = child.stdin.take();
    let stderr = Arc::new(Mutex::new(String::new()));
    let reader = child.stderr.take().map(|mut err| {
        let buf = stderr.clone();
        std::thread::spawn(move || {
            let mut s = String::new();
            let _ = err.read_to_string(&mut s);
            if let Ok(mut b) = buf.lock() {
                b.push_str(&s);
            }
        })
    });
    let id = state.next.fetch_add(1, Ordering::Relaxed) + 1;
    let session = Session {
        child,
        stdin,
        stderr,
        reader,
        path: PathBuf::from(path),
    };
    state
        .sessions
        .lock()
        .map_err(|e| e.to_string())?
        .insert(id, Arc::new(Mutex::new(session)));
    Ok(id)
}

fn get_session(state: &VideoSessions, id: u32) -> Result<Arc<Mutex<Session>>, String> {
    state
        .sessions
        .lock()
        .map_err(|e| e.to_string())?
        .get(&id)
        .cloned()
        .ok_or_else(|| "That export has already finished.".into())
}

fn take_session(state: &VideoSessions, id: u32) -> Result<Arc<Mutex<Session>>, String> {
    state
        .sessions
        .lock()
        .map_err(|e| e.to_string())?
        .remove(&id)
        .ok_or_else(|| "That export has already finished.".into())
}

fn ffmpeg_error(session: &Session, fallback: &str) -> String {
    let msg = session
        .stderr
        .lock()
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    if msg.is_empty() {
        fallback.to_string()
    } else {
        format!("ffmpeg: {msg}")
    }
}

/// Raw PNG bytes in the body; session id in the `x-session` header.
#[tauri::command]
pub async fn video_frame(
    state: State<'_, VideoSessions>,
    request: Request<'_>,
) -> Result<(), String> {
    let id: u32 = request
        .headers()
        .get("x-session")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse().ok())
        .ok_or("Missing export session.")?;
    let bytes = match request.body() {
        InvokeBody::Raw(b) => b.as_slice(),
        InvokeBody::Json(_) => return Err("Expected raw frame bytes.".into()),
    };
    let session = get_session(&state, id)?;
    let mut s = session.lock().map_err(|e| e.to_string())?;
    let result = match s.stdin.as_mut() {
        Some(stdin) => stdin.write_all(bytes).map_err(|e| e.to_string()),
        None => Err("That export is closed.".into()),
    };
    result.map_err(|e| ffmpeg_error(&s, &format!("Couldn't send a frame to ffmpeg: {e}")))
}

#[tauri::command]
pub async fn video_finish(state: State<'_, VideoSessions>, session: u32) -> Result<String, String> {
    let arc = take_session(&state, session)?;
    let mut s = arc.lock().map_err(|e| e.to_string())?;
    drop(s.stdin.take());
    let status = s.child.wait().map_err(|e| e.to_string())?;
    if let Some(reader) = s.reader.take() {
        let _ = reader.join();
    }
    if !status.success() {
        let _ = std::fs::remove_file(&s.path);
        return Err(ffmpeg_error(&s, "ffmpeg stopped with an error."));
    }
    Ok(s.path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn video_cancel(state: State<'_, VideoSessions>, session: u32) -> Result<(), String> {
    let Ok(arc) = take_session(&state, session) else {
        return Ok(());
    };
    let mut s = arc.lock().map_err(|e| e.to_string())?;
    drop(s.stdin.take());
    let _ = s.child.kill();
    let _ = s.child.wait();
    let _ = std::fs::remove_file(&s.path);
    Ok(())
}

fn escape_attr(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(c),
        }
    }
    out
}

/// Writes a page that POSTs `data` to CodePen's prefill endpoint and opens it in the default browser.
#[tauri::command]
pub fn open_codepen(app: tauri::AppHandle, data: String) -> Result<(), String> {
    let html = format!(
        r#"<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Opening CodePen…</title></head>
<body style="font-family:system-ui,sans-serif;padding:2rem;color:#57544e">
<form id="f" action="https://codepen.io/pen/define" method="POST">
<input type="hidden" name="data" value="{}">
<p>Opening CodePen… <button type="submit">Continue</button></p>
</form>
<script>document.getElementById("f").submit();</script>
</body>
</html>
"#,
        escape_attr(&data)
    );
    let path = std::env::temp_dir().join(format!("tendril-codepen-{}.html", std::process::id()));
    std::fs::write(&path, html).map_err(|e| e.to_string())?;
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    const EVEN_SCALE: &str = "scale=trunc(iw/2)*2:trunc(ih/2)*2";

    fn value_after<'a>(args: &[&'a str], flag: &str) -> Option<&'a str> {
        let i = args.iter().position(|a| *a == flag)?;
        args.get(i + 1).copied()
    }

    #[test]
    fn mp4_encodes_h264_with_even_dimensions() {
        let args = output_args("mp4").unwrap();
        assert_eq!(value_after(&args, "-vf"), Some(EVEN_SCALE));
        assert_eq!(value_after(&args, "-c:v"), Some("libx264"));
        assert_eq!(value_after(&args, "-pix_fmt"), Some("yuv420p"));
        assert_eq!(value_after(&args, "-movflags"), Some("+faststart"));
    }

    #[test]
    fn webm_encodes_vp9_with_even_dimensions() {
        let args = output_args("webm").unwrap();
        assert_eq!(value_after(&args, "-vf"), Some(EVEN_SCALE));
        assert_eq!(value_after(&args, "-c:v"), Some("libvpx-vp9"));
        assert_eq!(value_after(&args, "-b:v"), Some("0"));
        assert_eq!(value_after(&args, "-pix_fmt"), Some("yuv420p"));
    }

    #[test]
    fn gif_builds_a_palette_and_loops_forever() {
        let args = output_args("gif").unwrap();
        let filter = value_after(&args, "-vf").unwrap();
        assert!(filter.contains("palettegen") && filter.contains("paletteuse"));
        assert_eq!(value_after(&args, "-loop"), Some("0"));
        assert!(!args.contains(&"-c:v"));
    }

    #[test]
    fn every_flag_in_output_args_has_a_value() {
        for format in ["mp4", "webm", "gif"] {
            assert_eq!(output_args(format).unwrap().len() % 2, 0, "{format}");
        }
    }

    #[test]
    fn unknown_formats_are_rejected() {
        for format in ["", "mov", "MP4"] {
            let err = output_args(format).unwrap_err();
            assert_eq!(err, format!("Unknown video format: {format}"));
        }
    }

    #[test]
    fn escape_attr_escapes_html_special_characters() {
        assert_eq!(
            escape_attr(r#"<a href="x" onclick='y'>&"#),
            "&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;"
        );
        assert_eq!(escape_attr("plain… text"), "plain… text");
    }

    #[test]
    fn candidate_dirs_include_path_entries_first() {
        let dirs = candidate_dirs();
        let path_dirs: Vec<_> = std::env::var_os("PATH")
            .map(|p| std::env::split_paths(&p).collect())
            .unwrap_or_default();
        assert_eq!(&dirs[..path_dirs.len()], &path_dirs[..]);
    }
}
