// Applies the theme and adds an editor for it inside Spotify.
// run.ps1 replaces the placeholder with { presets }.
(() => {
    'use strict';

    const config = '{{config}}';
    const presets = config.presets;
    const STORE = 'spotx-theme';
    const DEFAULT_FONT = "SpotifyMixUI, CircularSp, 'Segoe UI', sans-serif";
    const COLORS = {
        main: 'Main', elevated: 'Cards and menus', highlight: 'Highlight', text: 'Text',
        subtext: 'Secondary text', accent: 'Accent', accentHover: 'Accent on hover', onAccent: 'Text on accent'
    };
    const FONTS = ['Segoe UI', 'Arial', 'Bahnschrift', 'Calibri', 'Cambria', 'Comic Sans MS', 'Consolas', 'Georgia', 'Tahoma', 'Trebuchet MS', 'Verdana'];
    const MAX_FILE = 25 * 1024 * 1024;
    const isColor = (value) => /^#[0-9a-f]{6}$/i.test(value);
    const isFont = (value) => /^[\p{L}\p{M}\p{N} ._-]+$/u.test(value);
    const isGradient = (value) => /^(linear|radial|conic)-gradient\([#\w\s.,%()-]+\)$/.test(value);
    const clamp = (value, max, fallback) => (Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : fallback);

    // ---- settings ----

    const fromPreset = (name) => {
        const preset = presets[name];
        return {
            on: true, preset: name, colors: { ...preset.colors }, font: preset.font || '', fontFile: '',
            background: preset.background || '', backgroundFile: '',
            panelOpacity: preset.panelOpacity, barOpacity: preset.barOpacity, cardOpacity: preset.cardOpacity, shade: preset.shade, blur: preset.blur,
            // Empty lyrics colors follow the theme
            lyrics: '', lyricsText: '', lyricsOpacity: preset.cardOpacity
        };
    };

    // Spotify keeps its own look until something is changed
    const initial = () => ({ ...fromPreset('spotify'), on: false });

    const load = () => {
        const state = initial();
        try {
            const saved = JSON.parse(localStorage.getItem(STORE));
            if (!saved) return state;
            const merged = { ...state, ...saved, colors: { ...state.colors } };
            for (const key of Object.keys(COLORS)) {
                if (saved.colors && isColor(saved.colors[key])) merged.colors[key] = saved.colors[key];
            }
            for (const key of ['lyrics', 'lyricsText']) {
                if (!isColor(merged[key])) merged[key] = '';
            }
            for (const key of ['fontFile', 'backgroundFile']) {
                if (merged[key] !== 'saved') merged[key] = '';
            }
            return merged;
        } catch (e) {
            return state;
        }
    };

    let state = load();

    const save = () => {
        try {
            localStorage.setItem(STORE, JSON.stringify(state));
        } catch (e) {
            say('Your changes could not be saved.');
        }
    };

    // ---- files chosen in the editor are kept in IndexedDB ----

    const files = (mode, action) => new Promise((resolve, reject) => {
        const open = indexedDB.open(STORE, 1);
        open.onupgradeneeded = () => open.result.createObjectStore('files');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const transaction = open.result.transaction('files', mode);
            const request = action(transaction.objectStore('files'));
            transaction.oncomplete = () => { open.result.close(); resolve(request.result); };
            transaction.onabort = transaction.onerror = () => { open.result.close(); reject(transaction.error); };
        };
    });
    const putFile = async (key, file) => {
        const value = { type: file.type, data: await file.arrayBuffer() };
        return files('readwrite', (store) => store.put(value, key));
    };
    const getFile = async (key) => {
        const value = await files('readonly', (store) => store.get(key));
        return new Blob([value.data], { type: value.type });
    };

    const loadImage = (url) => new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(url);
        image.onerror = () => reject(new Error('This image could not be loaded.'));
        image.src = url;
    });

    const toDataUrl = (blob) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });

    // Some Spotify versions may not allow blob: links
    const imageUrl = async (blob) => {
        const url = URL.createObjectURL(blob);
        try {
            return await loadImage(url);
        } catch (e) {
            URL.revokeObjectURL(url);
            return loadImage(await toDataUrl(blob));
        }
    };

    // ---- applying ----

    const root = document.documentElement;
    const sheet = document.querySelector('link[href$="spotx-helper/theme/theme.css"]');
    const rgba = (hex, alpha) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16)).join(', ')}, ${alpha})`;
    const set = (name, value) => root.style.setProperty(`--spotx-${name}`, value);

    // Spotify's class names change between versions, so the layout is found by size and position
    const PROFILE = '[data-testid="user-widget-link"]';
    const backdrop = document.createElement('div');
    backdrop.id = 'spotx-theme-background';

    const mark = (node, role) => { if (node.dataset.spotx !== role) node.dataset.spotx = role; };
    const isPaint = (color) => color !== 'transparent' && !/^rgba\(.*, 0\)$/.test(color);
    const isPainted = (node) => isPaint(getComputedStyle(node).backgroundColor);

    // A picture, not a gradient or the grain that Spotify lays over the cover color
    const isPhoto = (node, style) => node.matches('img, video, canvas') || (style.backgroundImage.match(/url\([^)]*\)/g) || []).some((url) => !/svg/i.test(url));
    const isThemeColor = (color) => {
        const [red, green, blue] = channels(color);
        return ['main', 'elevated', 'highlight'].some((key) => {
            const value = parseInt(state.colors[key].slice(1), 16);
            return red === value >> 16 && green === ((value >> 8) & 255) && blue === (value & 255);
        });
    };

    const LYRICS = '[data-testid="lyrics-npv-section"], [data-spotx="lyrics"]';
    const channels = (color) => (color.match(/[\d.]+/g) || []).map(Number);

    let scroller = null;
    const scrolled = () => (scroller && scroller.isConnected ? scroller.scrollTop : 0);
    let bannerHeight = 0;
    const fade = () => set('fade', bannerHeight ? Math.max(0, 1 - scrolled() / (bannerHeight * 0.8)) : 1);

    // Artist, album and playlist pages are tinted with a color from the cover, which would hide the background
    const clearTint = (panels) => {
        const page = panels[0];
        if (!page) return;
        // The banner and the bar at the top can sit next to the panel instead of inside it
        const scope = page.closest('[data-spotx="shell"]') || page;
        const { top, left } = page.getBoundingClientRect();
        // True for parts that stay in place while the page scrolls
        const isPinned = (node) => {
            for (let part = node; part && part !== scope; part = part.parentElement) {
                if (part === scroller) return false;
                if (['sticky', 'fixed'].includes(getComputedStyle(part).position)) return true;
            }
            return true;
        };
        const headers = [];
        const wide = [];
        const photos = [];
        for (const node of scope.querySelectorAll('*')) {
            if (node === page || node.contains(page) || node.closest(LYRICS)) continue;
            if (node.offsetWidth < page.offsetWidth * 0.9 && !node.matches('img, video, canvas')) continue;
            const rect = node.getBoundingClientRect();
            if (rect.width < page.offsetWidth * 0.9 || rect.width > page.offsetWidth * 1.05 || rect.height < 40 || Math.abs(rect.left - left) > page.offsetWidth * 0.1) continue;
            const wasBanner = node.dataset.spotx === 'banner';
            if (wasBanner || ['tint', 'header'].includes(node.dataset.spotx)) delete node.dataset.spotx;
            const style = getComputedStyle(node);
            const atTop = Math.abs(rect.top + scrolled() - top) < 10 ||
                (Math.abs(rect.top - top) < 10 && (wasBanner || !scroller || !scroller.contains(node)));
            if (isPhoto(node, style)) photos.push([node, rect, atTop]);
            else wide.push([node, rect, style]);
        }
        const banners = photos.filter(([, rect, atTop]) => atTop && rect.height >= 100);
        bannerHeight = Math.max(0, ...banners.map(([, rect]) => rect.height));
        for (const [node] of banners) mark(node, 'banner');

        const over = (rect, list) => list.some(([, photo]) => Math.min(photo.bottom, rect.bottom) - Math.max(photo.top, rect.top) > rect.height * 0.8);
        for (const [node, rect, style] of wide) {
            const painted = isPaint(style.backgroundColor);
            const hasLayer = (part) => ['::before', '::after'].some((name) => {
                const layer = getComputedStyle(node, name);
                return layer.content !== 'none' && part(layer);
            });
            const tinted = (part) => part.backgroundImage !== 'none' || (isPaint(part.backgroundColor) && !isThemeColor(part.backgroundColor));
            // The bar at the top of a page, which appears while scrolling
            if (rect.height < 100) {
                if (rect.top > top - 10 && rect.top < top + 120 && (tinted(style) || hasLayer(tinted)) && isPinned(node)) headers.push([node, painted]);
                continue;
            }
            if (over(rect, banners) && !banners.some(([banner]) => node.contains(banner) || banner.contains(node))) {
                // Shading keeps the name readable, a solid color would cover the banner while scrolling
                const [red, green, blue, alpha = 1] = channels(style.backgroundColor);
                const shading = !painted || (alpha < 1 && Math.max(red, green, blue) - Math.min(red, green, blue) < 10);
                const pinned = !scroller || !scroller.contains(node);
                if (!shading) mark(node, 'tint');
                else if ((painted || style.backgroundImage !== 'none') && pinned) mark(node, 'banner');
                continue;
            }
            if (over(rect, photos) && !painted) continue;
            if (tinted(style) || hasLayer(tinted)) mark(node, 'tint');
        }
        // It can have several layers, only one of them gets the theme color
        const rows = new Map();
        for (const [node, painted] of headers) {
            const row = Math.round(node.getBoundingClientRect().top / 20);
            if (!rows.has(row) || (painted && !rows.get(row)[1])) rows.set(row, [node, painted]);
        }
        for (const [node] of headers) mark(node, [...rows.values()].some(([main]) => main === node) ? 'header' : 'tint');
    };

    // Dark gray cards with a fixed color ignore Spotify's color tokens
    const markCards = (panels) => {
        for (const panel of panels) {
            for (const node of panel.querySelectorAll('*')) {
                const old = node.dataset.spotx;
                if ((old && old !== 'card') || node.offsetWidth < 120 || node.offsetHeight < 60 || node.closest(LYRICS)) continue;
                if (old) delete node.dataset.spotx;
                const style = getComputedStyle(node);
                const [red, green, blue, alpha = 1] = channels(style.backgroundColor);
                const gray = alpha === 1 && red === green && green === blue && red >= 16 && red <= 72;
                if (gray && !isPhoto(node, style)) mark(node, node.parentElement.closest('[data-spotx="card"]') ? 'clear' : 'card');
            }
        }
    };

    const isVisible = (node) => !node.checkVisibility || node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });

    // Full screen lyrics lie over the normal panels, which would show through a see-through color
    let stage = null;
    const setStage = () => {
        const covers = (rect) => rect.width >= window.innerWidth * 0.85 && rect.height >= window.innerHeight * 0.85;
        const panels = [...document.querySelectorAll('[data-spotx="panel"], [data-spotx="bar"]')];
        const profile = document.querySelector(PROFILE);
        const lyrics = [...document.querySelectorAll(`[style*="--lyrics-color-background"], ${LYRICS}`)].find((node) => {
            const rect = node.getBoundingClientRect();
            return rect.width >= window.innerWidth * 0.85 && rect.height >= window.innerHeight * 0.5 && isVisible(node);
        });

        let found = null;
        if (lyrics) {
            mark(lyrics, 'lyrics');
            for (let node = lyrics; node && node !== document.body; node = node.parentElement) {
                if ((profile && node.contains(profile)) || panels.some((panel) => panel !== node && node.contains(panel))) break;
                if (covers(node.getBoundingClientRect())) found = node;
            }
        }
        if (stage && stage !== found) stage.removeAttribute('data-spotx-stage');
        stage = found;
        if (stage) stage.dataset.spotxStage = '';

        const area = stage && stage.getBoundingClientRect();
        const behind = !stage ? [] : panels.filter((panel) => {
            if (panel.contains(stage) || stage.contains(panel)) return false;
            const rect = panel.getBoundingClientRect();
            const across = Math.min(rect.right, area.right) - Math.max(rect.left, area.left);
            const down = Math.min(rect.bottom, area.bottom) - Math.max(rect.top, area.top);
            return across > 0 && down > 0 && across * down > rect.width * rect.height * 0.5;
        });
        // The top bar is not a panel, it is the largest part around the profile button without any panel in it
        if (stage && profile && !stage.contains(profile)) {
            let bar = profile;
            while (bar.parentElement !== document.body && ![stage, ...panels].some((node) => bar.parentElement.contains(node))) bar = bar.parentElement;
            const rect = bar.getBoundingClientRect();
            if (rect.height < window.innerHeight * 0.3) behind.push(bar);
        }
        for (const node of document.querySelectorAll('[data-spotx-hidden]')) {
            if (!behind.includes(node)) node.removeAttribute('data-spotx-hidden');
        }
        for (const node of behind) node.dataset.spotxHidden = '';
    };

    const layout = () => {
        if (!state.on) { backdrop.remove(); return; }
        if (!document.body) return;
        findPanels();
        setStage();
    };

    const findPanels = () => {
        if (!backdrop.isConnected) document.body.prepend(backdrop);

        const width = window.innerWidth;
        const height = window.innerHeight;
        const fills = (rect) => rect.width >= width * 0.95 && rect.height >= height * 0.9;

        // The app is the smallest full-window element around the profile button
        let app = document.querySelector(PROFILE);
        while (app && app !== document.body && !fills(app.getBoundingClientRect())) app = app.parentElement;
        if (!app || app === document.body) app = document.querySelector('.Root__top-container');
        if (!app) return;
        for (let node = app; node && node !== document.body; node = node.parentElement) mark(node, 'shell');

        const visit = (parent, inside, depth, full = 0) => {
            for (const node of parent.children) {
                if (node.id === 'spotx-theme-button' || node.id === 'spotx-theme-panel') continue;
                if (node.matches('[style*="--lyrics-color-background"]')) { mark(node, 'lyrics'); continue; }
                if (node.matches('[data-testid="lyrics-npv-section"]')) continue;
                const rect = node.getBoundingClientRect();
                let role = '';
                if (inside) {
                    const large = inside === 'bar'
                        ? rect.width >= width * 0.5 && rect.height >= 40
                        : rect.width >= full * 0.95 && rect.height >= height * 0.4;
                    if (!large) continue;
                    if (node.dataset.spotx === 'clear' || (isPainted(node) && !node.matches('img, video, canvas'))) role = 'clear';
                } else if (rect.width >= width * 0.6 && rect.top >= height * 0.7 && rect.height >= 40) {
                    role = 'bar';
                } else if (rect.width >= width * 0.9 && rect.top < 10 && rect.height >= 40 && rect.height <= 120 && (node.dataset.spotx === 'bar' || isPainted(node))) {
                    role = 'bar';
                } else if (rect.width < 56 || rect.height < height * 0.4) {
                    continue;
                } else if (fills(rect)) {
                    // Something laid over the whole app, such as the full screen player, keeps its color
                    if (['fixed', 'absolute'].includes(getComputedStyle(node).position)) continue;
                    role = 'shell';
                } else if (node.dataset.spotx === 'panel' || isPainted(node)) {
                    role = 'panel';
                }
                if (role) mark(node, role);
                else if (node.dataset.spotx) delete node.dataset.spotx;
                if (depth < 16) visit(node, inside || (role === 'panel' || role === 'bar' ? role : ''), depth + 1, full || (role === 'panel' ? rect.width : 0));
            }
        };
        visit(app, '', 0);
        const panels = [...document.querySelectorAll('[data-spotx="panel"]')].sort((a, b) => b.offsetWidth - a.offsetWidth);
        clearTint(panels);
        markCards(panels);
        fade();
    };

    const lyricsColor = (key) => state[key] || state.colors[key === 'lyrics' ? 'elevated' : 'text'];

    let fontKey = '';
    let imageKey = '';
    let imageCss = '';
    let fileVersion = 0;

    const applyFont = async () => {
        if (!state.fontFile) {
            fontKey = '';
            set('font', state.font && isFont(state.font) ? `'${state.font}', 'Segoe UI', sans-serif` : DEFAULT_FONT);
            return;
        }
        const key = `${state.fontFile}#${fileVersion}`;
        if (key === fontKey) return;
        fontKey = key;
        const source = await (await getFile('font')).arrayBuffer();
        const face = await new FontFace(`SpotX Theme ${fileVersion}`, source, { weight: '100 900' }).load();
        if (fontKey !== key) return;
        document.fonts.add(face);
        set('font', `'${face.family.replace(/["']/g, '')}', 'Segoe UI', sans-serif`);
    };

    const applyBackground = async () => {
        const plain = `linear-gradient(${state.colors.main}, ${state.colors.main})`;
        if (!state.backgroundFile) {
            imageKey = '';
            const link = /^https:\/\//i.test(state.background);
            set('background', link ? `url(${JSON.stringify(state.background)})` : isGradient(state.background) ? state.background : plain);
            return;
        }
        const key = `${state.backgroundFile}#${fileVersion}`;
        if (key !== imageKey) {
            imageKey = key;
            const url = await imageUrl(await getFile('background'));
            if (imageKey !== key) return;
            imageCss = `url(${JSON.stringify(url)})`;
        }
        if (imageCss) set('background', imageCss);
    };

    const apply = () => {
        if (sheet) sheet.disabled = !state.on;
        for (const key of Object.keys(COLORS)) set(key, state.colors[key]);
        set('panel', rgba(state.colors.main, clamp(state.panelOpacity, 1, 0.6)));
        set('bar', rgba(state.colors.main, clamp(state.barOpacity, 1, 0.8)));
        set('card', rgba(state.colors.elevated, clamp(state.cardOpacity, 1, 0.7)));
        set('surface', rgba(state.colors.main, clamp(state.cardOpacity, 1, 0.7)));
        set('lyrics', rgba(lyricsColor('lyrics'), clamp(state.lyricsOpacity, 1, 0.7)));
        set('lyricsText', lyricsColor('lyricsText'));
        set('lyricsDim', rgba(lyricsColor('lyricsText'), 0.55));
        set('shade', rgba(state.colors.main, clamp(state.shade, 1, 0)));
        layout();
        set('blur', `${clamp(state.blur, 100, 0)}px`);
        applyFont().catch(() => { set('font', DEFAULT_FONT); say('The font file could not be used.'); });
        applyBackground().catch(() => { set('background', `linear-gradient(${state.colors.main}, ${state.colors.main})`); say('The background image could not be used.'); });
    };

    const change = (values) => {
        state = { ...state, on: true, ...values };
        apply();
        save();
        refresh();
    };

    // ---- editor ----

    const css = `
#spotx-theme-button { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; margin: 0 8px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: #b3b3b3; cursor: pointer; -webkit-app-region: no-drag; }
#spotx-theme-button:hover, #spotx-theme-button:focus-visible { color: #fff; background: rgba(255, 255, 255, .12); }
#spotx-theme-button.spotx-floating { position: fixed; left: 12px; bottom: 100px; margin: 0; z-index: 9998; background: #2a2a2a; color: #fff; box-shadow: 0 2px 8px rgba(0, 0, 0, .5); }
#spotx-theme-panel { position: fixed; top: 72px; right: 16px; bottom: 104px; width: 340px; max-width: calc(100vw - 32px); max-height: 640px; z-index: 9999; display: flex; flex-direction: column; overflow: hidden; border-radius: 8px; background: #1f1f1f; color: #fff; font-size: 14px; line-height: 1.4; box-shadow: 0 8px 32px rgba(0, 0, 0, .6); -webkit-app-region: no-drag; }
#spotx-theme-panel[hidden] { display: none; }
#spotx-theme-panel * { box-sizing: border-box; }
#spotx-theme-panel header, #spotx-theme-panel footer { display: flex; align-items: center; gap: 8px; padding: 12px 16px; }
#spotx-theme-panel header strong { flex: 1; font-size: 16px; }
#spotx-theme-panel main { flex: 1; min-height: 0; overflow-y: auto; padding: 0 16px 8px; }
#spotx-theme-panel h3 { margin: 16px 0 8px; font-size: 14px; font-weight: 700; color: #fff; }
#spotx-theme-panel label { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 36px; color: #d0d0d0; }
#spotx-theme-panel label > span:last-child { display: flex; align-items: center; gap: 8px; }
#spotx-theme-panel input[type=text], #spotx-theme-panel select { height: 32px; padding: 0 8px; border: 1px solid #7c7c7c; border-radius: 4px; background: #121212; color: #fff; font-size: 14px; }
#spotx-theme-panel input[type=text]:invalid, #spotx-theme-panel .spotx-bad { border-color: #ff6b7a; }
#spotx-theme-panel .spotx-hex { width: 84px; }
#spotx-theme-panel .spotx-wide { width: 100%; margin-top: 4px; }
#spotx-theme-panel input[type=color] { width: 32px; height: 32px; padding: 0; border: 0; background: none; cursor: pointer; }
#spotx-theme-panel .spotx-amount { min-width: 40px; text-align: right; font-variant-numeric: tabular-nums; }
#spotx-theme-panel input[type=range] { width: 130px; accent-color: #fff; }
#spotx-theme-panel button { min-height: 32px; padding: 0 12px; border: 1px solid #7c7c7c; border-radius: 16px; background: transparent; color: #fff; font-size: 13px; cursor: pointer; }
#spotx-theme-panel button:hover { border-color: #fff; }
#spotx-theme-panel button.spotx-on { background: #fff; border-color: #fff; color: #000; }
#spotx-theme-panel :focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
#spotx-theme-panel .spotx-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
#spotx-theme-panel [role=status] { padding: 0 16px; color: #ffb4a8; }
#spotx-theme-panel [role=status]:empty { display: none; }`;

    const el = (tag, props = {}, ...children) => {
        const node = Object.assign(document.createElement(tag), props);
        node.append(...children);
        return node;
    };
    const field = (text, ...controls) => el('label', {}, el('span', { textContent: text }), el('span', {}, ...controls));

    let panel = null;
    let button = null;
    let status = null;
    const updates = [];
    const say = (text) => { if (status) status.textContent = text; };
    const refresh = () => { if (panel) updates.forEach((update) => update()); };

    const pickFile = (accept, key, onPicked) => {
        const input = el('input', { type: 'file', accept });
        input.onchange = async () => {
            const file = input.files[0];
            if (!file) return;
            say('');
            try {
                if (file.size > MAX_FILE) throw new Error('The file must be 25 MB or smaller.');
                if (key === 'background') await imageUrl(file);
                else await new FontFace('SpotX check', await file.arrayBuffer()).load().catch(() => { throw new Error('This is not a font file that Spotify can use.'); });
                await putFile(key, file);
                fileVersion += 1;
                onPicked();
            } catch (e) {
                say((e && e.message) || 'The file could not be saved.');
            }
        };
        input.click();
    };

    const build = () => {
        let otherFont = false;
        const hasImage = () => !!state.backgroundFile || /^https:/i.test(state.background);
        // Another theme changes the colors but not a picture that the user added
        const keptImage = () => (hasImage() ? { background: state.background, backgroundFile: state.backgroundFile, shade: state.shade, blur: state.blur } : {});
        const presetRow = el('div', { className: 'spotx-row' });
        for (const name of Object.keys(presets)) {
            const choice = el('button', { type: 'button', textContent: name[0].toUpperCase() + name.slice(1), title: presets[name].label });
            choice.onclick = () => { say(''); otherFont = false; change({ ...fromPreset(name), ...keptImage() }); };
            updates.push(() => {
                const active = state.on && state.preset === name;
                choice.classList.toggle('spotx-on', active);
                choice.setAttribute('aria-pressed', active);
            });
            presetRow.append(choice);
        }

        const colorField = (text, read, update) => {
            const picker = el('input', { type: 'color', ariaLabel: `${text} color` });
            const hex = el('input', { type: 'text', className: 'spotx-hex', maxLength: 7, spellcheck: false, ariaLabel: `${text} color code` });
            picker.oninput = () => update(picker.value);
            hex.oninput = () => {
                const value = hex.value.startsWith('#') ? hex.value : `#${hex.value}`;
                hex.classList.toggle('spotx-bad', !isColor(value));
                if (isColor(value)) update(value);
            };
            updates.push(() => {
                picker.value = read();
                if (document.activeElement === hex) return;
                hex.value = read();
                hex.classList.remove('spotx-bad');
            });
            return field(text, picker, hex);
        };
        const colorFields = Object.entries(COLORS).map(([key, text]) => colorField(text, () => state.colors[key],
            (value) => change({ preset: '', colors: { ...state.colors, [key]: value } })));
        const lyricsFields = [['lyrics', 'Lyrics panel'], ['lyricsText', 'Lyrics text']].map(([key, text]) => colorField(text, () => lyricsColor(key), (value) => change({ [key]: value })));

        const fontSelect = el('select', {}, el('option', { value: '', textContent: "Spotify's font" }),
            ...FONTS.map((name) => el('option', { value: name, textContent: name })),
            el('option', { value: '*', textContent: 'Other' }));
        const fontName = el('input', { type: 'text', className: 'spotx-wide', placeholder: 'Name of an installed font', ariaLabel: 'Font name' });
        const fontFile = el('button', { type: 'button', textContent: 'Choose font file' });
        fontSelect.onchange = () => {
            otherFont = fontSelect.value === '*';
            if (otherFont) { refresh(); fontName.focus(); }
            else change({ font: fontSelect.value, fontFile: '' });
        };
        fontName.oninput = () => {
            const value = fontName.value.trim();
            fontName.classList.toggle('spotx-bad', value !== '' && !isFont(value));
            if (isFont(value)) change({ font: value, fontFile: '' });
        };
        fontFile.onclick = () => pickFile('.ttf,.otf,.woff,.woff2', 'font', () => { otherFont = false; change({ fontFile: 'saved' }); });
        updates.push(() => {
            const other = !state.fontFile && (otherFont || (state.font && !FONTS.includes(state.font)));
            fontSelect.value = other ? '*' : state.font;
            fontName.hidden = !other;
            if (document.activeElement !== fontName) fontName.value = state.font;
            fontFile.classList.toggle('spotx-on', !!state.fontFile);
        });

        // Darken the first image so text stays readable, then keep what the user set
        const withImage = (values) => ({ ...values, shade: hasImage() ? state.shade : state.shade || 0.35 });
        const imageFile = el('button', { type: 'button', textContent: 'Choose image' });
        imageFile.onclick = () => pickFile('image/png,image/jpeg,image/webp,image/gif', 'background', () => change(withImage({ backgroundFile: 'saved' })));
        const noImage = el('button', { type: 'button', textContent: 'Plain color' });
        noImage.onclick = () => { say(''); link.value = ''; change({ background: '', backgroundFile: '' }); };
        const link = el('input', { type: 'text', className: 'spotx-wide', placeholder: 'Or paste an image link and press Enter', ariaLabel: 'Image link' });
        link.onchange = async () => {
            const value = link.value.trim();
            if (!value) return;
            say('');
            try {
                if (!/^https:\/\//i.test(value)) throw new Error('The link must start with https://');
                await loadImage(value);
                change(withImage({ background: value, backgroundFile: '' }));
            } catch (e) {
                say(`${e.message} You can save the image and use Choose image.`);
            }
        };
        updates.push(() => {
            imageFile.classList.toggle('spotx-on', !!state.backgroundFile);
            noImage.classList.toggle('spotx-on', !state.backgroundFile && !state.background);
            if (document.activeElement !== link) link.value = /^https:/i.test(state.background) && !state.backgroundFile ? state.background : '';
        });

        const slider = (text, key, max, step) => {
            const input = el('input', { type: 'range', min: 0, max, step });
            const amount = el('span', { className: 'spotx-amount' });
            input.oninput = () => change({ [key]: Number(input.value) });
            updates.push(() => {
                input.value = state[key];
                amount.textContent = max === 1 ? `${Math.round(state[key] * 100)}%` : `${state[key]}px`;
            });
            return field(text, input, amount);
        };

        const close = el('button', { type: 'button', textContent: 'Close' });
        close.onclick = () => toggle(false);
        const off = el('button', { type: 'button' });
        off.onclick = () => { say(''); state = { ...state, on: !state.on }; apply(); save(); refresh(); };
        updates.push(() => { off.textContent = state.on ? 'Turn theme off' : 'Turn theme on'; });
        const reset = el('button', { type: 'button', textContent: 'Reset' });
        reset.title = "Go back to Spotify's own look";
        reset.onclick = () => {
            say('');
            otherFont = false;
            state = initial();
            apply();
            try { localStorage.removeItem(STORE); } catch (e) { /* nothing saved */ }
            files('readwrite', (store) => store.clear()).catch(() => {});
            refresh();
        };

        status = el('div', { role: 'status' });
        panel = el('div', { id: 'spotx-theme-panel', role: 'dialog', ariaLabel: 'Theme', hidden: true },
            el('header', {}, el('strong', { textContent: 'Theme' }), close),
            status,
            el('main', {},
                presetRow,
                el('h3', { textContent: 'Colors' }), ...colorFields,
                el('h3', { textContent: 'Lyrics' }), ...lyricsFields, slider('Panel opacity', 'lyricsOpacity', 1, 0.05),
                el('h3', { textContent: 'Font' }), field('Font', fontSelect), fontName, el('div', { className: 'spotx-row' }, fontFile),
                el('h3', { textContent: 'Background' }), el('div', { className: 'spotx-row' }, imageFile, noImage), link,
                slider('Darken', 'shade', 1, 0.05), slider('Blur', 'blur', 40, 1),
                el('h3', { textContent: 'Opacity over the background' }),
                slider('Panels', 'panelOpacity', 1, 0.05), slider('Top and player bar', 'barOpacity', 1, 0.05), slider('Cards and lists', 'cardOpacity', 1, 0.05)),
            el('footer', {}, off, reset));

        // Typing here must not trigger Spotify's keyboard shortcuts
        for (const type of ['keydown', 'keyup', 'keypress']) {
            panel.addEventListener(type, (event) => {
                if (type === 'keydown' && event.key === 'Escape') toggle(false);
                event.stopPropagation();
            });
        }
        document.body.append(panel);
        refresh();
    };

    const toggle = (show) => {
        if (!panel) build();
        panel.hidden = !(show === undefined ? panel.hidden : show);
        if (panel.hidden) button.focus();
        else panel.querySelector('button').focus();
    };

    // Sits next to the profile button, or floats if this Spotify version has no such button
    const place = () => {
        const profile = document.querySelector(PROFILE);
        if (profile && profile.parentElement) {
            if (button.nextElementSibling === profile) return;
            button.classList.remove('spotx-floating');
            profile.before(button);
        } else if (!button.isConnected && Date.now() - started > 10000) {
            button.classList.add('spotx-floating');
            document.body.append(button);
        }
    };

    const started = Date.now();

    const start = () => {
        document.head.append(el('style', { textContent: css }));
        button = el('button', { id: 'spotx-theme-button', type: 'button', title: 'Theme (Ctrl+Shift+Y)', ariaLabel: 'Theme' });
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        for (const [name, value] of Object.entries({ width: 16, height: 16, viewBox: '0 0 16 16', fill: 'currentColor', 'aria-hidden': true })) svg.setAttribute(name, value);
        path.setAttribute('fill-rule', 'evenodd');
        path.setAttribute('d', 'M8 .5a7.5 7.5 0 1 0 0 15c1.2 0 1.9-.9 1.9-1.9 0-.5-.2-.9-.5-1.2-.3-.3-.4-.6-.4-.9 0-.7.5-1.2 1.2-1.2h1.5A3.8 3.8 0 0 0 15.5 6.5C15.5 3 12.1.5 8 .5zM3.7 8.5a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4zm2.3-3.2a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4zm4 0a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4zm2.3 3.2a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4z');
        svg.append(path);
        button.append(svg);
        button.onclick = () => toggle();
        window.addEventListener('keydown', (event) => {
            if (event.ctrlKey && event.shiftKey && !event.altKey && event.code === 'KeyY') {
                event.preventDefault();
                toggle();
            }
        }, true);

        let resizing = 0;
        let settling = 0;
        let waiting = false;
        const schedule = () => {
            if (waiting) return;
            waiting = true;
            setTimeout(() => { waiting = false; place(); layout(); }, 100);
        };
        new MutationObserver((changes) => {
            if (waiting) return;
            // The cover color arrives later as an inline style, other style changes are progress bars and the like
            const relevant = changes.some(({ type, target, attributeName }) => type === 'childList' ||
                ((attributeName === 'class' || /background|--/.test(target.getAttribute('style'))) && target.offsetWidth > window.innerWidth * 0.3));
            if (relevant || stage) schedule();
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
        for (const type of ['transitionend', 'animationend']) {
            document.addEventListener(type, ({ target }) => { if (stage || target.offsetWidth > window.innerWidth * 0.3) schedule(); }, true);
        }
        document.addEventListener('scroll', ({ target }) => {
            const page = target.nodeType === 1 && target.closest('[data-spotx="panel"]');
            if (!page || target.offsetWidth < window.innerWidth * 0.3 || target.scrollHeight <= target.clientHeight) return;
            scroller = target;
            fade();
            clearTimeout(settling);
            settling = setTimeout(schedule, 100);
        }, { capture: true, passive: true });
        window.addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(layout, 200); });
        setTimeout(place, 10500);
        place();
        layout();
    };

    apply();
    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start);
})();
