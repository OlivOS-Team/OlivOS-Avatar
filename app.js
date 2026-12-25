(function () {
  'use strict';

  const CLASS_COLOR = { 1: '#3ddc84', 2: '#ff9a3c', 3: '#ff4d6d' };
  const CLS_BIT = { 1: 4, 2: 2, 3: 1 };
  // Marks a core tile as the button that steps its cyclic code.
  const CORE_STEP_ICON = '<svg class="core-code-step" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></svg>';
  const THEME_KEY = 'olivos-avatar-theme';
  // The background color is the single source of truth: the gradient endpoints
  // are always derived from it (same hue/saturation, lightness scaled).
  const DEFAULT_BG_COLOR = '#00a0ea';
  const BG_GRADIENT_LIGHT = 1.05;
  const BG_GRADIENT_DARK = 0.84;
  // Optional text drawn at the centre of the ring. The opening inside the ring
  // is about 16 high and 18.5 wide in the 44 space; the text is scaled to fit.
  const CENTER_TEXT_MAX = 3;
  const CENTER_TEXT_BOX = { w: 12.4, h: 8.6 };
  const CENTER_TEXT_MAX_SIZE = 12.5;
  // Impact (bundled with Windows and macOS) only has a regular cut, so whatever
  // it cannot render falls back to this stack in bold.
  const CENTER_TEXT_FALLBACK = '"Segoe UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
  // Count user-perceived characters: "❤️" (with variation selector) is one.
  const CENTER_SEGMENTER = (typeof Intl !== 'undefined' && Intl.Segmenter)
    ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : null;
  // Blur of the strips, as the standard deviation of a Gaussian in the 44
  // space at 100%. The strips are T (about 3.43) thick: by BLUR_MAX a strip
  // only reaches about half brightness and the ring has melted into a glow.
  const BLUR_MAX = 2.5;
  // A Gaussian is indistinguishable from zero this many sigmas out.
  const BLUR_TAILS = 3;
  // Picture-in-picture: a small copy of the preview that stays in the corner
  // as soon as the real one is no longer fully in view.
  const PIP_PIXELS = 336;
  // Once the top of the preview rises above this line (about where the sticky
  // header ends) the copy shows, so the preview stays in sight while the
  // options below are being adjusted.
  const PIP_EDGE = 80;

  // Defaults are also what the share link leaves out, so a link only carries
  // the settings that were actually changed.
  const DEFAULTS = {
    rounded: true,
    radiusPct: 36,
    bgColor: DEFAULT_BG_COLOR,
    backgroundGradient: true,
    blurPct: 0,
    occlusion: true,
    colorize: false,
    showCores: false,
    showOutlines: false,
    downloadSize: 512,
  };

  const state = {
    text: 'OlivOS',
    centerText: '',
    config: [],
    ...DEFAULTS,
  };

  const $ = (id) => document.getElementById(id);
  const canvas = $('stage');
  const pip = $('pip');
  const pipCanvas = $('pipStage');
  const seedInput = $('seedInput');
  const codeInput = $('codeInput');
  const centerInput = $('centerText');
  const coreCodesEl = $('coreCodes');
  const codeStatus = $('codeStatus');
  const currentTextEl = $('currentText');
  const traceFormulaEl = $('traceFormula');
  const traceBitsEl = $('traceBits');
  const traceCodeEl = $('traceCode');
  const downloadSizeEl = $('downloadSize');
  const advancedPanel = $('advancedPanel');
  const themeToggle = $('themeToggle');
  const menuToggle = $('menuToggle');
  const siteNav = $('siteNav');
  const checksBody = $('checksBody');

  // ---------------------------------------------------------- encoding
  function presentClasses(core) {
    const present = new Set();
    state.config.forEach(([cls, c]) => {
      if (c === core && CLS_BIT[cls]) present.add(cls);
    });
    return [1, 2, 3].filter((cls) => present.has(cls));
  }

  function coreRaw(core) {
    let raw = 0;
    presentClasses(core).forEach((cls) => { raw |= CLS_BIT[cls]; });
    return raw;
  }

  function grayEncode(raw) {
    return (raw ^ (raw >> 1)) & 7;
  }

  function grayDecode(gray) {
    let raw = 0;
    let bit = 0;
    for (let i = 2; i >= 0; i--) {
      bit ^= (gray >> i) & 1;
      raw |= bit << i;
    }
    return raw;
  }

  function bits3(n) {
    return n.toString(2).padStart(3, '0');
  }

  function currentCodeGroups() {
    const groups = [];
    for (let core = 1; core <= 6; core++) {
      groups.push(bits3(grayEncode(coreRaw(core))));
    }
    return groups;
  }

  // User-facing code: #xxxxxx, one digit 0~7 per core
  // (digit = binary value of the 3-bit cyclic code).
  function groupToDigit(group) {
    return parseInt(group, 2);
  }

  function codeDigits(groups) {
    return groups.map(groupToDigit).join('');
  }

  function formatCode(groups) {
    return '#' + codeDigits(groups);
  }

  function configFromGroups(groups) {
    const config = [];
    for (let core = 1; core <= 6; core++) {
      const gray = parseInt(groups[core - 1], 2);
      const raw = grayDecode(gray);
      [1, 2, 3].forEach((cls) => {
        if (raw & CLS_BIT[cls]) config.push([cls, core]);
      });
    }
    return config;
  }

  function parseCode(text) {
    const compact = text.replace(/[\s,;|\-]/g, '');
    let groups = null;
    const m = compact.match(/^#?([0-7]{6})$/);
    if (m) {
      groups = m[1].split('').map((ch) => bits3(parseInt(ch, 10)));
    } else if (/^[01]{18}$/.test(compact)) {
      groups = [0, 1, 2, 3, 4, 5].map((i) => compact.slice(i * 3, i * 3 + 3));
    }
    if (!groups) return null;
    return configFromGroups(groups);
  }

  function updateCoreCodes() {
    const groups = currentCodeGroups();
    coreCodesEl.innerHTML = groups.map((group, idx) => {
      const core = idx + 1;
      const present = presentClasses(core);
      const desc = present.length ? present.map((cls) => `${cls} 类`).join('、') : '无';
      const step = '点击切换到下一个循环码';
      return `<button type="button" class="core-code${present.length ? ' active' : ''}" data-core="${core}" title="核心 ${core}：${desc}。${step}" aria-label="核心 ${core}，循环码 ${group}，${step}"><span>核心 ${core}</span><b>${group}</b>${CORE_STEP_ICON}</button>`;
    }).join('');
    traceCodeEl.textContent = formatCode(groups);
  }

  function syncTrace() {
    if (state.text === null) {
      traceFormulaEl.textContent = '手动编码';
      traceBitsEl.textContent = '—';
    } else {
      traceFormulaEl.textContent = `"olivos-avatar-v1\\0" + "${IDENTICON.DEFAULT_SALT}" + "\\0" + ${JSON.stringify(state.text)}`;
      traceBitsEl.textContent = IDENTICON.encode(state.text).bits;
    }
    traceCodeEl.textContent = formatCode(currentCodeGroups());
  }

  // ------------------------------------------------------------ drawing
  function hexToHsl(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = ((n >> 16) & 255) / 255;
    const g = ((n >> 8) & 255) / 255;
    const b = (n & 255) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return [0, 0, l];
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return [h / 6, s, l];
  }

  function hslToRgb(h, s, l) {
    if (s === 0) return [l, l, l];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue = (t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [hue(h + 1 / 3), hue(h), hue(h - 1 / 3)];
  }

  function bgGradientStops(hex) {
    const [h, s, l] = hexToHsl(hex);
    const scale = (k) => hslToRgb(h, s, Math.min(1, l * k))
      .map((v) => Math.round(v * 255));
    return { light: scale(BG_GRADIENT_LIGHT), dark: scale(BG_GRADIENT_DARK) };
  }

  function rgbCss(rgb) {
    return `rgb(${rgb.join(',')})`;
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, Math.min(w, h) / 2));
    ctx.beginPath();
    if (r <= 0.001) {
      ctx.rect(x, y, w, h);
      return;
    }
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    ctx.lineTo(x + w, y + h - r);
    ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    ctx.lineTo(x + r, y + h);
    ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    ctx.lineTo(x, y + r);
    ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    ctx.closePath();
  }

  function pathPoly(ctx, poly) {
    ctx.beginPath();
    poly.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p[0], p[1]);
      else ctx.lineTo(p[0], p[1]);
    });
    ctx.closePath();
  }

  function fillPoly(ctx, poly, color) {
    pathPoly(ctx, poly);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function erasePoly(ctx, poly) {
    pathPoly(ctx, poly);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.restore();
  }

  function strokePoly(ctx, poly, color, width) {
    pathPoly(ctx, poly);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  }

  // Draws the strips layer at (0, 0) of the target, softened by a Gaussian of
  // the given standard deviation in device pixels. ctx.filter is the real
  // thing. Browsers without it (Safari before 18) get an approximation:
  // halving keeps every pixel counted and scaling up smooths with a tent, and
  // a few rounds of both come close to a Gaussian (sigma about 0.58 * 2^n).
  function drawStrips(ctx, layer, pad, blur) {
    if (blur < 0.05) {
      ctx.drawImage(layer, -pad, -pad);
      return;
    }
    if (typeof ctx.filter === 'string') {
      ctx.filter = `blur(${blur}px)`;
      ctx.drawImage(layer, -pad, -pad);
      ctx.filter = 'none';
      return;
    }
    const smooth = (canvas) => {
      const c = canvas.getContext('2d');
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      return c;
    };
    const scaled = (src, w, h) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      smooth(canvas).drawImage(src, 0, 0, w, h);
      return canvas;
    };
    const levels = Math.max(1, Math.min(10, Math.round(Math.log2(blur * 1.73))));
    const pyramid = [layer];
    for (let i = 0; i < levels; i++) {
      pyramid.push(scaled(
        pyramid[i],
        Math.max(1, Math.round(pyramid[i].width / 2)),
        Math.max(1, Math.round(pyramid[i].height / 2)),
      ));
    }
    let src = pyramid[levels];
    for (let i = levels; i > 0; i--) {
      src = scaled(src, pyramid[i - 1].width, pyramid[i - 1].height);
    }
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, -pad, -pad);
    ctx.restore();
  }

  function limitCenterText(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return '';
    if (CENTER_SEGMENTER) {
      return Array.from(CENTER_SEGMENTER.segment(raw))
        .slice(0, CENTER_TEXT_MAX).map((s) => s.segment).join('');
    }
    return Array.from(raw).slice(0, CENTER_TEXT_MAX).join('');
  }

  // Impact only has a regular cut and synthetic bolding clogs its counters, so
  // characters it covers are drawn plain while the rest (CJK, symbols, emoji)
  // keep the bold fallback. The line is therefore laid out in runs, in device
  // pixels rather than the scaled 44 space: ink metrics are reported at pixel
  // precision, which is far too coarse for a ~9px font.
  function centerTextRuns(ctx, text) {
    const glyphs = CENTER_SEGMENTER
      ? Array.from(CENTER_SEGMENTER.segment(text)).map((s) => s.segment)
      : Array.from(text);
    const runs = [];
    for (const g of glyphs) {
      // Impact renders the glyph if putting it in front changes the width.
      ctx.font = '72px monospace';
      const byFallback = ctx.measureText(g).width;
      ctx.font = '72px Impact, monospace';
      const covered = ctx.measureText(g).width !== byFallback;
      const last = runs[runs.length - 1];
      if (last && last.covered === covered) last.text += g;
      else runs.push({ text: g, covered });
    }
    return runs;
  }

  function centerRunFont(px, run) {
    return (run.covered ? '' : 'bold ') + px + 'px ' + (run.covered ? 'Impact, ' : '') + CENTER_TEXT_FALLBACK;
  }

  // Ink box of the whole line, relative to the start of the line and to the
  // shared baseline (top extends upwards, bottom downwards). The browser signs
  // the descent: it is negative when the ink ends above the baseline (♡, -),
  // so it must not be clamped to zero.
  function measureCenterRuns(ctx, runs, px) {
    let x = 0;
    let minX = Infinity, maxX = -Infinity, top = -Infinity, bottom = -Infinity;
    for (const run of runs) {
      ctx.font = centerRunFont(px, run);
      const m = ctx.measureText(run.text);
      minX = Math.min(minX, x - m.actualBoundingBoxLeft);
      maxX = Math.max(maxX, x + m.actualBoundingBoxRight);
      top = Math.max(top, m.actualBoundingBoxAscent);
      bottom = Math.max(bottom, m.actualBoundingBoxDescent);
      x += m.width;
    }
    return { minX, maxX, top, bottom };
  }

  function drawCenterText(ctx, text, color, k) {
    const cx = GEO.C[0] * k;
    const cy = GEO.C[1] * k;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const runs = centerTextRuns(ctx, text);
    ctx.font = centerRunFont(1000, runs[0]);
    if (!Number.isFinite(ctx.measureText(runs[0].text).actualBoundingBoxAscent)) {
      // No ink metrics available: fall back to plain centred bold text.
      ctx.font = `bold ${CENTER_TEXT_MAX_SIZE * 0.7 * k}px ${CENTER_TEXT_FALLBACK}`;
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, cx, cy);
      ctx.restore();
      return;
    }
    // Scale the ink of the line into the opening of the ring.
    const big = measureCenterRuns(ctx, runs, 1000);
    const size = Math.min(
      CENTER_TEXT_MAX_SIZE,
      CENTER_TEXT_BOX.w / Math.max((big.maxX - big.minX) / 1000, 1e-6),
      CENTER_TEXT_BOX.h / Math.max((big.top + big.bottom) / 1000, 1e-6),
    );
    // Centre the ink box of the line (not its advance width) on the ring centre.
    const m = measureCenterRuns(ctx, runs, size * k);
    ctx.fillStyle = color;
    let x = cx - (m.minX + m.maxX) / 2;
    const y = cy + (m.top - m.bottom) / 2;
    for (const run of runs) {
      ctx.font = centerRunFont(size * k, run);
      ctx.fillText(run.text, x, y);
      x += ctx.measureText(run.text).width;
    }
    ctx.restore();
  }

  function drawAvatar(target, pixelSize, opts) {
    const ctx = target.getContext('2d');
    target.width = pixelSize;
    target.height = pixelSize;
    const k = pixelSize / GEO.SIZE;
    const cornerRadius = opts.rounded
      ? (opts.radiusPct / 100) * (GEO.SIZE / 2)
      : 0;
    const blur = (opts.blurPct / 100) * BLUR_MAX * k;
    // The strips run past the canvas, and blurring needs that room: cut at the
    // canvas edge, the fade would eat into the strips along the border.
    const pad = blur >= 0.05 ? Math.ceil(BLUR_TAILS * blur) : 0;

    const layer = document.createElement('canvas');
    layer.width = pixelSize + pad * 2;
    layer.height = pixelSize + pad * 2;

    const ring = GEO.ringPolys();
    const comps = state.config.map(([cls, core]) => ({
      cls, core, poly: GEO.component(cls, core),
    }));
    const white = '#ffffff';
    const ringColor = opts.colorize ? '#eef1f5' : white;
    const col = opts.colorize ? CLASS_COLOR : { 1: white, 2: white, 3: white };

    // ---- background
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pixelSize, pixelSize);
    ctx.save();
    ctx.scale(k, k);
    roundRect(ctx, 0, 0, GEO.SIZE, GEO.SIZE, cornerRadius);
    ctx.clip();
    if (opts.backgroundGradient) {
      const { light, dark } = bgGradientStops(opts.bgColor);
      const grad = ctx.createLinearGradient(0, 0, 44, 44);
      grad.addColorStop(0, rgbCss(light));
      grad.addColorStop(1, rgbCss(dark));
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = opts.bgColor;
    }
    ctx.fillRect(0, 0, GEO.SIZE, GEO.SIZE);
    ctx.restore();

    // ---- strips layer
    const lctx = layer.getContext('2d');
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.clearRect(0, 0, layer.width, layer.height);
    lctx.save();
    lctx.translate(pad, pad);
    lctx.scale(k, k);

    const c2 = comps.filter((c) => c.cls === 2);
    const c1 = comps.filter((c) => c.cls === 1);
    const c3 = comps.filter((c) => c.cls === 3);

    if (opts.occlusion) {
      c2.forEach((c) => fillPoly(lctx, c.poly, col[2]));
      c2.forEach((c) => {
        for (let core = 1; core <= 6; core++) {
          if (core === c.core) continue;
          erasePoly(lctx, GEO.offsetConvex(ring[GEO.CORE_EDGE[core]], GEO.GAP));
        }
      });
      c1.forEach((c) => erasePoly(lctx, GEO.offsetConvex(c.poly, GEO.GAP)));
      c1.forEach((c) => fillPoly(lctx, c.poly, col[1]));
      c3.forEach((c) => erasePoly(lctx, GEO.offsetConvex(c.poly, GEO.GAP)));
      c3.forEach((c) => fillPoly(lctx, c.poly, col[3]));
      ring.forEach((p) => fillPoly(lctx, p, ringColor));
    } else {
      ring.forEach((p) => fillPoly(lctx, p, ringColor));
      [c2, c1, c3].forEach((list) => {
        list.forEach((c) => {
          lctx.save();
          lctx.globalAlpha = opts.colorize ? 0.82 : 0.85;
          fillPoly(lctx, c.poly, col[c.cls]);
          lctx.restore();
          if (!opts.colorize) strokePoly(lctx, c.poly, '#ffe066', 0.35);
        });
      });
    }

    lctx.restore();

    // ---- composite onto background clipped to the border shape
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(k, k);
    roundRect(ctx, 0, 0, GEO.SIZE, GEO.SIZE, cornerRadius);
    ctx.clip();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawStrips(ctx, layer, pad, blur);

    // Debug outlines stay sharp, so they go on top of the blur.
    if (opts.showOutlines) {
      ctx.save();
      ctx.scale(k, k);
      comps.forEach((c) => {
        strokePoly(ctx, c.poly, opts.colorize ? '#ffffff' : '#ffe066', 0.35);
      });
      ctx.restore();
    }

    if (opts.centerText) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      drawCenterText(ctx, opts.centerText, ringColor, k);
    }

    if (opts.showCores) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(k, k);
      const off = GEO.T * 0.9 + 5.2;
      for (let core = 1; core <= 6; core++) {
        const e = GEO.edgeData(GEO.CORE_EDGE[core]);
        const x = e.mid[0] + e.n[0] * off;
        const y = e.mid[1] + e.n[1] * off;
        ctx.beginPath();
        ctx.arc(x, y, 1.55, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(18,20,25,.92)';
        ctx.fill();
        ctx.lineWidth = 0.22;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 2.15px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(core), x, y + 0.08);
      }
    }
    ctx.restore();
  }

  function previewOptions() {
    return {
      rounded: state.rounded,
      radiusPct: state.radiusPct,
      bgColor: state.bgColor,
      centerText: state.centerText,
      backgroundGradient: state.backgroundGradient,
      blurPct: state.blurPct,
      occlusion: state.occlusion,
      colorize: state.colorize,
      showCores: state.showCores,
      showOutlines: state.showOutlines,
    };
  }

  function exportOptions() {
    return {
      rounded: state.rounded,
      radiusPct: state.radiusPct,
      bgColor: state.bgColor,
      centerText: state.centerText,
      backgroundGradient: state.backgroundGradient,
      blurPct: state.blurPct,
      occlusion: true,
      colorize: false,
      showCores: false,
      showOutlines: false,
    };
  }

  function renderPreview() {
    drawAvatar(canvas, 1120, previewOptions());
    updateChecks();
    syncPip();
  }

  // The copy is refreshed with every redraw, so it changes as the options do.
  function syncPip() {
    if (!pipCanvas) return;
    const ctx = pipCanvas.getContext('2d');
    ctx.clearRect(0, 0, PIP_PIXELS, PIP_PIXELS);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, PIP_PIXELS, PIP_PIXELS);
  }

  // A setting is not changed until the address bar shows it.
  function commitChange() {
    renderPreview();
    syncUrl();
  }

  // ---------------------------------------------------------- validation
  const OCC_PRIORITY = { 1: 1, 2: 0, 3: 2 };
  const CLASS_RULE = { 1: '1 类正向延伸', 2: '2 类反向延伸', 3: '3 类转角延伸' };

  function updateChecks() {
    if (!checksBody) return;
    const ring = GEO.ringPolys();
    const comps = state.config.map(([cls, core]) => ({
      cls, core, poly: GEO.component(cls, core),
    }));
    const lines = [];
    const tagFor = (cls) => `<span class="check-tag c${cls}">${cls} 类</span>`;

    if (!comps.length) {
      checksBody.innerHTML = '<div class="check-line check-dim">当前只有基础六边形环，没有组件实例。</div>';
      return;
    }

    const sameCoreClass3 = new Set(comps.filter((c) => c.cls === 3).map((c) => c.core));

    comps.forEach((c, idx) => {
      const owner = ring[GEO.CORE_EDGE[c.core]];
      const dist = GEO.polyDist(c.poly, owner);
      const oob = GEO.isOutOfBounds(c.poly);
      const expected = c.cls === 1 ? 0 : GEO.GAP;
      const good = Math.abs(dist - expected) < 0.02;
      const hits3 = comps.filter((o) => o.cls === 3 && o !== c && GEO.polysOverlap(c.poly, o.poly, 0.0));
      const hits1 = comps.filter((o) => o.cls === 1 && o !== c && GEO.polysOverlap(c.poly, o.poly, 0.0));
      let note = '';
      if (c.cls === 1) {
        note = hits3.length
          ? `被 ${hits3.map((o) => `3 类@核心${o.core}`).join('、')} 遮挡，gap 生效`
          : (sameCoreClass3.has(c.core)
            ? '同核心有转角延伸：被 3 类遮挡，gap 生效'
            : '与所属核心直接连接（无缝），未被 3 类遮挡');
      } else if (c.cls === 2) {
        const crossed = [];
        for (let core = 1; core <= 6; core++) {
          if (core === c.core) continue;
          const d2 = GEO.polyDist(c.poly, ring[GEO.CORE_EDGE[core]]);
          if (d2 <= 0.05) crossed.push(core);
        }
        const blockers = [];
        if (crossed.length) blockers.push(`核心 ${crossed.join('、')} 条带`);
        [...hits1, ...hits3].forEach((o) => blockers.push(`${o.cls} 类@核心${o.core}`));
        note = blockers.length
          ? `被 ${blockers.join('、')} 遮挡并留 GAP`
          : '未被其他条带遮挡';
      } else if (c.cls === 3) {
        const prev = c.core === 1 ? 6 : c.core - 1;
        note = `延伸方向平行于核心 ${prev} 方向；端面与核心 ${c.core} 外边共线（最高优先级，不被遮挡）`;
      }
      lines.push(
        `<div class="check-line">
           ${tagFor(c.cls)}
           <span>#${idx + 1} 归属核心 ${c.core}（${GEO.CORE_NAMES[c.core]}）</span>
           <span>距所属核心 <b class="${good ? 'check-ok' : 'check-bad'}">${dist.toFixed(3)}</b>（期望 ${expected.toFixed(3)}）</span>
           <span class="${oob ? 'check-ok' : 'check-bad'}">出界 ${oob ? '✓' : '✗'}</span>
           <span class="check-dim">| ${note}</span>
         </div>`
      );
    });

    for (let i = 0; i < comps.length; i++) {
      for (let j = i + 1; j < comps.length; j++) {
        const a = comps[i];
        const b = comps[j];
        if (!GEO.polysOverlap(a.poly, b.poly, 0.0)) continue;
        let rule;
        if (OCC_PRIORITY[a.cls] === OCC_PRIORITY[b.cls]) {
          rule = `同为 ${CLASS_RULE[a.cls]}，相交处直接合并显示`;
        } else {
          const hi = OCC_PRIORITY[a.cls] > OCC_PRIORITY[b.cls] ? a : b;
          const lo = hi === a ? b : a;
          rule = `${CLASS_RULE[hi.cls]}@核心${hi.core} 遮挡 ${CLASS_RULE[lo.cls]}@核心${lo.core}（gap ${GEO.GAP.toFixed(3)} 生效）`;
        }
        lines.push(
          `<div class="check-line">
             <span class="check-tag">${a.cls}类@${a.core} × ${b.cls}类@${b.core}</span>
             <span>相交</span>
             <span class="check-dim">| ${rule}</span>
           </div>`
        );
      }
    }

    const byCoreCls = new Map();
    comps.forEach((c) => {
      const key = c.core + '-' + c.cls;
      byCoreCls.set(key, (byCoreCls.get(key) || 0) + 1);
    });
    for (let core = 1; core <= 6; core++) {
      if (byCoreCls.get(core + '-1') && !byCoreCls.get(core + '-3')) {
        lines.push(`<div class="check-line check-dim">提示：核心 ${core} 正向延伸无同核心转角延伸 → 与核心条带无缝连接。</div>`);
      }
      if (byCoreCls.get(core + '-1') && byCoreCls.get(core + '-3')) {
        lines.push(`<div class="check-line check-dim">提示：核心 ${core} 同时有正向与转角延伸 → 3 类遮挡 1 类，gap 生效。</div>`);
      }
    }

    checksBody.innerHTML = lines.join('');
  }

  // ------------------------------------------------------------- state
  function applyConfig(config, keepCodeInput) {
    state.config = config;
    updateCoreCodes();
    if (!keepCodeInput) {
      codeInput.value = formatCode(currentCodeGroups());
      codeInput.classList.remove('invalid');
    }
    syncTrace();
    renderPreview();
  }

  function applyText(text, updateUrl) {
    state.text = text;
    const result = IDENTICON.encode(text);
    currentTextEl.textContent = text === '' ? '（空字符串）' : text;
    codeInput.value = formatCode(result.groups);
    codeInput.classList.remove('invalid');
    codeStatus.classList.remove('error');
    codeStatus.textContent = '输入 # 后 6 位数字（每位 0~7）可调整图形，点击核心可循环切换';
    state.config = configFromGroups(result.groups);
    updateCoreCodes();
    syncTrace();
    renderPreview();
    if (updateUrl) syncUrl();
  }

  // ---------------------------------------------------------- share link
  // Every setting lives in the URL. Only the ones that differ from their
  // default are written; readSettings() validates whatever comes back.
  function shareUrl() {
    const url = new URL(window.location.href);
    const p = url.searchParams;
    const put = (key, value) => {
      if (value) p.set(key, value);
      else p.delete(key);
    };
    if (state.text === null) {
      // Typed by hand: the digits are the only source of the picture.
      put('code', codeDigits(currentCodeGroups()));
      p.delete('text');
    } else {
      p.set('text', state.text); // '' is a valid input and must survive as ?text=
      p.delete('code');
    }
    put('center', state.centerText);
    put('rounded', state.rounded ? '' : '0');
    put('radius', state.radiusPct === DEFAULTS.radiusPct ? '' : String(state.radiusPct));
    put('bg', state.bgColor === DEFAULTS.bgColor ? '' : state.bgColor.slice(1));
    put('gradient', state.backgroundGradient ? '' : '0');
    put('blur', state.blurPct ? String(state.blurPct) : '');
    put('occlusion', state.occlusion ? '' : '0');
    put('colorize', state.colorize ? '1' : '');
    put('cores', state.showCores ? '1' : '');
    put('outlines', state.showOutlines ? '1' : '');
    put('size', state.downloadSize === DEFAULTS.downloadSize ? '' : String(state.downloadSize));
    return url;
  }

  // The address bar is kept in step on every change. Browsers throttle
  // history.*State() calls and throw once over the limit, which must not break
  // the change itself: the link is rebuilt from the state when copied.
  function syncUrl() {
    try {
      window.history.replaceState(null, '', shareUrl());
    } catch (_err) { /* ignore */ }
  }

  // "?colorize" and "?colorize=1" switch a flag on; only an explicit false switches it off.
  function readBool(raw) {
    return !/^(0|false|no|off)$/i.test((raw || '').trim());
  }

  function readSettings(params) {
    if (params.has('rounded')) state.rounded = readBool(params.get('rounded'));
    const radius = parseInt(params.get('radius'), 10);
    if (Number.isFinite(radius)) state.radiusPct = Math.min(100, Math.max(0, radius));
    const bg = (params.get('bg') || '').match(/^#?([0-9a-f]{6})$/i);
    if (bg) state.bgColor = '#' + bg[1].toLowerCase();
    if (params.has('gradient')) state.backgroundGradient = readBool(params.get('gradient'));
    const blur = parseInt(params.get('blur'), 10);
    if (Number.isFinite(blur)) state.blurPct = Math.min(100, Math.max(0, blur));
    if (params.has('occlusion')) state.occlusion = readBool(params.get('occlusion'));
    if (params.has('colorize')) state.colorize = readBool(params.get('colorize'));
    if (params.has('cores')) state.showCores = readBool(params.get('cores'));
    if (params.has('outlines')) state.showOutlines = readBool(params.get('outlines'));
    const size = params.get('size');
    if (Array.from(downloadSizeEl.options).some((option) => option.value === size)) {
      state.downloadSize = Number(size);
    }
  }

  function applyCodeText(text, keepInput) {
    const cfg = parseCode(text);
    if (!cfg) {
      codeInput.classList.add('invalid');
      codeStatus.classList.add('error');
      codeStatus.textContent = '编码无效：请输入 #xxxxxx（6 位 0~7 的数字）';
      return false;
    }
    state.text = null;
    currentTextEl.textContent = '手动编码';
    codeInput.classList.remove('invalid');
    codeStatus.classList.remove('error');
    codeStatus.textContent = '已应用编码';
    state.config = cfg;
    if (!keepInput) {
      codeInput.value = formatCode(currentCodeGroups());
    }
    updateCoreCodes();
    syncTrace();
    renderPreview();
    return true;
  }

  // ------------------------------------------------------------- init
  // Render before wiring events: a missing control can break a later binding,
  // but the first paint (default "OlivOS", or whatever the link carries) must
  // still happen. The URL itself is left alone until something changes.
  const params = new URLSearchParams(window.location.search);
  const initialText = params.has('text') ? params.get('text') : 'OlivOS';
  // A valid ?code= wins over ?text=: the picture is the one typed by hand.
  const initialCode = params.has('code') ? parseCode(params.get('code')) : null;
  readSettings(params);
  seedInput.value = initialCode ? '' : initialText;
  applyTheme(storedTheme() || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  syncRadiusUI();
  syncBgColorUI();
  syncBlurUI();
  syncToggleUI();
  downloadSizeEl.value = String(state.downloadSize);
  state.centerText = limitCenterText(params.get('center'));
  syncCenterTextUI();
  if (initialCode) applyCodeText(params.get('code'), false);
  else applyText(initialText, false);
  // A link that carries a debug switch unfolds the section it lives in.
  if (['occlusion', 'colorize', 'cores', 'outlines'].some((key) => params.has(key))) {
    advancedPanel.open = true;
  }

  // --------------------------------------------------------------- UI
  function syncRadiusUI() {
    const roundedEl = $('tRounded');
    const radiusEl = $('rRadius');
    const out = $('rRadiusOut');
    const row = $('radiusRow');
    roundedEl.checked = state.rounded;
    radiusEl.value = String(state.radiusPct);
    radiusEl.disabled = !state.rounded;
    row.classList.toggle('disabled', !state.rounded);
    out.textContent = (state.rounded ? state.radiusPct : 0) + '%';
  }

  function syncBgColorUI() {
    $('bgColor').value = state.bgColor;
    $('bgColorOut').textContent = state.bgColor.toUpperCase();
    document.querySelectorAll('.color-swatch').forEach((btn) => {
      const active = btn.dataset.color === state.bgColor;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function syncBlurUI() {
    $('rBlur').value = String(state.blurPct);
    $('rBlurOut').textContent = state.blurPct + '%';
  }

  function syncToggleUI() {
    $('tBgGradient').checked = state.backgroundGradient;
    $('tOcclusion').checked = state.occlusion;
    $('tColorize').checked = state.colorize;
    $('tCores').checked = state.showCores;
    $('tOutline').checked = state.showOutlines;
  }

  function updateCenterCount() {
    const chars = CENTER_SEGMENTER
      ? Array.from(CENTER_SEGMENTER.segment(state.centerText))
      : Array.from(state.centerText);
    $('centerTextOut').textContent = chars.length + '/' + CENTER_TEXT_MAX;
  }

  function syncCenterTextUI() {
    centerInput.value = state.centerText;
    updateCenterCount();
  }

  $('generateForm').addEventListener('submit', (event) => {
    event.preventDefault();
    applyText(seedInput.value, true);
  });
  seedInput.addEventListener('input', () => {
    applyText(seedInput.value, true);
  });
  document.addEventListener('click', (event) => {
    const mapping = document.querySelector('.mapping-details');
    if (mapping && mapping.open && !mapping.contains(event.target)) {
      mapping.open = false;
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const mapping = document.querySelector('.mapping-details');
      if (mapping) mapping.open = false;
    }
  });

  const algorithmModal = $('algorithmModal');
  const openAlgorithmModalBtn = $('openAlgorithmModal');
  if (algorithmModal && openAlgorithmModalBtn) {
    openAlgorithmModalBtn.addEventListener('click', () => {
      if (typeof algorithmModal.showModal === 'function') algorithmModal.showModal();
      else algorithmModal.setAttribute('open', '');
    });
    const closeAlgorithmModalBtn = $('closeAlgorithmModal');
    if (closeAlgorithmModalBtn) {
      closeAlgorithmModalBtn.addEventListener('click', () => algorithmModal.close());
    }
    algorithmModal.addEventListener('click', (event) => {
      if (event.target === algorithmModal) algorithmModal.close();
    });
  }

  const checksModal = $('checksModal');
  const openChecksModalBtn = $('openChecksModal');
  if (checksModal && openChecksModalBtn) {
    openChecksModalBtn.addEventListener('click', () => {
      updateChecks();
      if (typeof checksModal.showModal === 'function') checksModal.showModal();
      else checksModal.setAttribute('open', '');
    });
    const closeChecksModalBtn = $('closeChecksModal');
    if (closeChecksModalBtn) {
      closeChecksModalBtn.addEventListener('click', () => checksModal.close());
    }
    checksModal.addEventListener('click', (event) => {
      if (event.target === checksModal) checksModal.close();
    });
  }
  document.querySelectorAll('.example-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const text = chip.dataset.text || '';
      seedInput.value = text;
      applyText(text, true);
    });
  });

  codeInput.addEventListener('input', () => {
    const ok = applyCodeText(codeInput.value, true);
    if (ok) {
      codeInput.classList.remove('invalid');
      syncUrl();
    }
  });
  codeInput.addEventListener('blur', () => {
    if (!codeInput.classList.contains('invalid')) {
      codeInput.value = formatCode(currentCodeGroups());
    }
  });
  codeInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') codeInput.blur();
  });

  // A core tile steps its cyclic code 0→1→…→7→0, which flips exactly one
  // strip class per click. It is the same as typing the new code by hand.
  coreCodesEl.addEventListener('click', (event) => {
    const tile = event.target.closest('.core-code');
    if (!tile) return;
    const core = Number(tile.dataset.core);
    const hadFocus = tile.contains(document.activeElement);
    const groups = currentCodeGroups();
    groups[core - 1] = bits3((parseInt(groups[core - 1], 2) + 1) % 8);
    applyCodeText(formatCode(groups), false);
    syncUrl();
    // The tiles were rebuilt, so hand focus back for keyboard users.
    if (hadFocus) coreCodesEl.querySelector(`[data-core="${core}"]`).focus();
  });

  $('tRounded').addEventListener('change', (event) => {
    state.rounded = event.target.checked;
    syncRadiusUI();
    commitChange();
  });
  // The slider and the colour picker redraw while they move but share on
  // release: a drag fires dozens of input events a second.
  $('rRadius').addEventListener('input', (event) => {
    state.radiusPct = parseInt(event.target.value, 10);
    syncRadiusUI();
    renderPreview();
  });
  $('rRadius').addEventListener('change', syncUrl);
  $('tBgGradient').addEventListener('change', (event) => {
    state.backgroundGradient = event.target.checked;
    commitChange();
  });
  $('rBlur').addEventListener('input', (event) => {
    state.blurPct = parseInt(event.target.value, 10);
    syncBlurUI();
    renderPreview();
  });
  $('rBlur').addEventListener('change', syncUrl);
  $('bgColor').addEventListener('input', (event) => {
    state.bgColor = event.target.value;
    syncBgColorUI();
    renderPreview();
  });
  $('bgColor').addEventListener('change', syncUrl);
  document.querySelectorAll('.color-swatch').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.bgColor = btn.dataset.color;
      syncBgColorUI();
      commitChange();
    });
  });
  // While an IME composition is in progress the field must not be rewritten,
  // otherwise the composition (e.g. Chinese pinyin input) is cancelled.
  let centerComposing = false;
  function applyCenterInput(commit) {
    state.centerText = limitCenterText(centerInput.value);
    if (commit && centerInput.value !== state.centerText) centerInput.value = state.centerText;
    updateCenterCount();
    renderPreview();
    if (commit) syncUrl();
  }
  centerInput.addEventListener('compositionstart', () => { centerComposing = true; });
  centerInput.addEventListener('compositionend', () => { centerComposing = false; applyCenterInput(true); });
  centerInput.addEventListener('input', () => { applyCenterInput(!centerComposing); });
  $('tOcclusion').addEventListener('change', (event) => {
    state.occlusion = event.target.checked;
    commitChange();
  });
  $('tColorize').addEventListener('change', (event) => {
    state.colorize = event.target.checked;
    commitChange();
  });
  $('tCores').addEventListener('change', (event) => {
    state.showCores = event.target.checked;
    commitChange();
  });
  $('tOutline').addEventListener('change', (event) => {
    state.showOutlines = event.target.checked;
    commitChange();
  });

  $('randomStringBtn').addEventListener('click', () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    const length = 8 + Math.floor(Math.random() * 5);
    const bytes = new Uint8Array(length);
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    let text = '';
    for (let i = 0; i < length; i++) {
      text += alphabet[bytes[i] % alphabet.length];
    }
    seedInput.value = text;
    applyText(text, true);
  });

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_err) { ok = false; }
    ta.remove();
    return ok;
  }

  $('copyLinkBtn').addEventListener('click', async (event) => {
    const btn = event.currentTarget;
    const original = btn.textContent;
    // Built from the state rather than read back from the address bar, so the
    // copy carries every setting even where the URL could not be rewritten.
    const link = shareUrl().href;
    syncUrl();
    let ok = false;
    try {
      await navigator.clipboard.writeText(link);
      ok = true;
    } catch (_err) {
      ok = fallbackCopy(link);
    }
    btn.textContent = ok ? '已复制链接' : '复制失败';
    window.setTimeout(() => { btn.textContent = original; }, 1600);
  });

  function sanitizeFilename(text) {
    const cleaned = String(text)
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
      .replace(/\s+/g, '-')
      .replace(/^-+|-+$/g, '');
    return cleaned.slice(0, 32) || 'avatar';
  }

  downloadSizeEl.addEventListener('change', () => {
    state.downloadSize = parseInt(downloadSizeEl.value, 10);
    syncUrl();
  });

  $('downloadBtn').addEventListener('click', () => {
    const size = state.downloadSize;
    const off = document.createElement('canvas');
    drawAvatar(off, size, exportOptions());
    const codeCompact = codeDigits(currentCodeGroups());
    const name = `olivos-avatar-${sanitizeFilename(state.text === null ? '' : state.text)}-${codeCompact}-${size}.png`;
    off.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  });

  // ------------------------------------------------------------- theme
  function storedTheme() {
    try {
      const value = localStorage.getItem(THEME_KEY);
      return value === 'dark' || value === 'light' ? value : null;
    } catch (_err) {
      return null;
    }
  }

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    const meta = $('themeColorMeta');
    if (meta) meta.setAttribute('content', isDark ? '#242933' : '#00A0EA');
    if (themeToggle) {
      themeToggle.setAttribute('aria-label', isDark ? '切换浅色模式' : '切换深色模式');
      themeToggle.setAttribute('title', isDark ? '切换浅色模式' : '切换深色模式');
      themeToggle.setAttribute('aria-pressed', String(isDark));
    }
  }

  function currentTheme() {
    return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  }

  function setTheme(theme) {
    try { localStorage.setItem(THEME_KEY, theme); } catch (_err) { /* ignore */ }
    applyTheme(theme);
  }

  themeToggle.addEventListener('click', () => {
    setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  });

  // The copy shows once the top of the preview has scrolled past the header,
  // and a click brings the preview back into the middle of the window.
  if (pip && pipCanvas) {
    const syncPipVisibility = () => {
      pip.classList.toggle('is-visible', canvas.getBoundingClientRect().top < PIP_EDGE);
    };
    syncPipVisibility();
    window.addEventListener('scroll', syncPipVisibility, { passive: true });
    window.addEventListener('resize', syncPipVisibility, { passive: true });
    pip.addEventListener('click', () => {
      canvas.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  // Header shadow + mobile nav
  const header = $('siteHeader');
  const syncHeader = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  syncHeader();
  window.addEventListener('scroll', syncHeader, { passive: true });

  menuToggle.addEventListener('click', () => {
    const open = siteNav.classList.toggle('is-open');
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
  });
  siteNav.addEventListener('click', () => {
    siteNav.classList.remove('is-open');
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', '打开导航菜单');
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      siteNav.classList.remove('is-open');
      menuToggle.setAttribute('aria-expanded', 'false');
    }
  });
})();
