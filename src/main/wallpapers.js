const fs = require('fs');
const path = require('path');
const os = require('os');
const { fileUriFromPath } = require('../shared/paths');

const HOME = os.homedir();
const CONFIG_DIR = path.join(HOME, '.config', 'cinnamon-studio');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp']);

function loadAppConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    return { customWallpaperDirs: [] };
  }
}

function saveAppConfig(cfg) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
}

function addWallpaperDirectory(dirPath) {
  const resolved = path.resolve(dirPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error('Ordner existiert nicht.');
  }
  const cfg = loadAppConfig();
  const dirs = new Set(cfg.customWallpaperDirs || []);
  dirs.add(resolved);
  cfg.customWallpaperDirs = Array.from(dirs);
  saveAppConfig(cfg);
  return cfg.customWallpaperDirs;
}

function removeWallpaperDirectory(dirPath) {
  const cfg = loadAppConfig();
  cfg.customWallpaperDirs = (cfg.customWallpaperDirs || []).filter((d) => d !== dirPath);
  saveAppConfig(cfg);
  return cfg.customWallpaperDirs;
}

function scanDirRecursive(dir, groupLabel, maxDepth = 2, depth = 0, out = []) {
  if (depth > maxDepth) return out;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nextGroup = depth === 0 ? entry.name : groupLabel;
      scanDirRecursive(fullPath, nextGroup, maxDepth, depth + 1, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!IMAGE_EXTS.has(ext)) continue;
      try {
        const st = fs.statSync(fullPath);
        if (st.size < 4096) continue; // skip tiny icons
        out.push({
          name: path.basename(entry.name, ext).replace(/[_-]+/g, ' '),
          filename: entry.name,
          path: fullPath,
          uri: fileUriFromPath(fullPath),
          group: groupLabel,
          size: st.size,
          mtimeMs: st.mtimeMs,
        });
      } catch {
        // ignore unreadable
      }
    }
  }
  return out;
}

function listWallpapers() {
  const cfg = loadAppConfig();
  const seen = new Set();
  const items = [];

  const sources = [
    { dir: '/usr/share/backgrounds', label: 'Linux Mint', maxDepth: 2 },
    { dir: path.join(HOME, 'Pictures'), label: 'Bilder', maxDepth: 2 },
    ...(cfg.customWallpaperDirs || []).map((d) => ({
      dir: d,
      label: path.basename(d) || d,
      maxDepth: 2,
    })),
  ];

  for (const src of sources) {
    if (!fs.existsSync(src.dir)) continue;
    const found = scanDirRecursive(src.dir, src.label, src.maxDepth);
    for (const item of found) {
      if (seen.has(item.path)) continue;
      seen.add(item.path);
      items.push(item);
    }
  }

  return {
    items,
    customDirs: cfg.customWallpaperDirs || [],
  };
}

module.exports = {
  listWallpapers,
  addWallpaperDirectory,
  removeWallpaperDirectory,
};
