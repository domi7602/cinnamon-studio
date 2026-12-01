const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cinnamonStudio', {
  // Window chrome
  minimize: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
  close: () => ipcRenderer.invoke('window:close'),
  onMaximizedChange: (cb) => ipcRenderer.on('window:maximized', (_ev, isMax) => cb(isMax)),

  // Cinnamon state & catalogs
  bootstrap: () => ipcRenderer.invoke('cinnamon:bootstrap'),
  getState: () => ipcRenderer.invoke('cinnamon:getState'),
  setSetting: (key, value) => ipcRenderer.invoke('cinnamon:setSetting', key, value),
  reloadTheme: (themeName) => ipcRenderer.invoke('cinnamon:reloadTheme', themeName),
  rescanThemes: () => ipcRenderer.invoke('cinnamon:rescanThemes'),

  // Live Theme Studio
  previewStudioCss: (config) => ipcRenderer.invoke('studio:previewCss', config),
  applyStudioTheme: (config, applyNow = true) =>
    ipcRenderer.invoke('studio:applyTheme', config, applyNow),
  deleteStudioTheme: (themeName) => ipcRenderer.invoke('studio:deleteTheme', themeName),
  openThemesFolder: () => ipcRenderer.invoke('studio:openThemesFolder'),

  // Wallpapers
  listWallpapers: () => ipcRenderer.invoke('wallpapers:list'),
  pickWallpaperFolder: () => ipcRenderer.invoke('wallpapers:pickFolder'),
  removeWallpaperFolder: (dirPath) => ipcRenderer.invoke('wallpapers:removeFolder', dirPath),
  pickWallpaperImage: () => ipcRenderer.invoke('wallpapers:pickImage'),
  onWallpaperThumbsReady: (cb) => {
    const listener = (_ev, data) => cb(data);
    ipcRenderer.on('wallpapers:thumbs-ready', listener);
    return () => ipcRenderer.removeListener('wallpapers:thumbs-ready', listener);
  },

  // Presets & Snapshots
  listPresets: () => ipcRenderer.invoke('presets:list'),
  createSnapshot: (name, description) => ipcRenderer.invoke('presets:create', name, description),
  applyPreset: (id) => ipcRenderer.invoke('presets:apply', id),
  deletePreset: (id) => ipcRenderer.invoke('presets:delete', id),
  importPreset: () => ipcRenderer.invoke('presets:import'),
  exportPreset: (id, suggestedName) => ipcRenderer.invoke('presets:export', id, suggestedName),
});
