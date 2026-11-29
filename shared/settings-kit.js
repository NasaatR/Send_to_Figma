/* Shared settings primitives, sliders, segmented controls, color picker & snapshots. */
(function (root) {
  "use strict";

  const APPEARANCE_DEFAULTS = Object.freeze({
    theme: "system",
    density: "compact",
    uiScale: 100,
    panelRadius: 8,
    accentColor: "auto",
    reduceMotion: false,
  });

  const POPUP_PREFS_DEFAULTS = Object.freeze({
    popupWidth: 384,
    thumbSize: 44,
    pollMs: 2500,
    pageFeedback: true,
    systemNotifications: true,
  });

  const LAYOUT_DEFAULTS = Object.freeze({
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

  const UNITS = Object.freeze({
    columns: "кол.",
    width: "px",
    gap: "px",
    padding: "px",
    maxHeight: "px",
    radius: "px",
    captionSize: "px",
    uiScale: "%",
    panelRadius: "px",
    popupWidth: "px",
    thumbSize: "px",
    pollMs: "ms",
  });

  function num(value, min, max, fallback) {
    return typeof value === "number" &&
      Number.isFinite(value) &&
      value >= min &&
      value <= max
      ? Math.round(value)
      : fallback;
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function parseColor(raw, allowAuto = false) {
    if (typeof raw !== "string") return null;
    const s = raw.trim();
    if (allowAuto && /^auto$/i.test(s)) return { auto: true, hex: "auto" };
    let m = s.match(/^#?([0-9a-f]{3})$/i);
    if (m) {
      const h = m[1];
      const hex = ("#" + h[0] + h[0] + h[1] + h[1] + h[2] + h[2]).toLowerCase();
      return { auto: false, hex, ...hexToRgb(hex) };
    }
    m = s.match(/^#?([0-9a-f]{6})$/i);
    if (m) {
      const hex = ("#" + m[1]).toLowerCase();
      return { auto: false, hex, ...hexToRgb(hex) };
    }
    m = s.match(
      /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})(?:\s*[,/]\s*[\d.]+)?\s*\)$/i,
    );
    if (m) {
      const r = Number(m[1]),
        g = Number(m[2]),
        b = Number(m[3]);
      if (r <= 255 && g <= 255 && b <= 255) {
        const hex = rgbToHex(r, g, b);
        return { auto: false, hex, r, g, b };
      }
    }
    m = s.match(
      /^hsla?\(\s*(-?\d{1,3}(?:\.\d+)?)\s*[, ]\s*(\d{1,3}(?:\.\d+)?)%?\s*[, ]\s*(\d{1,3}(?:\.\d+)?)%?(?:\s*[,/]\s*[\d.]+)?\s*\)$/i,
    );
    if (m) {
      const h = ((Number(m[1]) % 360) + 360) % 360,
        sat = clamp(Number(m[2]), 0, 100),
        l = clamp(Number(m[3]), 0, 100);
      const rgb = hslToRgb(h, sat, l);
      return { auto: false, hex: rgbToHex(rgb.r, rgb.g, rgb.b), ...rgb };
    }
    return null;
  }

  function hexToRgb(hex) {
    const clean = hex.replace("#", "");
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }

  function rgbToHex(r, g, b) {
    return (
      "#" +
      [r, g, b]
        .map((c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, "0"))
        .join("")
    );
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255,
      gn = g / 255,
      bn = b / 255;
    const max = Math.max(rn, gn, bn),
      min = Math.min(rn, gn, bn);
    let h = 0,
      s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case rn:
          h = (gn - bn) / d + (gn < bn ? 6 : 0);
          break;
        case gn:
          h = (bn - rn) / d + 2;
          break;
        default:
          h = (rn - gn) / d + 4;
      }
      h /= 6;
    }
    return {
      h: Math.round(h * 360),
      s: Math.round(s * 100),
      l: Math.round(l * 100),
    };
  }

  function hslToRgb(h, s, l) {
    const hn = (((h % 360) + 360) % 360) / 360,
      sn = clamp(s, 0, 100) / 100,
      ln = clamp(l, 0, 100) / 100;
    if (sn === 0) {
      const v = Math.round(ln * 255);
      return { r: v, g: v, b: v };
    }
    const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
    const p = 2 * ln - q;
    const hue2rgb = (t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return {
      r: Math.round(hue2rgb(hn + 1 / 3) * 255),
      g: Math.round(hue2rgb(hn) * 255),
      b: Math.round(hue2rgb(hn - 1 / 3) * 255),
    };
  }

  function formatColor(hex, format = "hex") {
    if (!hex || hex === "auto") return "auto";
    const parsed = parseColor(hex, false);
    if (!parsed) return hex;
    if (format === "rgb") return `rgb(${parsed.r}, ${parsed.g}, ${parsed.b})`;
    if (format === "hsl") {
      const hsl = rgbToHsl(parsed.r, parsed.g, parsed.b);
      return `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`;
    }
    return parsed.hex;
  }

  function contrastOnColor(hex) {
    const { r, g, b } = hexToRgb(hex);
    const lin = [r, g, b].map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    const L = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    return L > 0.36 ? "#121212" : "#ffffff";
  }

  function adjustColorLightness(hex, delta) {
    const { r, g, b } = hexToRgb(hex);
    const hsl = rgbToHsl(r, g, b);
    const nextL = clamp(hsl.l + delta, 8, 92);
    const next = hslToRgb(hsl.h, hsl.s, nextL);
    return rgbToHex(next.r, next.g, next.b);
  }

  function normalizeAppearance(input, fallbackDefaults = APPEARANCE_DEFAULTS) {
    const d = fallbackDefaults || APPEARANCE_DEFAULTS;
    const v = input && typeof input === "object" ? input : {};
    const parsedColor = parseColor(v.accentColor, true);
    return {
      theme: ["system", "light", "dark"].includes(v.theme)
        ? v.theme
        : d.theme,
      density: ["compact", "comfortable"].includes(v.density)
        ? v.density
        : d.density,
      uiScale: num(v.uiScale, 70, 160, d.uiScale),
      panelRadius: num(v.panelRadius, 0, 32, d.panelRadius),
      accentColor: parsedColor ? parsedColor.hex : d.accentColor,
      reduceMotion:
        typeof v.reduceMotion === "boolean" ? v.reduceMotion : d.reduceMotion,
    };
  }

  function normalizePopupPrefs(input, fallbackDefaults = POPUP_PREFS_DEFAULTS) {
    const d = fallbackDefaults || POPUP_PREFS_DEFAULTS;
    const v = input && typeof input === "object" ? input : {};
    return {
      popupWidth: num(v.popupWidth, 320, 780, d.popupWidth),
      thumbSize: num(v.thumbSize, 24, 96, d.thumbSize),
      pollMs: num(v.pollMs, 500, 30000, d.pollMs),
      pageFeedback:
        typeof v.pageFeedback === "boolean" ? v.pageFeedback : d.pageFeedback,
      systemNotifications:
        typeof v.systemNotifications === "boolean"
          ? v.systemNotifications
          : d.systemNotifications,
    };
  }

  function normalizeLayout(input, fallbackDefaults = LAYOUT_DEFAULTS) {
    const d = fallbackDefaults || LAYOUT_DEFAULTS;
    const v = input && typeof input === "object" ? input : {};
    const parsedCaption = parseColor(v.captionColor, false);
    return {
      columns: num(v.columns, 1, 64, d.columns),
      width: num(v.width, 40, 4096, d.width),
      gap: num(v.gap, 0, 512, d.gap),
      padding: num(v.padding, 0, 512, d.padding),
      maxHeight: num(v.maxHeight, 60, 4096, d.maxHeight),
      radius: num(v.radius, 0, 2048, d.radius),
      captions: typeof v.captions === "boolean" ? v.captions : d.captions,
      captionSize: num(v.captionSize, 8, 48, d.captionSize),
      captionColor: parsedCaption ? parsedCaption.hex : d.captionColor,
    };
  }

  function applyAppearance(doc, appearance, prefs) {
    const el = doc.documentElement;
    const a = normalizeAppearance(appearance);
    el.dataset.theme = a.theme;
    el.dataset.density = a.density;
    el.dataset.motion = a.reduceMotion ? "reduced" : "auto";
    el.style.setProperty("--ui-scale", (a.uiScale / 100).toFixed(3));
    el.style.setProperty("--radius-ui", a.panelRadius + "px");
    if (a.accentColor && a.accentColor !== "auto") {
      const parsed = parseColor(a.accentColor, false);
      if (parsed) {
        const hover = adjustColorLightness(
          parsed.hex,
          a.theme === "light" ? 8 : -8,
        );
        const on = contrastOnColor(parsed.hex);
        el.style.setProperty("--accent", parsed.hex);
        el.style.setProperty("--accent-hover", hover);
        el.style.setProperty("--on-accent", on);
        el.style.setProperty("--focus", parsed.hex);
        el.style.setProperty(
          "--focus-ring",
          `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, 0.28)`,
        );
      }
    } else {
      el.style.removeProperty("--accent");
      el.style.removeProperty("--accent-hover");
      el.style.removeProperty("--on-accent");
      el.style.removeProperty("--focus");
      el.style.removeProperty("--focus-ring");
    }
    if (prefs) {
      const p = normalizePopupPrefs(prefs);
      el.style.setProperty("--popup-width", p.popupWidth + "px");
      el.style.setProperty("--thumb-size", p.thumbSize + "px");
    }
  }

  function bindSegmented(container, { value, onChange }) {
    const buttons = [...container.querySelectorAll('[role="radio"]')];
    let current = value;
    function render(next, notify = false) {
      current = next;
      for (const b of buttons) {
        const active = b.dataset.value === current;
        b.setAttribute("aria-checked", String(active));
        b.tabIndex = active ? 0 : -1;
      }
      if (notify && onChange) onChange(current);
    }
    for (const b of buttons) {
      b.onclick = () => {
        if (b.disabled) return;
        render(b.dataset.value, true);
      };
      b.onkeydown = (e) => {
        if (
          !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(
            e.key,
          )
        )
          return;
        e.preventDefault();
        const i = buttons.indexOf(b);
        let nextBtn;
        if (e.key === "Home") nextBtn = buttons[0];
        else if (e.key === "End") nextBtn = buttons[buttons.length - 1];
        else {
          const dir =
            e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
          nextBtn =
            buttons[(i + dir + buttons.length) % buttons.length];
        }
        if (nextBtn && !nextBtn.disabled) {
          nextBtn.focus();
          render(nextBtn.dataset.value, true);
        }
      };
    }
    render(current, false);
    return {
      getValue: () => current,
      setValue: (v) => render(v, false),
    };
  }

  function bindSwitch(button, { checked, onChange }) {
    let state = !!checked;
    function render(next, notify = false) {
      state = !!next;
      button.setAttribute("aria-checked", String(state));
      if (notify && onChange) onChange(state);
    }
    button.onclick = () => {
      if (button.disabled) return;
      render(!state, true);
    };
    render(state, false);
    return {
      isChecked: () => state,
      setChecked: (v) => render(v, false),
    };
  }

  function bindSliderPair(opts) {
    const {
      rangeEl,
      numberEl,
      resetEl,
      badgeEl,
      errorEl,
      railMin,
      railMax,
      step = 1,
      domainMin,
      domainMax,
      getDefault,
      onPreview,
      onCommit,
    } = opts;

    let currentVal = getDefault();
    let debounceTimer = 0;
    let graceTimer = 0;
    let rafId = 0;
    let resetGuardUntil = 0;
    let pointerActive = false;
    let dragInputs = 0;

    rangeEl.min = String(railMin);
    rangeEl.max = String(railMax);
    rangeEl.step = String(step);
    numberEl.min = String(domainMin);
    if (domainMax != null) numberEl.max = String(domainMax);
    numberEl.step = String(step);
    if (!rangeEl.title)
      rangeEl.title = "Двойной клик по ползунку сбрасывает к стандарту";

    function updateDecor(val) {
      const min = Number(rangeEl.min),
        max = Number(rangeEl.max),
        span = max - min || 1,
        pct = clamp(((val - min) / span) * 100, 0, 100);
      rangeEl.style.setProperty("--range-pct", pct.toFixed(1) + "%");
      const def = getDefault();
      const isExtended = val < railMin || val > railMax;
      const isModified = val !== def;
      rangeEl.dataset.extended = String(isExtended);
      if (badgeEl) {
        badgeEl.hidden = !isExtended;
        if (isExtended) {
          badgeEl.textContent = "расш.";
          badgeEl.title = `Значение ${val} выходит за стандартный диапазон слайдера (${railMin}–${railMax})`;
        }
      }
      if (resetEl) {
        resetEl.disabled = !isModified;
        resetEl.title = isModified
          ? `Сбросить к ${def}`
          : "Установлено значение по умолчанию";
      }
    }

    function syncRailBounds(val, shrink = false) {
      const nextMin = shrink ? Math.min(railMin, val) : Math.min(Number(rangeEl.min), railMin, val);
      const nextMax = shrink ? Math.max(railMax, val) : Math.max(Number(rangeEl.max), railMax, val);
      rangeEl.min = String(nextMin);
      rangeEl.max = String(nextMax);
    }

    function setInvalid(msg) {
      numberEl.setAttribute("aria-invalid", msg ? "true" : "false");
      if (numberEl.setCustomValidity) numberEl.setCustomValidity(msg || "");
      if (errorEl) {
        errorEl.textContent = msg || "";
        errorEl.hidden = !msg;
      }
    }

    function applyValue(val, { syncNumber = true, shrinkRail = false } = {}) {
      currentVal = val;
      syncRailBounds(val, shrinkRail);
      rangeEl.value = String(val);
      if (syncNumber) numberEl.value = String(val);
      setInvalid("");
      updateDecor(val);
    }

    function cancelTimers() {
      clearTimeout(debounceTimer);
      debounceTimer = 0;
      clearTimeout(graceTimer);
      graceTimer = 0;
      if (rafId && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function schedulePreview(val, meta) {
      if (opts.deferClickGeometry && !dragInputs) {
        clearTimeout(graceTimer);
        graceTimer = setTimeout(() => {
          graceTimer = 0;
          if (onPreview) onPreview(val, meta);
        }, 230);
        return;
      }
      clearTimeout(graceTimer);
      graceTimer = 0;
      if (typeof requestAnimationFrame === "function") {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          if (onPreview) onPreview(val, meta);
        });
      } else if (onPreview) {
        onPreview(val, meta);
      }
    }

    function resetToDefault() {
      cancelTimers();
      resetGuardUntil = Date.now() + 120;
      pointerActive = false;
      dragInputs = 0;
      const def = getDefault();
      applyValue(def, { syncNumber: true, shrinkRail: true });
      if (onPreview) onPreview(def, { reset: true });
      if (onCommit) onCommit(def, { reset: true });
    }

    rangeEl.addEventListener("pointerdown", () => {
      pointerActive = true;
      dragInputs = 0;
    });
    rangeEl.addEventListener("pointercancel", () => {
      pointerActive = false;
      dragInputs = 0;
    });

    rangeEl.addEventListener("input", () => {
      if (Date.now() < resetGuardUntil) return;
      const val = Number(rangeEl.value);
      if (!Number.isFinite(val)) return;
      if (pointerActive) dragInputs++;
      const isDragging = dragInputs > 1;
      currentVal = val;
      numberEl.value = String(val);
      setInvalid("");
      updateDecor(val);
      if (!opts.deferClickGeometry || isDragging) {
        schedulePreview(val, { source: "range" });
      } else {
        clearTimeout(graceTimer);
        graceTimer = setTimeout(() => {
          graceTimer = 0;
          if (onPreview) onPreview(val, { source: "range" });
        }, 230);
      }
    });

    rangeEl.addEventListener("change", () => {
      if (Date.now() < resetGuardUntil) return;
      const val = Number(rangeEl.value);
      if (!Number.isFinite(val)) return;
      const wasDragging = dragInputs > 1;
      pointerActive = false;
      dragInputs = 0;
      if (opts.deferClickGeometry && !wasDragging) {
        clearTimeout(graceTimer);
        graceTimer = setTimeout(() => {
          graceTimer = 0;
          applyValue(val, { syncNumber: true, shrinkRail: true });
          if (onPreview) onPreview(val, { source: "range" });
          if (onCommit) onCommit(val, { source: "range" });
        }, 230);
        return;
      }
      cancelTimers();
      applyValue(val, { syncNumber: true, shrinkRail: true });
      if (onPreview) onPreview(val, { source: "range" });
      if (onCommit) onCommit(val, { source: "range" });
    });

    // Double-click ONLY on the slider thumb/track; never on the numeric input!
    rangeEl.addEventListener("dblclick", (e) => {
      e.preventDefault();
      resetToDefault();
    });

    numberEl.addEventListener("input", () => {
      const raw = numberEl.value.trim();
      if (raw === "" || raw === "-" || raw.endsWith(".")) {
        setInvalid(raw === "" ? `Введите число (${domainMin}–${domainMax})` : "");
        return;
      }
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) {
        setInvalid("Введите корректное число");
        return;
      }
      const rounded = Math.round(parsed);
      if (rounded < domainMin || (domainMax != null && rounded > domainMax)) {
        setInvalid(
          domainMax != null
            ? `Допустимо от ${domainMin} до ${domainMax}`
            : `Минимум ${domainMin}`,
        );
        return;
      }
      currentVal = rounded;
      setInvalid("");
      syncRailBounds(rounded, true);
      rangeEl.value = String(rounded);
      updateDecor(rounded);
      if (onPreview) onPreview(rounded, { source: "number" });
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = 0;
        if (onCommit) onCommit(rounded, { source: "number" });
      }, 300);
    });

    numberEl.addEventListener("blur", () => {
      const raw = numberEl.value.trim();
      const parsed = Number(raw);
      if (
        raw === "" ||
        !Number.isFinite(parsed) ||
        Math.round(parsed) < domainMin ||
        (domainMax != null && Math.round(parsed) > domainMax)
      ) {
        applyValue(currentVal, { syncNumber: true, shrinkRail: true });
        return;
      }
      const rounded = Math.round(parsed);
      applyValue(rounded, { syncNumber: true, shrinkRail: true });
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = 0;
        if (onCommit) onCommit(rounded, { source: "number" });
      }
    });

    numberEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        numberEl.blur();
      }
    });

    if (resetEl) {
      resetEl.addEventListener("click", resetToDefault);
    }

    applyValue(currentVal, { syncNumber: true, shrinkRail: true });

    return {
      getValue: () => currentVal,
      setValue: (v) => {
        cancelTimers();
        applyValue(v, { syncNumber: true, shrinkRail: true });
      },
      refreshDefaultState: () => updateDecor(currentVal),
      isValid: () => numberEl.getAttribute("aria-invalid") !== "true",
      reset: resetToDefault,
    };
  }

  let openColorPopoverCleanup = null;

  function bindColorControl(opts) {
    const {
      swatchEl,
      inputEl,
      resetEl,
      allowAuto = false,
      presets = [],
      getDefault,
      onPreview,
      onCommit,
    } = opts;

    const doc = swatchEl.ownerDocument;
    const win = doc.defaultView;
    let currentValue = getDefault();
    let format = "hex";
    let popoverEl = null;
    let outsideHandler = null;
    let keyHandler = null;

    function effectiveHex(val) {
      if (val === "auto") {
        const isDark =
          doc.documentElement.dataset.theme === "dark" ||
          (doc.documentElement.dataset.theme === "system" &&
            win?.matchMedia?.("(prefers-color-scheme: dark)")?.matches);
        return isDark ? "#f0f0f0" : "#181818";
      }
      return val;
    }

    function updateUI(val, syncInput = true) {
      currentValue = val;
      const isAuto = val === "auto";
      swatchEl.dataset.auto = String(isAuto);
      const dot = swatchEl.querySelector(".swatch-fill") || swatchEl;
      dot.style.background = isAuto
        ? "conic-gradient(from 45deg, #ededed 0 50%, #202020 50% 100%)"
        : val;
      if (syncInput) inputEl.value = formatColor(val, format);
      inputEl.setAttribute("aria-invalid", "false");
      if (resetEl) {
        const def = getDefault();
        resetEl.disabled = val === def;
        resetEl.title = val === def ? "Значение по умолчанию" : `Сбросить к ${def}`;
      }
    }

    function commitColor(val, opts = {}) {
      updateUI(val, opts.syncInput !== false);
      if (onPreview) onPreview(val, opts);
      if (onCommit) onCommit(val, opts);
    }

    function closePopover(returnFocus = false) {
      if (popoverEl) {
        popoverEl.remove();
        popoverEl = null;
      }
      if (outsideHandler) {
        doc.removeEventListener("pointerdown", outsideHandler, true);
        outsideHandler = null;
      }
      if (keyHandler) {
        doc.removeEventListener("keydown", keyHandler, true);
        keyHandler = null;
      }
      swatchEl.setAttribute("aria-expanded", "false");
      if (openColorPopoverCleanup === closePopover) openColorPopoverCleanup = null;
      if (returnFocus) swatchEl.focus();
    }

    function positionPopover(pop) {
      const rect = swatchEl.getBoundingClientRect();
      const pw = Math.min(256, (win?.innerWidth || 340) - 16);
      pop.style.width = pw + "px";
      const ph = pop.offsetHeight || 220;
      const left = clamp(rect.left, 8, (win?.innerWidth || 340) - pw - 8);
      const placeAbove =
        rect.bottom + ph + 8 > (win?.innerHeight || 520) &&
        rect.top - ph - 8 > 8;
      const top = placeAbove ? rect.top - ph - 6 : rect.bottom + 6;
      pop.style.left = Math.round(left) + "px";
      pop.style.top = Math.round(clamp(top, 8, (win?.innerHeight || 520) - ph - 8)) + "px";
    }

    function openPopover() {
      if (popoverEl) {
        closePopover(false);
        return;
      }
      if (openColorPopoverCleanup) openColorPopoverCleanup(false);

      const pop = doc.createElement("div");
      pop.className = "color-popover";
      pop.setAttribute("role", "dialog");
      pop.setAttribute("aria-label", "Выбор цвета");

      const header = doc.createElement("div");
      header.className = "color-popover-head";
      const fmtGroup = doc.createElement("div");
      fmtGroup.className = "segmented compact";
      fmtGroup.setAttribute("role", "radiogroup");
      fmtGroup.setAttribute("aria-label", "Формат цвета");
      for (const fmt of ["hex", "rgb", "hsl"]) {
        const b = doc.createElement("button");
        b.type = "button";
        b.setAttribute("role", "radio");
        b.dataset.value = fmt;
        b.textContent = fmt.toUpperCase();
        fmtGroup.append(b);
      }
      const closeBtn = doc.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "icon-button quiet small";
      closeBtn.setAttribute("aria-label", "Закрыть палитру");
      closeBtn.textContent = "×";
      closeBtn.onclick = () => closePopover(true);
      header.append(fmtGroup, closeBtn);
      pop.append(header);

      if (presets.length) {
        const grid = doc.createElement("div");
        grid.className = "color-presets";
        for (const p of presets) {
          const btn = doc.createElement("button");
          btn.type = "button";
          btn.className = "preset-swatch";
          btn.title = p.label;
          btn.setAttribute("aria-label", p.label);
          btn.dataset.color = p.value;
          btn.style.background =
            p.value === "auto"
              ? "conic-gradient(from 45deg, #ededed 0 50%, #202020 50% 100%)"
              : p.value;
          if (currentValue === p.value) btn.setAttribute("aria-pressed", "true");
          btn.onclick = () => {
            commitColor(p.value, { syncInput: true });
            syncSliders(p.value);
            for (const c of grid.children)
              c.setAttribute("aria-pressed", String(c === btn));
          };
          grid.append(btn);
        }
        pop.append(grid);
      }

      const hslWrap = doc.createElement("div");
      hslWrap.className = "color-hsl-sliders";
      const channels = [
        { key: "h", label: "Тон", max: 360, unit: "°" },
        { key: "s", label: "Насыщ.", max: 100, unit: "%" },
        { key: "l", label: "Светл.", max: 100, unit: "%" },
      ];
      const sliders = {};
      function currentHsl() {
        const hex = effectiveHex(currentValue);
        const rgb = hexToRgb(hex);
        return rgbToHsl(rgb.r, rgb.g, rgb.b);
      }
      function syncSliders(val) {
        const hex = effectiveHex(val);
        const rgb = hexToRgb(hex);
        const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
        for (const ch of channels) {
          sliders[ch.key].range.value = String(hsl[ch.key]);
          sliders[ch.key].val.textContent = hsl[ch.key] + ch.unit;
        }
      }
      function updateFromSliders() {
        const rgb = hslToRgb(
          Number(sliders.h.range.value),
          Number(sliders.s.range.value),
          Number(sliders.l.range.value),
        );
        const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
        for (const ch of channels)
          sliders[ch.key].val.textContent = sliders[ch.key].range.value + ch.unit;
        updateUI(hex, true);
        if (onPreview) onPreview(hex, { source: "picker" });
      }
      for (const ch of channels) {
        const row = doc.createElement("div");
        row.className = "hsl-row";
        const lbl = doc.createElement("span");
        lbl.className = "tiny muted";
        lbl.textContent = ch.label;
        const range = doc.createElement("input");
        range.type = "range";
        range.className = "stf-range";
        range.min = "0";
        range.max = String(ch.max);
        range.title = "Двойной клик сбрасывает канал к стандарту";
        const val = doc.createElement("span");
        val.className = "tiny hsl-val";
        sliders[ch.key] = { range, val };
        range.addEventListener("input", updateFromSliders);
        range.addEventListener("change", () => {
          const rgb = hslToRgb(
            Number(sliders.h.range.value),
            Number(sliders.s.range.value),
            Number(sliders.l.range.value),
          );
          commitColor(rgbToHex(rgb.r, rgb.g, rgb.b), { source: "picker" });
        });
        range.addEventListener("dblclick", (e) => {
          e.preventDefault();
          const defHex = effectiveHex(getDefault());
          const defHsl = rgbToHsl(
            hexToRgb(defHex).r,
            hexToRgb(defHex).g,
            hexToRgb(defHex).b,
          );
          range.value = String(defHsl[ch.key]);
          const rgb = hslToRgb(
            Number(sliders.h.range.value),
            Number(sliders.s.range.value),
            Number(sliders.l.range.value),
          );
          commitColor(rgbToHex(rgb.r, rgb.g, rgb.b), { source: "picker" });
          syncSliders(currentValue);
        });
        row.append(lbl, range, val);
        hslWrap.append(row);
      }
      pop.append(hslWrap);

      bindSegmented(fmtGroup, {
        value: format,
        onChange(nextFmt) {
          format = nextFmt;
          inputEl.value = formatColor(currentValue, format);
        },
      });

      doc.body.append(pop);
      popoverEl = pop;
      syncSliders(currentValue);
      positionPopover(pop);
      swatchEl.setAttribute("aria-expanded", "true");
      openColorPopoverCleanup = closePopover;

      outsideHandler = (e) => {
        if (pop.contains(e.target) || swatchEl.contains(e.target)) return;
        closePopover(false);
      };
      keyHandler = (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          closePopover(true);
        }
      };
      doc.addEventListener("pointerdown", outsideHandler, true);
      doc.addEventListener("keydown", keyHandler, true);
      pop.querySelector("button")?.focus();
    }

    swatchEl.setAttribute("aria-haspopup", "dialog");
    swatchEl.setAttribute("aria-expanded", "false");
    swatchEl.addEventListener("click", openPopover);

    inputEl.addEventListener("input", () => {
      const parsed = parseColor(inputEl.value, allowAuto);
      if (!parsed) {
        inputEl.setAttribute("aria-invalid", "true");
        return;
      }
      inputEl.setAttribute("aria-invalid", "false");
      updateUI(parsed.hex, false);
      if (onPreview) onPreview(parsed.hex, { source: "text" });
    });

    inputEl.addEventListener("change", () => {
      const parsed = parseColor(inputEl.value, allowAuto);
      if (!parsed) {
        updateUI(currentValue, true);
        return;
      }
      commitColor(parsed.hex, { source: "text" });
    });

    if (resetEl) {
      resetEl.addEventListener("click", () => {
        commitColor(getDefault(), { reset: true });
      });
    }

    updateUI(currentValue, true);

    return {
      getValue: () => currentValue,
      setValue: (v) => updateUI(v, true),
      close: () => closePopover(false),
      refreshDefaultState: () => updateUI(currentValue, false),
    };
  }

  function createSnapshot({
    surface,
    scope = "all",
    state = "saved",
    appearance,
    preferences,
    layout,
  }) {
    const out = {
      schemaVersion: 1,
      product: "send-to-figma",
      surface: String(surface || "send-to-figma"),
      scope,
      state: state === "preview" ? "preview" : "saved",
      units: { ...UNITS },
    };
    if (appearance) out.appearance = normalizeAppearance(appearance);
    if (preferences) out.preferences = normalizePopupPrefs(preferences);
    if (layout) out.layout = normalizeLayout(layout);
    return out;
  }

  function parseSnapshot(raw) {
    let data;
    try {
      data = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      return { ok: false, error: "Некорректный JSON снимка настроек" };
    }
    if (!data || typeof data !== "object") {
      return { ok: false, error: "Ожидается JSON-объект настроек" };
    }
    if (data.schemaVersion !== 1 && data.version !== 1) {
      return {
        ok: false,
        error: "Версия снимка настроек не поддерживается (ожидается v1)",
      };
    }
    if (data.product && data.product !== "send-to-figma") {
      return { ok: false, error: "Снимок относится к другому продукту" };
    }
    const sections = {};
    if (data.appearance && typeof data.appearance === "object") {
      sections.appearance = normalizeAppearance(data.appearance);
    }
    if (data.preferences && typeof data.preferences === "object") {
      sections.preferences = normalizePopupPrefs(data.preferences);
    }
    if (data.layout && typeof data.layout === "object") {
      sections.layout = normalizeLayout(data.layout);
    }
    if (!Object.keys(sections).length) {
      return {
        ok: false,
        error: "В снимке нет разделов appearance, preferences или layout",
      };
    }
    return {
      ok: true,
      sections,
      sourceSurface: data.surface || "",
      sourceState: data.state || "saved",
    };
  }

  const api = {
    APPEARANCE_DEFAULTS,
    POPUP_PREFS_DEFAULTS,
    LAYOUT_DEFAULTS,
    UNITS,
    parseColor,
    formatColor,
    hexToRgb,
    rgbToHex,
    rgbToHsl,
    hslToRgb,
    contrastOnColor,
    normalizeAppearance,
    normalizePopupPrefs,
    normalizeLayout,
    applyAppearance,
    bindSegmented,
    bindSwitch,
    bindSliderPair,
    bindColorControl,
    createSnapshot,
    parseSnapshot,
  };

  if (typeof module === "object" && module.exports) module.exports = api;
  else root.STFSettings = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
