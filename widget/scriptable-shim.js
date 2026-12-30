/* A tiny stand-in for Scriptable's widget API — used only by widget/preview.html and tests/widget.test.js.
 * It records what widget/forge-widget.js draws as a plain tree, and (in a browser) turns that tree into HTML at the
 * real widget sizes so the design can be reviewed without a Mac or an iPhone. It is not shipped to the phone and
 * isn't loaded by Forge. Layout follows Scriptable's rules closely, not exactly: check the real widget on a device.
 */
(function (root) {
  class Color {
    constructor(hex, alpha) {
      this.hex = hex;
      this.alpha = alpha == null ? 1 : alpha;
    }
    static dynamic(light, dark) {
      const c = new Color(light.hex);
      c.light = light;
      c.dark = dark;
      return c;
    }
    css(mode) {
      const c = this.light ? (mode === 'dark' ? this.dark : this.light) : this;
      if (c.alpha >= 1) return c.hex;
      const v = parseInt(c.hex.slice(1), 16);
      return `rgba(${v >> 16}, ${(v >> 8) & 255}, ${v & 255}, ${c.alpha})`;
    }
  }
  class Font {
    constructor(weight, size, rounded) {
      Object.assign(this, { weight, size, rounded: !!rounded });
    }
  }
  [['systemFont', 400], ['mediumSystemFont', 500], ['semiboldSystemFont', 600], ['boldSystemFont', 700], ['heavySystemFont', 800]].forEach(([n, w]) => {
    Font[n] = (s) => new Font(w, s);
    Font[n.replace('SystemFont', 'RoundedSystemFont').replace(/^systemFont$/, 'regularRoundedSystemFont')] = (s) => new Font(w, s, true);
  });
  Font.regularRoundedSystemFont = (s) => new Font(400, s, true);
  class Size {
    constructor(w, h) {
      this.width = w;
      this.height = h;
    }
  }
  class Node {
    constructor(kind) {
      this.kind = kind;
    }
  }
  class Container extends Node {
    constructor(kind, vertical) {
      super(kind);
      this.children = [];
      this.vertical = vertical;
      this.align = vertical ? 'leading' : 'top';
      this.padding = null;
    }
    addStack() {
      const s = new Container('stack', false);
      this.children.push(s);
      return s;
    }
    addText(t) {
      const n = new Node('text');
      n.text = t;
      this.children.push(n);
      return n;
    }
    addSpacer(len) {
      const n = new Node('spacer');
      n.length = len == null ? null : len;
      this.children.push(n);
      return n;
    }
    /** Scriptable 1.8: a progress indicator (0–100). Returns a stack sized 120 pt wide for a bar, 40 × 40 for a ring. */
    addProgress(value, options) {
      const o = options || {};
      const n = new Container('progress', false);
      n.value = Math.max(0, Math.min(100, +value || 0));
      n.style = o.style || 'circular';
      n.progressColor = o.progressColor;
      n.trackColor = o.trackColor;
      n.thickness = o.thickness || 4;
      n.size = n.style === 'linear' ? new Size(120, o.thickness || 4) : new Size(40, 40);
      this.children.push(n);
      return n;
    }
    addDate(d) {
      return this.addText(String(d));
    }
    setPadding(t, l, b, r) {
      this.padding = [t, l, b, r];
    }
    layoutVertically() {
      this.vertical = true;
      if (this.align === 'top') this.align = 'leading';
    }
    layoutHorizontally() {
      this.vertical = false;
    }
    topAlignContent() {
      this.align = 'top';
    }
    centerAlignContent() {
      this.align = 'center';
    }
    bottomAlignContent() {
      this.align = 'bottom';
    }
  }
  class ListWidget extends Container {
    constructor() {
      super('widget', true);
      this.padding = [16, 16, 16, 16];
    }
    presentMedium() {
      return Promise.resolve();
    }
  }

  /** Every text the widget would show, in order (tests). */
  function texts(n) {
    if (n.kind === 'text') return [n.text];
    return (n.children || []).reduce((a, c) => a.concat(texts(c)), []);
  }

  /* ───────── HTML (preview only) ───────── */
  const SIZES = { small: [158, 158], medium: [338, 158], large: [338, 354], accessoryCircular: [72, 72], accessoryRectangular: [160, 72], accessoryInline: [234, 26] };
  function toHTML(w, opts) {
    const mode = opts.mode || 'light';
    const doc = root.document;
    const el = (n, isRoot, parentVertical) => {
      const d = doc.createElement('div');
      const st = d.style;
      if (n.kind === 'spacer') {
        st.flex = n.length == null ? '1 1 0' : `0 0 ${n.length}px`;
        return d;
      }
      if (n.kind === 'progress' && n.style === 'circular') {
        const D = n.size.width, t = n.thickness, r = (D - t) / 2, c = 2 * Math.PI * r;
        Object.assign(st, { width: D + 'px', height: D + 'px', flex: '0 0 auto', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' });
        d.innerHTML = `<svg width="${D}" height="${D}" style="position:absolute;inset:0;transform:rotate(-90deg)" fill="none" stroke-width="${t}"><circle cx="${D / 2}" cy="${D / 2}" r="${r}" stroke="${n.trackColor.css(mode)}"/>${n.value ? `<circle cx="${D / 2}" cy="${D / 2}" r="${r}" stroke="${n.progressColor.css(mode)}" stroke-linecap="round" stroke-dasharray="${(c * n.value) / 100} ${c}"/>` : ''}</svg>`;
        n.children.forEach((k) => d.appendChild(el(k, false, false)));
        return d;
      }
      if (n.kind === 'progress') {
        const h = n.size.height || 4;
        Object.assign(st, { width: n.size.width + 'px', height: h + 'px', flex: '0 0 auto', borderRadius: h / 2 + 'px', overflow: 'hidden', background: n.trackColor ? n.trackColor.css(mode) : '#ddd' });
        const f = doc.createElement('div');
        Object.assign(f.style, { width: n.value + '%', height: '100%', borderRadius: h / 2 + 'px', background: n.progressColor ? n.progressColor.css(mode) : '#000' });
        d.appendChild(f);
        d.dataset.progress = n.value;
        return d;
      }
      if (n.kind === 'text') {
        const lines = n.lineLimit || 1;
        st.whiteSpace = lines > 1 ? 'normal' : 'pre';
        if (lines > 1) Object.assign(st, { display: '-webkit-box', webkitLineClamp: lines, webkitBoxOrient: 'vertical' });
        st.maxWidth = '100%';
        st.overflow = 'hidden';
        st.textOverflow = 'ellipsis';
        st.flex = '0 1 auto';
        st.minWidth = '0';
        st.lineHeight = '1.2';
        st.fontSize = n.font.size + 'px';
        st.fontWeight = n.font.weight;
        st.fontFamily = n.font.rounded ? 'ui-rounded, "SF Pro Rounded", Inter, system-ui' : '-apple-system, "SF Pro Text", Inter, system-ui';
        st.letterSpacing = n.font.size >= 20 ? '-0.02em' : n.font.size <= 11 ? '0.02em' : '-0.005em';
        st.color = n.textColor ? n.textColor.css(mode) : '#000';
        d.dataset.scale = n.minimumScaleFactor || 1;
        d.textContent = n.text;
        return d;
      }
      st.display = 'flex';
      st.flexDirection = n.vertical ? 'column' : 'row';
      st.minWidth = '0';
      st.maxWidth = '100%';
      st.boxSizing = 'border-box';
      const map = { top: 'flex-start', bottom: 'flex-end', center: 'center', leading: 'flex-start' };
      st.alignItems = map[n.align] || 'flex-start';
      if (n.padding) st.padding = n.padding.map((p) => p + 'px').join(' ');
      if (n.backgroundColor) st.background = n.backgroundColor.css(mode);
      if (n.cornerRadius) st.borderRadius = n.cornerRadius + 'px';
      if (n.borderWidth && n.borderColor) st.boxShadow = `inset 0 0 0 ${n.borderWidth}px ${n.borderColor.css(mode)}`;
      if (isRoot) {
        const acc = /^accessory/.test(opts.family || '');
        const [W, H] = opts.size || SIZES[opts.family] || SIZES.medium;
        if (acc) Object.assign(st, { justifyContent: 'center', background: n.addAccessoryWidgetBackground ? 'rgba(255,255,255,.16)' : 'none' });
        Object.assign(st, { width: W + 'px', height: H + 'px', borderRadius: opts.family === 'accessoryCircular' ? '50%' : acc ? '0' : '22px', overflow: 'hidden', flex: 'none' });
      } else {
        st.flex = '0 1 auto';
        if (n.size && n.size.width) Object.assign(st, { width: n.size.width + 'px', flex: '0 0 auto' });
        if (n.size && n.size.height) st.height = n.size.height + 'px';
        if (n.size && n.size.width && !n.size.height && n.vertical) st.alignSelf = 'stretch';
      }
      // A stack holding a flexible spacer grows along its own axis to fill what its parent leaves (as in Scriptable)
      const flexes = n.children.some((c) => c.kind === 'spacer' && c.length == null);
      if (!isRoot && flexes && !(n.size && n.size.width)) {
        if (parentVertical === n.vertical) st.flex = '1 1 0';
        else st.alignSelf = 'stretch';
        if (!n.vertical && parentVertical) st.width = '100%';
      }
      n.children.forEach((c) => d.appendChild(el(c, false, n.vertical)));
      return d;
    };
    const out = el(w, true);
    return out;
  }
  /** Scriptable shrinks text down to minimumScaleFactor before truncating; mimic that once the HTML is laid out. */
  function fitText(rootEl) {
    rootEl.querySelectorAll('[data-scale]').forEach((t) => {
      const min = +t.dataset.scale;
      const base = parseFloat(t.style.fontSize);
      let s = 1;
      while (t.scrollWidth > t.clientWidth + 0.5 && s > min) {
        s = Math.max(min, s - 0.02);
        t.style.fontSize = base * s + 'px';
      }
    });
  }

  Object.assign(root, { Color, Font, Size, ListWidget, ScriptableShim: { texts, toHTML, fitText, SIZES, Container } });
})(typeof window !== 'undefined' ? window : globalThis);
