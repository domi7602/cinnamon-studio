const fs = require('fs');
const path = require('path');
const os = require('os');
const { reloadCinnamonTheme } = require('./cinnamon');

const HOME = os.homedir();
const USER_THEMES_DIR = path.join(HOME, '.themes');

const DEFAULT_STUDIO_CONFIG = {
  themeName: 'Cinnamon-Studio-Custom',
  baseVariant: 'dark', // 'dark' | 'light'
  accentColor: '#e82127',
  panelBg: '#16161d',
  panelOpacity: 0.84,
  panelText: '#f3f4f8',
  panelFloating: false,
  panelFullLength: false,
  panelMargin: 6,
  panelRadius: 12,
  panelBorder: true,
  panelBorderColor: '#ffffff',
  panelBorderOpacity: 0.12,
  panelShadow: true,
  menuBg: '#181820',
  menuOpacity: 0.94,
  menuRadius: 12,
  activeIndicator: 'pill', // 'underline' | 'pill' | 'glow'
  notificationRadius: 12,
  customCss: '',
};

const STUDIO_TEMPLATES = [
  {
    id: 'mint-glass-red',
    label: 'Mint Glass Red',
    description: 'Edles dunkles Glas-Panel mit Mint-Rotem Akzent & sanfter Kontur',
    config: {
      ...DEFAULT_STUDIO_CONFIG,
      themeName: 'Cinnamon-Studio-MintGlass',
      accentColor: '#e82127',
      panelBg: '#14141a',
      panelOpacity: 0.82,
      panelFloating: false,
      panelRadius: 10,
      menuBg: '#191922',
      menuOpacity: 0.94,
      menuRadius: 12,
      activeIndicator: 'underline',
    },
  },
  {
    id: 'obsidian-floating-dock',
    label: 'Obsidian Floating Dock',
    description: 'Schwebendes Glas-Panel über die gesamte Bildschirmkante',
    config: {
      ...DEFAULT_STUDIO_CONFIG,
      themeName: 'Cinnamon-Studio-ObsidianDock',
      accentColor: '#ff4d6d',
      panelBg: '#101218',
      panelOpacity: 0.78,
      panelFloating: true,
      panelFullLength: true,
      panelMargin: 8,
      panelRadius: 16,
      panelBorder: true,
      panelBorderColor: '#ffffff',
      panelBorderOpacity: 0.14,
      menuBg: '#14161f',
      menuOpacity: 0.92,
      menuRadius: 16,
      activeIndicator: 'pill',
    },
  },
  {
    id: 'nordic-frost',
    label: 'Nordic Frost',
    description: 'Kühle Polar-Blautöne mit dezentem Eisblau-Akzent',
    config: {
      ...DEFAULT_STUDIO_CONFIG,
      themeName: 'Cinnamon-Studio-Nordic',
      accentColor: '#88c0d0',
      panelBg: '#242933',
      panelOpacity: 0.88,
      panelFloating: true,
      panelMargin: 6,
      panelRadius: 12,
      panelBorder: true,
      panelBorderColor: '#88c0d0',
      panelBorderOpacity: 0.22,
      menuBg: '#2e3440',
      menuOpacity: 0.95,
      menuRadius: 12,
      activeIndicator: 'pill',
    },
  },
  {
    id: 'cyber-neon-cyan',
    label: 'Cyber Neon Cyan',
    description: 'Tiefschwarzes HUD mit leuchtendem Cyan-Glow für aktive Apps',
    config: {
      ...DEFAULT_STUDIO_CONFIG,
      themeName: 'Cinnamon-Studio-CyberCyan',
      accentColor: '#00e5ff',
      panelBg: '#0b0e17',
      panelOpacity: 0.86,
      panelFloating: true,
      panelMargin: 7,
      panelRadius: 14,
      panelBorder: true,
      panelBorderColor: '#00e5ff',
      panelBorderOpacity: 0.32,
      menuBg: '#0e1320',
      menuOpacity: 0.94,
      menuRadius: 14,
      activeIndicator: 'glow',
    },
  },
  {
    id: 'emerald-matte',
    label: 'Emerald Mint Pro',
    description: 'Klassisches Linux-Mint-Grün neu gedacht mit mattem Anthrazit',
    config: {
      ...DEFAULT_STUDIO_CONFIG,
      themeName: 'Cinnamon-Studio-Emerald',
      accentColor: '#35c470',
      panelBg: '#181c1a',
      panelOpacity: 0.92,
      panelFloating: false,
      panelRadius: 8,
      panelBorder: true,
      panelBorderColor: '#35c470',
      panelBorderOpacity: 0.18,
      menuBg: '#1d2220',
      menuOpacity: 0.96,
      menuRadius: 10,
      activeIndicator: 'underline',
    },
  },
  {
    id: 'sunset-amber',
    label: 'Sunset Amber',
    description: 'Warmes Dunkelgrau mit goldenem Bernstein-Akzent für Abend-Sessions',
    config: {
      ...DEFAULT_STUDIO_CONFIG,
      themeName: 'Cinnamon-Studio-Amber',
      accentColor: '#f59e0b',
      panelBg: '#1b1714',
      panelOpacity: 0.86,
      panelFloating: true,
      panelMargin: 6,
      panelRadius: 14,
      panelBorder: true,
      panelBorderColor: '#f59e0b',
      panelBorderOpacity: 0.24,
      menuBg: '#221d19',
      menuOpacity: 0.95,
      menuRadius: 14,
      activeIndicator: 'pill',
    },
  },
];

function sanitizeThemeName(name) {
  const cleaned = String(name || 'Cinnamon-Studio-Custom')
    .trim()
    .replace(/[^a-zA-Z0-9._ -]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 48);
  if (!cleaned) return 'Cinnamon-Studio-Custom';
  // '.' and '..' would resolve to parent directories outside the theme root.
  if (cleaned.startsWith('.')) {
    throw new Error('Theme-Name darf nicht mit einem Punkt beginnen.');
  }
  return cleaned;
}

function hexToRgb(hex) {
  const clean = String(hex || '#e82127').replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 232, g: 33, b: 39 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, Number(alpha)));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
}

function findBaseThemeDir(variant) {
  const candidates =
    variant === 'light'
      ? ['/usr/share/themes/Mint-Y-Red', '/usr/share/themes/Mint-Y', '/usr/share/themes/Mint-L-Red']
      : ['/usr/share/themes/Mint-Y-Dark-Red', '/usr/share/themes/Mint-Y-Dark', '/usr/share/themes/Mint-L-Dark-Red'];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'cinnamon', 'cinnamon.css'))) {
      return dir;
    }
  }
  return null;
}

function buildStudioOverridesCss(cfg) {
  const panelBgRgba = rgba(cfg.panelBg, cfg.panelOpacity);
  const menuBgRgba = rgba(cfg.menuBg, cfg.menuOpacity);
  const menuSubBgRgba = rgba(cfg.menuBg, Math.min(1, Number(cfg.menuOpacity) + 0.03));
  const accentSoft = rgba(cfg.accentColor, 0.22);
  const accentHover = rgba(cfg.accentColor, 0.34);
  const accentGlow = rgba(cfg.accentColor, 0.55);
  const borderRule = cfg.panelBorder
    ? `1px solid ${rgba(cfg.panelBorderColor, cfg.panelBorderOpacity)}`
    : 'none';
  const menuBorder = `1px solid ${rgba(cfg.panelBorderColor, Math.max(0.08, Number(cfg.panelBorderOpacity)))}`;
  const radius = Math.max(0, Math.min(28, Number(cfg.panelRadius) || 0));
  const menuRadius = Math.max(0, Math.min(28, Number(cfg.menuRadius) || 0));
  const notifRadius = Math.max(0, Math.min(28, Number(cfg.notificationRadius) || 10));
  const margin = Math.max(0, Math.min(20, Number(cfg.panelMargin) || 0));
  const endMargin = cfg.panelFullLength ? 0 : margin;
  const panelRadius = cfg.panelFullLength ? 0 : radius;

  const floatingCss = cfg.panelFloating
    ? `
.panel-bottom {
  margin: 0 ${endMargin}px ${margin}px ${endMargin}px;
  border-radius: ${panelRadius}px;
  border: ${borderRule};
  box-shadow: ${cfg.panelShadow ? '0 6px 20px rgba(0, 0, 0, 0.45)' : 'none'};
}
.panel-top {
  margin: ${margin}px ${endMargin}px 0 ${endMargin}px;
  border-radius: ${panelRadius}px;
  border: ${borderRule};
  box-shadow: ${cfg.panelShadow ? '0 6px 20px rgba(0, 0, 0, 0.45)' : 'none'};
}
.panel-left {
  margin: ${endMargin}px 0 ${endMargin}px ${margin}px;
  border-radius: ${panelRadius}px;
  border: ${borderRule};
  box-shadow: ${cfg.panelShadow ? '0 6px 20px rgba(0, 0, 0, 0.45)' : 'none'};
}
.panel-right {
  margin: ${endMargin}px ${margin}px ${endMargin}px 0;
  border-radius: ${panelRadius}px;
  border: ${borderRule};
  box-shadow: ${cfg.panelShadow ? '0 6px 20px rgba(0, 0, 0, 0.45)' : 'none'};
}`
    : `
.panel-top, .panel-bottom, .panel-left, .panel-right {
  margin: 0;
  border-radius: 0;
  border-top: ${cfg.panelBorder ? borderRule : 'none'};
  box-shadow: ${cfg.panelShadow ? '0 0 12px rgba(0, 0, 0, 0.38)' : 'none'};
}`;

  // The app button is allocated the full panel height, so a border on it is
  // clipped at the screen edge. Draw the indicator around the icon instead.
  const iconBase = `
#appButton.grouped-window-list-item-box {
  margin: 0 2px;
  border: none;
  background-color: transparent;
}
.grouped-window-list-item-box #appMenuIcon {
  icon-size: 28px;
  border-radius: ${Math.max(4, Math.min(12, radius))}px;
  border: 1px solid transparent;
  transition-duration: 140ms;
}`;

  let indicatorCss = '';
  if (cfg.activeIndicator === 'pill') {
    indicatorCss = `${iconBase}
.grouped-window-list-item-box:hover #appMenuIcon,
.grouped-window-list-item-box:focus #appMenuIcon {
  background-color: ${rgba(cfg.panelText, 0.1)};
}
.grouped-window-list-item-box:active #appMenuIcon,
.grouped-window-list-item-box:checked #appMenuIcon {
  background-color: ${accentSoft};
  border-color: ${rgba(cfg.accentColor, 0.65)};
}
.grouped-window-list-item-box:active,
.grouped-window-list-item-box:checked {
  color: ${cfg.panelText};
}`;
  } else if (cfg.activeIndicator === 'glow') {
    indicatorCss = `${iconBase}
.grouped-window-list-item-box:hover #appMenuIcon,
.grouped-window-list-item-box:focus #appMenuIcon {
  background-color: ${rgba(cfg.accentColor, 0.14)};
}
.grouped-window-list-item-box:active #appMenuIcon,
.grouped-window-list-item-box:checked #appMenuIcon {
  background-color: ${accentSoft};
  border-color: ${cfg.accentColor};
  box-shadow: 0 0 10px ${accentGlow};
}
.grouped-window-list-item-box:active,
.grouped-window-list-item-box:checked {
  color: #ffffff;
}`;
  } else {
    indicatorCss = `${iconBase}
.grouped-window-list-item-box #appMenuIcon {
  border-bottom: 2px solid transparent;
  transition-duration: 120ms;
}
.grouped-window-list-item-box:hover #appMenuIcon,
.grouped-window-list-item-box:focus #appMenuIcon {
  background-color: ${rgba(cfg.panelText, 0.08)};
}
.grouped-window-list-item-box:active #appMenuIcon,
.grouped-window-list-item-box:checked #appMenuIcon {
  border-bottom-color: ${cfg.accentColor};
  background-color: ${rgba(cfg.accentColor, 0.12)};
}
.grouped-window-list-item-box:active,
.grouped-window-list-item-box:checked {
  color: ${cfg.panelText};
}`;
  }

  return `
/* === CINNAMON STUDIO OVERRIDES === */
/* studio-accent: ${cfg.accentColor} */

.panel-top, .panel-bottom, .panel-left, .panel-right {
  background-color: ${panelBgRgba};
  color: ${cfg.panelText};
  padding: ${cfg.panelFloating ? '0 6px' : '0 2px'};
}
${floatingCss}

.panel-status-button,
.applet-label,
.applet-box {
  color: ${cfg.panelText};
}

.applet-box {
  border-radius: ${Math.max(4, Math.min(10, radius))}px;
  transition-duration: 120ms;
}
.applet-box:hover,
.applet-box:checked {
  background-color: ${accentSoft};
  color: #ffffff;
}
${indicatorCss}

.grouped-window-list-item-box .progress {
  background-color: ${rgba(cfg.accentColor, 0.85)};
}

.menu,
.popup-menu {
  background-color: ${menuBgRgba};
  color: ${cfg.panelText};
  border: ${menuBorder};
  border-radius: ${menuRadius}px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.52);
}

.popup-sub-menu {
  background-color: ${menuSubBgRgba};
}

.popup-menu-item:active,
.menu-application-button-selected,
.menu-category-button-selected,
.menu-favorites-button:hover {
  background-color: ${accentHover};
  color: #ffffff;
  border-radius: ${Math.max(4, Math.min(10, menuRadius - 2))}px;
}

#menu-search-entry,
#appmenu-search-entry,
.run-dialog-entry {
  border-radius: ${Math.max(6, Math.min(12, menuRadius))}px;
  background-color: ${rgba(cfg.panelBg, 0.9)};
  border: 1px solid ${rgba(cfg.panelBorderColor, 0.16)};
}
#menu-search-entry:focus,
#appmenu-search-entry:focus,
.run-dialog-entry:focus {
  border: 1px solid ${cfg.accentColor};
}

#notification {
  background-color: ${menuBgRgba};
  border: ${menuBorder};
  border-radius: ${notifRadius}px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
}

.osd-window {
  background-color: ${menuBgRgba};
  border: ${menuBorder};
  border-radius: ${notifRadius}px;
}
.osd-window .level-bar {
  background-color: ${cfg.accentColor};
  border-radius: 6px;
}

#Tooltip {
  background-color: ${menuBgRgba};
  color: ${cfg.panelText};
  border: ${menuBorder};
  border-radius: 8px;
  padding: 5px 10px;
}

.workspace-switcher-box .workspace-button:outlined,
.workspace-switcher-box .workspace-button:shaded {
  border-color: ${cfg.accentColor};
  background-color: ${accentSoft};
}

/* === USER CUSTOM CSS === */
${cfg.customCss || ''}
`;
}

function generateThemeCss(rawConfig) {
  const cfg = { ...DEFAULT_STUDIO_CONFIG, ...rawConfig };
  const baseDir = findBaseThemeDir(cfg.baseVariant);
  let baseCss = '';
  if (baseDir) {
    baseCss = fs.readFileSync(path.join(baseDir, 'cinnamon', 'cinnamon.css'), 'utf8');
    // Swap base Mint-Y-Red accent hex & rgb values with user's chosen accent color
    const { r, g, b } = hexToRgb(cfg.accentColor);
    baseCss = baseCss
      .replace(/#e82127/gi, cfg.accentColor)
      .replace(/rgba\(\s*232\s*,\s*33\s*,\s*39\s*,/g, `rgba(${r}, ${g}, ${b},`);
  }
  return {
    baseDir,
    css: `${baseCss}\n${buildStudioOverridesCss(cfg)}`,
    config: cfg,
  };
}

function ensureSymlink(target, linkPath) {
  try {
    const stat = fs.lstatSync(linkPath);
    if (stat.isSymbolicLink() || stat.isFile()) {
      fs.unlinkSync(linkPath);
    } else {
      return;
    }
  } catch {
    // doesn't exist
  }
  if (fs.existsSync(target)) {
    fs.symlinkSync(target, linkPath);
  }
}

async function saveAndApplyStudioTheme(rawConfig, applyNow = true) {
  const cfg = {
    ...DEFAULT_STUDIO_CONFIG,
    ...rawConfig,
    themeName: sanitizeThemeName(rawConfig.themeName),
  };

  const { baseDir, css } = generateThemeCss(cfg);
  const themeRoot = path.join(USER_THEMES_DIR, cfg.themeName);
  const cinnamonDir = path.join(themeRoot, 'cinnamon');
  fs.mkdirSync(cinnamonDir, { recursive: true });

  // Symlink assets from base Mint-Y theme so switches, checkboxes, and arrows render cleanly
  if (baseDir) {
    const baseCinnamon = path.join(baseDir, 'cinnamon');
    for (const assetDir of ['common-assets', 'dark-assets', 'light-assets']) {
      ensureSymlink(path.join(baseCinnamon, assetDir), path.join(cinnamonDir, assetDir));
    }
  }

  fs.writeFileSync(path.join(cinnamonDir, 'cinnamon.css'), css, 'utf8');
  fs.writeFileSync(
    path.join(cinnamonDir, 'studio.json'),
    JSON.stringify({ ...cfg, updatedAt: new Date().toISOString() }, null, 2),
    'utf8'
  );

  if (applyNow) {
    await reloadCinnamonTheme(cfg.themeName);
  }

  return {
    themeName: cfg.themeName,
    cssPath: path.join(cinnamonDir, 'cinnamon.css'),
    config: cfg,
  };
}

function listStudioThemes() {
  const results = [];
  try {
    for (const entry of fs.readdirSync(USER_THEMES_DIR, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const metaPath = path.join(USER_THEMES_DIR, entry.name, 'cinnamon', 'studio.json');
      if (fs.existsSync(metaPath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
          results.push({ ...DEFAULT_STUDIO_CONFIG, ...parsed, themeName: entry.name });
        } catch {
          // ignore malformed
        }
      }
    }
  } catch {
    // ignore
  }
  return results;
}

function deleteStudioTheme(themeName) {
  const safeName = sanitizeThemeName(themeName);
  const themeRoot = path.join(USER_THEMES_DIR, safeName);
  const metaPath = path.join(themeRoot, 'cinnamon', 'studio.json');
  // Safety check: only delete themes created by Cinnamon Studio
  if (!fs.existsSync(metaPath)) {
    throw new Error('Nur von Cinnamon Studio erstellte Themes können hier gelöscht werden.');
  }
  fs.rmSync(themeRoot, { recursive: true, force: true });
  return true;
}

module.exports = {
  DEFAULT_STUDIO_CONFIG,
  sanitizeThemeName,
  STUDIO_TEMPLATES,
  generateThemeCss,
  saveAndApplyStudioTheme,
  listStudioThemes,
  deleteStudioTheme,
};
