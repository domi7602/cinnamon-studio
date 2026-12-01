const test = require('node:test');
const assert = require('node:assert/strict');

const applied = [];
const cinnamonPath = require.resolve('../src/main/cinnamon');
require.cache[cinnamonPath] = {
  id: cinnamonPath,
  filename: cinnamonPath,
  loaded: true,
  exports: {
    getFullState: async () => ({}),
    applySetting: async (key, value) => {
      applied.push([key, value]);
      if (key === 'themes.wm') throw new Error('WM-Theme nicht verfügbar');
    },
    updatePanelSetting: async () => {},
    reloadCinnamonTheme: async () => {},
  },
};

const { applyPresetPayload, FULL_STATE_SETTINGS } = require('../src/main/presets');

test('full snapshots restore every setting and report failures', async () => {
  const fullState = {};
  for (const key of FULL_STATE_SETTINGS) {
    const [section, name] = key.split('.');
    fullState[section] ||= {};
    fullState[section][name] = key.startsWith('panel.raw') ? ['1:0:bottom'] : 'value';
  }
  fullState.themes.cinnamon = 'Mint-Y-Dark';
  fullState.themes.wm = 'Missing-WM';
  const result = await applyPresetPayload({ fullState });

  assert.ok(applied.some(([key, value]) => key === 'themes.cinnamon' && value === 'Mint-Y-Dark'));
  assert.ok(applied.some(([key, value]) => key === 'panel.rawEnabled' && value[0] === '1:0:bottom'));
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /themes\.wm.*WM-Theme nicht verfügbar/);
});
