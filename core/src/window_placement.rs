//! Native window placement is presentation data, independent of music/account domain rules.
use serde_json::{Value, json};
#[derive(Clone, Copy, Debug, PartialEq)]
/// A normal content size with its desktop position and maximized state.
pub struct Placement {
    /// Physical desktop x coordinate.
    pub x: i32,
    /// Physical desktop y coordinate.
    pub y: i32,
    /// Logical content width.
    pub width: u32,
    /// Logical content height.
    pub height: u32,
    /// Whether the window was maximized.
    pub maximized: bool,
}
impl Placement {
    /// Admit only the bounded, versioned placement document.
    pub fn parse(raw: &Value) -> Result<Self, String> {
        let bad = || "Position de fenêtre invalide.".to_string();
        if raw["version"] != 1 || raw.as_object().is_none_or(|v| v.len() != 6) {
            return Err(bad());
        }
        let coord = |key: &str| {
            raw[key]
                .as_i64()
                .filter(|n| (-100000..=100000).contains(n))
                .and_then(|n| i32::try_from(n).ok())
                .ok_or_else(bad)
        };
        let size = |key: &str, min: u64| {
            raw[key]
                .as_u64()
                .filter(|n| (min..=16384).contains(n))
                .and_then(|n| u32::try_from(n).ok())
                .ok_or_else(bad)
        };
        Ok(Self {
            x: coord("x")?,
            y: coord("y")?,
            width: size("width", 760)?,
            height: size("height", 550)?,
            maximized: raw["maximized"].as_bool().ok_or_else(bad)?,
        })
    }
    /// Encode the exact account preference shape.
    pub fn json(self) -> Value {
        json!({"version":1,"x":self.x,"y":self.y,"width":self.width,"height":self.height,"maximized":self.maximized})
    }
    /// Logical content sizes and physical desktop positions avoid DPI growth on repeated restores.
    pub fn fit(self, area: (i32, i32, u32, u32), scale: f64) -> Self {
        let scale = if scale.is_finite() && scale > 0.0 {
            scale
        } else {
            1.0
        };
        let width = self
            .width
            .min(((f64::from(area.2) / scale) - 16.0).max(760.0) as u32);
        let height = self
            .height
            .min(((f64::from(area.3) / scale) - 48.0).max(550.0) as u32);
        let right = area
            .0
            .saturating_add(area.2 as i32)
            .saturating_sub(((f64::from(width) + 16.0) * scale) as i32)
            .max(area.0);
        let bottom = area
            .1
            .saturating_add(area.3 as i32)
            .saturating_sub(((f64::from(height) + 48.0) * scale) as i32)
            .max(area.1);
        Self {
            x: self.x.clamp(area.0, right),
            y: self.y.clamp(area.1, bottom),
            width,
            height,
            ..self
        }
    }
}
#[cfg(test)]
#[path = "window_placement_tests.rs"]
mod tests;
