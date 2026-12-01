use std::{
    fs,
    os::unix::fs::symlink,
    path::{Path, PathBuf},
    sync::LazyLock,
};

use anyhow::{Context, Result, ensure};
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::storage::{Paths, read_json, stage_file, write_file, write_json};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct StudioConfig {
    pub theme_name: String,
    base_variant: String,
    accent_color: String,
    panel_bg: String,
    panel_opacity: f64,
    panel_text: String,
    panel_floating: bool,
    panel_full_length: bool,
    panel_margin: f64,
    panel_radius: f64,
    panel_border: bool,
    panel_border_color: String,
    panel_border_opacity: f64,
    panel_shadow: bool,
    menu_bg: String,
    menu_opacity: f64,
    menu_radius: f64,
    active_indicator: String,
    notification_radius: f64,
    custom_css: String,
}

impl Default for StudioConfig {
    fn default() -> Self {
        Self {
            theme_name: "Cinnamon-Studio-Custom".into(),
            base_variant: "dark".into(),
            accent_color: "#e82127".into(),
            panel_bg: "#16161d".into(),
            panel_opacity: 0.84,
            panel_text: "#f3f4f8".into(),
            panel_floating: false,
            panel_full_length: false,
            panel_margin: 6.0,
            panel_radius: 12.0,
            panel_border: true,
            panel_border_color: "#ffffff".into(),
            panel_border_opacity: 0.12,
            panel_shadow: true,
            menu_bg: "#181820".into(),
            menu_opacity: 0.94,
            menu_radius: 12.0,
            active_indicator: "pill".into(),
            notification_radius: 12.0,
            custom_css: String::new(),
        }
    }
}

#[derive(Deserialize, Serialize)]
pub struct Template {
    pub id: String,
    pub label: String,
    pub description: String,
    pub config: StudioConfig,
}

pub static TEMPLATES: LazyLock<Vec<Template>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("studio-templates.json"))
        .expect("Die Theme-Vorlagen müssen gültig sein")
});

pub fn sanitize_theme_name(name: &str) -> Result<String> {
    let allowed: String = name
        .trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | ' ' | '-'))
        .collect();
    let name: String = allowed
        .split_ascii_whitespace()
        .collect::<Vec<_>>()
        .join("-")
        .chars()
        .take(48)
        .collect();
    ensure!(
        !name.starts_with('.'),
        "Theme-Name darf nicht mit einem Punkt beginnen."
    );
    Ok(if name.is_empty() {
        StudioConfig::default().theme_name
    } else {
        name
    })
}

impl StudioConfig {
    fn normalized(mut self) -> Self {
        let defaults = Self::default();
        for (color, fallback) in [
            (&mut self.accent_color, defaults.accent_color),
            (&mut self.panel_bg, defaults.panel_bg),
            (&mut self.panel_text, defaults.panel_text),
            (&mut self.panel_border_color, defaults.panel_border_color),
            (&mut self.menu_bg, defaults.menu_bg),
        ] {
            if let Some((r, g, b)) = rgb(color) {
                *color = format!("#{r:02x}{g:02x}{b:02x}");
            } else {
                *color = fallback;
            }
        }
        self
    }

    fn base_dir(&self) -> Option<PathBuf> {
        let names = if self.base_variant == "light" {
            ["Mint-Y-Red", "Mint-Y", "Mint-L-Red"]
        } else {
            ["Mint-Y-Dark-Red", "Mint-Y-Dark", "Mint-L-Dark-Red"]
        };
        names
            .into_iter()
            .map(|name| Path::new("/usr/share/themes").join(name))
            .find(|dir| dir.join("cinnamon/cinnamon.css").is_file())
    }
}

fn rgb(hex: &str) -> Option<(u8, u8, u8)> {
    let digits = hex.strip_prefix('#')?;
    if !matches!(digits.len(), 3 | 6) || !digits.bytes().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    let num = u32::from_str_radix(digits, 16).ok()?;
    if digits.len() == 3 {
        return Some((
            ((num >> 8) * 17) as u8,
            (((num >> 4) & 15) * 17) as u8,
            ((num & 15) * 17) as u8,
        ));
    }
    Some(((num >> 16) as u8, (num >> 8) as u8, num as u8))
}

fn rgba(hex: &str, alpha: f64) -> String {
    let (r, g, b) = rgb(hex).expect("normalisierte CSS-Farbe");
    format!("rgba({r}, {g}, {b}, {:.2})", alpha.clamp(0.0, 1.0))
}

static MINT_ACCENT_HEX: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)#e82127").unwrap());
static MINT_ACCENT_RGBA: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"rgba\(\s*232\s*,\s*33\s*,\s*39\s*,").unwrap());

fn build_css(cfg: &StudioConfig, base: Option<&Path>) -> Result<String> {
    let base_css = match base {
        Some(dir) => {
            let css = fs::read_to_string(dir.join("cinnamon/cinnamon.css"))?;
            let css = MINT_ACCENT_HEX.replace_all(&css, cfg.accent_color.as_str());
            let (r, g, b) = rgb(&cfg.accent_color).expect("normalisierte Akzentfarbe");
            MINT_ACCENT_RGBA
                .replace_all(&css, format!("rgba({r}, {g}, {b},"))
                .into_owned()
        }
        None => String::new(),
    };
    Ok(format!("{base_css}\n{}", studio_overrides(cfg)))
}

pub fn preview_css(config: StudioConfig) -> Result<String> {
    let cfg = config.normalized();
    build_css(&cfg, cfg.base_dir().as_deref())
}

fn studio_overrides(cfg: &StudioConfig) -> String {
    let panel_bg = rgba(&cfg.panel_bg, cfg.panel_opacity);
    let menu_bg = rgba(&cfg.menu_bg, cfg.menu_opacity);
    let submenu_bg = rgba(&cfg.menu_bg, cfg.menu_opacity + 0.03);
    let accent = &cfg.accent_color;
    let panel_text = &cfg.panel_text;
    let accent_soft = rgba(accent, 0.22);
    let accent_hover = rgba(accent, 0.34);
    let accent_glow = rgba(accent, 0.55);
    let border = if cfg.panel_border {
        format!(
            "1px solid {}",
            rgba(&cfg.panel_border_color, cfg.panel_border_opacity)
        )
    } else {
        "none".into()
    };
    let menu_border = format!(
        "1px solid {}",
        rgba(&cfg.panel_border_color, cfg.panel_border_opacity.max(0.08))
    );
    let radius = cfg.panel_radius.clamp(0.0, 28.0);
    let menu_radius = cfg.menu_radius.clamp(0.0, 28.0);
    let notification_radius = if cfg.notification_radius == 0.0 {
        10.0
    } else {
        cfg.notification_radius.clamp(0.0, 28.0)
    };
    let margin = cfg.panel_margin.clamp(0.0, 20.0);
    let panel_shape = if cfg.panel_floating {
        let end_margin = if cfg.panel_full_length { 0.0 } else { margin };
        let panel_radius = if cfg.panel_full_length { 0.0 } else { radius };
        let floating_shadow = if cfg.panel_shadow {
            "0 6px 20px rgba(0, 0, 0, 0.45)"
        } else {
            "none"
        };
        format!(
            r#"
.panel-bottom {{
  margin: 0 {end_margin}px {margin}px {end_margin}px;
  border-radius: {panel_radius}px;
  border: {border};
  box-shadow: {floating_shadow};
}}
.panel-top {{
  margin: {margin}px {end_margin}px 0 {end_margin}px;
  border-radius: {panel_radius}px;
  border: {border};
  box-shadow: {floating_shadow};
}}
.panel-left {{
  margin: {end_margin}px 0 {end_margin}px {margin}px;
  border-radius: {panel_radius}px;
  border: {border};
  box-shadow: {floating_shadow};
}}
.panel-right {{
  margin: {end_margin}px {margin}px {end_margin}px 0;
  border-radius: {panel_radius}px;
  border: {border};
  box-shadow: {floating_shadow};
}}"#
        )
    } else {
        let flat_shadow = if cfg.panel_shadow {
            "0 0 12px rgba(0, 0, 0, 0.38)"
        } else {
            "none"
        };
        format!(
            r#"
.panel-top, .panel-bottom, .panel-left, .panel-right {{
  margin: 0;
  border-radius: 0;
  border-top: {border};
  box-shadow: {flat_shadow};
}}"#
        )
    };

    let indicator_radius = radius.clamp(4.0, 12.0);
    // The app button is allocated the full panel height, so a border on it is
    // clipped at the screen edge. Draw the indicator around the icon instead.
    let icon_base = format!(
        r#"
#appButton.grouped-window-list-item-box {{
  margin: 0 2px;
  border: none;
  background-color: transparent;
}}
.grouped-window-list-item-box #appMenuIcon {{
  icon-size: 28px;
  border-radius: {indicator_radius}px;
  border: 1px solid transparent;
  transition-duration: 140ms;
}}"#
    );
    let indicator = match cfg.active_indicator.as_str() {
        "pill" => {
            let panel_hover_pill = rgba(panel_text, 0.1);
            let pill_border = rgba(accent, 0.65);
            format!(
                r#"{icon_base}
.grouped-window-list-item-box:hover #appMenuIcon,
.grouped-window-list-item-box:focus #appMenuIcon {{
  background-color: {panel_hover_pill};
}}
.grouped-window-list-item-box:active #appMenuIcon,
.grouped-window-list-item-box:checked #appMenuIcon {{
  background-color: {accent_soft};
  border-color: {pill_border};
}}
.grouped-window-list-item-box:active,
.grouped-window-list-item-box:checked {{
  color: {panel_text};
}}"#
            )
        }
        "glow" => {
            let glow_hover = rgba(accent, 0.14);
            format!(
                r#"{icon_base}
.grouped-window-list-item-box:hover #appMenuIcon,
.grouped-window-list-item-box:focus #appMenuIcon {{
  background-color: {glow_hover};
}}
.grouped-window-list-item-box:active #appMenuIcon,
.grouped-window-list-item-box:checked #appMenuIcon {{
  background-color: {accent_soft};
  border-color: {accent};
  box-shadow: 0 0 10px {accent_glow};
}}
.grouped-window-list-item-box:active,
.grouped-window-list-item-box:checked {{
  color: #ffffff;
}}"#
            )
        }
        _ => {
            let panel_hover_underline = rgba(panel_text, 0.08);
            let underline_background = rgba(accent, 0.12);
            format!(
                r#"{icon_base}
.grouped-window-list-item-box #appMenuIcon {{
  border-bottom: 2px solid transparent;
  transition-duration: 120ms;
}}
.grouped-window-list-item-box:hover #appMenuIcon,
.grouped-window-list-item-box:focus #appMenuIcon {{
  background-color: {panel_hover_underline};
}}
.grouped-window-list-item-box:active #appMenuIcon,
.grouped-window-list-item-box:checked #appMenuIcon {{
  border-bottom-color: {accent};
  background-color: {underline_background};
}}
.grouped-window-list-item-box:active,
.grouped-window-list-item-box:checked {{
  color: {panel_text};
}}"#
            )
        }
    };

    let padding = if cfg.panel_floating { "0 6px" } else { "0 2px" };
    let applet_radius = radius.clamp(4.0, 10.0);
    let menu_item_radius = (menu_radius - 2.0).clamp(4.0, 10.0);
    let search_radius = menu_radius.clamp(6.0, 12.0);
    let progress_color = rgba(accent, 0.85);
    let input_background = rgba(&cfg.panel_bg, 0.9);
    let input_border = rgba(&cfg.panel_border_color, 0.16);
    let custom_css = &cfg.custom_css;
    format!(
        r#"
/* === CINNAMON STUDIO OVERRIDES === */
/* studio-accent: {accent} */

.panel-top, .panel-bottom, .panel-left, .panel-right {{
  background-color: {panel_bg};
  color: {panel_text};
  padding: {padding};
}}
{panel_shape}

.panel-status-button,
.applet-label,
.applet-box {{
  color: {panel_text};
}}

.applet-box {{
  border-radius: {applet_radius}px;
  transition-duration: 120ms;
}}
.applet-box:hover,
.applet-box:checked {{
  background-color: {accent_soft};
  color: #ffffff;
}}
{indicator}

.grouped-window-list-item-box .progress {{
  background-color: {progress_color};
}}

.menu,
.popup-menu {{
  background-color: {menu_bg};
  color: {panel_text};
  border: {menu_border};
  border-radius: {menu_radius}px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.52);
}}

.popup-sub-menu {{
  background-color: {submenu_bg};
}}

.popup-menu-item:active,
.menu-application-button-selected,
.menu-category-button-selected,
.menu-favorites-button:hover {{
  background-color: {accent_hover};
  color: #ffffff;
  border-radius: {menu_item_radius}px;
}}

#menu-search-entry,
#appmenu-search-entry,
.run-dialog-entry {{
  border-radius: {search_radius}px;
  background-color: {input_background};
  border: 1px solid {input_border};
}}
#menu-search-entry:focus,
#appmenu-search-entry:focus,
.run-dialog-entry:focus {{
  border: 1px solid {accent};
}}

#notification {{
  background-color: {menu_bg};
  border: {menu_border};
  border-radius: {notification_radius}px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
}}

.osd-window {{
  background-color: {menu_bg};
  border: {menu_border};
  border-radius: {notification_radius}px;
}}
.osd-window .level-bar {{
  background-color: {accent};
  border-radius: 6px;
}}

#Tooltip {{
  background-color: {menu_bg};
  color: {panel_text};
  border: {menu_border};
  border-radius: 8px;
  padding: 5px 10px;
}}

.workspace-switcher-box .workspace-button:outlined,
.workspace-switcher-box .workspace-button:shaded {{
  border-color: {accent};
  background-color: {accent_soft};
}}

/* === USER CUSTOM CSS === */
{custom_css}
"#
    )
}

pub fn save(paths: &Paths, config: StudioConfig) -> Result<Value> {
    let mut cfg = config.normalized();
    cfg.theme_name = sanitize_theme_name(&cfg.theme_name)?;
    let base = cfg.base_dir();
    let css = build_css(&cfg, base.as_deref())?;
    let theme_dir = paths.themes().join(&cfg.theme_name);
    let mut metadata = json!(&cfg);
    metadata["updatedAt"] = json!(glib::DateTime::now_utc()?.format_iso8601()?.as_str());

    match fs::symlink_metadata(&theme_dir) {
        Ok(_) => {
            let dir = studio_dir(&theme_dir)?;
            let css_path = dir.join("cinnamon.css");
            let info_path = dir.join("studio.json");
            let previous_css = match fs::read(&css_path) {
                Ok(content) => Some(content),
                Err(err) if err.kind() == std::io::ErrorKind::NotFound => None,
                Err(err) => return Err(err.into()),
            };
            let css_stage = stage_file(&css_path, css.as_bytes())?;
            let info_stage = stage_file(&info_path, &serde_json::to_vec_pretty(&metadata)?)?;
            link_assets(&dir, base.as_deref())?;
            css_stage.persist(&css_path)?;
            if let Err(err) = info_stage.persist(&info_path) {
                if let Some(content) = previous_css {
                    write_file(&css_path, &content)
                        .context("Vorheriges Cinnamon-CSS wiederherstellen")?;
                } else {
                    fs::remove_file(&css_path)?;
                }
                return Err(err.into());
            }
        }
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            fs::create_dir_all(paths.themes())?;
            let staging = tempfile::tempdir_in(paths.themes())?;
            let dir = staging.path().join("cinnamon");
            link_assets(&dir, base.as_deref())?;
            write_file(&dir.join("cinnamon.css"), css.as_bytes())?;
            write_json(&dir.join("studio.json"), &metadata)?;
            fs::rename(staging.path(), &theme_dir)?;
        }
        Err(err) => return Err(err.into()),
    }

    Ok(json!({
        "themeName": cfg.theme_name,
        "cssPath": theme_dir.join("cinnamon/cinnamon.css"),
        "config": cfg,
    }))
}

fn studio_dir(theme_dir: &Path) -> Result<PathBuf> {
    let cinnamon = theme_dir.join("cinnamon");
    ensure!(
        fs::symlink_metadata(theme_dir).is_ok_and(|info| info.is_dir())
            && fs::symlink_metadata(&cinnamon).is_ok_and(|info| info.is_dir())
            && fs::symlink_metadata(cinnamon.join("studio.json")).is_ok_and(|info| info.is_file()),
        "Dieser Ordner gehört keinem von Cinnamon Studio erstellten Theme."
    );
    Ok(cinnamon)
}

fn link_assets(cinnamon: &Path, base: Option<&Path>) -> Result<()> {
    fs::create_dir_all(cinnamon)?;
    if let Some(base) = base {
        let base = base.join("cinnamon");
        for name in ["common-assets", "dark-assets", "light-assets"] {
            let target = base.join(name);
            let link = cinnamon.join(name);
            if !target.is_dir() {
                continue;
            }
            if let Ok(info) = fs::symlink_metadata(&link)
                && (!info.is_symlink() || fs::read_link(&link).is_ok_and(|path| path == target))
            {
                continue;
            }
            let staging = tempfile::tempdir_in(cinnamon)?;
            let staged_link = staging.path().join(name);
            symlink(&target, &staged_link)?;
            fs::rename(staged_link, link)?;
        }
    }
    Ok(())
}

pub fn list(paths: &Paths) -> Vec<StudioConfig> {
    let mut configs: Vec<_> = fs::read_dir(paths.themes())
        .into_iter()
        .flatten()
        .filter_map(|entry| {
            let entry = entry.ok()?;
            let name = entry.file_name().into_string().ok()?;
            if name.starts_with('.') {
                return None;
            }
            let dir = studio_dir(&entry.path()).ok()?;
            let mut cfg = read_json::<StudioConfig>(&dir.join("studio.json"))
                .ok()?
                .normalized();
            cfg.theme_name = name;
            Some(cfg)
        })
        .collect();
    configs.sort_by(|a, b| a.theme_name.cmp(&b.theme_name));
    configs
}

pub fn delete(paths: &Paths, name: &str) -> Result<()> {
    let safe_name = sanitize_theme_name(name)?;
    ensure!(safe_name == name, "Ungültiger Theme-Name.");
    let dir = paths.themes().join(safe_name);
    studio_dir(&dir)?;
    fs::remove_dir_all(dir)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn studio_themes_cannot_resolve_to_parent_directories() {
        for name in [".", "..", "../Mint-Y-Dark"] {
            assert!(sanitize_theme_name(name).is_err());
        }
        assert_eq!(sanitize_theme_name("Mein Theme!").unwrap(), "Mein-Theme");
    }

    #[test]
    fn obsidian_fills_the_panel_length_and_keeps_the_floating_gap() {
        let obsidian = TEMPLATES
            .iter()
            .find(|t| t.id == "obsidian-floating-dock")
            .unwrap();
        let css = studio_overrides(&obsidian.config);
        for (position, margin) in [
            ("bottom", "0 0px 8px 0px"),
            ("top", "8px 0px 0 0px"),
            ("left", "0px 0 0px 8px"),
            ("right", "0px 8px 0px 0"),
        ] {
            assert!(css.contains(&format!(
                ".panel-{position} {{\n  margin: {margin};\n  border-radius: 0px;"
            )));
        }
        assert!(css.contains("#appButton.grouped-window-list-item-box"));
        assert!(css.contains("#appMenuIcon"));
        assert!(css.contains("icon-size: 28px;"));
        assert!(!css.contains("margin: 3px 2px;"));

        let legacy = serde_json::from_value::<StudioConfig>(json!({
            "panelFloating": true,
            "panelMargin": 8,
            "panelRadius": 16,
        }))
        .unwrap();
        assert!(
            studio_overrides(&legacy)
                .contains(".panel-bottom {\n  margin: 0 8px 8px 8px;\n  border-radius: 16px;")
        );
    }
}
