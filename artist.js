// Artist mode: click any pixel sprite on the page and recolour it, live, everywhere it appears.
//
// Off for everyone by default. Visit any page with ?artist to turn it on (it stays on across The Puzz, The Muze and
// the menu, which share one domain); ?artist=off or the panel's Exit button turns it off.
// Swaps are kept in this browser only. "Copy swaps" gives a list to paste into LibreSprite or a message, and each
// sprite can be downloaded recoloured as a PNG. Nothing here changes the site for anyone else.
//
// The same file is copied into The-Puzz, The-Muze and TheCosmicKitchen.github.io; keep the copies identical.
(() => {
  const ON = 'artist-mode', KEY = 'artist-swaps';
  const q = new URLSearchParams(location.search);
  if (q.has('artist')) q.get('artist') === 'off' ? localStorage.removeItem(ON) : localStorage.setItem(ON, '1');
  if (!localStorage.getItem(ON)) return;

  // swaps: sprite key -> { "#rrggbb": "#rrggbb" }. A sprite's key is its folder and file name, e.g. "hub/sushi.png",
  // so the same swaps apply on the live site and in a local copy.
  let swaps = {};
  try { swaps = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  const save = () => localStorage.setItem(KEY, JSON.stringify(swaps));
  const abs = u => new URL(u, location.href).href;
  const keyOf = u => new URL(u, location.href).pathname.split('/').filter(Boolean).slice(-2).join('/');
  const isSprite = u => /\.png$/i.test(new URL(u, location.href).pathname);
  const hex = (r, g, b) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');

  // ---- sprites: original pixels, palette, and the current recoloured URL --------------------------------------
  const sprites = new Map();      // original absolute URL -> { key, url, img, palette, out }
  const blobToOrig = new Map();   // recoloured blob URL -> original absolute URL
  function load(url) {
    url = abs(url);
    if (sprites.has(url)) return sprites.get(url).ready;
    const s = { key: keyOf(url), url, out: url, palette: [] };
    s.ready = new Promise(res => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
        const x = c.getContext('2d'); x.drawImage(img, 0, 0);
        s.data = x.getImageData(0, 0, c.width, c.height);
        const n = new Map(), d = s.data.data;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { const h = hex(d[i], d[i + 1], d[i + 2]); n.set(h, (n.get(h) || 0) + 1); }
        s.palette = [...n].sort((a, b) => b[1] - a[1]).map(([h]) => h);
        res(s);
      };
      img.onerror = () => res(null);
      img.src = url;
    });
    sprites.set(url, s);
    return s.ready;
  }
  async function render(s) {
    const map = swaps[s.key];
    if (s.out !== s.url) { URL.revokeObjectURL(s.out); blobToOrig.delete(s.out); }
    if (!map || !Object.keys(map).length) { s.out = s.url; return; }
    const src = s.data, out = new ImageData(new Uint8ClampedArray(src.data), src.width, src.height), d = out.data;
    const rgb = {}; for (const [a, b] of Object.entries(map)) rgb[a] = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const to = rgb[hex(d[i], d[i + 1], d[i + 2])];
      if (to) [d[i], d[i + 1], d[i + 2]] = to;
    }
    const c = document.createElement('canvas'); c.width = out.width; c.height = out.height;
    c.getContext('2d').putImageData(out, 0, 0);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    s.out = URL.createObjectURL(blob); blobToOrig.set(s.out, s.url);
  }
  const outFor = url => { const s = sprites.get(abs(url)); return s ? s.out : url; };

  // ---- where sprites appear: <img src>, SVG <image href>, and url(...) in stylesheets and inline styles --------
  const URL_RE = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
  const cssUses = [];             // { style, prop, text, base }: the original text of every declaration with a .png url
  function scanStyle(style, base) {
    for (let i = 0; i < style.length; i++) {
      const prop = style[i], text = style.getPropertyValue(prop);
      if (!/url\(/.test(text)) continue;
      const urls = [...text.matchAll(URL_RE)].map(m => abs(new URL(m[2], base).href)).filter(isSprite);
      if (!urls.length) continue;
      cssUses.push({ style, prop, text, base, prio: style.getPropertyPriority(prop) });
      urls.forEach(load);
    }
  }
  function scanRules(rules, base) {
    for (const r of rules) {
      if (r.style) scanStyle(r.style, base);
      if (r.cssRules) scanRules(r.cssRules, base);
    }
  }
  function scanSheets() {
    for (const sh of document.styleSheets) { try { scanRules(sh.cssRules, sh.href || location.href); } catch {} }
    document.querySelectorAll('[style]').forEach(el => scanStyle(el.style, location.href));
  }
  function applyCss() {
    for (const u of cssUses) {
      const text = u.text.replace(URL_RE, (m, qt, p) => {
        const a = new URL(p, u.base).href;
        return isSprite(a) ? `url("${outFor(a)}")` : m;
      });
      if (u.style.getPropertyValue(u.prop) !== text) u.style.setProperty(u.prop, text, u.prio);
    }
  }
  const ORIG = 'data-artist-src';
  function origOf(el) {
    if (el.hasAttribute(ORIG)) return el.getAttribute(ORIG);
    const v = el.tagName === 'IMG' ? el.getAttribute('src') : el.getAttribute('href');
    if (!v || v.startsWith('blob:') || !isSprite(v)) return null;
    const a = abs(v); el.setAttribute(ORIG, a); load(a); return a;
  }
  function applyEl(el) {
    const o = origOf(el); if (!o) return;
    const want = outFor(o), attr = el.tagName === 'IMG' ? 'src' : 'href';
    if (el.getAttribute(attr) !== want && abs(el.getAttribute(attr) || '') !== want) el.setAttribute(attr, want);
  }
  const spriteEls = root => root.querySelectorAll ? root.querySelectorAll('img, image') : [];
  function applyAll() { spriteEls(document).forEach(applyEl); applyCss(); }

  // Pages that redraw (Joannagrams' letter ring) put the original file back; recolour new nodes as they arrive.
  new MutationObserver(ms => {
    for (const m of ms) {
      if (m.type === 'attributes') {
        const el = m.target, v = el.getAttribute(m.attributeName) || '';
        if (v.startsWith('blob:')) continue;
        el.removeAttribute(ORIG); applyEl(el);
      } else m.addedNodes.forEach(n => {
        if (n.nodeType !== 1) return;
        if (n.matches('img, image')) applyEl(n);
        spriteEls(n).forEach(applyEl);
        if (n.matches('[style]')) { scanStyle(n.style, location.href); applyCss(); }
      });
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'href'] });

  // ---- picking: which sprites are under a point ---------------------------------------------------------------
  function spritesAt(x, y) {
    const found = new Set();
    for (const el of document.elementsFromPoint(x, y)) {
      if (el.closest('#artist-panel')) continue;
      if (el.matches('img, image')) { const o = origOf(el); if (o) found.add(o); }
      const bg = getComputedStyle(el).backgroundImage;
      for (const m of bg.matchAll(URL_RE)) {
        const a = blobToOrig.get(m[2]) || abs(m[2]);
        if (isSprite(a)) found.add(a);
      }
    }
    return [...found];
  }

  // ---- panel ----------------------------------------------------------------------------------------------------
  const css = `
#artist-panel{position:fixed;right:12px;bottom:12px;z-index:2147483647;width:min(340px,calc(100vw - 24px));max-height:min(78vh,640px);
  display:flex;flex-direction:column;background:#FBF8F2;color:#1E1B18;border:2px solid #1E1B18;border-radius:14px;
  box-shadow:0 10px 30px rgba(0,0,0,.3);font:14px/1.4 system-ui,sans-serif;color-scheme:light}
#artist-panel *{box-sizing:border-box}
#artist-panel header{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #D9D1C3}
#artist-panel header b{flex:1;font-size:15px}
#artist-panel button{font:600 12.5px system-ui,sans-serif;padding:5px 9px;border-radius:8px;border:1.5px solid #1E1B18;background:#fff;color:#1E1B18;cursor:pointer}
#artist-panel button.on{background:#1E1B18;color:#fff}
#artist-panel .body{overflow:auto;padding:10px 12px;display:flex;flex-direction:column;gap:12px}
#artist-panel .hint{color:#6B6258;margin:0}
#artist-panel .sp{border:1px solid #D9D1C3;border-radius:10px;padding:8px;background:#fff}
#artist-panel .sp .top{display:flex;gap:10px;align-items:center;margin-bottom:6px}
#artist-panel .sp img{width:64px;height:64px;object-fit:contain;image-rendering:pixelated;background:repeating-conic-gradient(#eee 0 25%,#fff 0 50%) 0 0/12px 12px;border-radius:6px}
#artist-panel .sp img.strip{object-fit:cover;object-position:left}
#artist-panel .sp .name{flex:1;font-weight:700;word-break:break-all}
#artist-panel .sw{display:flex;flex-wrap:wrap;gap:6px}
#artist-panel button.c{position:relative;width:34px;height:34px;padding:0;border-radius:7px;border:1.5px solid #1E1B18;overflow:hidden}
#artist-panel button.c i{position:absolute;right:0;bottom:0;width:12px;height:12px;border-top-left-radius:4px;border:1px solid rgba(0,0,0,.4)}
#artist-panel button.c.sel{outline:3px solid #2F6FEB;outline-offset:2px}
#artist-panel .row{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
#artist-panel .ed{margin-top:10px;padding-top:10px;border-top:1px dashed #D9D1C3;display:flex;flex-direction:column;gap:8px}
#artist-panel .ed .sv{position:relative;height:140px;border-radius:8px;touch-action:none;cursor:crosshair;
  background:linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl(var(--h) 100% 50%))}
#artist-panel .ed .hue{position:relative;height:16px;border-radius:8px;touch-action:none;cursor:ew-resize;
  background:linear-gradient(to right,#f00,#ff0 17%,#0f0 33%,#0ff 50%,#00f 67%,#f0f 83%,#f00)}
#artist-panel .ed .th{position:absolute;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1.5px #1E1B18,inset 0 0 0 1px rgba(0,0,0,.3);pointer-events:none}
#artist-panel .ed .hue .th{top:50%}
#artist-panel .ed .sv:focus-visible,#artist-panel .ed .hue:focus-visible{outline:3px solid #2F6FEB;outline-offset:2px}
#artist-panel .ed .cmp{display:flex;align-items:center;gap:8px}
#artist-panel .ed .cmp .pair{display:flex;height:34px;width:86px;border:1.5px solid #1E1B18;border-radius:8px;overflow:hidden;flex:none}
#artist-panel .ed .cmp .pair span{flex:1}
#artist-panel .ed .cmp .pair .was{cursor:pointer}
#artist-panel .ed .cmp small{color:#6B6258;line-height:1.25}
#artist-panel .ed .fields{display:grid;grid-template-columns:auto repeat(3,1fr);gap:4px 6px;align-items:center}
#artist-panel .ed .fields b{font-size:11px;color:#6B6258;letter-spacing:.06em}
#artist-panel .ed input{width:100%;min-width:0;font:13px ui-monospace,monospace;padding:4px 5px;border:1.5px solid #CFC6B6;border-radius:6px;background:#fff;color:#1E1B18}
#artist-panel .ed input:focus{outline:none;border-color:#2F6FEB}
#artist-panel .ed input.bad{border-color:#E5484D}
#artist-panel .ed .hex{grid-column:2/5}
#artist-panel .ed .pal b{display:block;font-size:11px;color:#6B6258;letter-spacing:.06em;margin-bottom:4px;text-transform:uppercase}
#artist-panel .ed .chips{display:flex;flex-wrap:wrap;gap:4px}
#artist-panel .ed .chips button{width:22px;height:22px;padding:0;border-radius:5px;border:1px solid rgba(0,0,0,.35)}
#artist-panel .ed .chips button:hover{transform:scale(1.15)}
#artist-panel .ed .chips em{font-size:12px;color:#6B6258}
.artist-hover{outline:3px dashed #E5484D !important;outline-offset:2px}`;
  const panel = document.createElement('div');
  panel.id = 'artist-panel';
  panel.innerHTML = `<style>${css}</style>
    <header><b>🎨 Artist mode</b><button data-a="pick" class="on">Picking</button><button data-a="min">–</button><button data-a="exit">Exit</button></header>
    <div class="body"><p class="hint">Click any pixel art on the page to see its colours. Click a colour to change it. Turn off <b>Picking</b> to use the page normally.</p>
    <div class="list"></div>
    <div class="row"><button data-a="copy">Copy swaps</button><button data-a="resetall">Reset all</button></div></div>`;
  const list = panel.querySelector('.list'), body = panel.querySelector('.body');
  let picking = true, shown = [];

  function card(s) {
    const map = swaps[s.key] || {};
    const el = document.createElement('div'); el.className = 'sp';
    el.innerHTML = `<div class="top"><img alt=""><span class="name"></span></div><div class="sw"></div>
      <div class="row"><button data-a="reset">Reset</button><button data-a="png">Download PNG</button></div>`;
    el.querySelector('img').src = s.out;
    // an animation strip (a row of square frames) previews as its first frame
    if (s.data.width >= 3 * s.data.height && s.data.width % s.data.height === 0) el.querySelector('img').classList.add('strip');
    el.querySelector('.name').textContent = s.key;
    const sw = el.querySelector('.sw');
    for (const h of s.palette) {
      const now = map[h] || h;
      const b = document.createElement('button'); b.className = 'c'; b.title = h + (map[h] ? ' → ' + map[h] : '');
      b.style.background = now; b.setAttribute('aria-label', 'Change ' + h);
      b.innerHTML = `<i style="background:${h}"></i>`;
      b.addEventListener('click', () => (picker.isFor(s, h) ? picker.close() : picker.open(el, b, s, h)));
      sw.append(b);
    }
    el.addEventListener('click', async e => {
      const a = e.target.dataset.a;
      if (a === 'reset') { delete swaps[s.key]; save(); await update(s); }
      if (a === 'png') { const link = document.createElement('a'); link.href = s.out; link.download = s.key.replace(/\//g, '-'); link.click(); }
    });
    return el;
  }
  function drawList() { list.replaceChildren(...shown.map(u => sprites.get(u)).filter(s => s && s.data).map(card)); }

  let pending = new Map(), timer;
  function setSwap(s, from, to) {
    const map = swaps[s.key] = swaps[s.key] || {};
    if (to.toLowerCase() === from) delete map[from]; else map[from] = to.toLowerCase();
    if (!Object.keys(map).length) delete swaps[s.key];
    save();
    // colour inputs fire on every drag step: redraw at most every 60ms
    pending.set(s.url, s); clearTimeout(timer);
    timer = setTimeout(async () => { const all = [...pending.values()]; pending.clear(); for (const p of all) await update(p, true); }, 60);
  }
  async function update(s, keepInputs) {
    // the same file can be loaded under several URLs (relative paths): recolour every copy with this key
    for (const t of sprites.values()) if (t.key === s.key && t.data) await render(t);
    applyAll();
    if (keepInputs) {
      list.querySelectorAll('.sp').forEach((c, i) => {
        const t = sprites.get(shown[i]); if (!t || t.key !== s.key) return;
        c.querySelector('img').src = t.out;
        const map = swaps[t.key] || {};
        c.querySelectorAll('button.c').forEach((l, j) => { const h = t.palette[j]; l.style.background = map[h] || h; l.title = h + (map[h] ? ' → ' + map[h] : ''); });
      });
    } else drawList();
  }

  // ---- the colour picker: opens under a sprite's swatches when you click one -----------------------------------
  // A saturation/brightness square and hue bar, hex / RGB / HSL fields, an eyedropper (where the browser has one),
  // tints and shades of the current colour, recent picks, and every colour used by sprites on this page.
  const RECENT = 'artist-recent';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const toRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const toHex = (r, g, b) => hex(...[r, g, b].map(v => clamp(Math.round(v), 0, 255)));
  function rgb2hsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
    const h = !d ? 0 : mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: (h * 60 + 360) % 360, s: mx ? d / mx : 0, v: mx };
  }
  function hsv2rgb({ h, s, v }) {
    const f = n => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); };
    return [f(5), f(3), f(1)];
  }
  function rgb2hsl(r, g, b) {
    const { h, s: sv, v } = rgb2hsv(r, g, b), l = v * (1 - sv / 2);
    return [Math.round(h), Math.round((l === 0 || l === 1 ? 0 : (v - l) / Math.min(l, 1 - l)) * 100), Math.round(l * 100)];
  }
  function hsl2rgb(h, s, l) {
    s /= 100; l /= 100; const a = s * Math.min(l, 1 - l);
    const f = n => { const k = (n + h / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
    return [f(0), f(8), f(4)];
  }
  // a tint/shade ladder: the same hue, lighter and darker, the way pixel artists build ramps
  const ramp = h => { const [H, S, L] = rgb2hsl(...toRgb(h)); return [...new Set([-36, -24, -12, 12, 24, 36].map(d => toHex(...hsl2rgb(H, S, clamp(L + d, 0, 100)))))].filter(c => c !== h); };

  const picker = (() => {
    const ed = document.createElement('div'); ed.className = 'ed';
    ed.innerHTML = `
      <div class="sv" tabindex="0" role="slider" aria-label="Saturation and brightness"><div class="th"></div></div>
      <div class="hue" tabindex="0" role="slider" aria-label="Hue" aria-valuemin="0" aria-valuemax="360"><div class="th"></div></div>
      <div class="cmp"><div class="pair"><span class="was" title="Original: tap to go back to it"></span><span class="now"></span></div>
        <small>Left: the original. Right: the new colour.</small></div>
      <div class="fields">
        <b>HEX</b><input class="hex" data-f="hex" maxlength="7" spellcheck="false" aria-label="Hex">
        <b>RGB</b><input data-f="r" inputmode="numeric" aria-label="Red"><input data-f="g" inputmode="numeric" aria-label="Green"><input data-f="b" inputmode="numeric" aria-label="Blue">
        <b>HSL</b><input data-f="H" inputmode="numeric" aria-label="Hue (degrees)"><input data-f="S" inputmode="numeric" aria-label="Saturation (%)"><input data-f="L" inputmode="numeric" aria-label="Lightness (%)">
      </div>
      <div class="row" style="margin-top:0"><button data-p="drop" hidden>Eyedropper</button><button data-p="orig">Original</button><button data-p="done">Done</button></div>
      <div class="pal"><b>Lighter / darker</b><div class="chips" data-c="ramp"></div></div>
      <div class="pal"><b>Recent</b><div class="chips" data-c="recent"></div></div>
      <div class="pal"><b>On this page</b><div class="chips" data-c="page"></div></div>`;
    const $ = q => ed.querySelector(q), sv = $('.sv'), hue = $('.hue'), F = {};
    ed.querySelectorAll('input').forEach(i => (F[i.dataset.f] = i));
    if (window.EyeDropper) $('[data-p=drop]').hidden = false;
    let cur = null, hsv = { h: 0, s: 0, v: 0 }, recentT;

    const now = () => toHex(...hsv2rgb(hsv));
    function paint(skip) {
      const h = now(), [r, g, b] = toRgb(h), [H, S, L] = rgb2hsl(r, g, b);
      sv.style.setProperty('--h', hsv.h);
      $('.sv .th').style.cssText = `left:${hsv.s * 100}%;top:${(1 - hsv.v) * 100}%;background:${h}`;
      $('.hue .th').style.cssText = `left:${hsv.h / 3.6}%;background:hsl(${hsv.h} 100% 50%)`;
      sv.setAttribute('aria-valuetext', `saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`);
      hue.setAttribute('aria-valuenow', Math.round(hsv.h));
      $('.now').style.background = h;
      const vals = { hex: h, r, g, b, H, S, L };
      for (const k in F) if (F[k] !== skip) { F[k].value = vals[k]; F[k].classList.remove('bad'); }
      chips('ramp', ramp(h));
    }
    function chips(which, colours, empty) {
      const box = $(`[data-c=${which}]`);
      box.replaceChildren(...colours.map(c => { const b = document.createElement('button'); b.style.background = c; b.title = c; b.dataset.hex = c; return b; }));
      if (!colours.length && empty) box.innerHTML = `<em>${empty}</em>`;
    }
    function remember(h) {
      let r = []; try { r = JSON.parse(localStorage.getItem(RECENT)) || []; } catch {}
      r = [h, ...r.filter(x => x !== h)].slice(0, 16);
      localStorage.setItem(RECENT, JSON.stringify(r)); return r;
    }
    const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT)) || []; } catch { return []; } };
    // apply the colour to the sprite; keepHue stops grey/black from snapping the hue bar back to red
    function set(h, { from, keepHue, remember: rem } = {}) {
      const [r, g, b] = toRgb(h), n = rgb2hsv(r, g, b);
      hsv = keepHue && (!n.s || !n.v) ? { ...n, h: hsv.h } : n;
      commit(from, rem);
    }
    function commit(from, rem = true) {
      paint(from);
      setSwap(cur.s, cur.from, now());
      if (rem) { clearTimeout(recentT); recentT = setTimeout(() => chips('recent', remember(now())), 400); }
    }

    // dragging on the square and the hue bar (mouse, pen or finger)
    function drag(el, move) {
      el.addEventListener('pointerdown', e => {
        e.preventDefault(); el.focus(); el.setPointerCapture(e.pointerId);
        const at = ev => { const r = el.getBoundingClientRect(); move(clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1)); commit(null, false); };
        at(e);
        const up = () => { el.removeEventListener('pointermove', at); chips('recent', remember(now())); };
        el.addEventListener('pointermove', at); el.addEventListener('pointerup', up, { once: true }); el.addEventListener('pointercancel', up, { once: true });
      });
    }
    drag(sv, (x, y) => { hsv.s = x; hsv.v = 1 - y; });
    drag(hue, x => { hsv.h = x * 360; });
    // arrow keys nudge (Shift for bigger steps)
    sv.addEventListener('keydown', e => {
      const d = e.shiftKey ? .1 : .01, k = { ArrowLeft: ['s', -d], ArrowRight: ['s', d], ArrowUp: ['v', d], ArrowDown: ['v', -d] }[e.key];
      if (!k) return; e.preventDefault(); hsv[k[0]] = clamp(hsv[k[0]] + k[1], 0, 1); commit();
    });
    hue.addEventListener('keydown', e => {
      const d = (e.shiftKey ? 15 : 1) * ({ ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key] || 0);
      if (!d) return; e.preventDefault(); hsv.h = (hsv.h + d + 360) % 360; commit();
    });

    // typing: hex takes #abc, abc, #aabbcc or aabbcc; numbers are clamped
    ed.addEventListener('input', e => {
      const i = e.target, f = i.dataset.f; if (!f) return;
      if (f === 'hex') {
        let v = i.value.trim().replace(/^#?/, '#').toLowerCase();
        if (/^#[0-9a-f]{3}$/.test(v)) v = '#' + [...v.slice(1)].map(c => c + c).join('');
        const ok = /^#[0-9a-f]{6}$/.test(v); i.classList.toggle('bad', !ok);
        if (ok) set(v, { from: i, keepHue: true });
        return;
      }
      const n = k => +F[k].value, ok = /^\d{1,3}$/.test(i.value.trim());
      i.classList.toggle('bad', !ok); if (!ok) return;
      if ('rgb'.includes(f)) set(toHex(n('r'), n('g'), n('b')), { from: i, keepHue: true });
      else set(toHex(...hsl2rgb(clamp(n('H'), 0, 360), clamp(n('S'), 0, 100), clamp(n('L'), 0, 100))), { from: i, keepHue: true });
    });
    ed.addEventListener('focusout', e => { if (e.target.matches('input')) paint(); });   // tidy up half-typed values
    ed.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); if (e.key === 'Escape') close(); });

    ed.addEventListener('click', async e => {
      const t = e.target;
      if (t.dataset.hex) return set(t.dataset.hex);
      if (t.classList.contains('was') || t.dataset.p === 'orig') return set(cur.from, { remember: false });
      if (t.dataset.p === 'done') return close();
      if (t.dataset.p === 'drop') {
        try { const { sRGBHex } = await new EyeDropper().open(); set(sRGBHex.length === 7 ? sRGBHex.toLowerCase() : toHex(...sRGBHex.match(/\d+/g).map(Number))); } catch {}
      }
    });

    function open(cardEl, btn, s, from) {
      close();
      cur = { s, from, btn };
      btn.classList.add('sel'); cardEl.append(ed);
      $('.was').style.background = from;
      set((swaps[s.key] || {})[from] || from, { remember: false });
      chips('recent', recent(), 'Colours you pick show up here.');
      const all = new Set(); for (const t of sprites.values()) if (t.data) t.palette.forEach(c => all.add(c));
      chips('page', [...all].slice(0, 64));
      ed.scrollIntoView({ block: 'nearest' });
    }
    function close() { if (!cur) return; cur.btn.classList.remove('sel'); ed.remove(); cur = null; }
    const isFor = (s, from) => !!cur && cur.s.key === s.key && cur.from === from && ed.isConnected;
    return { open, close, isFor };
  })();

  panel.addEventListener('click', async e => {
    const a = e.target.dataset.a; if (!a) return;
    if (a === 'pick') { picking = !picking; e.target.classList.toggle('on', picking); e.target.textContent = picking ? 'Picking' : 'Pick'; clearHover(); }
    if (a === 'min') { const hide = body.style.display !== 'none'; body.style.display = hide ? 'none' : ''; e.target.textContent = hide ? '+' : '–'; }
    if (a === 'exit') { localStorage.removeItem(ON); location.reload(); }
    if (a === 'resetall') { if (!confirm('Reset every colour change on every sprite?')) return; swaps = {}; save(); for (const s of sprites.values()) if (s.data) await render(s); applyAll(); drawList(); }
    if (a === 'copy') {
      const text = Object.entries(swaps).map(([k, m]) => k + '\n' + Object.entries(m).map(([f, t]) => `  ${f} → ${t}`).join('\n')).join('\n\n') || 'No colour changes yet.';
      try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied!'; } catch { prompt('Copy the swaps:', text); }
      setTimeout(() => (e.target.textContent = 'Copy swaps'), 1500);
    }
  });

  let hoverEl = null;
  const clearHover = () => { if (hoverEl) hoverEl.classList.remove('artist-hover'); hoverEl = null; };
  document.addEventListener('pointermove', e => {
    if (!picking || panel.contains(e.target)) return clearHover();
    const el = document.elementsFromPoint(e.clientX, e.clientY).find(el => !el.closest('#artist-panel') &&
      (el.matches('img, image') ? origOf(el) : /url\(/.test(getComputedStyle(el).backgroundImage) && spritesAtEl(el)));
    if (el === hoverEl) return; clearHover(); if (el && el !== document.body && el !== document.documentElement) { hoverEl = el; el.classList.add('artist-hover'); }
  }, true);
  const spritesAtEl = el => [...getComputedStyle(el).backgroundImage.matchAll(URL_RE)].some(m => isSprite(blobToOrig.get(m[2]) || abs(m[2])));

  // While picking, a click selects sprites instead of following links or pressing buttons.
  const swallow = e => { if (picking && !panel.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } };
  ['pointerdown', 'pointerup', 'mousedown', 'mouseup'].forEach(t => document.addEventListener(t, swallow, { capture: true, passive: false }));
  document.addEventListener('click', async e => {
    if (!picking || panel.contains(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    const urls = spritesAt(e.clientX, e.clientY);
    if (!urls.length) return;
    await Promise.all(urls.map(load));
    shown = urls; body.style.display = ''; panel.querySelector('[data-a=min]').textContent = '–';
    drawList();
  }, true);

  async function start() {
    document.body.append(panel);
    scanSheets();
    spriteEls(document).forEach(origOf);
    const all = await Promise.all([...sprites.values()].map(s => s.ready));
    for (const s of all) if (s && swaps[s.key]) await render(s);
    applyAll();
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
})();
