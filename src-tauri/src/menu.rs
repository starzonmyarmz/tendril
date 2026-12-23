use tauri::menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu, HELP_SUBMENU_ID};
use tauri::{AppHandle, Emitter, Manager, Runtime, WebviewUrl, WebviewWindowBuilder};

const ABOUT_ID: &str = "tendril-about";
const ABOUT_LABEL: &str = "about";
const REFERENCE_ID: &str = "tendril-reference";
const REFERENCE_LABEL: &str = "reference";
const WELCOME_ID: &str = "tendril-welcome";
const UPDATES_ID: &str = "tendril-updates";
const SETTINGS_ID: &str = "tendril-settings";
const RELOAD_ID: &str = "tendril-reload";

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let menu = Menu::default(app)?;
    let about = MenuItem::with_id(app, ABOUT_ID, "About Tendril", true, None::<&str>)?;
    let updates = MenuItem::with_id(app, UPDATES_ID, "Check for Updates…", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, SETTINGS_ID, "Settings…", true, Some("CmdOrCtrl+,"))?;
    let welcome = MenuItem::with_id(app, WELCOME_ID, "Welcome to Tendril", true, None::<&str>)?;
    let reference = MenuItem::with_id(
        app,
        REFERENCE_ID,
        "tendril.js Reference",
        true,
        None::<&str>,
    )?;

    let reload = MenuItem::with_id(app, RELOAD_ID, "Reload Sketch", true, Some("CmdOrCtrl+R"))?;
    let items = menu.items()?;
    let view = items
        .iter()
        .filter_map(|i| i.as_submenu())
        .find(|m| m.text().is_ok_and(|t| t == "View"));
    if let Some(view) = view {
        view.insert(&reload, 0)?;
        view.insert(&PredefinedMenuItem::separator(app)?, 1)?;
    } else {
        // Only the Mac's default menu has a View menu. It goes before Window and Help.
        let view = Submenu::with_items(app, "View", true, &[&reload])?;
        menu.insert(&view, items.len().saturating_sub(2))?;
    }

    #[cfg(target_os = "macos")]
    let app_menu = menu.items()?.into_iter().next();
    #[cfg(not(target_os = "macos"))]
    let app_menu = menu.get(HELP_SUBMENU_ID);

    if let Some(submenu) = app_menu.and_then(|i| i.as_submenu().cloned()) {
        if !submenu.items()?.is_empty() {
            submenu.remove_at(0)?;
        }
        submenu.insert(&about, 0)?;
        submenu.insert(&updates, 1)?;
        submenu.insert(&settings, 2)?;
    }
    if let Some(help) = menu
        .get(HELP_SUBMENU_ID)
        .and_then(|i| i.as_submenu().cloned())
    {
        help.insert(&welcome, 0)?;
        help.insert(&reference, 1)?;
    }
    Ok(menu)
}

pub fn on_event<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    if event.id() == ABOUT_ID {
        let _ = show_about(app);
    } else if event.id() == REFERENCE_ID {
        let _ = show_reference(app, None);
    } else if event.id() == WELCOME_ID {
        tell_main(app, "show-welcome");
    } else if event.id() == UPDATES_ID {
        tell_main(app, "check-for-updates");
    } else if event.id() == SETTINGS_ID {
        tell_main(app, "show-settings");
    } else if event.id() == RELOAD_ID {
        tell_main(app, "reload-sketch");
    }
}

fn tell_main<R: Runtime>(app: &AppHandle<R>, event: &str) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.set_focus();
    }
    let _ = app.emit_to("main", event, ());
}

fn show_about<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window(ABOUT_LABEL) {
        return window.set_focus();
    }
    let builder = WebviewWindowBuilder::new(app, ABOUT_LABEL, WebviewUrl::App("about.html".into()))
        .title("About Tendril")
        .inner_size(560.0, 613.0)
        .resizable(false)
        .minimizable(false)
        .maximizable(false)
        .center();
    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);
    builder.build()?;
    Ok(())
}

// Async because a synchronous command that makes a window deadlocks on Windows.
#[tauri::command]
pub async fn open_reference(app: AppHandle, name: Option<String>) -> Result<(), String> {
    show_reference(&app, name.as_deref()).map_err(|e| e.to_string())
}

fn show_reference<R: Runtime>(app: &AppHandle<R>, name: Option<&str>) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window(REFERENCE_LABEL) {
        if let Some(name) = name {
            app.emit_to(REFERENCE_LABEL, "show-reference", name)?;
        }
        window.unminimize()?;
        return window.set_focus();
    }
    let page = match name {
        Some(name) => format!("reference.html#{name}"),
        None => "reference.html".into(),
    };
    WebviewWindowBuilder::new(app, REFERENCE_LABEL, WebviewUrl::App(page.into()))
        .title("tendril.js Reference")
        .inner_size(640.0, 760.0)
        .min_inner_size(420.0, 400.0)
        .center()
        .build()?;
    Ok(())
}
