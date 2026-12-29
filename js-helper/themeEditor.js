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

    // ---- color math ----

    const READABLE = 4.5; // WCAG AA for normal text
    const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16));
    const toHex = (rgb) => `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;
    const mix = (top, bottom, amount) => top.map((value, i) => value * amount + bottom[i] * (1 - amount));
    const luminance = (rgb) => {
        const [red, green, blue] = rgb.map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const contrast = (a, b) => {
        const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return (light + 0.05) / (dark + 0.05);
    };
    const worst = (color, surfaces) => Math.min(...surfaces.map((surface) => contrast(color, surface)));
    // The color itself if it can be read on all surfaces, else moved toward white or black until it can
    const readable = (color, surfaces, target = READABLE) => {
        const end = [[255, 255, 255], [0, 0, 0]].sort((a, b) => worst(b, surfaces) - worst(a, surfaces))[0];
        let result = color;
        for (let step = 1; step <= 10 && worst(result, surfaces) < target; step += 1) result = mix(end, color, step / 10).map(Math.round);
        return result;
    };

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

    let saving = 0;
    const save = () => {
        clearTimeout(saving);
        saving = 0;
        try {
            localStorage.setItem(STORE, JSON.stringify(state));
        } catch (e) {
            say('Your changes could not be saved.');
        }
    };

    // Sliders and color pickers change many times per second
    const saveSoon = () => { clearTimeout(saving); saving = setTimeout(save, 250); };
    window.addEventListener('pagehide', () => { if (saving) save(); });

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

    // Files stay for Undo while the editor is open, then the unused ones are removed
    let picking = 0;
    const dropUnusedFiles = () => {
        if (picking) return;
        const unused = ['font', 'background'].filter((key) => !state[`${key}File`]);
        if (unused.length) files('readwrite', (store) => unused.map((key) => store.delete(key))[0]).catch(() => {});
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

    // Pictures larger than a 4K screen only cost memory
    const MAX_SIDE = 3840;
    const shrink = async (file) => {
        if (file.type === 'image/gif') return file;
        const bitmap = await createImageBitmap(file);
        const scale = MAX_SIDE / Math.max(bitmap.width, bitmap.height);
        if (scale >= 1) { bitmap.close(); return file; }
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        return new Promise((resolve) => { canvas.toBlob((blob) => resolve(blob || file), 'image/webp', 0.9); });
    };

    // A dark and a bright color of the picture, to check that text can be read over it
    const sample = async (url) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.fillStyle = state.colors.main;
        context.fillRect(0, 0, size, size);
        context.drawImage(image, 0, 0, size, size);
        const { data } = context.getImageData(0, 0, size, size);
        const pixels = [];
        for (let i = 0; i < data.length; i += 4) pixels.push([data[i], data[i + 1], data[i + 2]]);
        pixels.sort((a, b) => luminance(a) - luminance(b));
        return [0.05, 0.95].map((part) => pixels[Math.floor(pixels.length * part)]);
    };

    // ---- applying ----

    const root = document.documentElement;
    const sheet = document.querySelector('link[href$="spotx-helper/theme/theme.css"]');
    const rgba = (hex, alpha) => `rgba(${toRgb(hex).join(', ')}, ${alpha})`;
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

    // Spotify draws a black frame around the "Now playing" view while it slides or is expanded
    const unframe = (node) => {
        if (node.hasAttribute('data-spotx-frame')) return;
        const { boxShadow, borderTopWidth, borderLeftWidth, borderTopColor, borderLeftColor, outlineStyle, outlineWidth } = getComputedStyle(node);
        // Only shadows without blur, a soft shadow is not a frame
        const ring = (boxShadow.match(/-?[\d.]+px -?[\d.]+px 0px -?[\d.]+px(?! inset)/g) || []).some((part) => part.split(' ').some((value) => Math.abs(parseFloat(value)) >= 4));
        const border = (parseFloat(borderTopWidth) >= 4 && isPaint(borderTopColor)) || (parseFloat(borderLeftWidth) >= 4 && isPaint(borderLeftColor));
        if (ring || border || (outlineStyle !== 'none' && parseFloat(outlineWidth) >= 4)) node.dataset.spotxFrame = '';
    };

    let scroller = null;
    const scrolled = () => (scroller && scroller.isConnected ? scroller.scrollTop : 0);
    let bannerHeight = 0;
    const fade = () => {
        const left = bannerHeight ? Math.max(0, 1 - scrolled() / (bannerHeight * 0.8)) : 1;
        set('fade', left);
        set('soften', `${((1 - left) * 16).toFixed(1)}px`);
    };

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
            const edge = page.offsetWidth * 0.1;
            if (rect.height < 40 || rect.left > left + edge || rect.right < left + page.offsetWidth - edge) continue;
            if (['banner', 'layer', 'shade', 'tint', 'header'].includes(node.dataset.spotx)) delete node.dataset.spotx;
            const style = getComputedStyle(node);
            const layered = ['::before', '::after'].some((name) => {
                const layer = getComputedStyle(node, name);
                return layer.content !== 'none' && isPhoto(node, layer);
            });
            // The banner can be larger than the page, because Spotify zooms it
            if (isPhoto(node, style) || layered) photos.push([node, rect, layered]);
            else if (rect.width <= page.offsetWidth * 1.05 && Math.abs(rect.left - left) <= edge) wide.push([node, rect, style]);
        }
        // A picture as wide as the page that starts at its top, or that stays in place while the page scrolls
        const pictures = photos.filter(([node, rect]) => rect.height >= 100 && rect.top < top + rect.height &&
            (Math.abs(rect.top + scrolled() - top) < 80 || isPinned(node)));
        const banners = pictures.filter(([node]) => !pictures.some(([other]) => other !== node && other.contains(node)));
        bannerHeight = Math.max(0, ...banners.map(([, rect]) => rect.height));
        for (const [node, , layered] of banners) mark(node, layered || node.textContent.trim() ? 'layer' : 'banner');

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
                else if (painted || style.backgroundImage !== 'none' || hasLayer((part) => part.backgroundImage !== 'none')) {
                    mark(node, pinned && !node.textContent.trim() ? 'banner' : 'shade');
                }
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

    // The top bar is the largest part around the profile button without any panel in it
    const topBar = () => {
        const others = [stage, ...document.querySelectorAll('[data-spotx="panel"]')].filter(Boolean);
        let bar = document.querySelector(PROFILE);
        while (bar && bar.parentElement && bar.parentElement !== document.body && bar.parentElement.offsetHeight <= 120 &&
            !others.some((node) => bar.parentElement.contains(node))) bar = bar.parentElement;
        return bar && bar.offsetWidth >= window.innerWidth * 0.8 ? bar : null;
    };

    // Full screen lyrics and the expanded "Now playing" view lie over the normal panels, which would show through a see-through color
    let app = null;
    let stage = null;
    const setStage = () => {
        // The top bar and the player can stay visible around it
        const covers = (rect) => rect.width >= window.innerWidth * 0.85 && rect.height >= Math.max(window.innerHeight * 0.5, window.innerHeight - 200);
        const panels = [...document.querySelectorAll('[data-spotx="panel"], [data-spotx="bar"]')];
        const profile = document.querySelector(PROFILE);
        const lyrics = [...document.querySelectorAll(`[style*="--lyrics-color-background"], ${LYRICS}`)].find((node) => {
            const rect = node.getBoundingClientRect();
            return rect.width >= window.innerWidth * 0.85 && rect.height >= window.innerHeight * 0.5 && isVisible(node);
        });

        // The largest part around a node that covers the window without any other panel in it
        const largest = (start) => {
            let result = null;
            for (let node = start; node && node !== document.body; node = node.parentElement) {
                if ((profile && node.contains(profile)) || panels.some((panel) => panel !== node && node.contains(panel))) break;
                if (covers(node.getBoundingClientRect())) result = node;
            }
            return result;
        };
        let found = null;
        if (lyrics) {
            mark(lyrics, 'lyrics');
            found = largest(lyrics);
        } else if (app) {
            // The expanded "Now playing" view, dialogs and menus are outside the app or have a role
            const top = document.elementsFromPoint(window.innerWidth / 2, window.innerHeight / 2).find((node) => app.contains(node));
            if (top && !top.closest('[role="dialog"], [aria-modal="true"]')) found = largest(top);
        }
        if (stage && stage !== found) stage.removeAttribute('data-spotx-stage');
        stage = found;
        if (stage) {
            // In real full screen the view keeps the color that Spotify gives it
            const kind = lyrics ? 'lyrics' : stage.getBoundingClientRect().height < window.innerHeight * 0.97 ? 'view' : 'full';
            if (stage.dataset.spotxStage !== kind) stage.dataset.spotxStage = kind;
            for (let node = stage; node && node !== document.body; node = node.parentElement) unframe(node);
            for (const node of stage.querySelectorAll('*')) {
                if (node.offsetHeight >= window.innerHeight * 0.5) unframe(node);
            }
        }

        const area = stage && stage.getBoundingClientRect();
        const isBehind = (rect) => {
            const across = Math.min(rect.right, area.right) - Math.max(rect.left, area.left);
            const down = Math.min(rect.bottom, area.bottom) - Math.max(rect.top, area.top);
            return across > 0 && down > 0 && across * down > rect.width * rect.height * 0.5;
        };
        const behind = !stage ? [] : panels.filter((panel) => !panel.contains(stage) && !stage.contains(panel) && isBehind(panel.getBoundingClientRect()));
        const bar = stage && topBar();
        if (bar && !behind.includes(bar) && !bar.contains(stage) && !stage.contains(bar) && isBehind(bar.getBoundingClientRect())) behind.push(bar);
        for (const node of document.querySelectorAll('[data-spotx-hidden]')) {
            if (!behind.includes(node)) node.removeAttribute('data-spotx-hidden');
        }
        for (const node of behind) node.dataset.spotxHidden = '';
        // The view can be a part of a panel, which then only loses its color
        for (const node of panels) {
            const around = !!stage && node !== stage && node.contains(stage);
            if (around !== node.hasAttribute('data-spotx-around')) node.toggleAttribute('data-spotx-around', around);
        }
    };

    const layout = () => {
        if (!state.on) { backdrop.remove(); return; }
        if (!document.body) return;
        findPanels();
        setStage();
    };

    let waiting = false;
    const schedule = () => {
        if (waiting) return;
        waiting = true;
        setTimeout(() => { waiting = false; if (button) place(); layout(); }, 100);
    };

    const findPanels = () => {
        if (!backdrop.isConnected) document.body.prepend(backdrop);

        const width = window.innerWidth;
        const height = window.innerHeight;
        const fills = (rect) => rect.width >= width * 0.95 && rect.height >= height * 0.9;

        // The app is the smallest full-window element around the profile button
        app = document.querySelector(PROFILE);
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
                } else if (rect.height < height * 0.4) {
                    continue;
                } else if (rect.width < 56) {
                    // The gap between two panels, or the edge of a closed panel
                    unframe(node);
                    if (depth < 16) visit(node, '', depth + 1);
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
        // Spotify can give the parts around a panel a color later, such as while the pointer is over "Now playing"
        for (const panel of document.querySelectorAll('[data-spotx="panel"]')) {
            unframe(panel);
            for (let node = panel.parentElement; node && node !== app && app.contains(node); node = node.parentElement) {
                if (!['panel', 'bar', 'clear', 'lyrics'].includes(node.dataset.spotx)) mark(node, 'shell');
                unframe(node);
            }
        }
        const bar = topBar();
        if (bar) {
            mark(bar, 'bar');
            // The window buttons have a box of their own
            for (const node of document.elementsFromPoint(width - 20, 10)) {
                if (node !== bar && app.contains(node) && !node.contains(bar) && !node.matches('button, button *') && node.offsetHeight <= 120 && node.offsetWidth < width * 0.3 && isPainted(node)) mark(node, 'clear');
            }
        }
        const panels = [...document.querySelectorAll('[data-spotx="panel"]')].sort((a, b) => b.offsetWidth - a.offsetWidth);
        clearTint(panels);
        markCards(panels);
        fade();
    };

    const lyricsColor = (key) => state[key] || state.colors[key === 'lyrics' ? 'elevated' : 'text'];

    let fontKey = '';
    let imageKey = '';
    let imageCss = '';
    let imageLink = '';
    let samples = [];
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
            // Pictures from other sites cannot be sampled
            samples = link ? [] : (state.background.match(/#[0-9a-f]{6}\b/gi) || []).map(toRgb);
            set('background', link ? `url(${JSON.stringify(state.background)})` : isGradient(state.background) ? state.background : plain);
            return;
        }
        const key = `${state.backgroundFile}#${fileVersion}`;
        if (key !== imageKey) {
            imageKey = key;
            const url = await imageUrl(await getFile('background'));
            if (imageKey !== key) return;
            if (imageLink) URL.revokeObjectURL(imageLink);
            imageLink = url;
            imageCss = `url(${JSON.stringify(url)})`;
            set('background', imageCss);
            samples = await sample(url).catch(() => []);
            if (imageKey === key) refresh();
            return;
        }
        if (imageCss) set('background', imageCss);
    };

    // ---- readability ----

    // What text in the panels is seen on, with the picture, the shade and the panel color on top of each other
    const surfaces = (values, picture) => {
        const main = toRgb(values.colors.main);
        return picture.map((color) => mix(main, mix(main, color, clamp(values.shade, 1, 0)), clamp(values.panelOpacity, 1, 0.6)));
    };
    const isPictureReadable = (values, picture) => !picture.length ||
        ['text', 'subtext'].every((key) => worst(toRgb(values.colors[key]), surfaces(values, picture)) >= READABLE);
    const neededShade = (values, picture, from) => {
        let shade = from;
        while (shade < 1 && !isPictureReadable({ ...values, shade }, picture)) shade = Math.min(1, Math.round((shade + 0.05) * 100) / 100);
        return shade;
    };

    // Colors that are too close to what they are shown on, with a replacement for each
    const fixColors = (values) => {
        const { main, elevated, accent } = values.colors;
        const pairs = { text: [main, elevated], subtext: [main, elevated], accent: [main], onAccent: [accent] };
        const colors = {};
        for (const [key, on] of Object.entries(pairs)) {
            // Text on the accent has to fit the accent that is used in the end
            const under = (key === 'onAccent' && colors.accent ? [colors.accent] : on).map(toRgb);
            if (worst(toRgb(values.colors[key]), under) < READABLE) colors[key] = toHex(readable(toRgb(values.colors[key]), under));
        }
        const lyrics = toRgb(values.lyrics || elevated);
        const lyricsText = toRgb(values.lyricsText || colors.text || values.colors.text);
        return { colors, lyricsText: worst(lyricsText, [lyrics]) < READABLE ? toHex(readable(lyricsText, [lyrics])) : '' };
    };

    const apply = (now = true) => {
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
        for (const [name, alpha] of [['tint', 0.1], ['tintHover', 0.16], ['tintPress', 0.07]]) set(name, rgba(state.colors.text, alpha));
        set('scroll', rgba(state.colors.subtext, 0.5));
        // Finding the panels is slow, so it waits while a slider or a color picker moves
        if (now) layout(); else schedule();
        set('blur', `${clamp(state.blur, 100, 0)}px`);
        applyFont().catch(() => { set('font', DEFAULT_FONT); say('The font file could not be used.'); });
        applyBackground().catch(() => { set('background', `linear-gradient(${state.colors.main}, ${state.colors.main})`); say('The background image could not be used.'); });
    };

    const change = (values) => {
        const wasOn = state.on;
        state = { ...state, on: true, ...values };
        if (undo) say('');
        apply(!wasOn);
        saveSoon();
        refresh();
    };

    // ---- editor ----

    const css = `
#spotx-theme-button { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; margin: 0 8px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--text-subdued, #b3b3b3); cursor: pointer; -webkit-app-region: no-drag; }
#spotx-theme-button:hover, #spotx-theme-button:focus-visible, #spotx-theme-button[aria-expanded=true] { color: var(--text-base, #fff); background: var(--background-tinted-highlight, rgba(255, 255, 255, .12)); }
#spotx-theme-button:focus-visible { outline: 2px solid var(--text-base, #fff); outline-offset: 2px; }
#spotx-theme-button.spotx-floating { position: fixed; left: 12px; bottom: 100px; margin: 0; z-index: 9998; background: var(--background-elevated-base, #2a2a2a); color: var(--text-base, #fff); box-shadow: 0 2px 8px rgba(0, 0, 0, .5); }
#spotx-theme-panel { position: fixed; top: 72px; right: 16px; bottom: 104px; width: 344px; max-width: calc(100vw - 32px); max-height: 780px; z-index: 9999; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--ed-line); border-radius: 8px; background: var(--ed-surface); color: var(--ed-text); font-size: 14px; line-height: 1.4; box-shadow: 0 8px 32px rgba(0, 0, 0, .6); -webkit-app-region: no-drag; }
#spotx-theme-panel[hidden] { display: none; }
#spotx-theme-panel * { box-sizing: border-box; }
#spotx-theme-panel header, #spotx-theme-panel footer { display: flex; align-items: center; gap: 8px; padding: 12px 16px; }
#spotx-theme-panel footer { border-top: 1px solid var(--ed-line); }
#spotx-theme-panel h2 { flex: 1; margin: 0; font-size: 16px; font-weight: 700; color: inherit; }
#spotx-theme-panel main { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0 16px 8px; }
#spotx-theme-panel h3, #spotx-theme-panel h4 { margin: 0; font-size: 14px; font-weight: 700; color: inherit; }
#spotx-theme-panel h4 { margin: 12px 0 4px; font-size: 13px; }
#spotx-theme-panel details { margin-top: 4px; padding-bottom: 8px; border-top: 1px solid var(--ed-line); }
#spotx-theme-panel details:not([open]) { padding-bottom: 0; }
#spotx-theme-panel summary { display: flex; align-items: center; justify-content: space-between; min-height: 40px; margin-top: 4px; border-radius: 4px; list-style: none; cursor: pointer; }
#spotx-theme-panel summary::-webkit-details-marker { display: none; }
#spotx-theme-panel summary::after { content: ''; width: 7px; height: 7px; margin-right: 4px; border: solid var(--ed-subtext); border-width: 0 2px 2px 0; transform: rotate(45deg); }
#spotx-theme-panel details[open] > summary::after { transform: rotate(-135deg); }
#spotx-theme-panel summary:hover::after { border-color: var(--ed-text); }
#spotx-theme-panel label { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 36px; color: var(--ed-subtext); }
#spotx-theme-panel label > span:last-child { display: flex; align-items: center; gap: 8px; }
#spotx-theme-panel input[type=text], #spotx-theme-panel select { height: 32px; padding: 0 8px; border: 1px solid var(--ed-border); border-radius: 4px; background: var(--ed-field); color: var(--ed-text); font-size: 14px; }
#spotx-theme-panel select option { background: var(--ed-surface); color: var(--ed-text); }
#spotx-theme-panel input::placeholder { color: var(--ed-subtext); opacity: 1; }
#spotx-theme-panel input[type=text].spotx-bad { border-color: var(--ed-warning); }
#spotx-theme-panel .spotx-hex { width: 84px; }
#spotx-theme-panel .spotx-wide { width: 100%; margin-top: 8px; }
#spotx-theme-panel input[type=color] { width: 32px; height: 32px; padding: 0; border: 0; background: none; cursor: pointer; }
#spotx-theme-panel .spotx-amount { min-width: 40px; text-align: right; font-variant-numeric: tabular-nums; }
#spotx-theme-panel input[type=range] { width: 120px; accent-color: var(--ed-accent); cursor: pointer; }
#spotx-theme-panel button { min-height: 32px; padding: 0 12px; border: 1px solid var(--ed-border); border-radius: 16px; background: transparent; color: var(--ed-text); font-size: 13px; cursor: pointer; }
#spotx-theme-panel button:hover { border-color: var(--ed-text); background: var(--ed-field); }
#spotx-theme-panel button.spotx-on { background: var(--ed-accent); border-color: var(--ed-accent); color: var(--ed-onAccent); }
#spotx-theme-panel :focus-visible { outline: 2px solid var(--ed-text); outline-offset: 2px; }
#spotx-theme-panel .spotx-row { display: flex; flex-wrap: wrap; gap: 8px; }
#spotx-theme-panel .spotx-themes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; padding-top: 4px; }
#spotx-theme-panel button.spotx-theme { display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 4px 4px 6px; border-color: transparent; border-radius: 8px; color: var(--ed-subtext); font-size: 12px; text-align: center; }
#spotx-theme-panel button.spotx-theme.spotx-on { border-color: var(--ed-accent); background: var(--ed-field); color: var(--ed-text); font-weight: 700; }
#spotx-theme-panel .spotx-preview { display: flex; align-items: flex-end; justify-content: space-between; width: 100%; height: 44px; padding: 6px; border: 1px solid var(--ed-line); border-radius: 5px; }
#spotx-theme-panel .spotx-preview i { width: 24px; height: 4px; margin-bottom: 4px; border-radius: 2px; }
#spotx-theme-panel .spotx-preview i + i { width: 12px; height: 12px; margin: 0; border-radius: 50%; }
#spotx-theme-panel .spotx-notice { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 48px; padding: 8px 16px; border-top: 1px solid var(--ed-line); background: var(--ed-field); }
#spotx-theme-panel .spotx-notice[hidden], #spotx-theme-panel .spotx-notice button[hidden] { display: none; }`;

    // The editor wears the theme too, but its own text is always readable, so bad colors can be undone
    const paintEditor = () => {
        if (!panel) return;
        const colors = (state.on ? state : fromPreset('spotify')).colors;
        const surface = toRgb(colors.elevated);
        const text = readable(toRgb(colors.text), [surface], 7);
        const field = mix(text, surface, 0.08);
        const accent = contrast(toRgb(colors.accent), surface) >= 3 ? toRgb(colors.accent) : text;
        const values = {
            surface, text, field, accent, line: mix(text, surface, 0.16), border: mix(text, surface, 0.5),
            subtext: readable(toRgb(colors.subtext), [surface, field]), onAccent: readable(toRgb(colors.onAccent), [accent]),
            warning: readable([255, 107, 122], [surface, field])
        };
        for (const [name, value] of Object.entries(values)) panel.style.setProperty(`--ed-${name}`, toHex(value));
        panel.style.colorScheme = luminance(surface) < 0.18 ? 'dark' : 'light';
    };

    const el = (tag, props = {}, ...children) => {
        const node = Object.assign(document.createElement(tag), props);
        node.append(...children);
        return node;
    };
    const field = (text, ...controls) => el('label', {}, el('span', { textContent: text }), el('span', {}, ...controls));

    let panel = null;
    let button = null;
    let status = null;
    let undo = null;
    const updates = [];
    // With previous settings, the message gets an Undo button
    const say = (text, previous = null) => {
        undo = previous;
        if (!status) return;
        const [message, action] = status.children;
        message.textContent = text;
        action.hidden = !previous;
        status.hidden = !text;
    };
    const refresh = () => { if (panel) { paintEditor(); updates.forEach((update) => update()); } };

    const pickFile = (accept, key, onPicked) => {
        const input = el('input', { type: 'file', accept });
        input.onchange = async () => {
            let file = input.files[0];
            if (!file) return;
            say('');
            picking += 1;
            let picture = [];
            try {
                if (file.size > MAX_FILE) throw new Error('The file must be 25 MB or smaller.');
                if (key === 'background') {
                    const url = await imageUrl(file);
                    picture = await sample(url).catch(() => []);
                    URL.revokeObjectURL(url);
                    file = await shrink(file).catch(() => file);
                }
                else await new FontFace('SpotX check', await file.arrayBuffer()).load().catch(() => { throw new Error('This is not a font file that Spotify can use.'); });
                await putFile(key, file);
                fileVersion += 1;
                onPicked(picture);
            } catch (e) {
                say((e && e.message) || 'The file could not be saved.');
            } finally {
                picking -= 1;
            }
        };
        input.click();
    };

    const build = () => {
        let otherFont = false;
        const hasImage = () => !!state.backgroundFile || /^https:/i.test(state.background);
        // Another theme changes the colors but not a picture that the user added
        const keptImage = () => (hasImage() ? { background: state.background, backgroundFile: state.backgroundFile, shade: state.shade, blur: state.blur,
            panelOpacity: state.panelOpacity, barOpacity: state.barOpacity, cardOpacity: state.cardOpacity } : {});
        const presetRow = el('div', { className: 'spotx-themes', role: 'group', ariaLabel: 'Themes' });
        for (const name of Object.keys(presets)) {
            const { label, background, colors } = presets[name];
            const title = name[0].toUpperCase() + name.slice(1);
            const preview = el('span', { className: 'spotx-preview', ariaHidden: 'true' }, el('i'), el('i'));
            preview.style.background = isGradient(background || '') ? background : colors.main;
            preview.children[0].style.background = colors.text;
            preview.children[1].style.background = colors.accent;
            const choice = el('button', { type: 'button', className: 'spotx-theme', title: label }, preview, title);
            choice.onclick = () => {
                const previous = state;
                const custom = state.on && (!state.preset || state.lyrics || state.lyricsText);
                say('');
                otherFont = false;
                change({ ...fromPreset(name), ...keptImage() });
                if (custom) say(`${title} replaced your colors.`, previous);
            };
            updates.push(() => {
                const active = state.on && state.preset === name;
                choice.classList.toggle('spotx-on', active);
                choice.setAttribute('aria-pressed', active);
            });
            presetRow.append(choice);
        }

        const colorField = (text, read, update) => {
            const picker = el('input', { type: 'color', ariaLabel: `${text} color` });
            const hex = el('input', { type: 'text', className: 'spotx-hex', maxLength: 7, spellcheck: false, autocomplete: 'off', ariaLabel: `${text} color code` });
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
        const fontName = el('input', { type: 'text', className: 'spotx-wide', placeholder: 'Name of an installed font…', ariaLabel: 'Font name', autocomplete: 'off', spellcheck: false });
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
        const withImage = (values, picture = []) => ({ ...values, shade: hasImage() ? state.shade : neededShade(state, picture, state.shade || 0.35) });
        const imageFile = el('button', { type: 'button', textContent: 'Choose image' });
        imageFile.onclick = () => pickFile('image/png,image/jpeg,image/webp,image/gif', 'background', (picture) => change(withImage({ backgroundFile: 'saved' }, picture)));
        const noImage = el('button', { type: 'button', textContent: 'Plain color' });
        noImage.onclick = () => { say(''); link.value = ''; change({ background: '', backgroundFile: '' }); };
        const link = el('input', { type: 'text', className: 'spotx-wide', placeholder: 'Or paste an image link and press Enter…', ariaLabel: 'Image link', autocomplete: 'off', spellcheck: false });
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
                input.setAttribute('aria-valuetext', amount.textContent);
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
            const previous = state;
            otherFont = false;
            state = initial();
            apply();
            save();
            refresh();
            say("Back to Spotify's own look.", previous);
        };

        const undoButton = el('button', { type: 'button', textContent: 'Undo', hidden: true });
        undoButton.onclick = () => {
            state = undo;
            say('');
            apply();
            save();
            refresh();
            close.focus();
        };
        status = el('div', { className: 'spotx-notice', role: 'status', hidden: true }, el('span'), undoButton);

        const advice = el('span');
        const fix = el('button', { type: 'button', textContent: 'Fix' });
        const warning = el('div', { className: 'spotx-notice', role: 'status', hidden: true }, advice, fix);
        const names = { text: 'Text', subtext: 'Secondary text', accent: 'Accent', onAccent: 'Text on accent' };
        updates.push(() => {
            const { colors, lyricsText } = fixColors(state);
            const bad = [...Object.keys(colors).map((key) => names[key]), ...(lyricsText ? ['Lyrics text'] : [])];
            const picture = !bad.length && !isPictureReadable(state, samples);
            warning.hidden = !state.on || !(bad.length || picture);
            const message = bad.length ? `Low contrast, hard to read: ${bad.join(', ')}` : picture ? 'Text is hard to read over this background' : '';
            if (advice.textContent !== message) advice.textContent = message;
        });
        fix.onclick = () => {
            const previous = state;
            const { colors, lyricsText } = fixColors(state);
            const values = { colors: { ...state.colors, ...colors } };
            if (Object.keys(colors).length) values.preset = '';
            if (lyricsText) values.lyricsText = lyricsText;
            values.shade = neededShade({ ...state, ...values }, samples, state.shade);
            change(values);
            say('Text is readable now.', previous);
            close.focus();
        };

        const section = (title, open, ...content) => {
            const heading = el('summary', {}, el('h3', { textContent: title }));
            const part = el('details', { open }, heading, ...content);
            // Show what just opened, it can be below the visible part
            heading.addEventListener('click', () => requestAnimationFrame(() => { if (part.open) part.scrollIntoView({ block: 'nearest' }); }));
            return part;
        };
        panel = el('div', { id: 'spotx-theme-panel', role: 'dialog', ariaLabel: 'Theme', hidden: true },
            el('header', {}, el('h2', { textContent: 'Theme' }), close),
            el('main', {},
                presetRow,
                section('Background', true, el('div', { className: 'spotx-row' }, imageFile, noImage), link,
                    slider('Darken', 'shade', 1, 0.05), slider('Blur', 'blur', 40, 1),
                    el('h4', { textContent: 'Opacity over the background' }),
                    slider('Panels', 'panelOpacity', 1, 0.05), slider('Top and player bar', 'barOpacity', 1, 0.05), slider('Cards and lists', 'cardOpacity', 1, 0.05)),
                section('Colors', false, ...colorFields),
                section('Lyrics', false, ...lyricsFields, slider('Panel opacity', 'lyricsOpacity', 1, 0.05)),
                section('Font', false, field('Font', fontSelect), fontName, el('div', { className: 'spotx-row' }, fontFile))),
            warning, status,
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
        button.setAttribute('aria-expanded', !panel.hidden);
        if (panel.hidden) { say(''); dropUnusedFiles(); button.focus(); }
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
        button = el('button', { id: 'spotx-theme-button', type: 'button', title: 'Theme (Ctrl+Shift+Y)', ariaLabel: 'Theme', ariaExpanded: 'false' });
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
        const isLarge = (node) => node.offsetWidth > window.innerWidth * 0.3 || node.offsetHeight > window.innerHeight * 0.4;
        new MutationObserver((changes) => {
            if (waiting) return;
            // The cover color arrives later as an inline style, other style changes are progress bars and the like
            const relevant = changes.some(({ type, target, attributeName }) => type === 'childList' ||
                ((attributeName === 'class' || /background|--/.test(target.getAttribute('style'))) && isLarge(target)));
            if (relevant || stage) schedule();
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
        for (const type of ['transitionend', 'animationend']) {
            document.addEventListener(type, ({ target }) => { if (stage || isLarge(target)) schedule(); }, true);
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
        dropUnusedFiles();
    };

    apply();
    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start);
})();
