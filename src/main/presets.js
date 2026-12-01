const fs = require('fs');
const path = require('path');
const os = require('os');
const { getFullState, applySetting, updatePanelSetting } = require('./cinnamon');
const { saveAndApplyStudioTheme, listStudioThemes, STUDIO_TEMPLATES } = require('./themeStudio');

const HOME = os.homedir();
const PRESETS_DIR = path.join(HOME, '.config', 'cinnamon-studio', 'presets');
const INITIAL_BACKUP_FILE = path.join(HOME, '.config', 'cinnamon-studio', 'initial-backup.json');

// Every writable setting from cinnamon.js. New snapshots store the full state,
// and this list is used to verify that a snapshot can restore all of it.
const FULL_STATE_SETTINGS = [
  'themes.cinnamon', 'themes.gtk', 'themes.icon', 'themes.cursor',
  'themes.cursorSize', 'themes.wm', 'themes.colorScheme',
  'fonts.interface', 'fonts.titlebar', 'fonts.desktop', 'fonts.textScaling',
  'interface.enableAnimations', 'interface.overlayScrollbars',
  'interface.clock24h', 'interface.clockDate', 'interface.clockSeconds',
  'interface.menusHaveIcons', 'interface.buttonsHaveIcons',
  'panel.position', 'panel.height', 'panel.autohide', 'panel.hideDelay',
  'panel.showDelay', 'panel.editMode',
  'panel.rawEnabled', 'panel.rawHeight', 'panel.rawAutohide',
  'panel.rawHideDelay', 'panel.rawShowDelay',
  'windows.buttonLayout', 'windows.dblClickTitlebar', 'windows.midClickTitlebar',
  'windows.rightClickTitlebar', 'windows.focusMode', 'windows.numWorkspaces',
  'windows.edgeTiling', 'windows.centerNewWindows', 'windows.autoMaximize',
  'windows.workspaceCycle', 'windows.backgroundTransition', 'windows.unredirectFullscreen',
  'effects.desktopEffects', 'effects.dialogs', 'effects.menus', 'effects.speed',
  'effects.alttabStyle', 'effects.hotcorners',
  'background.pictureUri', 'background.pictureOptions', 'background.pictureOpacity',
  'background.primaryColor', 'background.secondaryColor', 'background.shadingType',
  'desktopIcons.show', 'desktopIcons.computer', 'desktopIcons.home',
  'desktopIcons.trash', 'desktopIcons.volumes', 'desktopIcons.network',
];

function ensureDirs() {
  fs.mkdirSync(PRESETS_DIR, { recursive: true });
}

function sanitizeId(name) {
  return (
    String(name || 'snapshot')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || `snapshot-${Date.now()}`
  );
}

function buildSnapshotPayload(name, description, state, studioConfig) {
  return {
    schemaVersion: 2,
    id: sanitizeId(name),
    name: String(name || 'Unbenannter Snapshot').trim(),
    description: String(description || '').trim(),
    createdAt: new Date().toISOString(),
    builtin: false,
    fullState: state,
    // Kept for compatibility with older exports and built-in presets.
    state: {
      themes: state.themes,
      fonts: state.fonts,
      interface: state.interface,
      panel: {
        position: state.panel.position,
        height: state.panel.height,
        autohide: state.panel.autohide,
        hideDelay: state.panel.hideDelay,
        showDelay: state.panel.showDelay,
      },
      windows: state.windows,
      effects: state.effects,
      background: state.background,
      desktopIcons: state.desktopIcons,
    },
    studioTheme: studioConfig || null,
  };
}

async function ensureInitialBackup() {
  ensureDirs();
  if (fs.existsSync(INITIAL_BACKUP_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(INITIAL_BACKUP_FILE, 'utf8'));
    } catch {
      // recreate below
    }
  }
  const state = await getFullState();
  const payload = buildSnapshotPayload(
    'Ursprungszustand (Auto-Backup)',
    'Automatisch beim ersten Start von Cinnamon Studio gesichert.',
    state,
    null
  );
  payload.id = 'initial-backup';
  payload.isBackup = true;
  fs.writeFileSync(INITIAL_BACKUP_FILE, JSON.stringify(payload, null, 2), 'utf8');
  return payload;
}

function getBuiltinPresets() {
  return [
    {
      id: 'builtin-glass-dock',
      name: 'Obsidian Glass Dock',
      description: 'Schwebendes Glas-Panel über die volle Breite, 46 px Höhe, Pill-Indikator',
      builtin: true,
      accent: '#ff4d6d',
      state: {
        panel: { position: 'bottom', height: 46, autohide: 'false' },
        windows: { buttonLayout: ':minimize,maximize,close', centerNewWindows: true },
        effects: { desktopEffects: true, speed: 1 },
      },
      studioTheme: STUDIO_TEMPLATES.find((t) => t.id === 'obsidian-floating-dock').config,
    },
    {
      id: 'builtin-macos-style',
      name: 'macOS Dark Studio',
      description: 'Panel oben (32px), Fenster-Buttons links (Close/Min/Max), Nordic Glass',
      builtin: true,
      accent: '#88c0d0',
      state: {
        panel: { position: 'top', height: 32, autohide: 'false' },
        windows: { buttonLayout: 'close,minimize,maximize:', centerNewWindows: true },
        effects: { desktopEffects: true, speed: 1 },
      },
      studioTheme: STUDIO_TEMPLATES.find((t) => t.id === 'nordic-frost').config,
    },
    {
      id: 'builtin-cyber-hud',
      name: 'Cyber Neon HUD',
      description: 'Leuchtendes Cyan-Panel mit Auto-Hide (intelligent) & schnellen Animationen',
      builtin: true,
      accent: '#00e5ff',
      state: {
        panel: { position: 'bottom', height: 42, autohide: 'intel' },
        windows: { buttonLayout: ':minimize,maximize,close', centerNewWindows: false },
        effects: { desktopEffects: true, speed: 2 },
      },
      studioTheme: STUDIO_TEMPLATES.find((t) => t.id === 'cyber-neon-cyan').config,
    },
    {
      id: 'builtin-minimal-focus',
      name: 'Minimal Focus',
      description: 'Kompaktes 34px-Panel, keine Desktop-Icons, knackige Animationen',
      builtin: true,
      accent: '#35c470',
      state: {
        panel: { position: 'bottom', height: 34, autohide: 'false' },
        desktopIcons: { show: false },
        effects: { desktopEffects: true, speed: 2 },
      },
      studioTheme: STUDIO_TEMPLATES.find((t) => t.id === 'emerald-matte').config,
    },
  ];
}

function listPresets() {
  ensureDirs();
  const userPresets = [];
  for (const entry of fs.readdirSync(PRESETS_DIR, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    try {
      const data = JSON.parse(fs.readFileSync(path.join(PRESETS_DIR, entry.name), 'utf8'));
      userPresets.push(data);
    } catch {
      // ignore corrupted file
    }
  }
  userPresets.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  let initialBackup = null;
  if (fs.existsSync(INITIAL_BACKUP_FILE)) {
    try {
      initialBackup = JSON.parse(fs.readFileSync(INITIAL_BACKUP_FILE, 'utf8'));
    } catch {
      initialBackup = null;
    }
  }

  return {
    initialBackup,
    userPresets,
    builtinPresets: getBuiltinPresets(),
  };
}

async function createSnapshot(name, description) {
  ensureDirs();
  const state = await getFullState();
  const studioThemes = listStudioThemes();
  const activeStudio = studioThemes.find((t) => t.themeName === state.themes.cinnamon) || null;

  const payload = buildSnapshotPayload(name, description, state, activeStudio);
  // Prevent accidental overwrite if same slug exists
  let filename = `${payload.id}.json`;
  let filePath = path.join(PRESETS_DIR, filename);
  if (fs.existsSync(filePath)) {
    payload.id = `${payload.id}-${Date.now().toString(36).slice(-4)}`;
    filename = `${payload.id}.json`;
    filePath = path.join(PRESETS_DIR, filename);
  }

  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
  return payload;
}

function getStateValue(state, key) {
  const [section, ...rest] = key.split('.');
  let value = state?.[section];
  for (const part of rest) {
    if (value == null) return undefined;
    value = value[part];
  }
  return value;
}

function hasValue(value) {
  return value !== undefined && value !== null && value !== '';
}

async function tryApplySetting(key, value, warnings) {
  if (!hasValue(value)) return;
  try {
    await applySetting(key, value);
  } catch (err) {
    warnings.push(`${key}: ${err?.message || String(err)}`);
  }
}

async function restoreFullState(fullState, legacyState, warnings) {
  const missing = [];
  // Restore all monitor panel arrays first; single-panel keys then patch the primary panel.
  const orderedKeys = [
    ...FULL_STATE_SETTINGS.filter((key) => key.startsWith('panel.raw')),
    ...FULL_STATE_SETTINGS.filter((key) => !key.startsWith('panel.raw')),
  ];

  for (const key of orderedKeys) {
    const fullValue = getStateValue(fullState, key);
    const value = hasValue(fullValue) ? fullValue : getStateValue(legacyState, key);
    if (!hasValue(value)) {
      if (missing.length < 10) missing.push(key);
      continue;
    }
    await tryApplySetting(key, value, warnings);
  }

  if (missing.length) {
    warnings.push(`Fehlende Werte im Backup: ${missing.join(', ')}${missing.length === 10 ? ' …' : ''}`);
  }
}

async function applyLegacyState(st, warnings) {
  for (const [section, values] of Object.entries(st)) {
    if (!values || typeof values !== 'object') continue;
    if (section === 'panel') {
      try {
        await updatePanelSetting(values);
      } catch (err) {
        warnings.push(`panel: ${err?.message || String(err)}`);
      }
      continue;
    }
    for (const [key, value] of Object.entries(values)) {
      await tryApplySetting(`${section}.${key}`, value, warnings);
    }
  }
}

async function applyPresetPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Ungültiges Preset-Format.');
  }

  const warnings = [];
  const st = payload.state || {};

  // 1. Full snapshot (v2) or the curated state of older presets/built-ins.
  if (payload.fullState) {
    await restoreFullState(payload.fullState, st, warnings);
  } else if (Object.keys(st).length) {
    await applyLegacyState(st, warnings);
  }

  // 2. Studio theme CSS (overrides the cinnamon shell theme if present).
  if (payload.studioTheme) {
    try {
      await saveAndApplyStudioTheme(payload.studioTheme, true);
    } catch (err) {
      warnings.push(`Studio-Theme: ${err?.message || String(err)}`);
    }
  }

  return { state: await getFullState(), warnings };
}

async function applyPresetById(id) {
  if (id === 'initial-backup') {
    if (!fs.existsSync(INITIAL_BACKUP_FILE)) {
      throw new Error('Kein Ursprungs-Backup gefunden.');
    }
    const payload = JSON.parse(fs.readFileSync(INITIAL_BACKUP_FILE, 'utf8'));
    return applyPresetPayload(payload);
  }

  const builtin = getBuiltinPresets().find((p) => p.id === id);
  if (builtin) {
    return applyPresetPayload(builtin);
  }

  const filePath = path.join(PRESETS_DIR, `${sanitizeId(id)}.json`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Preset '${id}' nicht gefunden.`);
  }
  const payload = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return applyPresetPayload(payload);
}

function deletePreset(id) {
  const filePath = path.join(PRESETS_DIR, `${sanitizeId(id)}.json`);
  if (!fs.existsSync(filePath)) {
    throw new Error('Preset nicht gefunden.');
  }
  fs.unlinkSync(filePath);
  return true;
}

function importPresetFromFile(filePath) {
  ensureDirs();
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!raw.state && !raw.fullState && !raw.studioTheme) {
    throw new Error('Datei enthält kein gültiges Cinnamon-Studio-Preset.');
  }
  raw.id = sanitizeId(raw.name || path.basename(filePath, '.json')) + '-' + Date.now().toString(36).slice(-3);
  raw.builtin = false;
  raw.createdAt = raw.createdAt || new Date().toISOString();
  fs.writeFileSync(path.join(PRESETS_DIR, `${raw.id}.json`), JSON.stringify(raw, null, 2), 'utf8');
  return raw;
}

function exportPresetToFile(id, targetFilePath) {
  let payload;
  if (id === 'initial-backup') {
    payload = JSON.parse(fs.readFileSync(INITIAL_BACKUP_FILE, 'utf8'));
  } else {
    const builtin = getBuiltinPresets().find((p) => p.id === id);
    payload = builtin || JSON.parse(fs.readFileSync(path.join(PRESETS_DIR, `${sanitizeId(id)}.json`), 'utf8'));
  }
  fs.writeFileSync(targetFilePath, JSON.stringify(payload, null, 2), 'utf8');
  return true;
}

module.exports = {
  FULL_STATE_SETTINGS,
  buildSnapshotPayload,
  applyPresetPayload,
  ensureInitialBackup,
  listPresets,
  createSnapshot,
  applyPresetById,
  deletePreset,
  importPresetFromFile,
  exportPresetToFile,
};
