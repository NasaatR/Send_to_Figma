(function () {
  "use strict";
  const $ = (id) => document.getElementById(id),
    D = STFDiagnostics,
    I = STFIcons,
    S = STFSettings,
    channel = document.querySelector('meta[name="stf-channel"]').content,
    send = (m) => {
      record("host.request." + m.type);
      parent.postMessage({ pluginMessage: { ...m, channel } }, "*");
    };
  let settings = {
      version: 1,
      layout: STFCore.normalizeLayout({}),
      appearance: STFCore.normalizeAppearance({}),
      layoutDefaults: null,
      appearanceDefaults: null,
      compactPanel: false,
      pairingToken: "",
    },
    target = null,
    socket = null,
    enabled = false,
    attempts = 0,
    retryTimer = null,
    toastTimer = null,
    autosaveTimer = 0,
    saveSeq = 0,
    starting = false,
    hostReady = false,
    initialized = false,
    compactMode = false,
    phase = "initializing",
    helperStatus = null,
    commandTimer = null,
    initTimer = null,
    appearanceBaseline = null,
    lastPreviewSig = "";
  const events = [],
    tabButtons = [...document.querySelectorAll("[data-tab]")];

  function record(stage, message = "") {
    events.push(D.event(stage, message));
    if (events.length > 30) events.shift();
  }
  function waiting(mode) {
    starting = mode;
    state("Готовим коллекцию…");
    clearTimeout(commandTimer);
    commandTimer = setTimeout(() => {
      starting = false;
      phase = "host-timeout";
      state("Figma не ответила");
      error(
        "Нет ответа от Figma. Перезапустите приёмник. Если повторится — нажмите «Диагностика».",
      );
    }, 8000);
  }
  const imports = new Map();
  const presets = {
    grid: {
      columns: 4,
      width: 320,
      gap: 24,
      padding: 24,
      maxHeight: 480,
      radius: 8,
    },
    strip: {
      columns: 1,
      width: 640,
      gap: 24,
      padding: 24,
      maxHeight: 1200,
      radius: 8,
    },
    compact: {
      columns: 6,
      width: 180,
      gap: 12,
      padding: 16,
      maxHeight: 280,
      radius: 4,
    },
    board: {
      columns: 3,
      width: 380,
      gap: 16,
      padding: 24,
      maxHeight: 600,
      radius: 0,
    },
  };
  const instanceId =
    "receiver-" +
    Date.now().toString(36) +
    "-" +
    Math.random().toString(36).slice(2);

  function setCompactMode(next, persistToHost = true) {
    const compact = !!next;
    const changed = compact !== compactMode;
    compactMode = compact;
    if (changed) {
      clearTimeout(toastTimer);
      $("toast").hidden = true;
    }
    const active = document.activeElement;
    if (compact) {
      captionColorControl.close();
      accentColorControl.close();
      $("import-dialog").close?.();
      if (active && active !== document.body && active.closest(".tabs, main, .footer")) {
        $("toggle-compact")?.focus();
      }
    } else if (active && active !== document.body && active.closest("#hud-bar")) {
      $("toggle-compact")?.focus();
    }
    document.documentElement.dataset.compact = compact ? "true" : "false";
    $("hud-bar").hidden = !compact;
    const toggleBtn = $("toggle-compact");
    if (toggleBtn) {
      toggleBtn.replaceChildren(I.create(compact ? "maximize2" : "minimize2"));
      toggleBtn.setAttribute("aria-pressed", String(compact));
      const lbl = compact ? "Развернуть панель" : "Свернуть в компактную полосу";
      toggleBtn.setAttribute("aria-label", lbl);
      toggleBtn.title = lbl + " (Alt+M)";
    }
    if (persistToHost && hostReady) {
      let height;
      if (compact) {
        const hdrH = document.querySelector(".header")?.offsetHeight || 0;
        const hudH = $("hud-bar")?.offsetHeight || 0;
        if (hdrH > 0 && hudH > 0) height = hdrH + hudH + 2;
      }
      send({ type: "ui-mode", compact, height });
    }
  }

  function error(message) {
    if (message) {
      record("error", message);
      if (compactMode) setCompactMode(false, true);
    }
    D.renderNotice($("notice"), message);
  }
  function toast(message) {
    $("toast").textContent = message;
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ($("toast").hidden = true), 3000);
  }
  function setAppearanceSaveState(st, text) {
    const el = $("appearance-save-state");
    if (!el) return;
    el.dataset.state = st;
    el.textContent = text;
  }
  function getActiveLayoutDefaults() {
    return settings.layoutDefaults
      ? STFCore.normalizeLayout(settings.layoutDefaults)
      : STFCore.normalizeLayout({});
  }
  function getActiveAppearanceDefaults() {
    return settings.appearanceDefaults
      ? STFCore.normalizeAppearance(settings.appearanceDefaults)
      : STFCore.normalizeAppearance({});
  }
  function updateDefaultsBadges() {
    const hasLayoutDef = !!settings.layoutDefaults;
    $("layout-defaults-badge").textContent = hasLayoutDef
      ? "Стандарт: пользовательский"
      : "Стандарт: базовый";
    $("factory-reset-layout").disabled =
      !hasLayoutDef &&
      JSON.stringify(readLayout()) ===
        JSON.stringify(STFCore.normalizeLayout({}));

    const hasAppDef = !!settings.appearanceDefaults;
    $("appearance-defaults-badge").textContent = hasAppDef
      ? "Стандарт: пользовательский"
      : "Стандарт: базовый";
    $("factory-reset-appearance").disabled =
      !hasAppDef &&
      JSON.stringify(readAppearance()) ===
        JSON.stringify(STFCore.normalizeAppearance({}));
  }
  function state(text, online = false) {
    $("connection-text").textContent = text;
    $("hud-connection-text").textContent = text;
    const isPaused =
      !online &&
      !!helperStatus?.paused &&
      enabled &&
      socket?.readyState === WebSocket.OPEN;
    const isLoading =
      !online &&
      (!!starting || phase === "connecting" || phase === "initializing");
    const isError =
      !online &&
      [
        "socket-blocked",
        "host-timeout",
        "host-unavailable",
        "helper-unavailable",
      ].includes(phase);
    for (const conn of [$("connection"), $("hud-connection")]) {
      conn.classList.toggle("online", online);
      conn.classList.toggle("paused", isPaused);
      conn.classList.toggle("loading", isLoading);
      conn.classList.toggle("error", isError);
    }
    const startLabel = starting
      ? "Подключаем…"
      : enabled
        ? "Остановить приём"
        : "Начать приём";
    $("start").textContent = startLabel;
    $("start").disabled = !!starting || !hostReady;
    const hudStart = $("hud-start");
    hudStart.replaceChildren(I.create(enabled ? "pause" : "play"));
    hudStart.setAttribute("aria-label", startLabel);
    hudStart.title = startLabel;
    hudStart.disabled = !!starting || !hostReady;
    hudStart.classList.toggle("primary", !enabled);
    $("new-collection").disabled =
      !!starting || !hostReady || imports.size > 0;
    $("selected-collection").disabled =
      !!starting || !hostReady || imports.size > 0;
    $("reflow").disabled = imports.size > 0;
    $("quick-reflow").disabled = imports.size > 0;
    $("hud-reflow").disabled = imports.size > 0;
  }

  I.mount();

  const presetGroup = S.bindSegmented($("layout-preset-group"), {
    value: "grid",
    onChange(presetId) {
      const preset = presets[presetId];
      if (!preset) return;
      for (const [k, v] of Object.entries(preset)) {
        if (layoutSliders[k]) layoutSliders[k].setValue(v);
      }
      preview();
    },
  });

  const layoutSliderConfigs = [
    {
      key: "columns",
      railMin: 1,
      railMax: 8,
      step: 1,
      domainMin: 1,
      domainMax: 64,
    },
    {
      key: "width",
      railMin: 120,
      railMax: 800,
      step: 10,
      domainMin: 40,
      domainMax: 4096,
    },
    {
      key: "gap",
      railMin: 0,
      railMax: 64,
      step: 2,
      domainMin: 0,
      domainMax: 512,
    },
    {
      key: "padding",
      railMin: 0,
      railMax: 64,
      step: 2,
      domainMin: 0,
      domainMax: 512,
    },
    {
      key: "maxHeight",
      railMin: 120,
      railMax: 1200,
      step: 20,
      domainMin: 60,
      domainMax: 4096,
    },
    {
      key: "radius",
      railMin: 0,
      railMax: 32,
      step: 1,
      domainMin: 0,
      domainMax: 2048,
    },
    {
      key: "captionSize",
      railMin: 10,
      railMax: 24,
      step: 1,
      domainMin: 8,
      domainMax: 48,
    },
  ];
  const layoutSliders = {};
  for (const cfg of layoutSliderConfigs) {
    layoutSliders[cfg.key] = S.bindSliderPair({
      rangeEl: $(cfg.key + "-range"),
      numberEl: $(cfg.key),
      resetEl: $(cfg.key + "-reset"),
      badgeEl: $(cfg.key + "-badge"),
      errorEl: $(cfg.key + "-error"),
      railMin: cfg.railMin,
      railMax: cfg.railMax,
      step: cfg.step,
      domainMin: cfg.domainMin,
      domainMax: cfg.domainMax,
      getDefault: () => getActiveLayoutDefaults()[cfg.key],
      onPreview: () => preview(),
      onCommit: () => preview(),
    });
  }

  const captionColorControl = S.bindColorControl({
    swatchEl: $("captionColor-swatch"),
    inputEl: $("captionColor"),
    resetEl: $("captionColor-reset"),
    allowAuto: false,
    presets: [
      { value: "#333333", label: "Тёмная тушь (для светлого холста)" },
      { value: "#ededed", label: "Светлая тушь (для тёмного холста)" },
      { value: "#888888", label: "Средний серый" },
      { value: "#ffffff", label: "Чистый белый" },
      { value: "#141414", label: "Глубокий чёрный" },
    ],
    getDefault: () => getActiveLayoutDefaults().captionColor,
    onPreview: () => preview(),
    onCommit: () => preview(),
  });

  const themeGroup = S.bindSegmented($("theme-group"), {
    value: "system",
    onChange: () => handleAppearanceLive(true),
  });
  const densityGroup = S.bindSegmented($("density-group"), {
    value: "compact",
    onChange: () => handleAppearanceLive(true),
  });
  const reduceMotionSwitch = S.bindSwitch($("reduceMotion"), {
    checked: false,
    onChange: () => handleAppearanceLive(true),
  });
  const uiScaleSlider = S.bindSliderPair({
    rangeEl: $("uiScale-range"),
    numberEl: $("uiScale"),
    resetEl: $("uiScale-reset"),
    badgeEl: $("uiScale-badge"),
    errorEl: $("uiScale-error"),
    railMin: 85,
    railMax: 125,
    step: 5,
    domainMin: 70,
    domainMax: 160,
    deferClickGeometry: true,
    getDefault: () => getActiveAppearanceDefaults().uiScale,
    onPreview: () => applyAppearancePreview(),
    onCommit: (_v, meta) => {
      if (meta?.reset) persistAppearance("Сброшено к стандарту");
      else scheduleAppearanceAutosave();
    },
  });
  const panelRadiusSlider = S.bindSliderPair({
    rangeEl: $("panelRadius-range"),
    numberEl: $("panelRadius"),
    resetEl: $("panelRadius-reset"),
    badgeEl: $("panelRadius-badge"),
    errorEl: $("panelRadius-error"),
    railMin: 0,
    railMax: 16,
    step: 1,
    domainMin: 0,
    domainMax: 32,
    getDefault: () => getActiveAppearanceDefaults().panelRadius,
    onPreview: () => applyAppearancePreview(),
    onCommit: (_v, meta) => {
      if (meta?.reset) persistAppearance("Сброшено к стандарту");
      else scheduleAppearanceAutosave();
    },
  });
  const accentColorControl = S.bindColorControl({
    swatchEl: $("accentColor-swatch"),
    inputEl: $("accentColor"),
    resetEl: $("accentColor-reset"),
    allowAuto: true,
    presets: [
      { value: "auto", label: "Авто (монохром)" },
      { value: "#3b6de8", label: "Синий Figma" },
      { value: "#157f50", label: "Изумрудный" },
      { value: "#b4690e", label: "Янтарный" },
      { value: "#7c3aed", label: "Фиолетовый" },
      { value: "#c02a20", label: "Коралловый" },
    ],
    getDefault: () => getActiveAppearanceDefaults().accentColor,
    onPreview: () => applyAppearancePreview(),
    onCommit: () => persistAppearance(),
  });

  function readLayout() {
    return STFCore.normalizeLayout({
      columns: layoutSliders.columns.getValue(),
      width: layoutSliders.width.getValue(),
      gap: layoutSliders.gap.getValue(),
      padding: layoutSliders.padding.getValue(),
      maxHeight: layoutSliders.maxHeight.getValue(),
      radius: layoutSliders.radius.getValue(),
      captions: $("captions").checked,
      captionSize: layoutSliders.captionSize.getValue(),
      captionColor: captionColorControl.getValue(),
    });
  }
  function readAppearance() {
    return STFCore.normalizeAppearance({
      theme: themeGroup.getValue(),
      density: densityGroup.getValue(),
      uiScale: uiScaleSlider.getValue(),
      panelRadius: panelRadiusSlider.getValue(),
      accentColor: accentColorControl.getValue(),
      reduceMotion: reduceMotionSwitch.isChecked(),
    });
  }
  function applyAppearancePreview() {
    const a = readAppearance();
    S.applyAppearance(document, a);
    const dirty = JSON.stringify(a) !== JSON.stringify(settings.appearance);
    setAppearanceSaveState(
      dirty ? "dirty" : "saved",
      dirty ? "Предпросмотр…" : "Сохранено",
    );
    updateDefaultsBadges();
  }
  function syncLayoutForm() {
    const l = STFCore.normalizeLayout(settings.layout);
    for (const key of Object.keys(layoutSliders)) {
      layoutSliders[key].setValue(l[key]);
      layoutSliders[key].refreshDefaultState();
    }
    $("captions").checked = !!l.captions;
    captionColorControl.setValue(l.captionColor);
    captionColorControl.refreshDefaultState();
    preview();
    updateDefaultsBadges();
  }
  function syncAppearanceForm() {
    const a = STFCore.normalizeAppearance(settings.appearance);
    themeGroup.setValue(a.theme);
    densityGroup.setValue(a.density);
    uiScaleSlider.setValue(a.uiScale);
    uiScaleSlider.refreshDefaultState();
    panelRadiusSlider.setValue(a.panelRadius);
    panelRadiusSlider.refreshDefaultState();
    accentColorControl.setValue(a.accentColor);
    accentColorControl.refreshDefaultState();
    reduceMotionSwitch.setChecked(a.reduceMotion);
    S.applyAppearance(document, a);
    setAppearanceSaveState("saved", "Сохранено");
    updateDefaultsBadges();
  }
  function loadForms(scope = "all") {
    if (scope !== "appearance") syncLayoutForm();
    if (scope !== "layout") syncAppearanceForm();
  }
  function preview() {
    const l = readLayout(),
      p = $("grid-preview"),
      dirty = JSON.stringify(l) !== JSON.stringify(settings.layout),
      saveState = $("layout-save-state");
    saveState.textContent = dirty
      ? "Изменения применятся после сохранения"
      : "Настройки сохранены";
    saveState.dataset.state = dirty ? "dirty" : "saved";
    $("caption-options").hidden = !l.captions;
    const matchedPreset = Object.keys(presets).find((k) =>
      Object.entries(presets[k]).every(([key, value]) => l[key] === value),
    );
    presetGroup.setValue(matchedPreset || "");
    $("layout-custom-badge").hidden = !!matchedPreset;

    const cols = Math.min(l.columns, 8),
      gapPx = Math.min(14, Math.max(2, Math.round(l.gap / 3))),
      padPx = Math.min(18, Math.max(4, Math.round(l.padding / 3))),
      tileH = Math.max(
        26,
        Math.min(58, Math.round((42 * l.maxHeight) / Math.max(120, l.width))),
      ),
      tileRad = Math.min(14, Math.round(l.radius / 2));
    const sig = `${cols}:${gapPx}:${padPx}:${tileH}:${tileRad}:${l.captions}:${l.captionColor}`;
    if (sig !== lastPreviewSig) {
      lastPreviewSig = sig;
      p.style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`;
      p.style.gap = gapPx + "px";
      p.style.padding = padPx + "px";
      p.replaceChildren();
      for (let i = 0; i < Math.min(12, cols * 2); i++) {
        const n = document.createElement("div");
        n.className = "tile";
        n.style.minHeight = tileH + "px";
        n.style.borderRadius = tileRad + "px";
        const num = document.createElement("span");
        num.textContent = String(i + 1).padStart(2, "0");
        n.append(num);
        if (l.captions) {
          const cap = document.createElement("span");
          cap.className = "tile-cap";
          cap.style.background = l.captionColor;
          n.append(cap);
        }
        p.append(n);
      }
    }
    updateDefaultsBadges();
  }

  function showTarget() {
    const known = !!target;
    const label = known ? target.label : "Новая коллекция References";
    $("target-name").textContent = label;
    $("hud-target").textContent = label;
    $("hud-target").title = label;
    $("target-count").textContent = known
      ? `В коллекции: ${target.count} · порядок отправления`
      : "Изображения появятся на текущей странице.";
    $("reveal").hidden = !known;
    $("hud-reveal").hidden = !known;
    $("reflow").textContent = known
      ? `Перестроить существующие карточки (${target.count})`
      : "Перестроить существующие карточки";
    $("quick-reflow").hidden = !known || !target.count;
    $("hud-reflow").hidden = !known || !target.count;
    if (known && target.count) {
      $("quick-reflow").textContent = `Перестроить по сетке (${target.count})`;
      $("hud-reflow").title = `Перестроить по сетке (${target.count})`;
    }
    $("hud-counts").textContent = `+${target?.count || 0} · очередь ${helperStatus?.pending || 0}`;
  }
  function status(s) {
    if (!s) return;
    helperStatus = s;
    if (enabled && socket?.readyState === WebSocket.OPEN && imports.size === 0)
      state(s.paused ? "Очередь на паузе" : "Приёмник подключён", !s.paused);
    $("pending-count").textContent = "В очереди: " + s.pending;
    $("received-count").textContent = "В коллекции: " + (target?.count || 0);
    $("hud-counts").textContent = `+${target?.count || 0} · очередь ${s.pending}`;
    $("unassigned").hidden = !s.unassigned;
    $("unassigned-text").textContent =
      `Без получателя: ${s.unassigned}. Добавить их в эту коллекцию?`;
    $("other-target").hidden =
      !target || !s.targetId || s.targetId === target.targetId;
  }
  function stop() {
    enabled = false;
    starting = false;
    clearTimeout(commandTimer);
    phase = "stopped";
    clearTimeout(retryTimer);
    retryTimer = null;
    if (socket) {
      socket.onopen =
        socket.onmessage =
        socket.onerror =
        socket.onclose =
          null;
      socket.close();
      socket = null;
    }
    state("Приём остановлен");
    $("connection-help").textContent = "Нажмите «Начать приём», чтобы продолжить.";
  }
  function connect() {
    if (!enabled || !target) return;
    clearTimeout(retryTimer);
    if (socket) {
      socket.onopen =
        socket.onmessage =
        socket.onerror =
        socket.onclose =
          null;
      socket.close();
      socket = null;
    }
    phase = "connecting";
    state("Подключаем помощник…");
    $("connection-help").textContent = "Ищем помощник на этом компьютере…";
    record("socket.connect");
    let ws;
    try {
      ws = new WebSocket("ws://localhost:47821/receiver");
    } catch (e) {
      phase = "socket-blocked";
      error("Figma заблокировала подключение: " + e.message);
      state("Подключение заблокировано");
      $("connection-help").textContent =
        "Обновите через Setup.exe и перезапустите плагин. Диагностика доступна внизу.";
      return;
    }
    socket = ws;
    ws.onopen = () => {
      if (socket !== ws || !enabled) return;
      ws.send(
        JSON.stringify({
          type: "hello",
          instanceId,
          token: settings.pairingToken,
          targetId: target.targetId,
          label: target.label,
        }),
      );
    };
    ws.onmessage = (e) => {
      if (socket !== ws || !enabled) return;
      let m;
      try {
        m = JSON.parse(e.data);
      } catch {
        error("Помощник прислал некорректные данные");
        stop();
        return;
      }
      if (m.type === "connected") {
        phase = "connected";
        record("socket.connected");
        $("connection-help").textContent =
          "Готово: на сайте нажмите правой кнопкой по изображению → «Отправить в Figma».";
        attempts = 0;
        error("");
        state("Приёмник подключён", true);
        status(m.status);
      }
      if (m.type === "status") status(m.status);
      if (m.type === "error") {
        error(m.error || "Передача не выполнена");
        if (m.code === "target-in-use") stop();
        if (/код подключения/i.test(m.error || "")) {
          stop();
          $("pair-box").hidden = false;
          $("manual-pair").open = true;
        }
      }
      if (m.type === "image") {
        try {
          const job = m.job;
          if (
            !job ||
            typeof job.data !== "string" ||
            job.data.length > 28 * 1024 * 1024 ||
            !/^[-a-zA-Z0-9_]{8,100}$/.test(job.id)
          )
            throw Error("Некорректное изображение");
          const binary = atob(job.data),
            bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++)
            bytes[i] = binary.charCodeAt(i);
          imports.set(job.id, ws);
          state("Добавляется №" + job.sequence, true);
          const copy = { ...job, bytes };
          delete copy.data;
          send({ type: "import", job: copy });
        } catch (ex) {
          if (ws.readyState === WebSocket.OPEN)
            ws.send(
              JSON.stringify({
                type: "ack",
                id: m.job && m.job.id,
                ok: false,
                error: ex.message,
              }),
            );
          error(ex.message);
        }
      }
    };
    ws.onerror = () => {
      if (socket !== ws) return;
      phase = "helper-unavailable";
      record("socket.error");
      error(
        "Нет связи с помощником. Откройте меню расширения в браузере. Подключение повторится автоматически.",
      );
      $("connection-help").textContent =
        "Если Figma запросит доступ к локальной сети, разрешите его для приёмника.";
    };
    ws.onclose = (event) => {
      if (socket !== ws) return;
      record("socket.close", "code=" + (event?.code || 0));
      socket = null;
      if (!enabled) return;
      state("Связь прервалась");
      if (attempts >= 5) state("Ожидаем помощник — откройте расширение");
      const delay = Math.min(8000, 1000 * 2 ** Math.min(attempts++, 3));
      retryTimer = setTimeout(connect, delay);
    };
  }
  function begin(mode) {
    if (!hostReady) return;
    error("");
    const typed = $("pair-token").value.trim();
    if (typed && typed !== settings.pairingToken) {
      if (!/^[a-f0-9]{64}$/.test(typed)) {
        error("Вставьте полный код подключения из расширения");
        return;
      }
      waiting(mode);
      send({ type: "pair", token: typed });
      return;
    }
    if (!settings.pairingToken) {
      $("manual-pair").open = true;
      error(
        "Запустите Setup.exe для автоматического подключения. Или вставьте код вручную ниже.",
      );
      $("pair-token").focus();
      return;
    }
    waiting(mode);
    send({ type: "start", mode });
  }
  function persist(opts) {
    error("");
    const payload = { type: "settings", scope: opts.scope || "all" };
    if (opts.layout !== undefined) payload.layout = opts.layout;
    if (opts.appearance !== undefined) payload.appearance = opts.appearance;
    if (opts.layoutDefaults !== undefined)
      payload.layoutDefaults = opts.layoutDefaults;
    if (opts.appearanceDefaults !== undefined)
      payload.appearanceDefaults = opts.appearanceDefaults;
    send(payload);
  }
  let pendingToast = "";
  function persistAppearance(msg = "") {
    clearTimeout(autosaveTimer);
    autosaveTimer = 0;
    saveSeq++;
    pendingToast = msg;
    setAppearanceSaveState("saving", "Сохранение…");
    persist({
      appearance: readAppearance(),
      scope: "appearance",
    });
  }
  function scheduleAppearanceAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
      autosaveTimer = 0;
      persistAppearance();
    }, 300);
  }
  function handleAppearanceLive(immediate = false) {
    applyAppearancePreview();
    if (immediate) persistAppearance();
    else scheduleAppearanceAutosave();
  }

  window.onmessage = (e) => {
    // Figma Desktop can relay host events without a browser parent source.
    // Authenticate the per-launch channel injected by main instead.
    const m = e.data?.pluginMessage;
    if (!m || m.channel !== channel || typeof m.type !== "string") return;
    record("host.reply." + m.type);
    if (m.type === "init") {
      if (!m.settings || !m.settings.layout || !m.settings.appearance) return;
      clearTimeout(initTimer);
      hostReady = true;
      settings = {
        ...m.settings,
        layout: STFCore.normalizeLayout(m.settings.layout),
        appearance: STFCore.normalizeAppearance(m.settings.appearance),
      };
      target = m.target;
      loadForms("all");
      appearanceBaseline = { ...settings.appearance };
      showTarget();
      $("pair-box").hidden = false;
      state(enabled ? "Подключение…" : "Готово к подключению");
      setCompactMode(!!settings.compactPanel && !!settings.pairingToken, false);
      if (!initialized) {
        initialized = true;
        if (settings.pairingToken) begin("restore");
        else {
          phase = "setup-required";
          $("connection-help").textContent =
            "Запустите Setup.exe из новой версии: он подключит приёмник автоматически. Ручной код — внизу.";
        }
      }
    }
    if (m.type === "ui-mode") {
      settings.compactPanel = !!m.compactPanel;
      setCompactMode(settings.compactPanel, false);
    }
    if (m.type === "paired") {
      settings = {
        ...m.settings,
        layout: STFCore.normalizeLayout(m.settings?.layout),
        appearance: STFCore.normalizeAppearance(m.settings?.appearance),
      };
      $("pair-token").value = "";
      $("manual-pair").open = false;
      if (starting) {
        const mode = starting;
        starting = false;
        begin(mode);
      }
    }
    if (m.type === "target") {
      clearTimeout(commandTimer);
      starting = false;
      target = m.target;
      showTarget();
      enabled = true;
      attempts = 0;
      connect();
    }
    if (m.type === "collection") {
      target = m.target;
      showTarget();
    }
    if (m.type === "import-result") {
      const ws = imports.get(m.id);
      imports.delete(m.id);
      if (ws && ws.readyState === WebSocket.OPEN)
        ws.send(
          JSON.stringify({
            type: "ack",
            id: m.id,
            ok: m.ok,
            nodeId: m.nodeId,
            error: m.error,
          }),
        );
      if (m.ok) {
        toast("Изображение добавлено");
        if (enabled)
          state(
            socket?.readyState === WebSocket.OPEN
              ? "Приёмник подключён"
              : "Ожидаем подключения",
            socket?.readyState === WebSocket.OPEN,
          );
      } else {
        error(m.error);
        if (enabled) state("Вставка не выполнена", true);
      }
    }
    if (m.type === "settings-saved") {
      settings = {
        ...m.settings,
        layout: STFCore.normalizeLayout(m.settings?.layout),
        appearance: STFCore.normalizeAppearance(m.settings?.appearance),
      };
      const scope = m.scope || "all";
      loadForms(scope);
      if (scope === "appearance") {
        setAppearanceSaveState("saved", "Сохранено");
        if (pendingToast) {
          toast(pendingToast);
          pendingToast = "";
        }
      } else {
        toast(pendingToast || "Настройки сохранены");
        pendingToast = "";
      }
    }
    if (m.type === "reflowed") toast("Перестроено карточек: " + m.count);
    if (m.type === "error") {
      clearTimeout(commandTimer);
      starting = false;
      phase = "host-error";
      if ($("appearance-save-state")?.dataset.state === "saving") {
        setAppearanceSaveState("error", "Ошибка");
      }
      const isOnline = enabled && socket?.readyState === WebSocket.OPEN;
      state(
        isOnline
          ? "Приёмник подключён"
          : enabled
            ? "Ожидаем подключения"
            : "Не удалось запустить приём",
        isOnline,
      );
      error(m.error);
    }
  };
  for (const b of tabButtons) {
    b.onclick = () => {
      for (const t of tabButtons) {
        const active = t === b;
        t.setAttribute("aria-selected", String(active));
        t.tabIndex = active ? 0 : -1;
        $(t.dataset.tab + "-panel").hidden = !active;
      }
      if (b.dataset.tab === "appearance") {
        appearanceBaseline = { ...settings.appearance };
      }
      const mainEl = document.querySelector("main");
      if (mainEl) mainEl.scrollTop = 0;
    };
    b.onkeydown = (e) => {
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
        e.preventDefault();
        const i = tabButtons.indexOf(b),
          next =
            e.key === "Home"
              ? tabButtons[0]
              : e.key === "End"
                ? tabButtons[tabButtons.length - 1]
                : tabButtons[
                    (i +
                      (e.key === "ArrowRight" ? 1 : tabButtons.length - 1)) %
                      tabButtons.length
                  ];
        next.click();
        next.focus();
      }
    };
  }
  $("start").onclick = $("hud-start").onclick = () => {
    if (!starting) enabled ? stop() : begin("restore");
  };
  $("toggle-compact").onclick = () => setCompactMode(!compactMode, true);
  document.addEventListener("keydown", (e) => {
    if (
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      e.code === "KeyM"
    ) {
      e.preventDefault();
      setCompactMode(!compactMode, true);
    }
  });
  $("new-collection").onclick = () => {
    if (starting || imports.size > 0) return;
    stop();
    begin("new");
  };
  $("selected-collection").onclick = () => {
    if (starting || imports.size > 0) return;
    stop();
    begin("selected");
  };
  $("reveal").onclick = $("hud-reveal").onclick = () => send({ type: "reveal" });
  $("toggle-pair-visibility").onclick = () => {
    const inp = $("pair-token"),
      show = inp.type === "password";
    inp.type = show ? "text" : "password";
    const btn = $("toggle-pair-visibility");
    btn.replaceChildren(I.create(show ? "eyeOff" : "eye"));
    btn.setAttribute("aria-label", show ? "Скрыть код" : "Показать код");
    btn.title = show ? "Скрыть код" : "Показать код";
  };
  $("change-pair").onclick = () => {
    stop();
    begin("restore");
  };
  $("claim").onclick = () => {
    if (socket?.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify({ type: "claim" }));
  };
  $("activate").onclick = () => {
    if (socket?.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify({ type: "activate" }));
  };
  $("captions").onchange = preview;

  $("save-layout").onclick = () => {
    const invalid = Object.values(layoutSliders).some((s) => !s.isValid());
    if (invalid) {
      error("Проверьте диапазоны значений раскладки");
      return;
    }
    pendingToast = "Раскладка сохранена";
    persist({
      layout: readLayout(),
      appearance: settings.appearance,
      scope: "layout",
    });
  };
  $("revert-layout").onclick = () => syncLayoutForm();
  $("reset-layout").onclick = () => {
    const def = getActiveLayoutDefaults();
    for (const k of Object.keys(layoutSliders))
      layoutSliders[k].setValue(def[k]);
    $("captions").checked = !!def.captions;
    captionColorControl.setValue(def.captionColor);
    preview();
  };
  $("promote-layout-defaults").onclick = () => {
    pendingToast = "Текущая раскладка сохранена как стандарт";
    const l = readLayout();
    persist({
      layout: l,
      layoutDefaults: l,
      scope: "layout",
    });
  };
  $("factory-reset-layout").onclick = () => {
    const def = STFCore.normalizeLayout({});
    for (const k of Object.keys(layoutSliders))
      layoutSliders[k].setValue(def[k]);
    $("captions").checked = false;
    captionColorControl.setValue(def.captionColor);
    pendingToast = "Восстановлены заводские настройки раскладки";
    persist({
      layout: def,
      layoutDefaults: null,
      scope: "layout",
    });
  };

  $("save-appearance").onclick = () => persistAppearance("Вид панели сохранён");
  $("revert-appearance").onclick = () => {
    clearTimeout(autosaveTimer);
    autosaveTimer = 0;
    const base = appearanceBaseline || settings.appearance;
    themeGroup.setValue(base.theme);
    densityGroup.setValue(base.density);
    uiScaleSlider.setValue(base.uiScale);
    panelRadiusSlider.setValue(base.panelRadius);
    accentColorControl.setValue(base.accentColor);
    reduceMotionSwitch.setChecked(base.reduceMotion);
    S.applyAppearance(document, base);
    persistAppearance("Изменения отменены");
  };
  $("reset-appearance").onclick = () => {
    clearTimeout(autosaveTimer);
    autosaveTimer = 0;
    const def = getActiveAppearanceDefaults();
    themeGroup.setValue(def.theme);
    densityGroup.setValue(def.density);
    uiScaleSlider.setValue(def.uiScale);
    panelRadiusSlider.setValue(def.panelRadius);
    accentColorControl.setValue(def.accentColor);
    reduceMotionSwitch.setChecked(def.reduceMotion);
    applyAppearancePreview();
  };
  $("promote-appearance-defaults").onclick = () => {
    const a = readAppearance();
    pendingToast = "Текущий вид сохранён как стандарт";
    setAppearanceSaveState("saving", "Сохранение…");
    persist({
      appearance: a,
      appearanceDefaults: a,
      scope: "appearance",
    });
  };
  $("factory-reset-appearance").onclick = () => {
    const def = STFCore.normalizeAppearance({});
    themeGroup.setValue(def.theme);
    densityGroup.setValue(def.density);
    uiScaleSlider.setValue(def.uiScale);
    panelRadiusSlider.setValue(def.panelRadius);
    accentColorControl.setValue(def.accentColor);
    reduceMotionSwitch.setChecked(def.reduceMotion);
    S.applyAppearance(document, def);
    pendingToast = "Восстановлен заводской вид панели";
    setAppearanceSaveState("saving", "Сохранение…");
    persist({
      appearance: def,
      appearanceDefaults: null,
      scope: "appearance",
    });
  };

  $("reflow").onclick =
    $("quick-reflow").onclick =
    $("hud-reflow").onclick =
      () => {
        error("");
        send({ type: "reflow" });
      };

  async function copySnapshot(scope) {
    const layoutDirty =
      JSON.stringify(readLayout()) !== JSON.stringify(settings.layout);
    const appDirty = $("appearance-save-state").dataset.state !== "saved";
    const snap = S.createSnapshot({
      surface: "figma-receiver",
      scope,
      state:
        scope === "appearance"
          ? appDirty
            ? "preview"
            : "saved"
          : layoutDirty || appDirty
            ? "preview"
            : "saved",
      appearance: readAppearance(),
      layout: readLayout(),
    });
    const ok = await D.copy(
      JSON.stringify(snap, null, 2),
      $("report-fallback"),
    );
    toast(
      ok ? "Снимок настроек скопирован" : "Нажмите Ctrl+C для копирования",
    );
  }
  $("copy-layout-settings").onclick = () => copySnapshot("layout");
  $("copy-appearance-settings").onclick = () => copySnapshot("appearance");

  $("export-settings").onclick = () => {
    const snap = S.createSnapshot({
      surface: "figma-receiver",
      scope: "all",
      state: "saved",
      layout: settings.layout,
      appearance: settings.appearance,
    });
    const blob = new Blob([JSON.stringify(snap, null, 2)], {
        type: "application/json",
      }),
      a = document.createElement("a"),
      url = URL.createObjectURL(blob);
    a.href = url;
    a.download = "send-to-figma-settings.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  function validateImportInput() {
    const mode = $("import-replace")?.checked ? "replace" : "merge";
    return S.renderImportStatus({
      statusEl: $("import-status"),
      applyBtn: $("import-apply"),
      raw: $("import-json").value,
      current: {
        layout: readLayout(),
        appearance: readAppearance(),
      },
      allowedSections: ["layout", "appearance"],
      defaults: {
        layout: getActiveLayoutDefaults(),
        appearance: getActiveAppearanceDefaults(),
      },
      mode,
      wrongSurfaceError:
        "Снимок не содержит настроек раскладки или вида для Figma.",
    });
  }
  let importOpener = null;
  $("import-dialog").addEventListener("close", () => {
    const opener = importOpener;
    importOpener = null;
    if (opener?.isConnected && typeof opener.focus === "function") {
      opener.focus();
    }
  });
  function openImportDialog() {
    importOpener = document.activeElement;
    $("import-json").value = "";
    if ($("import-replace")) $("import-replace").checked = false;
    $("import-as-default").checked = false;
    validateImportInput();
    const d = $("import-dialog");
    if (typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
    $("import-json").focus();
  }
  $("import-settings").onclick = openImportDialog;
  $("open-import-appearance").onclick = openImportDialog;
  $("import-json").oninput = validateImportInput;
  if ($("import-replace")) $("import-replace").onchange = validateImportInput;
  $("import-load-file").onclick = () => $("settings-file").click();
  $("settings-file").onchange = async () => {
    try {
      const f = $("settings-file").files[0];
      if (!f) return;
      if (f.size > 20000) throw Error("Файл настроек слишком большой");
      $("import-json").value = await f.text();
      validateImportInput();
    } catch (e) {
      error(e.message);
    } finally {
      $("settings-file").value = "";
    }
  };
  $("import-cancel").onclick = () => $("import-dialog").close?.();
  $("import-apply").onclick = () => {
    const parsed = validateImportInput();
    if (!parsed) return;
    const mode = $("import-replace")?.checked ? "replace" : "merge";
    const promote = $("import-as-default").checked;
    const hasLayout = !!parsed.sections.layout;
    const hasApp = !!parsed.sections.appearance;
    const payload = {
      scope: hasLayout && hasApp ? "all" : hasLayout ? "layout" : "appearance",
    };
    if (hasLayout) {
      const nextLayout = S.resolveSectionValues(
        "layout",
        readLayout(),
        parsed,
        mode,
        getActiveLayoutDefaults(),
      );
      payload.layout = nextLayout;
      if (promote) payload.layoutDefaults = nextLayout;
    }
    if (hasApp) {
      const nextAppearance = S.resolveSectionValues(
        "appearance",
        readAppearance(),
        parsed,
        mode,
        getActiveAppearanceDefaults(),
      );
      payload.appearance = nextAppearance;
      if (promote) payload.appearanceDefaults = nextAppearance;
      setAppearanceSaveState("saving", "Сохранение…");
    }
    pendingToast = promote
      ? "Настройки импортированы и сохранены как стандарт"
      : "Настройки применены";
    $("import-dialog").close?.();
    persist(payload);
  };

  $("copy-report").onclick = async () => {
    const report = D.report(
      "figma-receiver",
      "__VERSION__",
      {
        browser: navigator.userAgent,
        hostReady,
        phase,
        compactMode,
        starting: !!starting,
        enabled,
        pairingAvailable: !!settings.pairingToken,
        collectionSelected: !!target,
        socketState: socket?.readyState ?? null,
        reconnectAttempts: attempts,
        importing: imports.size,
        helper: D.summary(helperStatus),
      },
      events,
    );
    const ok = await D.copy(report, $("report-fallback"));
    toast(
      ok
        ? "Диагностика скопирована"
        : "Нажмите Ctrl+C, чтобы скопировать диагностику",
    );
  };
  window.addEventListener("error", (e) =>
    error("Ошибка панели: " + D.clean(e.message)),
  );
  window.addEventListener("unhandledrejection", (e) =>
    error("Ошибка действия: " + D.clean(e.reason?.message || e.reason)),
  );
  initTimer = setTimeout(() => {
    if (hostReady) return;
    phase = "host-unavailable";
    error(
      "Панель не получила ответ Figma. Перезапустите плагин после обновления. Нажмите «Диагностика», если ошибка повторится.",
    );
    state("Нет ответа от Figma");
  }, 6000);
  const statusTimer = setInterval(() => {
    if (!document.hidden && socket?.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify({ type: "status" }));
  }, 3000);
  window.addEventListener("pagehide", () => {
    clearTimeout(initTimer);
    clearInterval(statusTimer);
    clearTimeout(retryTimer);
    clearTimeout(toastTimer);
    clearTimeout(commandTimer);
    clearTimeout(autosaveTimer);
    captionColorControl.close();
    accentColorControl.close();
    for (const s of Object.values(layoutSliders)) s.destroy?.();
    uiScaleSlider.destroy?.();
    panelRadiusSlider.destroy?.();
    if (socket) {
      socket.onopen =
        socket.onmessage =
        socket.onerror =
        socket.onclose =
          null;
      socket.close();
      socket = null;
    }
  });
  loadForms("all");
  send({ type: "init" });
})();
