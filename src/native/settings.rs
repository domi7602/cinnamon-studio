use std::{collections::HashMap, path::Path, thread, time::Duration};

use anyhow::{Context, Result, ensure};
use gio::prelude::*;
use glib::{Variant, variant::ToVariant};
use serde_json::{Value, json};

const CINNAMON: &str = "org.cinnamon";
const THEME: &str = "org.cinnamon.theme";
const INTERFACE: &str = "org.cinnamon.desktop.interface";
const WM: &str = "org.cinnamon.desktop.wm.preferences";
const MUFFIN: &str = "org.cinnamon.muffin";
const BACKGROUND: &str = "org.cinnamon.desktop.background";
const NEMO: &str = "org.nemo.desktop";

enum DefaultValue {
    Text(&'static str),
    Flag(bool),
    Integer(i32),
    Decimal(f64),
    Array,
    HotCorners,
}

use DefaultValue::*;

struct Setting {
    field: &'static str,
    schema: &'static str,
    key: &'static str,
    default: DefaultValue,
}

macro_rules! setting {
    ($field:literal, $schema:expr, $key:literal, $default:expr) => {
        Setting {
            field: $field,
            schema: $schema,
            key: $key,
            default: $default,
        }
    };
}

// Keep reads, individual changes and snapshot restore on the same list of keys.
#[rustfmt::skip]
const SETTINGS: &[Setting] = &[
    setting!("themes.cinnamon", THEME, "name", Text("")),
    setting!("themes.gtk", INTERFACE, "gtk-theme", Text("")),
    setting!("themes.icon", INTERFACE, "icon-theme", Text("")),
    setting!("themes.cursor", INTERFACE, "cursor-theme", Text("")),
    setting!("themes.cursorSize", INTERFACE, "cursor-size", Integer(24)),
    setting!("themes.wm", WM, "theme", Text("")),
    setting!("themes.colorScheme", "org.x.apps.portal", "color-scheme", Text("prefer-dark")),
    setting!("fonts.interface", INTERFACE, "font-name", Text("Ubuntu 10")),
    setting!("fonts.titlebar", WM, "titlebar-font", Text("Ubuntu Medium 10")),
    setting!("fonts.desktop", NEMO, "font", Text("Ubuntu 10")),
    setting!("fonts.textScaling", INTERFACE, "text-scaling-factor", Decimal(1.0)),
    setting!("interface.enableAnimations", INTERFACE, "enable-animations", Flag(true)),
    setting!("interface.overlayScrollbars", INTERFACE, "gtk-overlay-scrollbars", Flag(true)),
    setting!("interface.clock24h", INTERFACE, "clock-use-24h", Flag(true)),
    setting!("interface.clockDate", INTERFACE, "clock-show-date", Flag(false)),
    setting!("interface.clockSeconds", INTERFACE, "clock-show-seconds", Flag(false)),
    setting!("interface.menusHaveIcons", INTERFACE, "menus-have-icons", Flag(true)),
    setting!("interface.buttonsHaveIcons", INTERFACE, "buttons-have-icons", Flag(false)),
    setting!("panel.rawEnabled", CINNAMON, "panels-enabled", Array),
    setting!("panel.rawHeight", CINNAMON, "panels-height", Array),
    setting!("panel.rawAutohide", CINNAMON, "panels-autohide", Array),
    setting!("panel.rawHideDelay", CINNAMON, "panels-hide-delay", Array),
    setting!("panel.rawShowDelay", CINNAMON, "panels-show-delay", Array),
    setting!("panel.editMode", CINNAMON, "panel-edit-mode", Flag(false)),
    setting!("windows.buttonLayout", WM, "button-layout", Text(":minimize,maximize,close")),
    setting!("windows.dblClickTitlebar", WM, "action-double-click-titlebar", Text("toggle-maximize")),
    setting!("windows.midClickTitlebar", WM, "action-middle-click-titlebar", Text("lower")),
    setting!("windows.rightClickTitlebar", WM, "action-right-click-titlebar", Text("menu")),
    setting!("windows.focusMode", WM, "focus-mode", Text("click")),
    setting!("windows.numWorkspaces", WM, "num-workspaces", Integer(4)),
    setting!("windows.edgeTiling", MUFFIN, "edge-tiling", Flag(true)),
    setting!("windows.centerNewWindows", MUFFIN, "center-new-windows", Flag(false)),
    setting!("windows.autoMaximize", MUFFIN, "auto-maximize", Flag(false)),
    setting!("windows.workspaceCycle", MUFFIN, "workspace-cycle", Flag(false)),
    setting!("windows.backgroundTransition", MUFFIN, "background-transition", Text("blend")),
    setting!("windows.unredirectFullscreen", MUFFIN, "unredirect-fullscreen-windows", Flag(false)),
    setting!("effects.desktopEffects", CINNAMON, "desktop-effects", Flag(true)),
    setting!("effects.dialogs", CINNAMON, "desktop-effects-on-dialogs", Flag(true)),
    setting!("effects.menus", CINNAMON, "desktop-effects-on-menus", Flag(true)),
    setting!("effects.speed", CINNAMON, "window-effect-speed", Integer(1)),
    setting!("effects.alttabStyle", CINNAMON, "alttab-switcher-style", Text("icons+thumbnails")),
    setting!("effects.hotcorners", CINNAMON, "hotcorner-layout", HotCorners),
    setting!("background.pictureUri", BACKGROUND, "picture-uri", Text("")),
    setting!("background.pictureOptions", BACKGROUND, "picture-options", Text("zoom")),
    setting!("background.pictureOpacity", BACKGROUND, "picture-opacity", Integer(100)),
    setting!("background.primaryColor", BACKGROUND, "primary-color", Text("#000000")),
    setting!("background.secondaryColor", BACKGROUND, "secondary-color", Text("#000000")),
    setting!("background.shadingType", BACKGROUND, "color-shading-type", Text("solid")),
    setting!("desktopIcons.show", NEMO, "show-desktop-icons", Flag(true)),
    setting!("desktopIcons.computer", NEMO, "computer-icon-visible", Flag(false)),
    setting!("desktopIcons.home", NEMO, "home-icon-visible", Flag(false)),
    setting!("desktopIcons.trash", NEMO, "trash-icon-visible", Flag(false)),
    setting!("desktopIcons.volumes", NEMO, "volumes-visible", Flag(true)),
    setting!("desktopIcons.network", NEMO, "network-icon-visible", Flag(false)),
];

const PANEL_FIELDS: [(&str, &str); 5] = [
    ("panel.position", "panel.rawEnabled"),
    ("panel.height", "panel.rawHeight"),
    ("panel.autohide", "panel.rawAutohide"),
    ("panel.hideDelay", "panel.rawHideDelay"),
    ("panel.showDelay", "panel.rawShowDelay"),
];

const HOTCORNER_DEFAULTS: [&str; 4] = [
    "expo:false:0",
    "scale:false:0",
    "scale:false:0",
    "desktop:false:0",
];

pub struct Cinnamon {
    schemas: HashMap<&'static str, (gio::SettingsSchema, gio::Settings)>,
}

impl Cinnamon {
    pub fn new() -> Self {
        let mut schemas = HashMap::new();
        if let Some(source) = gio::SettingsSchemaSource::default() {
            for setting in SETTINGS {
                if schemas.contains_key(setting.schema) {
                    continue;
                }
                if let Some(schema) = source.lookup(setting.schema, true)
                    && schema.path().is_some()
                {
                    let settings =
                        gio::Settings::new_full(&schema, None::<&gio::SettingsBackend>, None);
                    schemas.insert(setting.schema, (schema, settings));
                }
            }
        }
        Self { schemas }
    }

    fn find(&self, setting: &Setting) -> Option<(&gio::SettingsSchema, &gio::Settings)> {
        let (schema, values) = self.schemas.get(setting.schema)?;
        schema.has_key(setting.key).then_some((schema, values))
    }

    fn value(&self, setting: &Setting) -> Option<Variant> {
        let (_, values) = self.find(setting)?;
        Some(values.value(setting.key))
    }

    pub fn state(&self) -> Value {
        let mut state = json!({});
        for setting in SETTINGS {
            let (section, name) = setting.field.split_once('.').unwrap();
            state[section][name] = setting.decode(self.value(setting).as_ref());
        }
        let panel = &mut state["panel"];
        let enabled = strings(&panel["rawEnabled"]).unwrap_or_default();
        let (id, monitor, position) = primary_panel(&enabled);
        panel["id"] = json!(id);
        panel["monitor"] = json!(monitor);
        panel["position"] = json!(position);
        panel["height"] = json!(
            panel_entry(&panel["rawHeight"], id)
                .and_then(|v| v.parse::<i32>().ok())
                .filter(|v| *v > 0)
                .unwrap_or(40)
        );
        panel["autohide"] = json!(panel_entry(&panel["rawAutohide"], id).unwrap_or("false"));
        for (field, raw) in [("hideDelay", "rawHideDelay"), ("showDelay", "rawShowDelay")] {
            panel[field] = json!(
                panel_entry(&panel[raw], id)
                    .and_then(|v| v.parse::<i32>().ok())
                    .unwrap_or_default()
            );
        }
        state
    }

    pub fn set(&self, key: &str, value: &Value) -> Result<()> {
        if let Some((_, raw)) = PANEL_FIELDS.iter().find(|(field, _)| *field == key) {
            let enabled = self.panel_array("panel.rawEnabled")?;
            let (id, monitor, _) = primary_panel(&enabled);
            let new_value = match key {
                "panel.position" => {
                    let position = text(value)?;
                    ensure!(
                        matches!(position, "bottom" | "top" | "left" | "right"),
                        "Ungültige Leistenposition."
                    );
                    format!("{monitor}:{position}")
                }
                "panel.height" => integer(value)?.clamp(20, 80).to_string(),
                "panel.autohide" => {
                    let mode = text(value)?;
                    ensure!(
                        matches!(mode, "false" | "intel" | "true"),
                        "Ungültiger Ausblendmodus."
                    );
                    mode.to_owned()
                }
                _ => integer(value)?.clamp(0, 5000).to_string(),
            };
            let entries = self.panel_array(raw)?;
            return self.set(raw, &json!(replace_panel_entry(entries, id, &new_value)));
        }

        let setting = lookup(key)?;
        let (schema, values) = self.find(setting).with_context(|| {
            format!("Cinnamon-Einstellung {} wurde nicht gefunden.", setting.key)
        })?;
        let schema_key = schema.key(setting.key);
        let encoded = setting.encode(value, &schema_key.default_value())?;
        ensure!(
            schema_key.range_check(&encoded),
            "Ungültiger Wert für {key}."
        );
        values
            .set_value(setting.key, &encoded)
            .with_context(|| format!("Einstellung {key} konnte nicht gespeichert werden."))
    }

    fn panel_array(&self, field: &str) -> Result<Vec<String>> {
        self.value(lookup(field)?)
            .and_then(|v| v.get())
            .with_context(|| format!("{field} konnte nicht gelesen werden."))
    }

    pub fn theme_name(&self) -> String {
        self.value(&SETTINGS[0])
            .and_then(|v| v.get())
            .unwrap_or_default()
    }

    pub fn reload_theme(&self, name: Option<&str>) -> Result<()> {
        let current = self.theme_name();
        let target = name.filter(|name| !name.is_empty()).unwrap_or(&current);
        if target != current {
            self.set("themes.cinnamon", &json!(target))?;
        } else {
            // Let Cinnamon lay out a Mint theme before switching back so auto-sized panel icons fit.
            let temporary = ["Mint-Y-Dark-Red", "Mint-Y-Dark"]
                .into_iter()
                .find(|theme| {
                    *theme != target
                        && Path::new("/usr/share/themes")
                            .join(theme)
                            .join("cinnamon/cinnamon.css")
                            .is_file()
                })
                .unwrap_or(if target == "cinnamon" {
                    "Mint-Y-Dark"
                } else {
                    "cinnamon"
                });
            self.set("themes.cinnamon", &json!(temporary))?;
            gio::Settings::sync();
            thread::sleep(Duration::from_millis(400));
            ensure!(
                self.theme_name() == temporary,
                "Das Cinnamon-Theme wurde während des Neuladens geändert."
            );
            self.set("themes.cinnamon", &json!(target))?;
        }
        gio::Settings::sync();
        Ok(())
    }

    pub fn restore(&self, full: &Value, legacy: &Value) -> Vec<String> {
        restore_with(full, legacy, |key, value| self.set(key, value))
    }
}

fn lookup(field: &str) -> Result<&'static Setting> {
    SETTINGS
        .iter()
        .find(|s| s.field == field)
        .with_context(|| format!("Unbekannte Einstellung: {field}"))
}

impl Setting {
    fn decode(&self, value: Option<&Variant>) -> Value {
        match self.default {
            Text(default) => json!(
                value
                    .and_then(Variant::str)
                    .filter(|s| !s.is_empty())
                    .unwrap_or(default)
            ),
            Flag(default) => json!(value.and_then(Variant::get::<bool>).unwrap_or(default)),
            Integer(default) => {
                let number = value.and_then(|v| {
                    v.get::<i32>()
                        .map(i64::from)
                        .or_else(|| v.get::<u32>().map(i64::from))
                });
                json!(number.unwrap_or(i64::from(default)))
            }
            Decimal(default) => json!(value.and_then(Variant::get::<f64>).unwrap_or(default)),
            Array => json!(
                value
                    .and_then(Variant::get::<Vec<String>>)
                    .unwrap_or_default()
            ),
            HotCorners => {
                let raw = value
                    .and_then(Variant::get::<Vec<String>>)
                    .unwrap_or_default();
                if raw.len() == 4 {
                    json!(raw.iter().map(|s| decode_corner(s)).collect::<Vec<_>>())
                } else {
                    json!(HOTCORNER_DEFAULTS.map(decode_corner))
                }
            }
        }
    }

    fn encode(&self, value: &Value, schema_default: &Variant) -> Result<Variant> {
        Ok(match self.default {
            Text(_) => text(value)?.to_variant(),
            Flag(_) => value
                .as_bool()
                .context("Ein-/Aus-Wert erwartet.")?
                .to_variant(),
            Integer(_) => {
                let number = integer(value)?;
                let number = match self.field {
                    "windows.numWorkspaces" => number.clamp(1, 12),
                    "effects.speed" => number.clamp(0, 2),
                    "background.pictureOpacity" => number.clamp(0, 100),
                    _ => number,
                };
                if schema_default.is::<u32>() {
                    u32::try_from(number)?.to_variant()
                } else {
                    number.to_variant()
                }
            }
            Decimal(_) => {
                let number = value.as_f64().context("Zahl erwartet.")?;
                ((number * 100.0).round() / 100.0).to_variant()
            }
            Array => strings(value)?.to_variant(),
            HotCorners => {
                let list = value
                    .as_array()
                    .context("Liste der aktiven Ecken erwartet.")?;
                ensure!(list.len() == 4, "Vier aktive Ecken erwartet.");
                let rows = list
                    .iter()
                    .map(|corner| {
                        let action = text(&corner["action"])?;
                        let enabled = corner["enabled"]
                            .as_bool()
                            .context("Ein-/Aus-Wert erwartet.")?;
                        let delay = integer(&corner["delay"])?;
                        Ok(format!("{action}:{enabled}:{delay}"))
                    })
                    .collect::<Result<Vec<_>>>()?;
                rows.to_variant()
            }
        })
    }
}

fn text(value: &Value) -> Result<&str> {
    value
        .as_str()
        .filter(|s| !s.contains('\0'))
        .context("Textwert erwartet.")
}

fn integer(value: &Value) -> Result<i32> {
    let value = value.as_f64().context("Zahl erwartet.")?.round();
    ensure!(
        (f64::from(i32::MIN)..=f64::from(i32::MAX)).contains(&value),
        "Zahl außerhalb des gültigen Bereichs."
    );
    Ok(value as i32)
}

fn strings(value: &Value) -> Result<Vec<String>> {
    value
        .as_array()
        .context("Textliste erwartet.")?
        .iter()
        .map(|v| Ok(text(v)?.to_owned()))
        .collect()
}

fn primary_panel(enabled: &[String]) -> (&str, i32, &str) {
    let mut parts = enabled
        .first()
        .map_or("1:0:bottom", String::as_str)
        .split(':');
    let id = parts.next().filter(|id| !id.is_empty()).unwrap_or("1");
    let monitor = parts
        .next()
        .and_then(|v| v.parse().ok())
        .unwrap_or_default();
    let position = parts.next().filter(|p| !p.is_empty()).unwrap_or("bottom");
    (id, monitor, position)
}

fn panel_entry<'a>(list: &'a Value, id: &str) -> Option<&'a str> {
    list.as_array()?
        .iter()
        .filter_map(Value::as_str)
        .filter_map(|s| s.split_once(':'))
        .find_map(|(panel, value)| (panel == id).then_some(value))
}

fn replace_panel_entry(mut entries: Vec<String>, id: &str, value: &str) -> Vec<String> {
    let updated = format!("{id}:{value}");
    let mut replaced = false;
    for entry in &mut entries {
        if entry.split_once(':').is_some_and(|(panel, _)| panel == id) {
            *entry = updated.clone();
            replaced = true;
        }
    }
    if !replaced {
        entries.push(updated);
    }
    entries
}

fn decode_corner(raw: &str) -> Value {
    let mut parts = raw.rsplitn(3, ':');
    let delay = parts
        .next()
        .and_then(|s| s.parse::<i32>().ok())
        .unwrap_or_default();
    let enabled = parts.next() == Some("true");
    let action = parts.next().unwrap_or("expo");
    json!({ "action": action, "enabled": enabled, "delay": delay })
}

fn restore_with(
    full: &Value,
    legacy: &Value,
    mut set: impl FnMut(&str, &Value) -> Result<()>,
) -> Vec<String> {
    let value = |field: &str| {
        let (section, key) = field.split_once('.').unwrap();
        let full_value = &full[section][key];
        let legacy_value = &legacy[section][key];
        if !full_value.is_null() {
            Some(full_value)
        } else {
            (!legacy_value.is_null() && legacy_value.as_str() != Some("")).then_some(legacy_value)
        }
    };
    let mut warnings = Vec::new();
    let mut apply = |key, value| match set(key, value) {
        Ok(()) => true,
        Err(err) => {
            warnings.push(format!("{key}: {err:#}"));
            false
        }
    };
    let mut restored_arrays = [false; PANEL_FIELDS.len()];
    for (index, (_, raw)) in PANEL_FIELDS.iter().enumerate() {
        if let Some(raw_value) = value(raw) {
            restored_arrays[index] = apply(raw, raw_value);
        }
    }
    for (index, (field, _)) in PANEL_FIELDS.iter().enumerate() {
        if !restored_arrays[index]
            && let Some(scalar_value) = value(field)
        {
            apply(field, scalar_value);
        }
    }
    for setting in SETTINGS
        .iter()
        .filter(|s| !s.field.starts_with("panel.raw"))
    {
        if let Some(value) = value(setting.field) {
            apply(setting.field, value);
        }
    }
    warnings
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_panel_edits_preserve_the_other_panels() {
        let entries = vec!["7:34".into(), "2:50".into()];
        assert_eq!(replace_panel_entry(entries, "7", "40"), ["7:40", "2:50"]);
        assert_eq!(primary_panel(&["7:1:left".into()]), ("7", 1, "left"));
    }

    #[test]
    fn complete_backup_preserves_raw_panel_layout_and_warns_about_failed_settings() {
        let full = json!({
            "panel": { "rawEnabled": [], "position": "bottom", "rawHeight": ["1:100", "3:65"], "height": 100 },
            "themes": { "wm": "Missing" }
        });
        let legacy = json!({ "panel": { "hideDelay": 50 } });
        let mut applied = Vec::new();
        let warnings = restore_with(&full, &legacy, |key, value| {
            applied.push((key.to_owned(), value.clone()));
            if key == "themes.wm" {
                anyhow::bail!("WM-Theme nicht verfügbar");
            }
            Ok(())
        });
        assert_eq!(applied[0], ("panel.rawEnabled".into(), json!([])));
        assert_eq!(
            applied[1],
            ("panel.rawHeight".into(), json!(["1:100", "3:65"]))
        );
        assert_eq!(applied[2], ("panel.hideDelay".into(), json!(50)));
        assert_eq!(warnings, ["themes.wm: WM-Theme nicht verfügbar"]);
    }
}
