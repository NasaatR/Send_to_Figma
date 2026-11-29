/* Shared deterministic layout, used by the plugin and its tests. */
var STFCore = (function () {
  "use strict";
  const defaults = Object.freeze({
    columns: 4,
    width: 320,
    gap: 24,
    padding: 24,
    maxHeight: 480,
    radius: 8,
    captions: false,
    captionSize: 12,
    captionColor: "#333333",
  });
  const appearanceDefaults = Object.freeze({
    theme: "system",
    density: "compact",
    uiScale: 100,
    panelRadius: 8,
    accentColor: "auto",
    reduceMotion: false,
  });
  function bounded(value, min, max, fallback) {
    return typeof value === "number" &&
      Number.isFinite(value) &&
      value >= min &&
      value <= max
      ? Math.round(value)
      : fallback;
  }
  function normalizeHexColor(value, allowAuto, fallback) {
    if (typeof value !== "string") return fallback;
    const raw = value.trim();
    if (allowAuto && raw.toLowerCase() === "auto") return "auto";
    const short = raw.match(/^#?([0-9a-f]{3})$/i);
    if (short) {
      const h = short[1];
      return (
        "#" +
        h[0] +
        h[0] +
        h[1] +
        h[1] +
        h[2] +
        h[2]
      ).toLowerCase();
    }
    const full = raw.match(/^#?([0-9a-f]{6})$/i);
    if (full) return ("#" + full[1]).toLowerCase();
    return fallback;
  }
  function normalizeLayout(input) {
    const v = input && typeof input === "object" ? input : {};
    return {
      columns: bounded(v.columns, 1, 64, defaults.columns),
      width: bounded(v.width, 40, 4096, defaults.width),
      gap: bounded(v.gap, 0, 512, defaults.gap),
      padding: bounded(v.padding, 0, 512, defaults.padding),
      maxHeight: bounded(v.maxHeight, 60, 4096, defaults.maxHeight),
      radius: bounded(v.radius, 0, 2048, defaults.radius),
      captions: typeof v.captions === "boolean" ? v.captions : defaults.captions,
      captionSize: bounded(v.captionSize, 8, 48, defaults.captionSize),
      captionColor: normalizeHexColor(
        v.captionColor,
        false,
        defaults.captionColor,
      ),
    };
  }
  function normalizeAppearance(input) {
    const v = input && typeof input === "object" ? input : {};
    return {
      theme: ["system", "light", "dark"].includes(v.theme)
        ? v.theme
        : appearanceDefaults.theme,
      density: ["compact", "comfortable"].includes(v.density)
        ? v.density
        : appearanceDefaults.density,
      uiScale: bounded(v.uiScale, 70, 160, appearanceDefaults.uiScale),
      panelRadius: bounded(v.panelRadius, 0, 32, appearanceDefaults.panelRadius),
      accentColor: normalizeHexColor(
        v.accentColor,
        true,
        appearanceDefaults.accentColor,
      ),
      reduceMotion:
        typeof v.reduceMotion === "boolean"
          ? v.reduceMotion
          : appearanceDefaults.reduceMotion,
    };
  }
  function signature(l) {
    const parts = [
      l.columns,
      l.width,
      l.gap,
      l.padding,
      l.maxHeight,
      l.captions ? 1 : 0,
    ];
    if (l.captions && l.captionSize && l.captionSize !== 12)
      parts.push(l.captionSize);
    return parts.join(":");
  }
  function captionAllowance(l) {
    if (!l.captions) return 0;
    const size = l.captionSize || 12;
    return size === 12 ? 30 : Math.max(24, Math.round(size * 1.6) + 10);
  }
  function fit(dim, l) {
    if (
      !Number.isFinite(dim.width) ||
      !Number.isFinite(dim.height) ||
      dim.width <= 0 ||
      dim.height <= 0
    )
      throw Error("Некорректные размеры изображения");
    const scale = Math.min(l.width / dim.width, l.maxHeight / dim.height);
    const w = Math.max(1, Math.round(dim.width * scale)),
      h = Math.max(1, Math.round(dim.height * scale));
    return {
      width: l.width,
      height: h + captionAllowance(l),
      imageX: (l.width - w) / 2,
      imageWidth: w,
      imageHeight: h,
    };
  }
  function maxBottom(cards, padding) {
    let bottom = padding;
    for (let i = 0; i < cards.length; i++) {
      const b = cards[i].y + cards[i].height;
      if (b > bottom) bottom = b;
    }
    return bottom;
  }
  function appendSlot(cards, dim, layout) {
    const l = normalizeLayout(layout),
      s = fit(dim, l);
    let x = l.padding,
      y = l.padding;
    if (cards.length) {
      const key = signature(l),
        last = cards[cards.length - 1];
      const same = last.layoutKey
        ? last.layoutKey === key
        : cards.every(
            (c, i) =>
              Math.abs(c.width - l.width) < 0.1 &&
              Math.abs(
                c.x - (l.padding + (i % l.columns) * (l.width + l.gap)),
              ) < 0.1,
          );
      const previousColumn = Math.round(
        (last.x - l.padding) / (l.width + l.gap),
      );
      const column = previousColumn + 1;
      if (same && column > 0 && column < l.columns) {
        x = l.padding + column * (l.width + l.gap);
        y = last.y;
      } else {
        y = maxBottom(cards, l.padding) + l.gap;
      }
    }
    if (
      cards.some(
        (c) =>
          x < c.x + c.width &&
          x + s.width > c.x &&
          y < c.y + c.height &&
          y + s.height > c.y,
      )
    ) {
      x = l.padding;
      y = maxBottom(cards, l.padding) + l.gap;
    }
    return { x, y, ...s };
  }
  function reflow(dimensions, layout) {
    const l = normalizeLayout(layout),
      result = [];
    let col = 0,
      rowY = l.padding,
      rowMaxBottom = l.padding;
    for (let i = 0; i < dimensions.length; i++) {
      const s = fit(dimensions[i], l),
        x = l.padding + col * (l.width + l.gap),
        y = rowY;
      result.push({ x, y, ...s });
      const bottom = y + s.height;
      if (bottom > rowMaxBottom) rowMaxBottom = bottom;
      col++;
      if (col >= l.columns) {
        col = 0;
        rowY = rowMaxBottom + l.gap;
      }
    }
    return result;
  }
  // The Figma sandbox does not expose the browser URL constructor.
  function safeURL(input) {
    const m = String(input || "").match(/^(https?):\/\/([^/?#\s]+)([^?#\s]*)/i);
    if (!m) return "";
    const authority = m[2].replace(/^.*@/, "");
    if (!authority) return "";
    return m[1].toLowerCase() + "://" + authority + (m[3] || "/");
  }
  function hexToRgbUnit(hex) {
    const clean = normalizeHexColor(hex, false, defaults.captionColor).slice(1);
    return {
      r: parseInt(clean.slice(0, 2), 16) / 255,
      g: parseInt(clean.slice(2, 4), 16) / 255,
      b: parseInt(clean.slice(4, 6), 16) / 255,
    };
  }
  return {
    defaults,
    appearanceDefaults,
    normalizeLayout,
    normalizeAppearance,
    normalizeHexColor,
    hexToRgbUnit,
    signature,
    fit,
    appendSlot,
    reflow,
    safeURL,
  };
})();
if (typeof module === "object" && module.exports) module.exports = STFCore;
