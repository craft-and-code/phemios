//! Only the main window can capture/restore bounded geometry; no generic window API is exposed.
use phemios_core::window_placement::Placement;
use serde_json::Value;
#[tauri::command]
pub(crate) fn window_placement_read(
    version: u32,
    window: tauri::Window,
) -> Result<Option<Value>, String> {
    crate::aede::bridge(version)?;
    if window.label() != "main" {
        return Err("Fenêtre indisponible.".into());
    }
    if window.is_minimized().map_err(|_| "Fenêtre indisponible.")?
        || window
            .is_fullscreen()
            .map_err(|_| "Fenêtre indisponible.")?
    {
        return Ok(None);
    }
    let position = window
        .outer_position()
        .map_err(|_| "Position de fenêtre indisponible.")?;
    let size = window
        .inner_size()
        .map_err(|_| "Taille de fenêtre indisponible.")?;
    let scale = window
        .scale_factor()
        .map_err(|_| "Échelle de fenêtre indisponible.")?;
    let logical = size.to_logical::<u32>(scale);
    let value = Placement {
        x: position.x,
        y: position.y,
        width: logical.width,
        height: logical.height,
        maximized: window.is_maximized().map_err(|_| "Fenêtre indisponible.")?,
    }
    .json();
    Placement::parse(&value)?;
    Ok(Some(value))
}
#[tauri::command]
pub(crate) fn window_placement_apply(
    version: u32,
    placement: Value,
    window: tauri::Window,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    if window.label() != "main" {
        return Err("Fenêtre indisponible.".into());
    }
    let placement = Placement::parse(&placement)?;
    // A profile can be readmitted after an engine reconnect while macOS stays in fullscreen.
    // Never apply a normal frame to that fullscreen window, even if the client read was earlier.
    if window
        .is_fullscreen()
        .map_err(|_| "Fenêtre indisponible.")?
    {
        return Ok(());
    }
    let monitors = window
        .available_monitors()
        .map_err(|_| "Écrans indisponibles.")?;
    let monitor = monitors
        .iter()
        .find(|m| {
            let r = m.work_area();
            i64::from(placement.x) >= i64::from(r.position.x)
                && i64::from(placement.x) < i64::from(r.position.x) + i64::from(r.size.width)
                && i64::from(placement.y) >= i64::from(r.position.y)
                && i64::from(placement.y) < i64::from(r.position.y) + i64::from(r.size.height)
        })
        .cloned()
        .or(window
            .primary_monitor()
            .map_err(|_| "Écran indisponible.")?)
        .ok_or("Écran indisponible.")?;
    let area = monitor.work_area();
    let fitted = placement.fit(
        (
            area.position.x,
            area.position.y,
            area.size.width,
            area.size.height,
        ),
        monitor.scale_factor(),
    );
    window.unmaximize().map_err(|_| "Fenêtre indisponible.")?;
    window
        .set_size(tauri::LogicalSize::new(fitted.width, fitted.height))
        .map_err(|_| "Taille de fenêtre indisponible.")?;
    window
        .set_position(tauri::PhysicalPosition::new(fitted.x, fitted.y))
        .map_err(|_| "Position de fenêtre indisponible.")?;
    if fitted.maximized {
        window.maximize().map_err(|_| "Fenêtre indisponible.")?;
    }
    Ok(())
}
