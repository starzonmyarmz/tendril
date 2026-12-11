use tauri::menu::{Menu, MenuEvent, MenuItem, HELP_SUBMENU_ID};
use tauri::{AppHandle, Emitter, Manager, Runtime, WebviewUrl, WebviewWindowBuilder};

const ABOUT_ID: &str = "tendril-about";
const ABOUT_LABEL: &str = "about";
const WELCOME_ID: &str = "tendril-welcome";
const UPDATES_ID: &str = "tendril-updates";
const SETTINGS_ID: &str = "tendril-settings";

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let menu = Menu::default(app)?;
    let about = MenuItem::with_id(app, ABOUT_ID, "About Tendril", true, None::<&str>)?;
    let updates = MenuItem::with_id(app, UPDATES_ID, "Check for Updates…", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, SETTINGS_ID, "Settings…", true, Some("CmdOrCtrl+,"))?;
    let welcome = MenuItem::with_id(app, WELCOME_ID, "Welcome to Tendril", true, None::<&str>)?;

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
    }
    Ok(menu)
}

pub fn on_event<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    if event.id() == ABOUT_ID {
        let _ = show_about(app);
    } else if event.id() == WELCOME_ID {
        tell_main(app, "show-welcome");
    } else if event.id() == UPDATES_ID {
        tell_main(app, "check-for-updates");
    } else if event.id() == SETTINGS_ID {
        tell_main(app, "show-settings");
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
        .inner_size(560.0, 640.0)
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
