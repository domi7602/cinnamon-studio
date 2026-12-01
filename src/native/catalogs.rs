use std::{
    collections::{BTreeSet, HashMap},
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::LazyLock,
};

use regex::Regex;
use serde::Serialize;
use serde_json::{Value, json};

use crate::storage::Paths;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ThemeEntry {
    name: String,
    path: PathBuf,
    is_user: bool,
    is_dark: bool,
    is_studio: bool,
    accent: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalogs {
    cinnamon_themes: Vec<ThemeEntry>,
    gtk_themes: Vec<ThemeEntry>,
    wm_themes: Vec<ThemeEntry>,
    icons: Vec<ThemeEntry>,
    cursors: Vec<ThemeEntry>,
}

impl Catalogs {
    pub fn bootstrap(&self) -> Value {
        let mut catalogs = json!(self);
        catalogs["fonts"] = json!(system_fonts());
        catalogs
    }

    pub fn themes_only(&self) -> Value {
        json!(&self.cinnamon_themes)
    }
}

pub fn scan(paths: &Paths) -> Catalogs {
    let mut cinnamon = HashMap::new();
    let mut gtk = HashMap::new();
    let mut wm = HashMap::new();
    for (root, is_user) in [
        (PathBuf::from("/usr/share/themes"), false),
        (paths.themes(), true),
        (paths.home.join(".local/share/themes"), true),
    ] {
        for dir in children(&root) {
            let has_cinnamon = dir.join("cinnamon/cinnamon.css").is_file();
            let has_gtk = dir.join("gtk-3.0").is_dir() || dir.join("gtk-4.0/gtk.css").is_file();
            let has_wm = dir.join("metacity-1").is_dir();
            if has_cinnamon || has_gtk || has_wm {
                let info = entry(dir, is_user);
                for (has_type, list) in [
                    (has_cinnamon, &mut cinnamon),
                    (has_gtk, &mut gtk),
                    (has_wm, &mut wm),
                ] {
                    if has_type {
                        list.insert(info.name.clone(), info.clone());
                    }
                }
            }
        }
    }

    let mut icons = HashMap::new();
    let mut cursors = HashMap::new();
    for (root, is_user) in [
        (PathBuf::from("/usr/share/icons"), false),
        (paths.home.join(".icons"), true),
        (paths.home.join(".local/share/icons"), true),
    ] {
        for dir in children(&root) {
            let info = entry(dir, is_user);
            if info.path.join("cursors").is_dir() {
                let mut cursor = info.clone();
                let name = cursor.name.to_lowercase();
                cursor.is_dark = ["dark", "classic", "black"]
                    .iter()
                    .any(|needle| name.contains(needle));
                cursors.insert(cursor.name.clone(), cursor);
            }
            if !matches!(
                info.name.as_str(),
                "default" | "hicolor" | "locolor" | "LoginIcons"
            ) && fs::read_to_string(info.path.join("index.theme"))
                .is_ok_and(|text| DIRECTORIES.is_match(&text))
            {
                icons.insert(info.name.clone(), info);
            }
        }
    }

    Catalogs {
        cinnamon_themes: sorted(cinnamon),
        gtk_themes: sorted(gtk),
        wm_themes: sorted(wm),
        icons: sorted(icons),
        cursors: sorted(cursors),
    }
}

fn children(root: &Path) -> Vec<PathBuf> {
    fs::read_dir(root)
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .filter(|entry| {
            entry
                .file_name()
                .to_str()
                .is_some_and(|name| !name.starts_with('.'))
        })
        .filter_map(|entry| {
            entry
                .file_type()
                .ok()
                .filter(|ty| ty.is_dir() || ty.is_symlink())
                .map(|_| entry.path())
        })
        .collect()
}

fn entry(path: PathBuf, is_user: bool) -> ThemeEntry {
    let name = path
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    let is_studio = path.join("cinnamon/studio.json").is_file();
    let is_dark = is_studio
        || name.to_lowercase().contains("dark")
        || path.join("cinnamon/dark-assets").exists();
    let accent = accent(&path, &name);
    ThemeEntry {
        name,
        path,
        is_user,
        is_dark,
        is_studio,
        accent,
    }
}

fn sorted(entries: HashMap<String, ThemeEntry>) -> Vec<ThemeEntry> {
    let mut items: Vec<_> = entries.into_values().collect();
    items.sort_by_cached_key(|entry| {
        (
            !entry.is_studio,
            !entry.is_user,
            entry.name.to_lowercase(),
            entry.name.clone(),
        )
    });
    items
}

static DIRECTORIES: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?m)^Directories\s*=\s*\S+").unwrap());
static ACCENTS: LazyLock<[Regex; 3]> = LazyLock::new(|| {
    [
        r"/\*\s*studio-accent:\s*(#[0-9a-fA-F]{6})\s*\*/",
        r"selection-background-color:\s*(#[0-9a-fA-F]{6})",
        r"(?s)\.grouped-window-list-item-box:active.{0,160}border-color:\s*(#[0-9a-fA-F]{6})",
    ]
    .map(|rule| Regex::new(rule).unwrap())
});

fn accent(path: &Path, name: &str) -> String {
    for file in ["cinnamon/cinnamon.css", "gtk-3.0/gtk.css"] {
        if let Ok(css) = fs::read_to_string(path.join(file)) {
            for rule in ACCENTS.iter() {
                if let Some(captures) = rule.captures(&css) {
                    return captures[1].into();
                }
            }
        }
    }
    let lower = name.to_lowercase();
    let fallback = [
        ("red", "#e82127"),
        ("aqua", "#1f9ede"),
        ("blue", "#0c75de"),
        ("brown", "#aa876a"),
        ("grey", "#70737a"),
        ("orange", "#ff7139"),
        ("pink", "#e54980"),
        ("purple", "#8c5dd9"),
        ("sand", "#c5a07c"),
        ("teal", "#199ca8"),
        ("yaru", "#e95420"),
    ];
    fallback
        .into_iter()
        .find(|(key, _)| lower.contains(key))
        .map_or("#35a854", |(_, color)| color)
        .into()
}

fn system_fonts() -> Vec<String> {
    if let Ok(output) = Command::new("fc-list").args([":", "family"]).output()
        && output.status.success()
    {
        return String::from_utf8_lossy(&output.stdout)
            .split([',', '\n'])
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.starts_with('.'))
            .map(str::to_owned)
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect();
    }
    [
        "Ubuntu",
        "Noto Sans",
        "Inter",
        "DejaVu Sans",
        "Liberation Sans",
        "Monospace",
    ]
    .map(str::to_owned)
    .to_vec()
}

pub fn system_info(paths: &Paths) -> Value {
    let version = Command::new("cinnamon")
        .arg("--version")
        .output()
        .ok()
        .filter(|result| result.status.success())
        .and_then(|result| String::from_utf8(result.stdout).ok());
    json!({
        "cinnamonVersion": version.as_deref().map(str::trim).filter(|v| !v.is_empty()).unwrap_or("Cinnamon"),
        "hostname": glib::host_name().as_str(),
        "user": glib::user_name().to_string_lossy(),
        "themesDir": paths.themes(),
    })
}
