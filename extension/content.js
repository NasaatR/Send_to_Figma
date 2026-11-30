(function () {
  "use strict";
  if (globalThis.__stfContentInstalled) return;
  globalThis.__stfContentInstalled = true;
  let last = null,
    selectionCleanup = null,
    feedbackHost = null,
    feedbackTimer = null;
  function feedback(message, kind) {
    clearTimeout(feedbackTimer);
    if (feedbackHost) feedbackHost.remove();
    if (!message) return;
    const host = document.createElement("div");
    host.style.cssText =
      "position:fixed;bottom:20px;right:20px;z-index:2147483647;max-width:min(380px,calc(100vw - 40px));pointer-events:none";
    host.setAttribute("data-stf-feedback", "");
    const shadow = host.attachShadow({ mode: "closed" });
    const dotColor =
      kind === "error" ? "#ff8e84" : kind === "done" ? "#5fd39e" : "#739dff";
    const borderColor =
      kind === "error"
        ? "rgba(255,142,132,.48)"
        : kind === "done"
          ? "rgba(95,211,158,.46)"
          : "rgba(255,255,255,.16)";
    const style = document.createElement("style");
    style.textContent =
      ":host{all:initial}.toast{display:flex;align-items:center;gap:9px;font:500 13px/1.45 Inter,'Segoe UI',system-ui,-apple-system,sans-serif;padding:11px 15px;border-radius:10px;border:1px solid " +
      borderColor +
      ";background:rgba(20,20,20,.94);color:#f2f2f2;box-shadow:0 12px 32px rgba(0,0,0,.42);backdrop-filter:blur(10px);overflow-wrap:anywhere;animation:stf-in .18s cubic-bezier(.2,.8,.2,1)}.dot{width:7px;height:7px;flex:none;border-radius:50%;background:" +
      dotColor +
      ";box-shadow:0 0 0 3px " +
      dotColor +
      "30}@keyframes stf-in{from{opacity:0;transform:translateY(6px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}@media(prefers-reduced-motion:reduce){.toast{animation:none}}@media(forced-colors:active){.toast{background:Canvas;color:CanvasText;border:2px solid CanvasText}.dot{forced-color-adjust:none}}";
    const box = document.createElement("div");
    box.className = "toast";
    box.setAttribute("role", "status");
    box.setAttribute("aria-live", kind === "error" ? "assertive" : "polite");
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.setAttribute("aria-hidden", "true");
    const text = document.createElement("span");
    text.textContent = "Send to Figma · " + String(message).slice(0, 350);
    box.append(dot, text);
    shadow.append(style, box);
    document.documentElement.append(host);
    feedbackHost = host;
    feedbackTimer = setTimeout(
      () => {
        host.remove();
        if (feedbackHost === host) feedbackHost = null;
      },
      kind === "error" ? 9000 : 5000,
    );
  }
  function extractBgUrl(bg) {
    if (!bg || bg === "none") return "";
    const m = bg.match(/url\(\s*["']?([^"')]+)["']?\s*\)/i);
    return m ? m[1] : "";
  }
  function isVisibleVisual(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    const st = getComputedStyle(el);
    return st.visibility !== "hidden" && st.opacity !== "0";
  }
  function findVisualInStack(nodes) {
    let bgMatch = null;
    for (const n of nodes) {
      if (
        !(n instanceof Element) ||
        n.hasAttribute("data-stf-feedback") ||
        n.hasAttribute("data-stf-area")
      )
        continue;
      if (n instanceof HTMLImageElement && (n.currentSrc || n.src) && isVisibleVisual(n)) {
        return {
          el: n,
          source: n.currentSrc || n.src,
          title: n.alt || n.getAttribute("aria-label") || "",
          kind: "image",
        };
      }
      if (!bgMatch && n !== document.documentElement && n !== document.body) {
        const url = extractBgUrl(getComputedStyle(n).backgroundImage);
        if (url && isVisibleVisual(n)) {
          bgMatch = {
            el: n,
            source: url,
            title: n.getAttribute("aria-label") || "",
            kind: "background",
          };
        }
      }
    }
    return bgMatch;
  }
  function context(event) {
    const path = event.composedPath();
    let el =
      path.find((n) => n instanceof HTMLImageElement) ||
      path.find((n) => n instanceof Element);
    if (!el) return;
    let source = "",
      title = "",
      kind = "area";
    if (el instanceof HTMLImageElement) {
      source = el.currentSrc || el.src;
      title = el.alt || el.getAttribute("aria-label") || "";
      kind = "image";
    } else {
      for (
        let candidate = el, depth = 0;
        candidate && depth < 5;
        candidate = candidate.parentElement, depth++
      ) {
        const url = extractBgUrl(getComputedStyle(candidate).backgroundImage);
        if (url) {
          el = candidate;
          source = url;
          title = candidate.getAttribute("aria-label") || "";
          kind = "background";
          break;
        }
      }
      if (
        !source &&
        !["INPUT", "TEXTAREA", "SELECT", "BUTTON", "OPTION", "VIDEO"].includes(
          el.tagName,
        ) &&
        Number.isFinite(event.clientX) &&
        Number.isFinite(event.clientY) &&
        typeof document.elementsFromPoint === "function"
      ) {
        const hit = findVisualInStack(
          document.elementsFromPoint(event.clientX, event.clientY),
        );
        if (hit) {
          el = hit.el;
          source = hit.source;
          title = hit.title;
          kind = hit.kind;
        }
      }
    }
    const r = el.getBoundingClientRect();
    last = {
      source,
      title: title || document.title || "Изображение",
      kind,
      rect: { x: r.x, y: r.y, width: r.width, height: r.height },
      viewport: { width: innerWidth, height: innerHeight },
      pageUrl: location.href,
    };
    chrome.runtime
      .sendMessage({ type: "context-target", target: last })
      .catch(() => {});
  }
  document.addEventListener("contextmenu", context, true);
  function base64(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 32768)
      out += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(out);
  }
  async function pageFetch(url) {
    if (typeof url !== "string" || !/^(?:https?|blob|data):/i.test(url))
      throw Error("Источник не поддерживается");
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 15000);
    try {
      const r = await fetch(url, {
        credentials: "include",
        signal: controller.signal,
      });
      if (!r.ok) throw Error("Источник недоступен");
      const length = Number(r.headers.get("content-length"));
      if (length > 20 * 1024 * 1024) throw Error("Изображение больше 20 МБ");
      if (!r.body) throw Error("Пустой ответ источника");
      const reader = r.body.getReader(),
        parts = [];
      let size = 0;
      for (;;) {
        const p = await reader.read();
        if (p.done) break;
        size += p.value.length;
        if (size > 20 * 1024 * 1024) {
          await reader.cancel();
          throw Error("Изображение больше 20 МБ");
        }
        parts.push(p.value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const p of parts) {
        bytes.set(p, offset);
        offset += p.length;
      }
      return {
        data: base64(bytes),
        mime: r.headers.get("content-type") || "application/octet-stream",
      };
    } finally {
      clearTimeout(timer);
    }
  }
  function chooseArea() {
    if (selectionCleanup) selectionCleanup();
    return new Promise((resolve, reject) => {
      const host = document.createElement("div");
      host.setAttribute("data-stf-area", "");
      host.style.cssText = "position:fixed;inset:0;z-index:2147483647;";
      const shadow = host.attachShadow({ mode: "closed" });
      shadow.innerHTML =
        '<style>:host{all:initial}.veil{position:absolute;inset:0;cursor:crosshair;background:rgba(0,0,0,.16);touch-action:none;transition:background-color .14s ease;animation:stf-veil-in .14s ease-out}.veil.dragging{background:transparent}.hint{position:absolute;top:18px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;font:500 13px/1.4 Inter,"Segoe UI",system-ui,-apple-system,sans-serif;color:#f2f2f2;background:rgba(20,20,20,.94);border:1px solid rgba(255,255,255,.18);border-radius:10px;padding:9px 14px;box-shadow:0 12px 32px rgba(0,0,0,.42);backdrop-filter:blur(10px);pointer-events:none;white-space:nowrap;transition:opacity .14s ease;animation:stf-hint-in .18s cubic-bezier(.2,.8,.2,1)}.veil.dragging .hint{opacity:.42}.hint kbd{font:600 11px/1 ui-monospace,"Cascadia Mono",Consolas,monospace;padding:3px 6px;border-radius:5px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.22);color:#fff}.box{position:absolute;display:none;border:2px solid #fff;border-radius:2px;box-shadow:0 0 0 1px rgba(0,0,0,.6),0 0 0 9999px rgba(0,0,0,.22);background:transparent;pointer-events:none}.box::after{content:attr(data-size);position:absolute;right:0;bottom:calc(100% + 6px);padding:2px 7px;border-radius:6px;background:rgba(20,20,20,.94);border:1px solid rgba(255,255,255,.18);color:#f2f2f2;font:600 11px/1.4 ui-monospace,"Cascadia Mono",Consolas,monospace;font-variant-numeric:tabular-nums;white-space:nowrap}@keyframes stf-veil-in{from{opacity:0}to{opacity:1}}@keyframes stf-hint-in{from{opacity:0;transform:translate(-50%,-6px) scale(.98)}to{opacity:1;transform:translate(-50%,0) scale(1)}}@media(prefers-reduced-motion:reduce){.veil,.hint{animation:none;transition:none}}@media(forced-colors:active){.hint,.box::after{background:Canvas;color:CanvasText;border:1px solid CanvasText}.hint kbd{background:ButtonFace;color:ButtonText;border:1px solid ButtonText}.box{border:2px solid Highlight}}</style><div class="veil" role="dialog" aria-modal="true" aria-label="Выделение области для Send to Figma"><div class="hint">Выделите область · <kbd>Alt</kbd> элемент · <kbd>Esc</kbd> отмена</div><div class="box" data-size=""></div></div>';
      document.documentElement.append(host);
      const veil = shadow.querySelector(".veil"),
        box = shadow.querySelector(".box");
      let start = null,
        rect = null,
        snapRect = null,
        lastPoint = null,
        moveRaf = 0,
        moveScheduled = false,
        settled = false;
      const timeout = setTimeout(
        () => finish(null, Error("Выделение отменено по тайм-ауту")),
        60000,
      );
      function cancelMoveFrame() {
        moveScheduled = false;
        if (moveRaf) {
          cancelAnimationFrame(moveRaf);
          moveRaf = 0;
        }
      }
      function schedulePaint() {
        if (moveScheduled) return;
        moveScheduled = true;
        moveRaf = requestAnimationFrame(() => {
          moveScheduled = false;
          moveRaf = 0;
          paintBox();
        });
      }
      function paintBox() {
        const active = start ? rect : snapRect;
        if (!active) {
          box.style.display = "none";
          return;
        }
        box.dataset.size =
          (start ? "" : "Элемент · ") +
          Math.round(active.width) +
          " × " +
          Math.round(active.height);
        box.style.cssText = `display:block;left:${active.x}px;top:${active.y}px;width:${active.width}px;height:${active.height}px`;
      }
      function elementAt(x, y) {
        const hasStack = typeof document.elementsFromPoint === "function";
        if (!hasStack && typeof document.elementFromPoint !== "function")
          return null;
        host.style.pointerEvents = "none";
        const stack = hasStack
          ? document.elementsFromPoint(x, y)
          : [document.elementFromPoint(x, y)].filter(Boolean);
        host.style.pointerEvents = "";
        let fallback = null;
        for (const el of stack) {
          if (
            !(el instanceof Element) ||
            el === host ||
            el === document.documentElement ||
            el === document.body ||
            el.hasAttribute("data-stf-feedback") ||
            el.hasAttribute("data-stf-area")
          )
            continue;
          const r = el.getBoundingClientRect();
          if (r.width < 3 || r.height < 3) continue;
          const isMedia =
            ["IMG", "CANVAS", "SVG", "VIDEO", "PICTURE"].includes(el.tagName) ||
            !!extractBgUrl(getComputedStyle(el).backgroundImage);
          if (isMedia && r.width >= 8 && r.height >= 8) {
            const st = getComputedStyle(el);
            if (st.visibility !== "hidden" && st.opacity !== "0") {
              return { x: r.x, y: r.y, width: r.width, height: r.height };
            }
          }
          if (!fallback) {
            fallback = { x: r.x, y: r.y, width: r.width, height: r.height };
          }
        }
        return fallback;
      }
      function cleanup() {
        cancelMoveFrame();
        clearTimeout(timeout);
        host.remove();
        document.removeEventListener("keydown", key, true);
        document.removeEventListener("keyup", keyUp, true);
        window.removeEventListener("blur", onBlur);
        selectionCleanup = null;
      }
      function finish(value, err) {
        if (settled) return;
        settled = true;
        cleanup();
        if (err) reject(err);
        else
          requestAnimationFrame(() =>
            requestAnimationFrame(() =>
              resolve({
                rect: value,
                viewport: { width: innerWidth, height: innerHeight },
                pageUrl: location.href,
                title: document.title || "Область экрана",
              }),
            ),
          );
      }
      function key(e) {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopImmediatePropagation();
          finish(null, Error("Выделение отменено"));
        } else if (e.key === "Alt" && !start && lastPoint) {
          snapRect = elementAt(lastPoint.x, lastPoint.y);
          schedulePaint();
        }
      }
      function keyUp(e) {
        if (e.key === "Alt" && !start && snapRect) {
          snapRect = null;
          schedulePaint();
        }
      }
      function onBlur() {
        if (!start && snapRect) {
          snapRect = null;
          schedulePaint();
        }
      }
      document.addEventListener("keydown", key, true);
      document.addEventListener("keyup", keyUp, true);
      window.addEventListener("blur", onBlur);
      selectionCleanup = () => finish(null, Error("Выделение отменено"));
      veil.onpointerdown = (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        lastPoint = { x: e.clientX, y: e.clientY };
        if (e.altKey) {
          const snapped = elementAt(e.clientX, e.clientY) || snapRect;
          if (snapped) {
            finish(snapped);
            return;
          }
        }
        snapRect = null;
        start = { x: e.clientX, y: e.clientY };
        veil.classList.add("dragging");
        veil.setPointerCapture(e.pointerId);
      };
      veil.onpointermove = (e) => {
        lastPoint = { x: e.clientX, y: e.clientY };
        if (!start) {
          if (e.altKey) {
            snapRect = elementAt(e.clientX, e.clientY);
            schedulePaint();
          } else if (snapRect) {
            snapRect = null;
            schedulePaint();
          }
          return;
        }
        rect = {
          x: Math.min(start.x, e.clientX),
          y: Math.min(start.y, e.clientY),
          width: Math.abs(start.x - e.clientX),
          height: Math.abs(start.y - e.clientY),
        };
        schedulePaint();
      };
      veil.onpointerup = (e) => {
        if (!start) return;
        e.preventDefault();
        cancelMoveFrame();
        if (!rect || rect.width < 3 || rect.height < 3) {
          start = null;
          veil.classList.remove("dragging");
          box.style.display = "none";
          return;
        }
        finish(rect);
      };
      veil.onpointercancel = () => {
        cancelMoveFrame();
        start = null;
        rect = null;
        snapRect = null;
        veil.classList.remove("dragging");
        box.style.display = "none";
      };
    });
  }
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    switch (m?.type) {
      case "capture-feedback":
        feedback(m.message, m.kind);
        reply({ ok: true });
        return;
      case "get-context":
        reply({ ok: true, target: last });
        return;
      case "page-fetch":
        pageFetch(m.url).then(
          (v) => reply({ ok: true, ...v }),
          (e) => reply({ ok: false, error: e.message }),
        );
        return true;
      case "choose-area":
        chooseArea().then(
          (v) => reply({ ok: true, ...v }),
          (e) => reply({ ok: false, error: e.message }),
        );
        return true;
    }
  });
})();
