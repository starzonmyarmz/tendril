use tauri::menu::{Menu, MenuEvent, MenuItem};
use tauri::{AppHandle, Manager, Runtime, WebviewUrl, WebviewWindowBuilder};

const ABOUT_ID: &str = "tendril-about";
const ABOUT_LABEL: &str = "about";

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let menu = Menu::default(app)?;
    let item = MenuItem::with_id(app, ABOUT_ID, "About Tendril", true, None::<&str>)?;

    #[cfg(target_os = "macos")]
    let submenu = menu.items()?.into_iter().next();
    #[cfg(not(target_os = "macos"))]
    let submenu = menu.get(tauri::menu::HELP_SUBMENU_ID);

    if let Some(submenu) = submenu.and_then(|i| i.as_submenu().cloned()) {
        if !submenu.items()?.is_empty() {
            submenu.remove_at(0)?;
        }
        submenu.insert(&item, 0)?;
    }
    Ok(menu)
}

pub fn on_event<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    if event.id() == ABOUT_ID {
        let _ = show_about(app);
    }
}

fn show_about<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window(ABOUT_LABEL) {
        return window.set_focus();
    }
    let builder = WebviewWindowBuilder::new(app, ABOUT_LABEL, WebviewUrl::App("about.html".into()))
        .title("About Tendril")
        .inner_size(560.0, 760.0)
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
