const { execFile } = require('child_process');
const { promisify } = require('util');
const fs = require('fs');
const path = require('path');
const os = require('os');

const execFileAsync = promisify(execFile);

const HOME = os.homedir();
const THEME_DIRS = [
  '/usr/share/themes',
  path.join(HOME, '.themes'),
  path.join(HOME, '.local/share/themes'),
];
const ICON_DIRS = [
  '/usr/share/icons',
  path.join(HOME, '.icons'),
  path.join(HOME, '.local/share/icons'),
];

async function gsettingsGet(schema, key) {
  try {
    const { stdout } = await execFileAsync('gsettings', ['get', schema, key], {
      timeout: 4000,
    });
    return stdout.trim();
  } catch (err) {
    return null;
  }
}

async function gsettingsSet(schema, key, value) {
  const strVal = typeof value === 'string' ? value : String(value);
  await execFileAsync('gsettings', ['set', schema, key, strVal], {
    timeout: 4000,
  });
  return true;
}

function unquote(val) {
  if (val == null) return '';
  let s = String(val).trim();
  if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
    s = s.slice(1, -1);
  }
  return s;
}

function parseBool(val, fallback = false) {
  if (val == null) return fallback;
  const s = String(val).trim();
  if (s === 'true') return true;
  if (s === 'false') return false;
  return fallback;
}

function parseNumber(val, fallback = 0) {
  if (val == null) return fallback;
  const cleaned = String(val).trim().replace(/^uint32\s+/, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function parseGVariantStringArray(raw) {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (trimmed === '@as []' || trimmed === '[]') return [];
  const matches = [];
  const regex = /'([^']*)'/g;
  let m;
  while ((m = regex.exec(trimmed)) !== null) {
    matches.push(m[1]);
  }
  return matches;
}

function formatGVariantStringArray(arr) {
  if (!arr || arr.length === 0) return '@as []';
  const escaped = arr.map((item) => `'${String(item).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`);
  return `[${escaped.join(', ')}]`;
}

function safeReadDir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function pathExists(p) {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
}

function extractThemeAccent(themeDir) {
  const candidates = [
    path.join(themeDir, 'cinnamon', 'cinnamon.css'),
    path.join(themeDir, 'gtk-3.0', 'gtk.css'),
  ];
  for (const file of candidates) {
    try {
      const content = fs.readFileSync(file, 'utf8');
      const studioMatch = content.match(/\/\*\s*studio-accent:\s*(#[0-9a-fA-F]{6})\s*\*\//);
      if (studioMatch) return studioMatch[1];
      const selMatch = content.match(/selection-background-color:\s*(#[0-9a-fA-F]{6})/);
      if (selMatch) return selMatch[1];
      const activeMatch = content.match(/\.grouped-window-list-item-box:active[\s\S]{0,160}border-color:\s*(#[0-9a-fA-F]{6})/);
      if (activeMatch) return activeMatch[1];
    } catch {
      // ignore
    }
  }
  // Heuristic fallback based on Mint color names
  const name = path.basename(themeDir).toLowerCase();
  const colorMap = {
    red: '#e82127',
    aqua: '#1f9ede',
    blue: '#0c75de',
    brown: '#aa876a',
    grey: '#70737a',
    orange: '#ff7139',
    pink: '#e54980',
    purple: '#8c5dd9',
    sand: '#c5a07c',
    teal: '#199ca8',
    yaru: '#e95420',
  };
  for (const [key, hex] of Object.entries(colorMap)) {
    if (name.includes(key)) return hex;
  }
  return '#35a854';
}

function scanThemes() {
  const cinnamon = new Map();
  const gtk = new Map();
  const wm = new Map();

  for (const baseDir of THEME_DIRS) {
    const isUser = baseDir.startsWith(HOME);
    for (const entry of safeReadDir(baseDir)) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      const name = entry.name;
      if (name.startsWith('.')) continue;
      const full = path.join(baseDir, name);

      const hasCinnamon = pathExists(path.join(full, 'cinnamon', 'cinnamon.css'));
      const hasGtk =
        pathExists(path.join(full, 'gtk-3.0', 'gtk.css')) ||
        pathExists(path.join(full, 'gtk-4.0', 'gtk.css')) ||
        pathExists(path.join(full, 'gtk-3.0'));
      const hasWm = pathExists(path.join(full, 'metacity-1'));

      if (hasCinnamon || hasGtk || hasWm) {
        const isDark =
          name.toLowerCase().includes('dark') ||
          pathExists(path.join(full, 'cinnamon', 'dark-assets')) ||
          pathExists(path.join(full, 'cinnamon', 'studio.json'));
        const isStudio = pathExists(path.join(full, 'cinnamon', 'studio.json'));
        const accent = extractThemeAccent(full);
        const meta = { name, path: full, isUser, isDark, isStudio, accent };

        if (hasCinnamon) cinnamon.set(name, meta);
        if (hasGtk) gtk.set(name, meta);
        if (hasWm) wm.set(name, meta);
      }
    }
  }

  const sortThemes = (map) =>
    Array.from(map.values()).sort((a, b) => {
      if (a.isStudio !== b.isStudio) return a.isStudio ? -1 : 1;
      if (a.isUser !== b.isUser) return a.isUser ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  return {
    cinnamon: sortThemes(cinnamon),
    gtk: sortThemes(gtk),
    wm: sortThemes(wm),
  };
}

function scanIconsAndCursors() {
  const icons = new Map();
  const cursors = new Map();
  const skipIconNames = new Set(['default', 'hicolor', 'locolor', 'LoginIcons']);

  for (const baseDir of ICON_DIRS) {
    const isUser = baseDir.startsWith(HOME);
    for (const entry of safeReadDir(baseDir)) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      const name = entry.name;
      if (name.startsWith('.')) continue;
      const full = path.join(baseDir, name);
      const hasCursors = pathExists(path.join(full, 'cursors'));
      const hasIndex = pathExists(path.join(full, 'index.theme'));

      if (hasCursors) {
        cursors.set(name, {
          name,
          path: full,
          isUser,
          isDark:
            name.toLowerCase().includes('black') ||
            name.toLowerCase().includes('classic') ||
            name.toLowerCase().includes('dark'),
        });
      }

      if (hasIndex && !skipIconNames.has(name)) {
        // Distinguish real icon packs from cursor-only packs
        let isIconPack = false;
        try {
          const content = fs.readFileSync(path.join(full, 'index.theme'), 'utf8');
          if (/Directories\s*=\s*\S+/i.test(content)) {
            isIconPack = true;
          }
        } catch {
          // ignore
        }
        if (isIconPack) {
          icons.set(name, {
            name,
            path: full,
            isUser,
            accent: extractThemeAccent(full),
          });
        }
      }
    }
  }

  const sortFn = (a, b) => {
    if (a.isUser !== b.isUser) return a.isUser ? -1 : 1;
    return a.name.localeCompare(b.name);
  };

  return {
    icons: Array.from(icons.values()).sort(sortFn),
    cursors: Array.from(cursors.values()).sort(sortFn),
  };
}

async function listSystemFonts() {
  try {
    const { stdout } = await execFileAsync('fc-list', [':', 'family'], {
      timeout: 5000,
      maxBuffer: 4 * 1024 * 1024,
    });
    const set = new Set();
    for (const line of stdout.split('\n')) {
      for (const part of line.split(',')) {
        const trimmed = part.trim();
        if (trimmed && !trimmed.startsWith('.')) {
          set.add(trimmed);
        }
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  } catch {
    return ['Ubuntu', 'Noto Sans', 'Inter', 'DejaVu Sans', 'Liberation Sans', 'Monospace'];
  }
}

function parsePrimaryPanel(enabledArr, heightArr, autohideArr, hideDelayArr, showDelayArr) {
  const firstEnabled = enabledArr[0] || '1:0:bottom';
  const [id = '1', monitor = '0', position = 'bottom'] = firstEnabled.split(':');

  const findForId = (arr, fallback) => {
    const found = arr.find((item) => item.startsWith(`${id}:`));
    if (!found) return fallback;
    return found.slice(id.length + 1);
  };

  return {
    id,
    monitor: Number(monitor) || 0,
    position,
    height: Number(findForId(heightArr, '40')) || 40,
    autohide: findForId(autohideArr, 'false'),
    hideDelay: Number(findForId(hideDelayArr, '0')) || 0,
    showDelay: Number(findForId(showDelayArr, '0')) || 0,
  };
}

function parseHotcorners(rawArr) {
  const defaults = ['expo:false:0', 'scale:false:0', 'scale:false:0', 'desktop:false:0'];
  const arr = rawArr.length === 4 ? rawArr : defaults;
  return arr.map((entry) => {
    const [action = 'expo', enabled = 'false', delay = '0'] = entry.split(':');
    return {
      action,
      enabled: enabled === 'true',
      delay: Number(delay) || 0,
    };
  });
}

function formatHotcorners(corners) {
  return corners.slice(0, 4).map((c) => `${c.action || 'expo'}:${c.enabled ? 'true' : 'false'}:${Number(c.delay) || 0}`);
}

async function getFullState() {
  const [
    cinnamonTheme,
    gtkTheme,
    iconTheme,
    cursorTheme,
    cursorSize,
    fontName,
    textScaling,
    enableAnimations,
    overlayScrollbars,
    clock24h,
    clockDate,
    clockSeconds,
    menusHaveIcons,
    buttonsHaveIcons,
    colorScheme,
    wmTheme,
    buttonLayout,
    titlebarFont,
    dblClickTitlebar,
    midClickTitlebar,
    rightClickTitlebar,
    focusMode,
    numWorkspaces,
    panelsEnabled,
    panelsHeight,
    panelsAutohide,
    panelsHideDelay,
    panelsShowDelay,
    panelEditMode,
    desktopEffects,
    desktopEffectsDialogs,
    desktopEffectsMenus,
    windowEffectSpeed,
    hotcornerLayout,
    alttabStyle,
    edgeTiling,
    centerNewWindows,
    autoMaximize,
    workspaceCycle,
    bgTransition,
    unredirectFullscreen,
    pictureUri,
    pictureOptions,
    pictureOpacity,
    primaryColor,
    secondaryColor,
    shadingType,
    showDesktopIcons,
    computerIcon,
    homeIcon,
    trashIcon,
    volumesIcon,
    networkIcon,
    desktopFont,
  ] = await Promise.all([
    gsettingsGet('org.cinnamon.theme', 'name'),
    gsettingsGet('org.cinnamon.desktop.interface', 'gtk-theme'),
    gsettingsGet('org.cinnamon.desktop.interface', 'icon-theme'),
    gsettingsGet('org.cinnamon.desktop.interface', 'cursor-theme'),
    gsettingsGet('org.cinnamon.desktop.interface', 'cursor-size'),
    gsettingsGet('org.cinnamon.desktop.interface', 'font-name'),
    gsettingsGet('org.cinnamon.desktop.interface', 'text-scaling-factor'),
    gsettingsGet('org.cinnamon.desktop.interface', 'enable-animations'),
    gsettingsGet('org.cinnamon.desktop.interface', 'gtk-overlay-scrollbars'),
    gsettingsGet('org.cinnamon.desktop.interface', 'clock-use-24h'),
    gsettingsGet('org.cinnamon.desktop.interface', 'clock-show-date'),
    gsettingsGet('org.cinnamon.desktop.interface', 'clock-show-seconds'),
    gsettingsGet('org.cinnamon.desktop.interface', 'menus-have-icons'),
    gsettingsGet('org.cinnamon.desktop.interface', 'buttons-have-icons'),
    gsettingsGet('org.x.apps.portal', 'color-scheme'),
    gsettingsGet('org.cinnamon.desktop.wm.preferences', 'theme'),
    gsettingsGet('org.cinnamon.desktop.wm.preferences', 'button-layout'),
    gsettingsGet('org.cinnamon.desktop.wm.preferences', 'titlebar-font'),
    gsettingsGet('org.cinnamon.desktop.wm.preferences', 'action-double-click-titlebar'),
    gsettingsGet('org.cinnamon.desktop.wm.preferences', 'action-middle-click-titlebar'),
    gsettingsGet('org.cinnamon.desktop.wm.preferences', 'action-right-click-titlebar'),
    gsettingsGet('org.cinnamon.desktop.wm.preferences', 'focus-mode'),
    gsettingsGet('org.cinnamon.desktop.wm.preferences', 'num-workspaces'),
    gsettingsGet('org.cinnamon', 'panels-enabled'),
    gsettingsGet('org.cinnamon', 'panels-height'),
    gsettingsGet('org.cinnamon', 'panels-autohide'),
    gsettingsGet('org.cinnamon', 'panels-hide-delay'),
    gsettingsGet('org.cinnamon', 'panels-show-delay'),
    gsettingsGet('org.cinnamon', 'panel-edit-mode'),
    gsettingsGet('org.cinnamon', 'desktop-effects'),
    gsettingsGet('org.cinnamon', 'desktop-effects-on-dialogs'),
    gsettingsGet('org.cinnamon', 'desktop-effects-on-menus'),
    gsettingsGet('org.cinnamon', 'window-effect-speed'),
    gsettingsGet('org.cinnamon', 'hotcorner-layout'),
    gsettingsGet('org.cinnamon', 'alttab-switcher-style'),
    gsettingsGet('org.cinnamon.muffin', 'edge-tiling'),
    gsettingsGet('org.cinnamon.muffin', 'center-new-windows'),
    gsettingsGet('org.cinnamon.muffin', 'auto-maximize'),
    gsettingsGet('org.cinnamon.muffin', 'workspace-cycle'),
    gsettingsGet('org.cinnamon.muffin', 'background-transition'),
    gsettingsGet('org.cinnamon.muffin', 'unredirect-fullscreen-windows'),
    gsettingsGet('org.cinnamon.desktop.background', 'picture-uri'),
    gsettingsGet('org.cinnamon.desktop.background', 'picture-options'),
    gsettingsGet('org.cinnamon.desktop.background', 'picture-opacity'),
    gsettingsGet('org.cinnamon.desktop.background', 'primary-color'),
    gsettingsGet('org.cinnamon.desktop.background', 'secondary-color'),
    gsettingsGet('org.cinnamon.desktop.background', 'color-shading-type'),
    gsettingsGet('org.nemo.desktop', 'show-desktop-icons'),
    gsettingsGet('org.nemo.desktop', 'computer-icon-visible'),
    gsettingsGet('org.nemo.desktop', 'home-icon-visible'),
    gsettingsGet('org.nemo.desktop', 'trash-icon-visible'),
    gsettingsGet('org.nemo.desktop', 'volumes-visible'),
    gsettingsGet('org.nemo.desktop', 'network-icon-visible'),
    gsettingsGet('org.nemo.desktop', 'font'),
  ]);

  const parsedPanelsEnabled = parseGVariantStringArray(panelsEnabled);
  const parsedPanelsHeight = parseGVariantStringArray(panelsHeight);
  const parsedPanelsAutohide = parseGVariantStringArray(panelsAutohide);
  const parsedPanelsHideDelay = parseGVariantStringArray(panelsHideDelay);
  const parsedPanelsShowDelay = parseGVariantStringArray(panelsShowDelay);

  const primaryPanel = parsePrimaryPanel(
    parsedPanelsEnabled,
    parsedPanelsHeight,
    parsedPanelsAutohide,
    parsedPanelsHideDelay,
    parsedPanelsShowDelay
  );

  return {
    themes: {
      cinnamon: unquote(cinnamonTheme),
      gtk: unquote(gtkTheme),
      icon: unquote(iconTheme),
      cursor: unquote(cursorTheme),
      cursorSize: parseNumber(cursorSize, 24),
      wm: unquote(wmTheme),
      colorScheme: unquote(colorScheme) || 'prefer-dark',
    },
    fonts: {
      interface: unquote(fontName) || 'Ubuntu 10',
      titlebar: unquote(titlebarFont) || 'Ubuntu Medium 10',
      desktop: unquote(desktopFont) || 'Ubuntu 10',
      textScaling: parseNumber(textScaling, 1.0),
    },
    interface: {
      enableAnimations: parseBool(enableAnimations, true),
      overlayScrollbars: parseBool(overlayScrollbars, true),
      clock24h: parseBool(clock24h, true),
      clockDate: parseBool(clockDate, false),
      clockSeconds: parseBool(clockSeconds, false),
      menusHaveIcons: parseBool(menusHaveIcons, true),
      buttonsHaveIcons: parseBool(buttonsHaveIcons, false),
    },
    panel: {
      ...primaryPanel,
      editMode: parseBool(panelEditMode, false),
      rawEnabled: parsedPanelsEnabled,
      rawHeight: parsedPanelsHeight,
      rawAutohide: parsedPanelsAutohide,
      rawHideDelay: parsedPanelsHideDelay,
      rawShowDelay: parsedPanelsShowDelay,
    },
    windows: {
      buttonLayout: unquote(buttonLayout) || ':minimize,maximize,close',
      dblClickTitlebar: unquote(dblClickTitlebar) || 'toggle-maximize',
      midClickTitlebar: unquote(midClickTitlebar) || 'lower',
      rightClickTitlebar: unquote(rightClickTitlebar) || 'menu',
      focusMode: unquote(focusMode) || 'click',
      numWorkspaces: parseNumber(numWorkspaces, 4),
      edgeTiling: parseBool(edgeTiling, true),
      centerNewWindows: parseBool(centerNewWindows, false),
      autoMaximize: parseBool(autoMaximize, false),
      workspaceCycle: parseBool(workspaceCycle, false),
      backgroundTransition: unquote(bgTransition) || 'blend',
      unredirectFullscreen: parseBool(unredirectFullscreen, false),
    },
    effects: {
      desktopEffects: parseBool(desktopEffects, true),
      dialogs: parseBool(desktopEffectsDialogs, true),
      menus: parseBool(desktopEffectsMenus, true),
      speed: parseNumber(windowEffectSpeed, 1),
      alttabStyle: unquote(alttabStyle) || 'icons+thumbnails',
      hotcorners: parseHotcorners(parseGVariantStringArray(hotcornerLayout)),
    },
    background: {
      pictureUri: unquote(pictureUri),
      pictureOptions: unquote(pictureOptions) || 'zoom',
      pictureOpacity: parseNumber(pictureOpacity, 100),
      primaryColor: unquote(primaryColor) || '#000000',
      secondaryColor: unquote(secondaryColor) || '#000000',
      shadingType: unquote(shadingType) || 'solid',
    },
    desktopIcons: {
      show: parseBool(showDesktopIcons, true),
      computer: parseBool(computerIcon, false),
      home: parseBool(homeIcon, false),
      trash: parseBool(trashIcon, false),
      volumes: parseBool(volumesIcon, true),
      network: parseBool(networkIcon, false),
    },
  };
}

function replacePanelArrayEntry(arr, panelId, newValue) {
  const prefix = `${panelId}:`;
  let replaced = false;
  const next = arr.map((item) => {
    if (item.startsWith(prefix)) {
      replaced = true;
      return `${panelId}:${newValue}`;
    }
    return item;
  });
  if (!replaced) {
    next.push(`${panelId}:${newValue}`);
  }
  return next;
}

async function updatePanelSetting(patch) {
  const state = await getFullState();
  const id = state.panel.id || '1';
  const monitor = state.panel.monitor ?? 0;

  if (patch.position !== undefined) {
    const next = replacePanelArrayEntry(
      state.panel.rawEnabled.length ? state.panel.rawEnabled : [`${id}:${monitor}:bottom`],
      id,
      `${monitor}:${patch.position}`
    );
    await gsettingsSet('org.cinnamon', 'panels-enabled', formatGVariantStringArray(next));
  }
  if (patch.height !== undefined) {
    const clamped = Math.max(20, Math.min(80, Math.round(Number(patch.height))));
    const next = replacePanelArrayEntry(state.panel.rawHeight, id, String(clamped));
    await gsettingsSet('org.cinnamon', 'panels-height', formatGVariantStringArray(next));
  }
  if (patch.autohide !== undefined) {
    const allowed = new Set(['false', 'intel', 'true']);
    if (allowed.has(patch.autohide)) {
      const next = replacePanelArrayEntry(state.panel.rawAutohide, id, patch.autohide);
      await gsettingsSet('org.cinnamon', 'panels-autohide', formatGVariantStringArray(next));
    }
  }
  if (patch.hideDelay !== undefined) {
    const clamped = Math.max(0, Math.min(5000, Math.round(Number(patch.hideDelay))));
    const next = replacePanelArrayEntry(state.panel.rawHideDelay, id, String(clamped));
    await gsettingsSet('org.cinnamon', 'panels-hide-delay', formatGVariantStringArray(next));
  }
  if (patch.showDelay !== undefined) {
    const clamped = Math.max(0, Math.min(5000, Math.round(Number(patch.showDelay))));
    const next = replacePanelArrayEntry(state.panel.rawShowDelay, id, String(clamped));
    await gsettingsSet('org.cinnamon', 'panels-show-delay', formatGVariantStringArray(next));
  }
  if (patch.editMode !== undefined) {
    await gsettingsSet('org.cinnamon', 'panel-edit-mode', patch.editMode ? 'true' : 'false');
  }
}

async function applySetting(key, value) {
  switch (key) {
    // Themes
    case 'themes.cinnamon':
      return gsettingsSet('org.cinnamon.theme', 'name', value);
    case 'themes.gtk':
      return gsettingsSet('org.cinnamon.desktop.interface', 'gtk-theme', value);
    case 'themes.icon':
      return gsettingsSet('org.cinnamon.desktop.interface', 'icon-theme', value);
    case 'themes.cursor':
      return gsettingsSet('org.cinnamon.desktop.interface', 'cursor-theme', value);
    case 'themes.cursorSize':
      return gsettingsSet('org.cinnamon.desktop.interface', 'cursor-size', Math.round(Number(value)));
    case 'themes.wm':
      return gsettingsSet('org.cinnamon.desktop.wm.preferences', 'theme', value);
    case 'themes.colorScheme':
      return gsettingsSet('org.x.apps.portal', 'color-scheme', value);

    // Fonts
    case 'fonts.interface':
      return gsettingsSet('org.cinnamon.desktop.interface', 'font-name', value);
    case 'fonts.titlebar':
      return gsettingsSet('org.cinnamon.desktop.wm.preferences', 'titlebar-font', value);
    case 'fonts.desktop':
      return gsettingsSet('org.nemo.desktop', 'font', value);
    case 'fonts.textScaling':
      return gsettingsSet('org.cinnamon.desktop.interface', 'text-scaling-factor', Number(value).toFixed(2));

    // Interface
    case 'interface.enableAnimations':
      return gsettingsSet('org.cinnamon.desktop.interface', 'enable-animations', Boolean(value));
    case 'interface.overlayScrollbars':
      return gsettingsSet('org.cinnamon.desktop.interface', 'gtk-overlay-scrollbars', Boolean(value));
    case 'interface.clock24h':
      return gsettingsSet('org.cinnamon.desktop.interface', 'clock-use-24h', Boolean(value));
    case 'interface.clockDate':
      return gsettingsSet('org.cinnamon.desktop.interface', 'clock-show-date', Boolean(value));
    case 'interface.clockSeconds':
      return gsettingsSet('org.cinnamon.desktop.interface', 'clock-show-seconds', Boolean(value));
    case 'interface.menusHaveIcons':
      return gsettingsSet('org.cinnamon.desktop.interface', 'menus-have-icons', Boolean(value));
    case 'interface.buttonsHaveIcons':
      return gsettingsSet('org.cinnamon.desktop.interface', 'buttons-have-icons', Boolean(value));

    // Panel
    case 'panel.position':
      return updatePanelSetting({ position: value });
    case 'panel.height':
      return updatePanelSetting({ height: value });
    case 'panel.autohide':
      return updatePanelSetting({ autohide: value });
    case 'panel.hideDelay':
      return updatePanelSetting({ hideDelay: value });
    case 'panel.showDelay':
      return updatePanelSetting({ showDelay: value });
    case 'panel.editMode':
      return updatePanelSetting({ editMode: Boolean(value) });
    // Raw arrays restore every monitor's panel, not only the primary one.
    case 'panel.rawEnabled':
    case 'panel.rawHeight':
    case 'panel.rawAutohide':
    case 'panel.rawHideDelay':
    case 'panel.rawShowDelay': {
      const rawKey = {
        'panel.rawEnabled': 'panels-enabled',
        'panel.rawHeight': 'panels-height',
        'panel.rawAutohide': 'panels-autohide',
        'panel.rawHideDelay': 'panels-hide-delay',
        'panel.rawShowDelay': 'panels-show-delay',
      }[key];
      const arr = Array.isArray(value) ? value : [];
      return gsettingsSet('org.cinnamon', rawKey, formatGVariantStringArray(arr));
    }

    // Windows & Muffin
    case 'windows.buttonLayout':
      return gsettingsSet('org.cinnamon.desktop.wm.preferences', 'button-layout', value);
    case 'windows.dblClickTitlebar':
      return gsettingsSet('org.cinnamon.desktop.wm.preferences', 'action-double-click-titlebar', value);
    case 'windows.midClickTitlebar':
      return gsettingsSet('org.cinnamon.desktop.wm.preferences', 'action-middle-click-titlebar', value);
    case 'windows.rightClickTitlebar':
      return gsettingsSet('org.cinnamon.desktop.wm.preferences', 'action-right-click-titlebar', value);
    case 'windows.focusMode':
      return gsettingsSet('org.cinnamon.desktop.wm.preferences', 'focus-mode', value);
    case 'windows.numWorkspaces':
      return gsettingsSet('org.cinnamon.desktop.wm.preferences', 'num-workspaces', Math.max(1, Math.min(12, Math.round(Number(value)))));
    case 'windows.edgeTiling':
      return gsettingsSet('org.cinnamon.muffin', 'edge-tiling', Boolean(value));
    case 'windows.centerNewWindows':
      return gsettingsSet('org.cinnamon.muffin', 'center-new-windows', Boolean(value));
    case 'windows.autoMaximize':
      return gsettingsSet('org.cinnamon.muffin', 'auto-maximize', Boolean(value));
    case 'windows.workspaceCycle':
      return gsettingsSet('org.cinnamon.muffin', 'workspace-cycle', Boolean(value));
    case 'windows.backgroundTransition':
      return gsettingsSet('org.cinnamon.muffin', 'background-transition', value);
    case 'windows.unredirectFullscreen':
      return gsettingsSet('org.cinnamon.muffin', 'unredirect-fullscreen-windows', Boolean(value));

    // Effects & Hot Corners
    case 'effects.desktopEffects':
      return gsettingsSet('org.cinnamon', 'desktop-effects', Boolean(value));
    case 'effects.dialogs':
      return gsettingsSet('org.cinnamon', 'desktop-effects-on-dialogs', Boolean(value));
    case 'effects.menus':
      return gsettingsSet('org.cinnamon', 'desktop-effects-on-menus', Boolean(value));
    case 'effects.speed':
      return gsettingsSet('org.cinnamon', 'window-effect-speed', Math.max(0, Math.min(2, Math.round(Number(value)))));
    case 'effects.alttabStyle':
      return gsettingsSet('org.cinnamon', 'alttab-switcher-style', value);
    case 'effects.hotcorners':
      return gsettingsSet('org.cinnamon', 'hotcorner-layout', formatGVariantStringArray(formatHotcorners(value)));

    // Background
    case 'background.pictureUri':
      return gsettingsSet('org.cinnamon.desktop.background', 'picture-uri', value);
    case 'background.pictureOptions':
      return gsettingsSet('org.cinnamon.desktop.background', 'picture-options', value);
    case 'background.pictureOpacity':
      return gsettingsSet('org.cinnamon.desktop.background', 'picture-opacity', Math.max(0, Math.min(100, Math.round(Number(value)))));
    case 'background.primaryColor':
      return gsettingsSet('org.cinnamon.desktop.background', 'primary-color', value);
    case 'background.secondaryColor':
      return gsettingsSet('org.cinnamon.desktop.background', 'secondary-color', value);
    case 'background.shadingType':
      return gsettingsSet('org.cinnamon.desktop.background', 'color-shading-type', value);

    // Desktop Icons
    case 'desktopIcons.show':
      return gsettingsSet('org.nemo.desktop', 'show-desktop-icons', Boolean(value));
    case 'desktopIcons.computer':
      return gsettingsSet('org.nemo.desktop', 'computer-icon-visible', Boolean(value));
    case 'desktopIcons.home':
      return gsettingsSet('org.nemo.desktop', 'home-icon-visible', Boolean(value));
    case 'desktopIcons.trash':
      return gsettingsSet('org.nemo.desktop', 'trash-icon-visible', Boolean(value));
    case 'desktopIcons.volumes':
      return gsettingsSet('org.nemo.desktop', 'volumes-visible', Boolean(value));
    case 'desktopIcons.network':
      return gsettingsSet('org.nemo.desktop', 'network-icon-visible', Boolean(value));

    default:
      throw new Error(`Unbekannte Einstellung: ${key}`);
  }
}

async function reloadCinnamonTheme(themeName) {
  const current = unquote(await gsettingsGet('org.cinnamon.theme', 'name'));
  const target = themeName || current;
  if (target === current) {
    // Let Cinnamon lay out a Mint theme before switching back so auto-sized panel icons fit.
    const fallback = ['Mint-Y-Dark-Red', 'Mint-Y-Dark'].find(
      (name) => name !== target && pathExists(path.join('/usr/share/themes', name, 'cinnamon', 'cinnamon.css'))
    ) || (target === 'cinnamon' ? 'Mint-Y-Dark' : 'cinnamon');
    await gsettingsSet('org.cinnamon.theme', 'name', fallback);
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (unquote(await gsettingsGet('org.cinnamon.theme', 'name')) !== fallback) {
      throw new Error('Das Cinnamon-Theme wurde während des Neuladens geändert.');
    }
  }
  return gsettingsSet('org.cinnamon.theme', 'name', target);
}

async function getSystemInfo() {
  let cinnamonVersion = 'Cinnamon';
  try {
    const { stdout } = await execFileAsync('cinnamon', ['--version'], { timeout: 3000 });
    cinnamonVersion = stdout.trim();
  } catch {
    // ignore
  }
  return {
    cinnamonVersion,
    hostname: os.hostname(),
    user: os.userInfo().username,
    themesDir: path.join(HOME, '.themes'),
  };
}

module.exports = {
  getFullState,
  applySetting,
  updatePanelSetting,
  reloadCinnamonTheme,
  scanThemes,
  scanIconsAndCursors,
  listSystemFonts,
  getSystemInfo,
};
