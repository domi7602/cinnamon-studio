(() => {
  const api = window.cinnamonStudio;

  const ACCENT_SWATCHES = [
    '#e82127', '#ff4d6d', '#f59e0b', '#35c470',
    '#14b8a6', '#00e5ff', '#3b82f6', '#8b5cf6', '#ec4899',
  ];

  const HOTCORNER_LABELS = [
    'Oben links',
    'Oben rechts',
    'Unten links',
    'Unten rechts',
  ];

  const appState = {
    cinnamon: null,
    catalogs: null,
    sysInfo: null,
    studioTemplates: [],
    savedStudioThemes: [],
    studioConfig: null,
    presets: { initialBackup: null, userPresets: [], builtinPresets: [] },
    wallpapers: { items: [], customDirs: [], loaded: false },
    activeSection: 'overview',
    activeThemeTab: 'cinnamon',
    themeSearch: '',
    wpSearch: '',
    wpGroup: 'Alle',
    overviewMenuOpen: true,
    studioPreviewMenu: true,
    studioPreviewNotif: true,
  };

  // --- Helpers ---
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function hexToRgbTuple(hex) {
    const clean = String(hex || '#e82127').replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
    const n = parseInt(full, 16);
    if (Number.isNaN(n)) return [232, 33, 39];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgbaStr(hex, alpha) {
    const [r, g, b] = hexToRgbTuple(hex);
    return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, Number(alpha))).toFixed(2)})`;
  }

  function setAppAccent(hex) {
    if (!hex) return;
    const [r, g, b] = hexToRgbTuple(hex);
    document.documentElement.style.setProperty('--accent', hex);
    document.documentElement.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
  }

  function fileUriToPath(uri) {
    return window.CinnamonStudioPaths.fileUriToPath(uri);
  }

  function toStudioImgUrl(filePath) {
    if (!filePath) return '';
    return `studio-img://local/?path=${encodeURIComponent(filePath)}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(message, isError = false) {
    const stack = $('#toast-stack');
    const el = document.createElement('div');
    el.className = `toast${isError ? ' error' : ''}`;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = 'all 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 2900);
  }

  function showWarnings(warnings) {
    if (!warnings?.length) return;
    console.warn('Cinnamon Studio: Preset teilweise angewendet', warnings);
    const preview = warnings.slice(0, 2).join(' · ');
    const more = warnings.length > 2 ? ` (+${warnings.length - 2} weitere)` : '';
    toast(`Teilweise angewendet: ${preview}${more}`, true);
  }

  function parsePangoFont(fontStr) {
    const parts = String(fontStr || 'Ubuntu 10').trim().split(/\s+/);
    const last = parts[parts.length - 1];
    const size = /^\d+(\.\d+)?$/.test(last) ? Number(last) : 10;
    const familyAndStyle = /^\d+(\.\d+)?$/.test(last) ? parts.slice(0, -1).join(' ') : parts.join(' ');
    const styleWords = new Set(['Bold', 'Medium', 'Light', 'Italic', 'Regular', 'SemiBold', 'Thin', 'Black']);
    const famParts = familyAndStyle.split(/\s+/);
    const styles = [];
    while (famParts.length > 1 && styleWords.has(famParts[famParts.length - 1])) {
      styles.unshift(famParts.pop());
    }
    return {
      family: famParts.join(' ') || 'Ubuntu',
      style: styles.join(' '),
      size: Math.round(size),
    };
  }

  function formatPangoFont(family, style, size) {
    return [family, style, Math.max(7, Math.min(28, Number(size) || 10))].filter(Boolean).join(' ');
  }

  function debounce(fn, delay = 180) {
    let t = null;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), delay);
    };
  }

  async function applySettingLive(key, value, successMsg) {
    try {
      appState.cinnamon = await api.setSetting(key, value);
      refreshUI();
      if (successMsg) toast(successMsg);
    } catch (err) {
      toast(`Fehler: ${err.message || err}`, true);
    }
  }

  // --- Interactive Desktop Preview Renderer ---
  function renderDesktopStage(container, { useStudioDraft = false, showMenu = true, showNotif = false } = {}) {
    if (!container || !appState.cinnamon) return;
    const st = appState.cinnamon;
    const panel = st.panel;

    // Resolve visual style from either Studio Draft or currently active Cinnamon theme
    let styleCfg;
    if (useStudioDraft && appState.studioConfig) {
      styleCfg = appState.studioConfig;
    } else {
      const activeStudio = appState.savedStudioThemes.find((t) => t.themeName === st.themes.cinnamon);
      if (activeStudio) {
        styleCfg = activeStudio;
      } else {
        const themeMeta = appState.catalogs?.cinnamonThemes?.find((t) => t.name === st.themes.cinnamon);
        const isDark = themeMeta ? themeMeta.isDark : true;
        styleCfg = {
          accentColor: themeMeta?.accent || '#e82127',
          panelBg: isDark ? '#1d1d21' : '#e6e8ef',
          panelOpacity: 0.94,
          panelText: isDark ? '#eef1f8' : '#1b1f29',
          panelFloating: false,
          panelMargin: 0,
          panelRadius: 0,
          panelBorder: true,
          panelBorderColor: isDark ? '#ffffff' : '#000000',
          panelBorderOpacity: 0.1,
          panelShadow: true,
          menuBg: isDark ? '#222226' : '#f4f5f8',
          menuOpacity: 0.96,
          menuRadius: 8,
          activeIndicator: 'underline',
          baseVariant: isDark ? 'dark' : 'light',
        };
      }
    }

    const wpPath = fileUriToPath(st.background.pictureUri);
    const nativeSize = ['centered', 'wallpaper'].includes(st.background.pictureOptions);
    const wpUrl = wpPath && api.desktopPreviewUrl && !nativeSize
      ? api.desktopPreviewUrl(wpPath)
      : toStudioImgUrl(wpPath);
    container.style.backgroundColor = st.background.primaryColor || '#121520';
    container.style.backgroundImage = wpUrl ? `url("${wpUrl}")` : 'none';

    const bgSizeMap = {
      zoom: 'cover',
      stretched: '100% 100%',
      scaled: 'contain',
      centered: 'auto',
      spanned: 'cover',
      wallpaper: 'auto',
    };
    container.style.backgroundSize = bgSizeMap[st.background.pictureOptions] || 'cover';
    container.style.backgroundRepeat = st.background.pictureOptions === 'wallpaper' ? 'repeat' : 'no-repeat';

    const pos = panel.position || 'bottom';
    const isVertical = pos === 'left' || pos === 'right';
    const scaledPanelSize = Math.max(22, Math.min(48, Math.round((panel.height || 40) * 0.72)));
    const margin = styleCfg.panelFloating ? Math.round((styleCfg.panelMargin ?? 6) * 0.85) : 0;
    const radius = styleCfg.panelFloating ? Math.min(18, Math.round((styleCfg.panelRadius ?? 10) * 0.85)) : 0;
    const endMargin = styleCfg.panelFullLength ? 0 : margin;
    const panelMargin = isVertical ? `${endMargin}px ${margin}px` : `${margin}px ${endMargin}px`;

    const panelStyles = [
      `background: ${rgbaStr(styleCfg.panelBg, styleCfg.panelOpacity)}`,
      `color: ${styleCfg.panelText}`,
      isVertical ? `width: ${scaledPanelSize}px` : `height: ${scaledPanelSize}px`,
      styleCfg.panelFloating ? `margin: ${panelMargin}` : '',
      styleCfg.panelFloating ? `border-radius: ${styleCfg.panelFullLength ? 0 : radius}px` : '',
      styleCfg.panelBorder
        ? `border: 1px solid ${rgbaStr(styleCfg.panelBorderColor, styleCfg.panelBorderOpacity)}`
        : 'border: none',
      styleCfg.panelShadow ? 'box-shadow: 0 6px 18px rgba(0,0,0,0.45)' : 'box-shadow: none',
    ]
      .filter(Boolean)
      .join(';');

    const activeBtnStyle = (() => {
      if (styleCfg.activeIndicator === 'pill') {
        return `background:${rgbaStr(styleCfg.accentColor, 0.28)};border:1px solid ${rgbaStr(styleCfg.accentColor, 0.75)};border-radius:${Math.max(5, Math.min(10, radius))}px;`;
      }
      if (styleCfg.activeIndicator === 'glow') {
        return `background:${rgbaStr(styleCfg.accentColor, 0.25)};border-bottom:2px solid ${styleCfg.accentColor};box-shadow:0 0 10px ${rgbaStr(styleCfg.accentColor, 0.65)};border-radius:6px;`;
      }
      return `background:${rgbaStr(styleCfg.accentColor, 0.14)};border-bottom:2px solid ${styleCfg.accentColor};border-radius:4px;`;
    })();

    const isLeftButtons = String(st.windows.buttonLayout || '').startsWith('close');
    const isLightWindow = styleCfg.baseVariant === 'light' || st.themes.colorScheme === 'prefer-light';

    // Desktop icons preview
    const iconsHtml = st.desktopIcons.show
      ? `<div class="stage-icons" style="${pos === 'left' ? `left:${scaledPanelSize + margin + 12}px` : ''};${pos === 'top' ? `top:${scaledPanelSize + margin + 12}px` : ''}">
          ${st.desktopIcons.home ? '<div class="stage-icon"><div class="stage-icon-glyph">⌂</div><span>Home</span></div>' : ''}
          ${st.desktopIcons.computer ? '<div class="stage-icon"><div class="stage-icon-glyph">▣</div><span>Computer</span></div>' : ''}
          ${st.desktopIcons.volumes ? '<div class="stage-icon"><div class="stage-icon-glyph">⛁</div><span>SSD</span></div>' : ''}
          ${st.desktopIcons.trash ? '<div class="stage-icon"><div class="stage-icon-glyph">⌫</div><span>Papierkorb</span></div>' : ''}
        </div>`
      : '';

    // Menu popup positioning
    const menuPosStyle =
      pos === 'top'
        ? `top:${scaledPanelSize + margin + 8}px;left:${endMargin + 10}px;`
        : pos === 'right'
        ? `bottom:12px;right:${scaledPanelSize + margin + 8}px;`
        : pos === 'left'
        ? `top:12px;left:${scaledPanelSize + margin + 8}px;`
        : `bottom:${scaledPanelSize + margin + 8}px;left:${endMargin + 10}px;`;

    const menuHtml = showMenu
      ? `<div class="stage-menu" style="${menuPosStyle}background:${rgbaStr(styleCfg.menuBg, styleCfg.menuOpacity)};color:${styleCfg.panelText};border-radius:${Math.min(18, styleCfg.menuRadius || 10)}px;border:1px solid ${rgbaStr(styleCfg.panelBorderColor, Math.max(0.1, styleCfg.panelBorderOpacity || 0.12))}">
          <div class="stage-menu-search" style="border:1px solid ${styleCfg.accentColor}">⌕ Suchen…</div>
          <div class="stage-menu-item active" style="background:${rgbaStr(styleCfg.accentColor, 0.36)}">✦ Cinnamon Studio</div>
          <div class="stage-menu-item">▤ Dateien (Nemo)</div>
          <div class="stage-menu-item">❯_ Terminal</div>
          <div class="stage-menu-item">⚙ Systemeinstellungen</div>
        </div>`
      : '';

    const notifHtml = showNotif
      ? `<div class="stage-notif" style="${pos === 'top' ? `top:${scaledPanelSize + margin + 10}px` : ''};background:${rgbaStr(styleCfg.menuBg, styleCfg.menuOpacity)};color:${styleCfg.panelText};border-radius:${Math.min(18, styleCfg.menuRadius || 10)}px;border:1px solid ${rgbaStr(styleCfg.panelBorderColor, Math.max(0.1, styleCfg.panelBorderOpacity || 0.12))}">
          <strong>Lautstärke</strong>
          <span style="opacity:0.75">Sony ULT WEAR · 72%</span>
          <div class="stage-notif-bar"><div class="stage-notif-fill" style="background:${styleCfg.accentColor}"></div></div>
        </div>`
      : '';

    const now = new Date();
    const clockText = st.interface.clock24h
      ? now.toLocaleTimeString('de-DE', {
          hour: '2-digit',
          minute: '2-digit',
          second: st.interface.clockSeconds ? '2-digit' : undefined,
        })
      : now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

    const windowHtml = `
      <div class="stage-window${isLightWindow ? ' light' : ''}">
        <div class="stage-win-header${isLeftButtons ? ' left-buttons' : ''}">
          <span>Nemo — Home</span>
          <div class="stage-win-btns">
            ${isLeftButtons
              ? '<i class="close"></i><i class="min"></i><i class="max"></i>'
              : '<i class="min"></i><i class="max"></i><i class="close"></i>'}
          </div>
        </div>
        <div class="stage-win-body">
          <div class="stage-win-bar accent" style="background:${styleCfg.accentColor}"></div>
          <div class="stage-win-bar"></div>
          <div class="stage-win-cards">
            <div class="stage-win-tile"></div>
            <div class="stage-win-tile"></div>
          </div>
        </div>
      </div>`;

    const panelHtml = `
      <div class="stage-panel pos-${pos}" style="${panelStyles}">
        <div class="stage-panel-group">
          <div class="stage-panel-btn" data-stage-menu-toggle="1" style="background:${rgbaStr(styleCfg.accentColor, 0.25)};color:${styleCfg.panelText}">
            <span style="color:${styleCfg.accentColor}">◈</span>${isVertical ? '' : ' Menü'}
          </div>
          <div class="stage-panel-btn" style="${activeBtnStyle}">
            <span>✦</span>${isVertical ? '' : ' Studio'}
          </div>
          <div class="stage-panel-btn" style="opacity:0.75">
            <span>▤</span>${isVertical ? '' : ' Nemo'}
          </div>
        </div>
        <div class="stage-panel-group">
          <span class="stage-panel-clock">${escapeHtml(clockText)}</span>
        </div>
      </div>`;

    container.innerHTML = `${iconsHtml}${windowHtml}${menuHtml}${notifHtml}${panelHtml}`;

    const menuToggle = container.querySelector('[data-stage-menu-toggle]');
    if (menuToggle && !useStudioDraft) {
      menuToggle.addEventListener('click', () => {
        appState.overviewMenuOpen = !appState.overviewMenuOpen;
        renderDesktopStage(container, { useStudioDraft: false, showMenu: appState.overviewMenuOpen, showNotif: false });
      });
    }
  }

  // --- Overview Section ---
  function renderOverview() {
    const st = appState.cinnamon;
    if (!st) return;

    renderDesktopStage($('#overview-stage'), {
      useStudioDraft: false,
      showMenu: appState.overviewMenuOpen,
      showNotif: false,
    });

    const stats = [
      { label: 'Cinnamon Shell', value: st.themes.cinnamon || 'Standard', jump: 'themes' },
      { label: 'GTK & Icons', value: `${st.themes.gtk} · ${st.themes.icon}`, jump: 'themes' },
      { label: 'Panel', value: `${st.panel.position.toUpperCase()} · ${st.panel.height} px`, jump: 'panel' },
      { label: 'Fenster & Schrift', value: `${st.fonts.interface} · ${st.windows.numWorkspaces} WS`, jump: 'panel' },
    ];

    $('#overview-stats').innerHTML = stats
      .map(
        (item) => `
      <div class="stat-tile" data-jump="${item.jump}">
        <div class="stat-label">${escapeHtml(item.label)}</div>
        <div class="stat-value" title="${escapeHtml(item.value)}">${escapeHtml(item.value)}</div>
      </div>`
      )
      .join('');

    $('#overview-quick-presets').innerHTML = appState.presets.builtinPresets
      .map(
        (p) => `
      <button class="quick-preset-card" data-apply-preset="${escapeHtml(p.id)}">
        <div class="quick-preset-top">
          <span class="color-dot" style="background:${p.accent || '#e82127'};color:${p.accent || '#e82127'}"></span>
          <strong>${escapeHtml(p.name)}</strong>
        </div>
        <p class="muted small">${escapeHtml(p.description)}</p>
      </button>`
      )
      .join('');
  }

  // --- Live Theme Studio Section ---
  function syncStudioInputsFromConfig() {
    const cfg = appState.studioConfig;
    if (!cfg) return;

    $('#st-themeName').value = cfg.themeName;
    $('#st-baseVariant').value = cfg.baseVariant;

    const colorKeys = ['accentColor', 'panelBg', 'menuBg', 'panelText', 'panelBorderColor'];
    for (const k of colorKeys) {
      const inp = $(`#st-${k}`);
      const val = $(`#st-${k}-val`);
      if (inp) inp.value = cfg[k];
      if (val) val.textContent = cfg[k];
    }

    $('#st-panelFloating').checked = Boolean(cfg.panelFloating);
    $('#st-panelFullLength').checked = Boolean(cfg.panelFullLength);
    $('#st-panelFullLength').disabled = !cfg.panelFloating;
    $('#st-panelBorder').checked = Boolean(cfg.panelBorder);
    $('#st-panelShadow').checked = Boolean(cfg.panelShadow);

    $('#st-panelOpacity').value = cfg.panelOpacity;
    $('#st-panelOpacity-val').textContent = `${Math.round(cfg.panelOpacity * 100)}%`;

    $('#st-panelMargin').value = cfg.panelMargin;
    $('#st-panelMargin-val').textContent = `${cfg.panelMargin} px`;

    $('#st-panelRadius').value = cfg.panelRadius;
    $('#st-panelRadius-val').textContent = `${cfg.panelRadius} px`;

    $('#st-menuOpacity').value = cfg.menuOpacity;
    $('#st-menuOpacity-val').textContent = `${Math.round(cfg.menuOpacity * 100)}%`;

    $('#st-menuRadius').value = cfg.menuRadius;
    $('#st-menuRadius-val').textContent = `${cfg.menuRadius} px`;

    $('#st-panelBorderOpacity').value = cfg.panelBorderOpacity;
    $('#st-panelBorderOpacity-val').textContent = `${Math.round(cfg.panelBorderOpacity * 100)}%`;

    $('#st-customCss').value = cfg.customCss || '';

    $$('#st-indicator-group .seg-card').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.indicator === cfg.activeIndicator);
    });

    setAppAccent(cfg.accentColor);
    renderDesktopStage($('#studio-stage'), {
      useStudioDraft: true,
      showMenu: appState.studioPreviewMenu,
      showNotif: appState.studioPreviewNotif,
    });
  }

  function renderStudioLists() {
    $('#studio-accent-swatches').innerHTML = ACCENT_SWATCHES.map(
      (hex) => `<button class="swatch" data-swatch="${hex}" style="background:${hex}" title="${hex}"></button>`
    ).join('');

    $('#studio-templates').innerHTML = appState.studioTemplates
      .map(
        (t) => `
      <button class="template-pill" data-template-id="${escapeHtml(t.id)}" title="${escapeHtml(t.description)}">
        <span class="color-dot" style="background:${t.config.accentColor};color:${t.config.accentColor}"></span>
        ${escapeHtml(t.label)}
      </button>`
      )
      .join('');

    const savedWrap = $('#studio-saved-wrap');
    if (appState.savedStudioThemes.length === 0) {
      savedWrap.style.display = 'none';
    } else {
      savedWrap.style.display = 'block';
      $('#studio-saved-list').innerHTML = appState.savedStudioThemes
        .map(
          (t) => `
        <div class="saved-pill-wrap">
          <button data-load-studio="${escapeHtml(t.themeName)}">
            <span class="color-dot" style="display:inline-block;width:8px;height:8px;margin-right:5px;background:${t.accentColor};color:${t.accentColor}"></span>
            ${escapeHtml(t.themeName)}
          </button>
          <button class="del-x" data-del-studio="${escapeHtml(t.themeName)}" title="Studio-Theme löschen">✕</button>
        </div>`
        )
        .join('');
    }
  }

  // --- Themes & Fonts Section ---
  function renderThemesSection() {
    const st = appState.cinnamon;
    const cat = appState.catalogs;
    if (!st || !cat) return;

    const q = appState.themeSearch.trim().toLowerCase();

    $$('#color-scheme-seg button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.value === st.themes.colorScheme);
    });

    const renderGrid = (items, activeName, settingKey, kind) => {
      const filtered = q ? items.filter((i) => i.name.toLowerCase().includes(q)) : items;
      if (!filtered.length) {
        return `<p class="muted">Keine Einträge für „${escapeHtml(q)}“ gefunden.</p>`;
      }
      return filtered
        .map((item) => {
          const isActive = item.name === activeName;
          const dotColor = item.accent || (item.isDark ? '#64748b' : '#cbd5e1');
          return `
          <button class="theme-card${isActive ? ' active' : ''}" data-setting-key="${settingKey}" data-setting-val="${escapeHtml(item.name)}">
            <div class="theme-card-top">
              <span class="theme-card-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
              <span class="color-dot" style="background:${dotColor};color:${dotColor}"></span>
            </div>
            <div class="theme-badges">
              ${item.isStudio ? '<span class="mini-tag studio">Studio</span>' : ''}
              ${item.isUser ? '<span class="mini-tag">Benutzer</span>' : '<span class="mini-tag">System</span>'}
              ${kind !== 'icon' ? `<span class="mini-tag">${item.isDark ? 'Dunkel' : 'Hell'}</span>` : ''}
            </div>
          </button>`;
        })
        .join('');
    };

    $('#count-cinnamon').textContent = cat.cinnamonThemes.length;
    $('#count-gtk').textContent = cat.gtkThemes.length;
    $('#count-icon').textContent = cat.icons.length;
    $('#count-cursor').textContent = cat.cursors.length;

    $('#grid-cinnamon').innerHTML = renderGrid(cat.cinnamonThemes, st.themes.cinnamon, 'themes.cinnamon', 'cinnamon');
    $('#grid-gtk').innerHTML = renderGrid(cat.gtkThemes, st.themes.gtk, 'themes.gtk', 'gtk');
    $('#grid-icon').innerHTML = renderGrid(cat.icons, st.themes.icon, 'themes.icon', 'icon');
    $('#grid-cursor').innerHTML = renderGrid(cat.cursors, st.themes.cursor, 'themes.cursor', 'cursor');

    $('#cursor-size-range').value = st.themes.cursorSize;
    $('#cursor-size-val').textContent = `${st.themes.cursorSize} px`;

    // Fonts
    const populateFontSelect = (selectEl, currentFontStr, sizeEl) => {
      const parsed = parsePangoFont(currentFontStr);
      if (selectEl.options.length === 0) {
        const opts = cat.fonts.map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join('');
        selectEl.innerHTML = opts;
      }
      if (!cat.fonts.includes(parsed.family)) {
        const opt = document.createElement('option');
        opt.value = parsed.family;
        opt.textContent = parsed.family;
        selectEl.prepend(opt);
      }
      selectEl.value = parsed.family;
      selectEl.dataset.style = parsed.style;
      sizeEl.value = parsed.size;
    };

    populateFontSelect($('#font-interface-family'), st.fonts.interface, $('#font-interface-size'));
    populateFontSelect($('#font-titlebar-family'), st.fonts.titlebar, $('#font-titlebar-size'));
    populateFontSelect($('#font-desktop-family'), st.fonts.desktop, $('#font-desktop-size'));

    $('#text-scaling-range').value = st.fonts.textScaling;
    $('#text-scaling-val').textContent = `${Number(st.fonts.textScaling).toFixed(2)}×`;
  }

  // --- Panel & Windows Section ---
  function renderPanelSection() {
    const st = appState.cinnamon;
    if (!st) return;

    $$('#panel-pos-grid .pos-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.pos === st.panel.position);
    });

    $('#panel-height-range').value = st.panel.height;
    $('#panel-height-val').textContent = `${st.panel.height} px`;

    $('#panel-show-delay').value = st.panel.showDelay;
    $('#panel-show-delay-val').textContent = `${st.panel.showDelay} ms`;

    $('#panel-hide-delay').value = st.panel.hideDelay;
    $('#panel-hide-delay-val').textContent = `${st.panel.hideDelay} ms`;

    $$('#panel-autohide-seg button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.value === st.panel.autohide);
    });

    $('#toggle-panel-edit').checked = Boolean(st.panel.editMode);

    $$('#button-layout-cards .layout-card').forEach((card) => {
      card.classList.toggle('active', card.dataset.layout === st.windows.buttonLayout);
    });

    $('#win-dblclick').value = st.windows.dblClickTitlebar;
    $('#win-midclick').value = st.windows.midClickTitlebar;
    $('#win-focus').value = st.windows.focusMode;
    $('#win-workspaces').value = st.windows.numWorkspaces;

    $('#muffin-center').checked = Boolean(st.windows.centerNewWindows);
    $('#muffin-tiling').checked = Boolean(st.windows.edgeTiling);
    $('#muffin-unredirect').checked = Boolean(st.windows.unredirectFullscreen);
    $('#muffin-cycle').checked = Boolean(st.windows.workspaceCycle);
  }

  // --- Effects, Hot Corners & Desktop Section ---
  function renderEffectsSection() {
    const st = appState.cinnamon;
    if (!st) return;

    $('#eff-desktop').checked = Boolean(st.effects.desktopEffects);
    $('#eff-dialogs').checked = Boolean(st.effects.dialogs);
    $('#eff-menus').checked = Boolean(st.effects.menus);
    $('#iface-animations').checked = Boolean(st.interface.enableAnimations);

    $$('#eff-speed-seg button').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.value) === Number(st.effects.speed));
    });

    $('#eff-alttab').value = st.effects.alttabStyle;

    // Desktop Icons & Clock
    $('#desk-show').checked = Boolean(st.desktopIcons.show);
    $('#desk-computer').checked = Boolean(st.desktopIcons.computer);
    $('#desk-home').checked = Boolean(st.desktopIcons.home);
    $('#desk-trash').checked = Boolean(st.desktopIcons.trash);
    $('#desk-volumes').checked = Boolean(st.desktopIcons.volumes);
    $('#desk-network').checked = Boolean(st.desktopIcons.network);

    $('#clock-24h').checked = Boolean(st.interface.clock24h);
    $('#clock-date').checked = Boolean(st.interface.clockDate);
    $('#clock-seconds').checked = Boolean(st.interface.clockSeconds);

    // Hot Corners
    const corners = st.effects.hotcorners || [];
    $('#hotcorners-grid').innerHTML = corners
      .map(
        (c, idx) => `
      <div class="hotcorner-card${c.enabled ? ' enabled' : ''}" data-corner-idx="${idx}">
        <div class="toggle-row">
          <strong>${HOTCORNER_LABELS[idx]}</strong>
          <label class="switch">
            <input type="checkbox" data-hc-enabled="${idx}" ${c.enabled ? 'checked' : ''} />
            <span class="slider"></span>
          </label>
        </div>
        <div class="form-grid two-col">
          <label class="field">
            <span>Aktion</span>
            <select data-hc-action="${idx}">
              <option value="expo" ${c.action === 'expo' ? 'selected' : ''}>Arbeitsflächen (Expo)</option>
              <option value="scale" ${c.action === 'scale' ? 'selected' : ''}>Alle Fenster (Scale)</option>
              <option value="desktop" ${c.action === 'desktop' ? 'selected' : ''}>Desktop anzeigen</option>
            </select>
          </label>
          <label class="field">
            <span>Verzögerung (ms)</span>
            <input type="number" min="0" max="1000" step="50" data-hc-delay="${idx}" value="${c.delay}" />
          </label>
        </div>
      </div>`
      )
      .join('');
  }

  // --- Wallpapers Section ---
  async function ensureWallpapersLoaded() {
    if (appState.wallpapers.loading) return;
    if (appState.wallpapers.loaded) {
      if (appState.activeSection === 'wallpapers') renderSection('wallpapers');
      return;
    }
    appState.wallpapers.loading = true;
    try {
      const res = await api.listWallpapers();
      appState.wallpapers = { ...res, loaded: true, loading: false };
      if (appState.activeSection === 'wallpapers') renderSection('wallpapers');
    } catch (err) {
      appState.wallpapers.loading = false;
      toast(`Wallpaper konnten nicht geladen werden: ${err.message}`, true);
    }
  }

  function updateWallpaperThumbnails(data) {
    appState.wallpapers = { ...appState.wallpapers, ...data, loaded: true, loading: false };
    if (appState.activeSection !== 'wallpapers') {
      dirtySections.add('wallpapers');
      return;
    }

    const byUri = new Map((data.items || []).map((item) => [item.uri, item]));
    for (const card of $$('#wallpaper-grid .wp-card')) {
      const item = byUri.get(card.dataset.wpUri);
      if (!item?.thumbPath) continue;
      const src = toStudioImgUrl(item.thumbPath);
      const existing = card.querySelector('img.wp-thumb');
      if (existing) {
        if (existing.src !== src) existing.src = src;
        continue;
      }
      const placeholder = card.querySelector('.wp-thumb-pending');
      if (!placeholder) continue;
      const img = document.createElement('img');
      img.className = 'wp-thumb';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = src;
      img.alt = item.name || '';
      placeholder.replaceWith(img);
    }
    dirtySections.delete('wallpapers');
  }

  function renderWallpapersSection() {
    const st = appState.cinnamon;
    if (!st) return;

    $('#wp-options').value = st.background.pictureOptions || 'zoom';
    $('#wp-primary-color').value = st.background.primaryColor || '#000000';

    const items = appState.wallpapers.items || [];
    const groups = ['Alle', ...Array.from(new Set(items.map((i) => i.group)))];

    $('#wp-groups').innerHTML = groups
      .map(
        (g) =>
          `<button class="filter-pill${appState.wpGroup === g ? ' active' : ''}" data-wp-group="${escapeHtml(g)}">${escapeHtml(g)}</button>`
      )
      .join('');

    const q = appState.wpSearch.trim().toLowerCase();
    const activePath = fileUriToPath(st.background.pictureUri);

    const filtered = items.filter((item) => {
      if (appState.wpGroup !== 'Alle' && item.group !== appState.wpGroup) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.group.toLowerCase().includes(q)) return false;
      return true;
    });

    if (!filtered.length) {
      $('#wallpaper-grid').innerHTML = `<p class="muted">Keine Wallpaper in dieser Ansicht gefunden.</p>`;
      return;
    }

    $('#wallpaper-grid').innerHTML = filtered
      .map((wp) => {
        const isActive = wp.path === activePath;
        const previewUrl = wp.previewUrl || toStudioImgUrl(wp.thumbPath);
        const preview = previewUrl
          ? `<img class="wp-thumb" loading="lazy" decoding="async" src="${escapeHtml(previewUrl)}" alt="${escapeHtml(wp.name)}" />`
          : '<div class="wp-thumb wp-thumb-pending"><span>Vorschau…</span></div>';
        return `
        <div class="wp-card${isActive ? ' active' : ''}" data-wp-uri="${escapeHtml(wp.uri)}" title="${escapeHtml(wp.path)}">
          ${isActive ? '<span class="wp-active-badge">Aktiv</span>' : ''}
          ${preview}
          <div class="wp-meta">
            <span class="wp-name">${escapeHtml(wp.name)}</span>
            <span class="mini-tag">${escapeHtml(wp.group)}</span>
          </div>
        </div>`;
      })
      .join('');
  }

  // --- Presets & Snapshots Section ---
  function renderPresetsSection() {
    const { initialBackup, builtinPresets, userPresets } = appState.presets;

    if (initialBackup?.createdAt) {
      const dt = new Date(initialBackup.createdAt).toLocaleString('de-DE');
      const legacyNote = initialBackup.fullState
        ? ''
        : ' · Hinweis: Dieses Backup stammt von einer älteren Version und enthält nicht alle Einstellungen.';
      $('#backup-meta').textContent = `Gesichert am ${dt} · Shell: ${initialBackup.state?.themes?.cinnamon || '—'}, GTK: ${initialBackup.state?.themes?.gtk || '—'}${legacyNote}`;
    }

    const renderPresetCard = (p, isUser) => {
      const accent = p.accent || p.studioTheme?.accentColor || '#e82127';
      const dateStr = p.createdAt ? new Date(p.createdAt).toLocaleString('de-DE') : 'Kuratiertes Profil';
      return `
      <div class="preset-card">
        <div>
          <div class="quick-preset-top">
            <span class="color-dot" style="background:${accent};color:${accent}"></span>
            <strong>${escapeHtml(p.name)}</strong>
          </div>
          <p class="muted small" style="margin-top:4px">${escapeHtml(p.description || 'Komplettes Cinnamon-Setup')}</p>
          <p class="muted small" style="margin-top:6px;opacity:0.7">${escapeHtml(dateStr)}</p>
        </div>
        <div class="preset-card-actions">
          <button class="btn primary sm" data-apply-preset="${escapeHtml(p.id)}">Anwenden</button>
          <button class="btn secondary sm" data-export-preset="${escapeHtml(p.id)}" data-export-name="${escapeHtml(p.name)}">Exportieren</button>
          ${isUser ? `<button class="btn danger sm" data-delete-preset="${escapeHtml(p.id)}">Löschen</button>` : ''}
        </div>
      </div>`;
    };

    $('#builtin-presets-grid').innerHTML = builtinPresets.map((p) => renderPresetCard(p, false)).join('');
    $('#user-presets-grid').innerHTML = userPresets.length
      ? userPresets.map((p) => renderPresetCard(p, true)).join('')
      : `<div class="glass-card"><p class="muted">Noch keine eigenen Snapshots gespeichert – lege oben deinen ersten an!</p></div>`;
  }

  // --- Top-Level Sync ---
  function renderHeader() {
    const st = appState.cinnamon;
    if (!st) return;
    const ver = appState.sysInfo?.cinnamonVersion || 'Cinnamon';
    $('#sys-badge').textContent = `${ver} · ${st.themes.cinnamon || 'Standard'}`;
    $('#sidebar-active-theme').textContent = st.themes.cinnamon || 'Standard';

    if (appState.activeSection !== 'studio') {
      const activeThemeMeta = appState.catalogs?.cinnamonThemes?.find((t) => t.name === st.themes.cinnamon);
      if (activeThemeMeta?.accent) setAppAccent(activeThemeMeta.accent);
    }
  }

  const SECTION_RENDERERS = {
    overview: renderOverview,
    studio: () => {
      renderStudioLists();
      syncStudioInputsFromConfig();
    },
    themes: renderThemesSection,
    panel: renderPanelSection,
    effects: renderEffectsSection,
    wallpapers: renderWallpapersSection,
    presets: renderPresetsSection,
  };
  const dirtySections = new Set(Object.keys(SECTION_RENDERERS));

  function markAllSectionsDirty() {
    for (const id of Object.keys(SECTION_RENDERERS)) dirtySections.add(id);
  }

  function renderSection(sectionId) {
    const renderer = SECTION_RENDERERS[sectionId];
    if (!renderer) return;
    renderer();
    dirtySections.delete(sectionId);
  }

  // Any setting change only re-renders the section that is actually visible.
  // Hidden sections are marked dirty and rendered when the user switches to them.
  function refreshUI() {
    markAllSectionsDirty();
    renderHeader();
    if (appState.activeSection === 'wallpapers' && !appState.wallpapers.loaded) {
      ensureWallpapersLoaded();
      return;
    }
    renderSection(appState.activeSection);
  }

  function switchSection(sectionId) {
    appState.activeSection = sectionId;
    $$('.nav-item').forEach((btn) => btn.classList.toggle('active', btn.dataset.section === sectionId));
    $$('.section').forEach((sec) => sec.classList.toggle('active', sec.id === `section-${sectionId}`));
    $('#main-content').scrollTop = 0;
    renderHeader();

    if (sectionId === 'wallpapers' && !appState.wallpapers.loaded) {
      ensureWallpapersLoaded();
      return;
    }
    if (dirtySections.has(sectionId)) renderSection(sectionId);
  }

  // --- Event Listeners ---
  function bindEvents() {
    // Window controls
    $('#win-min').addEventListener('click', () => api.minimize());
    $('#win-max').addEventListener('click', () => api.toggleMaximize());
    $('#win-close').addEventListener('click', () => api.close());

    $('#btn-refresh').addEventListener('click', async () => {
      appState.cinnamon = await api.getState();
      refreshUI();
      toast('Cinnamon-Zustand aktualisiert.');
    });

    $('#btn-reload-theme').addEventListener('click', async () => {
      try {
        await api.reloadTheme(appState.cinnamon?.themes?.cinnamon);
        toast('Cinnamon Shell-Theme live neu geladen.');
      } catch (err) {
        toast(`Reload fehlgeschlagen: ${err.message}`, true);
      }
    });

    const restoreInitial = async () => {
      try {
        const res = await api.applyPreset('initial-backup');
        appState.cinnamon = res.state;
        appState.catalogs.cinnamonThemes = res.cinnamonThemes;
        appState.savedStudioThemes = res.savedStudioThemes;
        refreshUI();
        toast('Ursprungszustand (Auto-Backup) wiederhergestellt!');
        showWarnings(res.warnings);
      } catch (err) {
        toast(`Fehler beim Wiederherstellen: ${err.message}`, true);
      }
    };
    $('#btn-quick-restore').addEventListener('click', restoreInitial);
    $('#btn-restore-initial').addEventListener('click', restoreInitial);

    // Navigation & jump links
    $('#nav-list').addEventListener('click', (e) => {
      const btn = e.target.closest('.nav-item');
      if (btn) switchSection(btn.dataset.section);
    });

    document.body.addEventListener('click', (e) => {
      const jump = e.target.closest('[data-jump]');
      if (jump) {
        switchSection(jump.dataset.jump);
      }
    });

    $('#btn-toggle-preview-menu').addEventListener('click', () => {
      appState.overviewMenuOpen = !appState.overviewMenuOpen;
      renderOverview();
    });

    // Studio preview checkboxes
    $('#studio-preview-menu').addEventListener('change', (e) => {
      appState.studioPreviewMenu = e.target.checked;
      syncStudioInputsFromConfig();
    });
    $('#studio-preview-notif').addEventListener('change', (e) => {
      appState.studioPreviewNotif = e.target.checked;
      syncStudioInputsFromConfig();
    });

    // Studio text/select/color/range/toggle inputs
    $('#st-themeName').addEventListener('input', (e) => {
      appState.studioConfig.themeName = e.target.value;
    });
    $('#st-baseVariant').addEventListener('change', (e) => {
      appState.studioConfig.baseVariant = e.target.value;
      syncStudioInputsFromConfig();
    });

    for (const key of ['accentColor', 'panelBg', 'menuBg', 'panelText', 'panelBorderColor']) {
      $(`#st-${key}`).addEventListener('input', (e) => {
        appState.studioConfig[key] = e.target.value;
        syncStudioInputsFromConfig();
      });
    }

    for (const key of ['panelOpacity', 'panelMargin', 'panelRadius', 'menuOpacity', 'menuRadius', 'panelBorderOpacity']) {
      $(`#st-${key}`).addEventListener('input', (e) => {
        appState.studioConfig[key] = Number(e.target.value);
        if (key === 'menuRadius') appState.studioConfig.notificationRadius = Number(e.target.value);
        syncStudioInputsFromConfig();
      });
    }

    for (const key of ['panelFloating', 'panelFullLength', 'panelBorder', 'panelShadow']) {
      $(`#st-${key}`).addEventListener('change', (e) => {
        appState.studioConfig[key] = e.target.checked;
        syncStudioInputsFromConfig();
      });
    }

    $('#st-customCss').addEventListener('input', (e) => {
      appState.studioConfig.customCss = e.target.value;
    });

    $('#studio-accent-swatches').addEventListener('click', (e) => {
      const sw = e.target.closest('[data-swatch]');
      if (!sw) return;
      appState.studioConfig.accentColor = sw.dataset.swatch;
      syncStudioInputsFromConfig();
    });

    $('#st-indicator-group').addEventListener('click', (e) => {
      const card = e.target.closest('[data-indicator]');
      if (!card) return;
      appState.studioConfig.activeIndicator = card.dataset.indicator;
      syncStudioInputsFromConfig();
    });

    $('#studio-templates').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-template-id]');
      if (!btn) return;
      const tpl = appState.studioTemplates.find((t) => t.id === btn.dataset.templateId);
      if (!tpl) return;
      appState.studioConfig = { ...tpl.config };
      syncStudioInputsFromConfig();
      toast(`Vorlage „${tpl.label}“ in den Editor geladen.`);
    });

    $('#studio-saved-list').addEventListener('click', async (e) => {
      const loadBtn = e.target.closest('[data-load-studio]');
      if (loadBtn) {
        const found = appState.savedStudioThemes.find((t) => t.themeName === loadBtn.dataset.loadStudio);
        if (found) {
          appState.studioConfig = { ...found };
          syncStudioInputsFromConfig();
          toast(`Studio-Theme „${found.themeName}“ geladen.`);
        }
        return;
      }
      const delBtn = e.target.closest('[data-del-studio]');
      if (delBtn) {
        try {
          const res = await api.deleteStudioTheme(delBtn.dataset.delStudio);
          appState.catalogs.cinnamonThemes = res.cinnamonThemes;
          appState.savedStudioThemes = res.savedStudioThemes;
          refreshUI();
          toast(`Studio-Theme „${delBtn.dataset.delStudio}“ gelöscht.`);
        } catch (err) {
          toast(err.message, true);
        }
      }
    });

    $('#btn-apply-studio').addEventListener('click', async () => {
      try {
        const res = await api.applyStudioTheme(appState.studioConfig, true);
        appState.cinnamon = res.state;
        appState.catalogs.cinnamonThemes = res.cinnamonThemes;
        appState.savedStudioThemes = res.savedStudioThemes;
        appState.studioConfig = { ...res.result.config };
        refreshUI();
        toast(`✦ Theme „${res.result.themeName}“ live auf Cinnamon angewendet!`);
      } catch (err) {
        toast(`Anwenden fehlgeschlagen: ${err.message}`, true);
      }
    });

    $('#btn-open-themes-dir').addEventListener('click', () => api.openThemesFolder());

    $('#btn-view-css').addEventListener('click', async () => {
      const css = await api.previewStudioCss(appState.studioConfig);
      const marker = '/* === CINNAMON STUDIO OVERRIDES === */';
      const idx = css.indexOf(marker);
      $('#css-preview-content').textContent = idx >= 0 ? css.slice(idx) : css;
      $('#css-modal').classList.remove('hidden');
    });
    $('#btn-close-css').addEventListener('click', () => $('#css-modal').classList.add('hidden'));
    $('#css-modal').addEventListener('click', (e) => {
      if (e.target.id === 'css-modal') $('#css-modal').classList.add('hidden');
    });
    $('#btn-copy-css').addEventListener('click', async () => {
      const css = $('#css-preview-content').textContent;
      if (api.copyText) await api.copyText(css);
      else await navigator.clipboard.writeText(css);
      toast('CSS-Overrides in die Zwischenablage kopiert.');
    });

    // Themes & Icons & Fonts
    $('#theme-search').addEventListener('input', (e) => {
      appState.themeSearch = e.target.value;
      renderThemesSection();
    });

    $('#btn-rescan-themes').addEventListener('click', async () => {
      const res = await api.rescanThemes();
      Object.assign(appState.catalogs, {
        cinnamonThemes: res.cinnamonThemes,
        gtkThemes: res.gtkThemes,
        wmThemes: res.wmThemes,
        icons: res.icons,
        cursors: res.cursors,
      });
      appState.savedStudioThemes = res.savedStudioThemes;
      refreshUI();
      toast('Themes & Icons neu eingelesen.');
    });

    $('#color-scheme-seg').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-value]');
      if (btn) applySettingLive('themes.colorScheme', btn.dataset.value, 'Farbschema aktualisiert.');
    });

    $('#theme-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.tab-btn');
      if (!btn) return;
      appState.activeThemeTab = btn.dataset.tab;
      $$('#theme-tabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      $$('#section-themes .tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${btn.dataset.tab}`));
    });

    $('#section-themes').addEventListener('click', (e) => {
      const card = e.target.closest('.theme-card');
      if (!card) return;
      applySettingLive(card.dataset.settingKey, card.dataset.settingVal, `Aktiviert: ${card.dataset.settingVal}`);
    });

    $('#cursor-size-range').addEventListener('change', (e) => {
      applySettingLive('themes.cursorSize', Number(e.target.value), `Cursor-Größe: ${e.target.value} px`);
    });
    $('#cursor-size-range').addEventListener('input', (e) => {
      $('#cursor-size-val').textContent = `${e.target.value} px`;
    });

    const bindFontPair = (famId, sizeId, settingKey, label) => {
      const handler = () => {
        const famEl = $(famId);
        const sizeEl = $(sizeId);
        const val = formatPangoFont(famEl.value, famEl.dataset.style || '', sizeEl.value);
        applySettingLive(settingKey, val, `${label}: ${val}`);
      };
      $(famId).addEventListener('change', handler);
      $(sizeId).addEventListener('change', handler);
    };
    bindFontPair('#font-interface-family', '#font-interface-size', 'fonts.interface', 'Systemschrift');
    bindFontPair('#font-titlebar-family', '#font-titlebar-size', 'fonts.titlebar', 'Titelleiste');
    bindFontPair('#font-desktop-family', '#font-desktop-size', 'fonts.desktop', 'Desktop-Schrift');

    $('#text-scaling-range').addEventListener('input', (e) => {
      $('#text-scaling-val').textContent = `${Number(e.target.value).toFixed(2)}×`;
    });
    $('#text-scaling-range').addEventListener('change', (e) => {
      applySettingLive('fonts.textScaling', Number(e.target.value), `Textskalierung: ${Number(e.target.value).toFixed(2)}×`);
    });

    // Panel & Windows
    $('#panel-pos-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pos]');
      if (btn) applySettingLive('panel.position', btn.dataset.pos, `Panel-Position: ${btn.dataset.pos}`);
    });

    const debouncedHeight = debounce((v) => applySettingLive('panel.height', v, `Panel-Höhe: ${v} px`), 180);
    $('#panel-height-range').addEventListener('input', (e) => {
      $('#panel-height-val').textContent = `${e.target.value} px`;
      debouncedHeight(Number(e.target.value));
    });

    $('#panel-show-delay').addEventListener('input', (e) => {
      $('#panel-show-delay-val').textContent = `${e.target.value} ms`;
    });
    $('#panel-show-delay').addEventListener('change', (e) => {
      applySettingLive('panel.showDelay', Number(e.target.value));
    });

    $('#panel-hide-delay').addEventListener('input', (e) => {
      $('#panel-hide-delay-val').textContent = `${e.target.value} ms`;
    });
    $('#panel-hide-delay').addEventListener('change', (e) => {
      applySettingLive('panel.hideDelay', Number(e.target.value));
    });

    $('#panel-autohide-seg').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-value]');
      if (btn) applySettingLive('panel.autohide', btn.dataset.value, 'Panel-Ausblendmodus aktualisiert.');
    });

    $('#toggle-panel-edit').addEventListener('change', (e) => {
      applySettingLive('panel.editMode', e.target.checked, e.target.checked ? 'Panel-Bearbeitungsmodus AN' : 'Panel-Bearbeitungsmodus AUS');
    });

    $('#button-layout-cards').addEventListener('click', (e) => {
      const card = e.target.closest('[data-layout]');
      if (card) applySettingLive('windows.buttonLayout', card.dataset.layout, 'Fenster-Buttons aktualisiert.');
    });

    $('#win-dblclick').addEventListener('change', (e) => applySettingLive('windows.dblClickTitlebar', e.target.value));
    $('#win-midclick').addEventListener('change', (e) => applySettingLive('windows.midClickTitlebar', e.target.value));
    $('#win-focus').addEventListener('change', (e) => applySettingLive('windows.focusMode', e.target.value));
    $('#win-workspaces').addEventListener('change', (e) => applySettingLive('windows.numWorkspaces', Number(e.target.value), `Arbeitsflächen: ${e.target.value}`));

    $('#muffin-center').addEventListener('change', (e) => applySettingLive('windows.centerNewWindows', e.target.checked));
    $('#muffin-tiling').addEventListener('change', (e) => applySettingLive('windows.edgeTiling', e.target.checked));
    $('#muffin-unredirect').addEventListener('change', (e) => applySettingLive('windows.unredirectFullscreen', e.target.checked));
    $('#muffin-cycle').addEventListener('change', (e) => applySettingLive('windows.workspaceCycle', e.target.checked));

    // Effects, Desktop Icons, Clock & Hot Corners
    $('#eff-desktop').addEventListener('change', (e) => applySettingLive('effects.desktopEffects', e.target.checked));
    $('#eff-dialogs').addEventListener('change', (e) => applySettingLive('effects.dialogs', e.target.checked));
    $('#eff-menus').addEventListener('change', (e) => applySettingLive('effects.menus', e.target.checked));
    $('#iface-animations').addEventListener('change', (e) => applySettingLive('interface.enableAnimations', e.target.checked));

    $('#eff-speed-seg').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-value]');
      if (btn) applySettingLive('effects.speed', Number(btn.dataset.value), 'Animationsgeschwindigkeit aktualisiert.');
    });

    $('#eff-alttab').addEventListener('change', (e) => applySettingLive('effects.alttabStyle', e.target.value, 'Alt+Tab-Stil aktualisiert.'));

    $('#desk-show').addEventListener('change', (e) => applySettingLive('desktopIcons.show', e.target.checked));
    $('#desk-computer').addEventListener('change', (e) => applySettingLive('desktopIcons.computer', e.target.checked));
    $('#desk-home').addEventListener('change', (e) => applySettingLive('desktopIcons.home', e.target.checked));
    $('#desk-trash').addEventListener('change', (e) => applySettingLive('desktopIcons.trash', e.target.checked));
    $('#desk-volumes').addEventListener('change', (e) => applySettingLive('desktopIcons.volumes', e.target.checked));
    $('#desk-network').addEventListener('change', (e) => applySettingLive('desktopIcons.network', e.target.checked));

    $('#clock-24h').addEventListener('change', (e) => applySettingLive('interface.clock24h', e.target.checked));
    $('#clock-date').addEventListener('change', (e) => applySettingLive('interface.clockDate', e.target.checked));
    $('#clock-seconds').addEventListener('change', (e) => applySettingLive('interface.clockSeconds', e.target.checked));

    $('#hotcorners-grid').addEventListener('change', (e) => {
      const corners = appState.cinnamon.effects.hotcorners.map((c) => ({ ...c }));
      if (e.target.dataset.hcEnabled !== undefined) {
        corners[Number(e.target.dataset.hcEnabled)].enabled = e.target.checked;
      } else if (e.target.dataset.hcAction !== undefined) {
        corners[Number(e.target.dataset.hcAction)].action = e.target.value;
      } else if (e.target.dataset.hcDelay !== undefined) {
        corners[Number(e.target.dataset.hcDelay)].delay = Number(e.target.value) || 0;
      } else {
        return;
      }
      applySettingLive('effects.hotcorners', corners, 'Hot Corners aktualisiert.');
    });

    // Wallpapers
    $('#wp-search').addEventListener('input', (e) => {
      appState.wpSearch = e.target.value;
      renderWallpapersSection();
    });
    $('#wp-options').addEventListener('change', (e) => applySettingLive('background.pictureOptions', e.target.value, 'Wallpaper-Anpassung geändert.'));
    $('#wp-primary-color').addEventListener('change', (e) => applySettingLive('background.primaryColor', e.target.value));

    $('#wp-groups').addEventListener('click', (e) => {
      const pill = e.target.closest('[data-wp-group]');
      if (!pill) return;
      appState.wpGroup = pill.dataset.wpGroup;
      renderWallpapersSection();
    });

    $('#wallpaper-grid').addEventListener('click', (e) => {
      const card = e.target.closest('[data-wp-uri]');
      if (!card) return;
      applySettingLive('background.pictureUri', card.dataset.wpUri, 'Wallpaper angewendet!');
    });

    $('#btn-wp-add-dir').addEventListener('click', async () => {
      const res = await api.pickWallpaperFolder();
      if (res) {
        appState.wallpapers = { ...res, loaded: true };
        renderWallpapersSection();
        toast('Wallpaper-Ordner hinzugefügt.');
      }
    });

    $('#btn-wp-pick-file').addEventListener('click', async () => {
      const nextState = await api.pickWallpaperImage();
      if (nextState) {
        appState.cinnamon = nextState;
        refreshUI();
        toast('Eigenes Wallpaper gesetzt!');
      }
    });

    // Presets & Snapshots (delegated on body so Overview quick presets work too)
    document.body.addEventListener('click', async (e) => {
      const applyBtn = e.target.closest('[data-apply-preset]');
      if (applyBtn) {
        try {
          const res = await api.applyPreset(applyBtn.dataset.applyPreset);
          appState.cinnamon = res.state;
          appState.catalogs.cinnamonThemes = res.cinnamonThemes;
          appState.savedStudioThemes = res.savedStudioThemes;
          const activeStudio = res.savedStudioThemes.find((t) => t.themeName === res.state.themes.cinnamon);
          if (activeStudio) appState.studioConfig = { ...activeStudio };
          refreshUI();
          toast('Profil erfolgreich angewendet!');
          showWarnings(res.warnings);
        } catch (err) {
          toast(`Fehler: ${err.message}`, true);
        }
        return;
      }

      const expBtn = e.target.closest('[data-export-preset]');
      if (expBtn) {
        const ok = await api.exportPreset(expBtn.dataset.exportPreset, expBtn.dataset.exportName);
        if (ok) toast('Preset als JSON exportiert.');
        return;
      }

      const delBtn = e.target.closest('[data-delete-preset]');
      if (delBtn) {
        try {
          appState.presets = await api.deletePreset(delBtn.dataset.deletePreset);
          renderPresetsSection();
          toast('Snapshot gelöscht.');
        } catch (err) {
          toast(err.message, true);
        }
      }
    });

    $('#btn-create-snapshot').addEventListener('click', async () => {
      const name = $('#snap-name').value.trim();
      if (!name) {
        toast('Bitte gib dem Snapshot zuerst einen Namen.', true);
        $('#snap-name').focus();
        return;
      }
      const desc = $('#snap-desc').value.trim();
      try {
        const res = await api.createSnapshot(name, desc);
        appState.presets = res.list;
        $('#snap-name').value = '';
        $('#snap-desc').value = '';
        renderPresetsSection();
        toast(`Snapshot „${res.created.name}“ gespeichert!`);
      } catch (err) {
        toast(`Fehler: ${err.message}`, true);
      }
    });

    $('#btn-import-preset').addEventListener('click', async () => {
      try {
        const res = await api.importPreset();
        if (res) {
          appState.presets = res.list;
          renderPresetsSection();
          toast(`Preset „${res.imported.name}“ importiert.`);
        }
      } catch (err) {
        toast(`Import fehlgeschlagen: ${err.message}`, true);
      }
    });
  }

  // --- Bootstrap ---
  async function init() {
    try {
      if (api.onWallpaperThumbsReady) {
        api.onWallpaperThumbsReady((data) => updateWallpaperThumbnails(data));
      }
      const data = await api.bootstrap();
      appState.cinnamon = data.state;
      appState.catalogs = data.catalogs;
      appState.sysInfo = data.sysInfo;
      appState.studioTemplates = data.studio.templates;
      appState.savedStudioThemes = data.studio.savedThemes;
      appState.presets = data.presets;

      const activeStudio = data.studio.savedThemes.find((t) => t.themeName === data.state.themes.cinnamon);
      appState.studioConfig = activeStudio
        ? { ...activeStudio }
        : { ...data.studio.defaultConfig };

      bindEvents();
      refreshUI();
    } catch (err) {
      toast(`Initialisierung fehlgeschlagen: ${err.message}`, true);
    }
  }

  init();
})();
