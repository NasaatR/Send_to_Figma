(function () {
  "use strict";
  const $ = (id) => document.getElementById(id),
    Q = STFQueue,
    I = STFIcons,
    S = STFSettings;
  let lastStatus = null,
    online = false,
    group = "all",
    query = "",
    facet = "all",
    facetSig = "",
    visibleFacets = [],
    busy = false,
    revision = 0,
    refreshing = null,
    appearance = { ...S.APPEARANCE_DEFAULTS },
    prefs = { ...S.POPUP_PREFS_DEFAULTS },
    customDefaults = null,
    baselineSnapshot = null,
    toastTimer,
    autosaveTimer = 0,
    saveSeq = 0,
    pollTimer = 0,
    connectionError = false,
    destinationKey = "";
  const rows = new Map(),
    previews = new Map(),
    previewQueue = [],
    filterButtons = [...document.querySelectorAll("[data-filter]")],
    tabButtons = [...document.querySelectorAll("[data-tab]")];
  let previewActive = 0,
    emptyKey = "",
    emptyNode = $("jobs")?.querySelector(".empty") || null;
  const labels = {
    queued: "Ждёт подготовки",
    capturing: "Подготовка изображения",
    ready: "Ожидает отправки",
    inflight: "Добавляется в Figma",
    done: "Добавлено в Figma",
    failed: "Не выполнено",
    cancelled: "Отменено",
  };
  const statusIcons = {
    queued: "clock",
    capturing: "clock",
    ready: "arrow",
    inflight: "clock",
    done: "check",
    failed: "warning",
    cancelled: "close",
  };

  function error(text) {
    STFDiagnostics.renderNotice($("notice"), text);
  }
  function toast(text) {
    $("toast").textContent = text;
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ($("toast").hidden = true), 2600);
  }
  function getActiveAppearanceDefaults() {
    return customDefaults?.appearance
      ? S.normalizeAppearance(customDefaults.appearance)
      : { ...S.APPEARANCE_DEFAULTS };
  }
  function getActivePrefsDefaults() {
    return customDefaults?.preferences
      ? S.normalizePopupPrefs(customDefaults.preferences)
      : { ...S.POPUP_PREFS_DEFAULTS };
  }
  function setSaveState(state, text) {
    const el = $("appearance-save-state");
    if (!el) return;
    el.dataset.state = state;
    el.textContent = text;
  }
  function updateDefaultsBadge() {
    const hasCustom = !!(
      customDefaults?.appearance || customDefaults?.preferences
    );
    $("defaults-badge").textContent = hasCustom
      ? "Стандарт: пользовательский"
      : "Стандарт: базовый";
    $("factory-reset").disabled =
      !hasCustom &&
      JSON.stringify(currentAppearance()) ===
        JSON.stringify(S.APPEARANCE_DEFAULTS) &&
      JSON.stringify(currentPrefs()) ===
        JSON.stringify(S.POPUP_PREFS_DEFAULTS);
  }

  async function rpc(command, data = {}) {
    const r = await chrome.runtime.sendMessage({ type: "rpc", command, data });
    if (!r?.ok) throw Error(r?.error || "Нет связи с помощником");
    return r.data;
  }
  function iconButton(icon, label, fn) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "quiet icon-button";
    b.title = label;
    b.setAttribute("aria-label", label);
    b.append(I.create(icon));
    b.onclick = fn;
    return b;
  }
  function showPreview(id, data) {
    const row = rows.get(id)?.node;
    if (!row) return;
    const box = row.querySelector(".job-thumb");
    if (!data || box.querySelector("img")) return;
    const img = document.createElement("img");
    img.alt = "";
    img.src = data;
    box.prepend(img);
    box.querySelector(":scope > svg")?.remove();
  }
  function schedulePreview(j) {
    if (!j.hasPreview || previews.has(j.id)) return;
    previews.set(j.id, "");
    previewQueue.push(j.id);
    pumpPreviews();
  }
  function pumpPreviews() {
    while (previewActive < 3 && previewQueue.length) {
      const id = previewQueue.shift();
      if (!rows.has(id)) {
        previews.delete(id);
        continue;
      }
      previewActive++;
      rpc("thumbnail", { id })
        .then((v) => {
          const data = Q.preview(v.data);
          if (rows.has(id)) {
            previews.set(id, data);
            showPreview(id, data);
          } else previews.delete(id);
        })
        .catch(() => {
          previews.delete(id);
        })
        .finally(() => {
          previewActive--;
          pumpPreviews();
        });
    }
  }
  function titleMaxChars() {
    const w = sliders?.popupWidth ? sliders.popupWidth.getValue() : prefs.popupWidth || 384;
    const vw = document.documentElement.clientWidth || window.innerWidth || w;
    return Math.round(Math.max(24, (Math.min(w, vw) - 150) / 7));
  }
  function jobRow(j, titleMax = titleMaxChars()) {
    const row = document.createElement("article");
    row.className = "job";
    row.tabIndex = -1;
    row.dataset.id = j.id;
    row.dataset.status = j.status;
    const box = document.createElement("div");
    box.className = "job-thumb";
    box.append(I.create("image"));
    const status = document.createElement("span");
    status.className = "job-status-icon";
    status.title = labels[j.status] || j.status;
    status.append(I.create(statusIcons[j.status] || "image"));
    box.append(status);
    const body = document.createElement("div");
    body.className = "job-copy";
    const title = document.createElement("div");
    title.className = "job-title";
    const fullTitle =
      String(j.sequence).padStart(3, "0") + " · " + (j.title || "Изображение");
    title.textContent = Q.middleTruncate(fullTitle, titleMax);
    title.title = fullTitle;
    title.dataset.fullTitle = fullTitle;
    const detail = document.createElement("div");
    detail.className = "job-detail";
    let text = j.error || labels[j.status] || j.status;
    if (!j.error) {
      if (j.width && j.height) text += " · " + j.width + "×" + j.height;
      if (j.captureMode === "screen") text += " · снимок";
      else if (j.captureMode === "resized") text += " · уменьшено";
    }
    if (!j.targetId && ["queued", "ready", "capturing"].includes(j.status))
      text += " · без получателя";
    else if (
      j.targetId !== lastStatus.targetId &&
      j.targetLabel &&
      !["done", "cancelled"].includes(j.status)
    )
      text += " · " + j.targetLabel;
    detail.textContent = text;
    if (j.error) {
      const classified = STFDiagnostics.classifyError(j.error);
      if (classified.hint) detail.title = classified.hint;
    }
    body.append(title, detail);
    const actions = document.createElement("div");
    actions.className = "job-actions";
    if (j.error) {
      const copyBtn = iconButton("copy", "Скопировать ошибку", async () => {
        const ok = await STFDiagnostics.copy(
          `${fullTitle}: ${j.error}`,
          $("report-fallback"),
        );
        toast(ok ? "Текст ошибки скопирован" : "Нажмите Ctrl+C");
      });
      copyBtn.dataset.action = "copy-error";
      actions.append(copyBtn);
    }
    if (j.hasSource) {
      const srcBtn = iconButton("link", "Открыть источник", () => openSource(j.id));
      srcBtn.dataset.action = "source";
      actions.append(srcBtn);
    }
    if (j.status === "failed" && j.size > 0) {
      const retryBtn = iconButton("refresh", "Повторить вставку", () =>
        action("retry", { id: j.id }),
      );
      retryBtn.dataset.action = "retry";
      actions.append(retryBtn);
    }
    if (["queued", "capturing", "ready", "failed"].includes(j.status)) {
      const cancelBtn = iconButton("close", "Отменить отправление", () =>
        action("cancel", { id: j.id }),
      );
      cancelBtn.dataset.action = "cancel";
      actions.append(cancelBtn);
    }
    row.append(box, body, actions);
    return row;
  }
  function renderFacetChips(facetList) {
    const bar = $("facet-chips");
    if (!bar) return;
    const show =
      facet !== "all" ||
      facetList.length >= 2 ||
      facetList.some((f) => f.id !== "original");
    visibleFacets = show ? facetList.map((f) => f.id) : [];
    bar.hidden = !show;
    if (!show) {
      if (facetSig !== "") {
        facetSig = "";
        bar.replaceChildren();
      }
      return;
    }
    const nextSig = JSON.stringify([facet, facetList]);
    if (nextSig === facetSig) return;
    facetSig = nextSig;
    const focusedFacet = bar.contains(document.activeElement)
      ? document.activeElement.dataset?.facet
      : null;
    const nodes = [];
    if (facet !== "all") {
      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "facet-chip";
      resetBtn.dataset.facet = "all";
      resetBtn.setAttribute("aria-pressed", "false");
      resetBtn.textContent = "Все типы";
      resetBtn.onclick = () => {
        facet = "all";
        renderList();
      };
      nodes.push(resetBtn);
    }
    for (const item of facetList) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "facet-chip";
      btn.dataset.facet = item.id;
      btn.setAttribute("aria-pressed", String(facet === item.id));
      btn.append(document.createTextNode(item.label + " "));
      const count = document.createElement("span");
      count.className = "facet-count";
      count.textContent = String(item.count);
      btn.append(count);
      btn.onclick = () => {
        facet = facet === item.id ? "all" : item.id;
        renderList();
      };
      nodes.push(btn);
    }
    bar.replaceChildren(...nodes);
    if (focusedFacet) {
      const targetBtn =
        nodes.find((n) => n.dataset.facet === focusedFacet) || nodes[0];
      targetBtn?.focus();
    }
  }

  function renderSmartAlertAndAnalytics(stats) {
    const alertEl = $("smart-alert");
    const textEl = $("smart-alert-text");
    const actionBtn = $("smart-alert-action");
    if (alertEl && textEl && actionBtn) {
      let tone = "",
        msg = "",
        actionLabel = "",
        actionHandler = null;
      if (stats.nearLimit) {
        tone = "warn";
        const mb = (stats.queueBytes / 1024 / 1024).toFixed(1);
        msg = `Очередь заполнена на ${stats.capacityPct}% (${stats.pending}/200 · ${mb}/256 МБ)`;
      } else if (stats.errorCategories.network > 0 && group !== "history") {
        tone = "info";
        msg = `Сбой сети (${stats.errorCategories.network}) — можно выделить область на странице`;
        actionLabel = "Область (A)";
        actionHandler = () => $("capture-area")?.click();
      } else if (
        stats.unassigned > 0 &&
        !lastStatus?.receivers?.length &&
        group !== "history"
      ) {
        tone = "info";
        msg = `Без получателя: ${stats.unassigned} — открой приёмник в Figma`;
        actionLabel = "Подключение";
        actionHandler = openSetup;
      }
      alertEl.hidden = !msg;
      if (msg) {
        alertEl.dataset.tone = tone;
        textEl.textContent = msg;
        actionBtn.hidden = !actionLabel;
        if (actionLabel) {
          actionBtn.textContent = actionLabel;
          actionBtn.onclick = actionHandler;
        } else {
          actionBtn.onclick = null;
        }
      } else {
        delete alertEl.dataset.tone;
        actionBtn.onclick = null;
      }
    }
    const analyticsEl = $("queue-analytics");
    if (analyticsEl) {
      if (!stats.total) {
        analyticsEl.hidden = true;
        analyticsEl.textContent = "";
      } else {
        const parts = [];
        if (stats.modes.screen || stats.modes.resized) {
          if (stats.modes.original) parts.push(`ориг. ${stats.modes.original}`);
          if (stats.modes.screen) parts.push(`сним. ${stats.modes.screen}`);
          if (stats.modes.resized) parts.push(`уменьш. ${stats.modes.resized}`);
        }
        if (stats.successRate !== null) {
          parts.push(`успех ${stats.successRate}%`);
        }
        analyticsEl.textContent = parts.join(" · ");
        analyticsEl.hidden = !parts.length;
      }
    }
  }

  function renderList() {
    if (!lastStatus) return;
    const list = $("jobs"),
      facetList = Q.facets(lastStatus.jobs, group, query);
    if (facet !== "all" && !facetList.some((f) => f.id === facet)) {
      facet = "all";
    }
    renderFacetChips(facetList);
    const visible = Q.filter(lastStatus.jobs, group, query, facet),
      wanted = new Set(visible.map((j) => j.id));
    for (const [id, entry] of rows)
      if (!wanted.has(id)) {
        entry.node.remove();
        rows.delete(id);
      }
    if (!visible.length) {
      const hasNarrowFilter = !!(query.trim() || facet !== "all");
      const nextEmptyKey = hasNarrowFilter ? "search:" + facet : group;
      if (emptyKey !== nextEmptyKey || !emptyNode || !emptyNode.isConnected) {
        emptyNode?.remove();
        for (const stale of list.querySelectorAll(".empty")) stale.remove();
        const e = document.createElement("div");
        e.className = "empty";
        e.append(
          I.create(
            hasNarrowFilter ? "search" : group === "failed" ? "check" : "image",
          ),
        );
        const title = document.createElement("strong");
        title.textContent = hasNarrowFilter
          ? "Ничего не найдено"
          : group === "failed"
            ? "Ошибок нет"
            : group === "history"
              ? "История пока пуста"
              : group === "active"
                ? "Очередь пуста"
                : "Собирай изображения в Figma";
        const hint = document.createElement("span");
        hint.textContent = hasNarrowFilter
          ? "Измени запрос или сбрось фильтр (0)."
          : group === "all"
            ? "ПКМ по картинке → Отправить в Figma"
            : group === "active"
              ? "Новые изображения появятся здесь."
              : "Здесь будут соответствующие отправления.";
        e.append(title, hint);
        list.append(e);
        emptyNode = e;
        emptyKey = nextEmptyKey;
      }
    } else {
      if (emptyNode) {
        emptyNode.remove();
        emptyNode = null;
        emptyKey = "";
      }
      for (const stale of list.querySelectorAll(".empty")) stale.remove();
    }
    let cursor = list.firstElementChild;
    const titleMax = titleMaxChars();
    for (const j of visible) {
      const signature = JSON.stringify([j, lastStatus.targetId, titleMax]);
      let entry = rows.get(j.id);
      if (!entry || entry.signature !== signature) {
        const node = jobRow(j, titleMax);
        if (entry) {
          const old = entry.node;
          old.replaceWith(node);
          if (cursor === old) cursor = node;
        }
        entry = { node, signature };
        rows.set(j.id, entry);
      }
      if (entry.node !== cursor) list.insertBefore(entry.node, cursor);
      cursor = entry.node.nextElementSibling;
      showPreview(j.id, previews.get(j.id));
      schedulePreview(j);
    }
    const keep = new Set(lastStatus.jobs.map((j) => j.id));
    for (const id of previews.keys()) if (!keep.has(id)) previews.delete(id);
    for (const b of filterButtons)
      b.setAttribute("aria-pressed", String(b.dataset.filter === group));
    const filteredMode = !!(query.trim() || facet !== "all");
    const retryIds = Q.retryIDs(filteredMode ? visible : lastStatus.jobs);
    $("retry-failed").hidden = !retryIds.length;
    if (retryIds.length) {
      $("retry-failed").textContent =
        (filteredMode ? "Повторить видимые" : "Повторить ошибки") +
        ` (${retryIds.length})`;
    }
    const cancelIds = Q.cancelIDs(filteredMode ? visible : lastStatus.jobs);
    $("cancel-waiting").hidden = group !== "active" || !cancelIds.length;
    $("clear-history").hidden =
      group !== "history" ||
      !(
        lastStatus.history ||
        lastStatus.jobs.some((j) => ["done", "cancelled"].includes(j.status))
      );
    $("queue-caption").textContent =
      group === "history"
        ? "Последние 20 отправлений"
        : filteredMode
          ? visible.length + " найдено"
          : "ПКМ по картинке → Отправить в Figma";
    renderSmartAlertAndAnalytics(Q.analytics(lastStatus.jobs, lastStatus));
    updateDisabled();
  }
  function updateDisabled() {
    const disabled = busy || !online;
    for (const entry of rows.values()) {
      const actions = entry.node.lastElementChild;
      if (actions)
        for (const el of actions.children) el.disabled = disabled;
    }
    $("retry-failed").disabled = disabled;
    $("cancel-waiting").disabled = disabled;
    $("clear-history").disabled = disabled;
    $("pause-queue").disabled = disabled;
    $("destination").disabled = disabled || !lastStatus?.receivers.length;
  }
  function render(s) {
    lastStatus = s;
    online = true;
    const connected = s.receivers.some((r) => r.targetId === s.targetId),
      select = $("destination"),
      options = [];
    if (s.targetId && !connected)
      options.push({
        targetId: s.targetId,
        label: (s.targetLabel || "Закреплённая коллекция") + " · не подключена",
      });
    for (const r of s.receivers) options.push(r);
    if (!options.length)
      options.push({ targetId: "", label: "Выбери файл в приёмнике Figma" });
    const key = JSON.stringify([options, s.targetId]);
    if (key !== destinationKey) {
      destinationKey = key;
      select.replaceChildren();
      for (const r of options) {
        const o = document.createElement("option");
        o.value = r.targetId;
        o.textContent = r.label;
        select.append(o);
      }
      select.value = s.targetId || options[0].targetId;
    }
    const receiverStatus = $("receiver-status");
    receiverStatus.classList.remove("loading", "error");
    receiverStatus.classList.toggle("online", connected && !s.paused);
    receiverStatus.classList.toggle("paused", !!s.paused);
    $("receiver-text").textContent = s.paused
      ? "Очередь на паузе"
      : connected
        ? "Готово к отправке"
        : s.targetId
          ? "Ожидаем закреплённую коллекцию"
          : "Запусти приёмник в Figma";
    $("connect-action").hidden = connected;
    $("pending-badge").textContent = String(s.pending);
    $("active-count").textContent = String(s.pending);
    $("failed-count").textContent = String(s.failed || 0);
    $("queue-size").textContent = s.queueBytes
      ? (s.queueBytes / 1024 / 1024).toFixed(1) + " МБ"
      : "";
    $("copy-pairing").disabled = !s.pairingToken;
    const pause = $("pause-queue"),
      label = s.paused ? "Продолжить очередь" : "Приостановить очередь";
    if (pause.getAttribute("aria-label") !== label) {
      pause.replaceChildren(I.create(s.paused ? "play" : "pause"));
      pause.setAttribute("aria-label", label);
      pause.title = label + " (Alt+Shift+P)";
    }
    pause.setAttribute("aria-pressed", String(!!s.paused));
    $("jobs").classList.remove("job-list-stale");
    renderList();
  }
  async function refresh() {
    if (refreshing) return refreshing;
    const current = revision;
    $("refresh").setAttribute("aria-busy", "true");
    refreshing = (async () => {
      try {
        const s = await rpc("status");
        if (current !== revision) return;
        render(s);
        if (connectionError) {
          error("");
          connectionError = false;
        }
      } catch (e) {
        if (current !== revision) return;
        connectionError = true;
        online = false;
        error(e.message);
        $("copy-pairing").disabled = true;
        $("receiver-text").textContent = "Помощник недоступен";
        $("receiver-status").classList.remove("online", "paused", "loading");
        $("receiver-status").classList.add("error");
        $("connect-action").hidden = false;
        $("jobs").classList.add("job-list-stale");
        updateDisabled();
      } finally {
        $("refresh").removeAttribute("aria-busy");
        refreshing = null;
      }
    })();
    return refreshing;
  }
  async function action(command, data = {}) {
    if (busy) return;
    busy = true;
    revision++;
    updateDisabled();
    error("");
    try {
      const result = await rpc(command, data);
      if (result?.jobs)
        render({ ...result, pairingToken: lastStatus?.pairingToken });
      if (command === "batch")
        toast(
          "Изменено: " +
            result.changed +
            (result.skipped ? " · пропущено: " + result.skipped : ""),
        );
      const s = await rpc("status");
      render(s);
    } catch (e) {
      error(e.message);
    } finally {
      busy = false;
      updateDisabled();
    }
  }
  async function openSource(id) {
    try {
      const r = await rpc("source", { id }),
        link = Q.source(r.url);
      if (!link) throw Error("Ссылка на источник недоступна");
      await chrome.tabs.create({ url: link });
    } catch (e) {
      error(e.message);
    }
  }
  function confirm(title, text) {
    return new Promise((resolve) => {
      const d = $("confirm-dialog");
      const opener = document.activeElement;
      $("confirm-title").textContent = title;
      $("confirm-text").textContent = text;
      d.returnValue = "";
      d.addEventListener(
        "close",
        () => {
          const confirmed = d.returnValue === "confirm";
          if (!confirmed && opener?.isConnected && typeof opener.focus === "function") {
            opener.focus();
          }
          resolve(confirmed);
        },
        { once: true },
      );
      if (typeof d.showModal === "function") d.showModal();
      else resolve(true);
    });
  }

  // Controls binding (Strict semantics: Segmented Radio, Switch, Slider + Exact Input, Color Popover)
  I.mount();

  const themeGroup = S.bindSegmented($("theme-group"), {
    value: appearance.theme,
    onChange: () => handleLiveChange(true),
  });
  const densityGroup = S.bindSegmented($("density-group"), {
    value: appearance.density,
    onChange: () => handleLiveChange(true),
  });
  const reduceMotionSwitch = S.bindSwitch($("reduceMotion"), {
    checked: appearance.reduceMotion,
    onChange: () => handleLiveChange(true),
  });
  const pageFeedbackSwitch = S.bindSwitch($("pageFeedback"), {
    checked: prefs.pageFeedback,
    onChange: () => handleLiveChange(true),
  });
  const sysNotifySwitch = S.bindSwitch($("systemNotifications"), {
    checked: prefs.systemNotifications,
    onChange: () => handleLiveChange(true),
  });

  const sliderConfigs = [
    {
      key: "uiScale",
      target: "appearance",
      railMin: 85,
      railMax: 125,
      step: 5,
      domainMin: 70,
      domainMax: 160,
      deferClickGeometry: true,
      getDefault: () => getActiveAppearanceDefaults().uiScale,
    },
    {
      key: "panelRadius",
      target: "appearance",
      railMin: 0,
      railMax: 16,
      step: 1,
      domainMin: 0,
      domainMax: 32,
      getDefault: () => getActiveAppearanceDefaults().panelRadius,
    },
    {
      key: "popupWidth",
      target: "prefs",
      railMin: 320,
      railMax: 560,
      step: 8,
      domainMin: 320,
      domainMax: 780,
      deferClickGeometry: true,
      getDefault: () => getActivePrefsDefaults().popupWidth,
    },
    {
      key: "thumbSize",
      target: "prefs",
      railMin: 32,
      railMax: 72,
      step: 2,
      domainMin: 24,
      domainMax: 96,
      getDefault: () => getActivePrefsDefaults().thumbSize,
    },
    {
      key: "pollMs",
      target: "prefs",
      railMin: 1000,
      railMax: 6000,
      step: 500,
      domainMin: 500,
      domainMax: 30000,
      getDefault: () => getActivePrefsDefaults().pollMs,
    },
  ];
  const sliders = {};
  for (const cfg of sliderConfigs) {
    sliders[cfg.key] = S.bindSliderPair({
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
      deferClickGeometry: !!cfg.deferClickGeometry,
      getDefault: cfg.getDefault,
      onPreview: () => applyLivePreview(),
      onCommit: (_val, meta) => {
        if (meta?.reset) commitSettings("Сброшено к стандарту");
        else scheduleAutosave();
      },
    });
  }

  const accentControl = S.bindColorControl({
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
    onPreview: () => applyLivePreview(),
    onCommit: () => commitSettings(),
  });

  function currentAppearance() {
    return S.normalizeAppearance(
      {
        theme: themeGroup.getValue(),
        density: densityGroup.getValue(),
        uiScale: sliders.uiScale.getValue(),
        panelRadius: sliders.panelRadius.getValue(),
        accentColor: accentControl.getValue(),
        reduceMotion: reduceMotionSwitch.isChecked(),
      },
      getActiveAppearanceDefaults(),
    );
  }
  function currentPrefs() {
    return S.normalizePopupPrefs(
      {
        popupWidth: sliders.popupWidth.getValue(),
        thumbSize: sliders.thumbSize.getValue(),
        pollMs: sliders.pollMs.getValue(),
        pageFeedback: pageFeedbackSwitch.isChecked(),
        systemNotifications: sysNotifySwitch.isChecked(),
      },
      getActivePrefsDefaults(),
    );
  }
  function isSettingsDirty(a = currentAppearance(), p = currentPrefs()) {
    return (
      JSON.stringify(a) !== JSON.stringify(appearance) ||
      JSON.stringify(p) !== JSON.stringify(prefs)
    );
  }
  function applyLivePreview() {
    const a = currentAppearance(),
      p = currentPrefs();
    S.applyAppearance(document, a, p);
    if (isSettingsDirty(a, p)) setSaveState("dirty", "Предпросмотр…");
    else setSaveState("saved", "Сохранено");
    updateDefaultsBadge();
    renderList();
  }
  function restartPollTimer() {
    clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (!document.hidden && !busy) refresh();
    }, prefs.pollMs);
  }
  function loadIntoControls(nextA, nextP) {
    const a = S.normalizeAppearance(nextA, getActiveAppearanceDefaults()),
      p = S.normalizePopupPrefs(nextP, getActivePrefsDefaults());
    themeGroup.setValue(a.theme);
    densityGroup.setValue(a.density);
    sliders.uiScale.setValue(a.uiScale);
    sliders.panelRadius.setValue(a.panelRadius);
    accentControl.setValue(a.accentColor);
    reduceMotionSwitch.setChecked(a.reduceMotion);
    sliders.popupWidth.setValue(p.popupWidth);
    sliders.thumbSize.setValue(p.thumbSize);
    sliders.pollMs.setValue(p.pollMs);
    pageFeedbackSwitch.setChecked(p.pageFeedback);
    sysNotifySwitch.setChecked(p.systemNotifications);
    S.applyAppearance(document, a, p);
    updateDefaultsBadge();
    renderList();
  }
  function refreshResetButtons() {
    for (const key of Object.keys(sliders)) sliders[key].refreshDefaultState();
    accentControl.refreshDefaultState();
    updateDefaultsBadge();
  }

  async function commitSettings(message = "", nextCustomDefaults = undefined) {
    clearTimeout(autosaveTimer);
    autosaveTimer = 0;
    const mySeq = ++saveSeq;
    const nextA = currentAppearance(),
      nextP = currentPrefs();
    const payload = { appearance: nextA, preferences: nextP };
    if (nextCustomDefaults !== undefined) {
      payload.customDefaults = nextCustomDefaults;
    }
    setSaveState("saving", "Сохранение…");
    try {
      await chrome.storage.local.set(payload);
      if (mySeq !== saveSeq) return;
      appearance = nextA;
      prefs = nextP;
      if (nextCustomDefaults !== undefined) customDefaults = nextCustomDefaults;
      restartPollTimer();
      setSaveState("saved", "Сохранено");
      refreshResetButtons();
      if (message) toast(message);
    } catch (e) {
      if (mySeq !== saveSeq) return;
      setSaveState("error", "Ошибка сохранения");
      error("Настройки не сохранились: " + e.message);
    }
  }
  function scheduleAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
      autosaveTimer = 0;
      commitSettings();
    }, 300);
  }
  function handleLiveChange(immediate = false) {
    applyLivePreview();
    if (immediate) commitSettings();
    else scheduleAutosave();
  }

  const openSetup = () =>
    chrome.tabs.create({ url: chrome.runtime.getURL("setup.html") });
  $("open-setup").onclick =
    $("connect-action").onclick =
    $("settings-setup").onclick =
      openSetup;
  $("copy-report").onclick = async () => {
    let diagnostic = { helper: STFDiagnostics.summary(lastStatus), events: [] };
    try {
      const r = await chrome.runtime.sendMessage({ type: "diagnostics" });
      if (r?.ok) diagnostic = r.data;
    } catch (e) {
      diagnostic.helperError = STFDiagnostics.clean(e.message);
    }
    const report = STFDiagnostics.report(
      "browser-popup",
      chrome.runtime.getManifest().version,
      {
        browser: navigator.userAgent,
        helper: diagnostic.helper,
        helperError: diagnostic.helperError || "",
      },
      diagnostic.events,
    );
    const ok = await STFDiagnostics.copy(report, $("report-fallback"));
    toast(
      ok
        ? "Диагностика скопирована"
        : "Нажмите Ctrl+C, чтобы скопировать диагностику",
    );
  };
  $("refresh").onclick = refresh;
  $("pause-queue").onclick = () => {
    if (!lastStatus) return;
    action("pause", { paused: !lastStatus.paused });
  };
  $("destination").onchange = () =>
    action("destination", { targetId: $("destination").value });
  for (const b of filterButtons)
    b.onclick = () => {
      group = b.dataset.filter;
      renderList();
    };
  $("search").oninput = () => {
    query = $("search").value;
    renderList();
  };
  $("search").onkeydown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      if ($("search").value || query) {
        $("search").value = query = "";
        renderList();
      } else {
        $("search").blur();
      }
    } else if (e.key === "ArrowDown") {
      const firstJob = document.querySelector("#jobs .job");
      if (firstJob) {
        e.preventDefault();
        firstJob.focus();
      }
    }
  };
  $("retry-failed").onclick = () => {
    if (!lastStatus) return;
    const filteredMode = !!(query.trim() || facet !== "all");
    const scopeJobs = filteredMode
      ? Q.filter(lastStatus.jobs, group, query, facet)
      : lastStatus.jobs;
    const ids = Q.retryIDs(scopeJobs);
    if (ids.length) action("batch", { operation: "retry", ids });
  };
  $("cancel-waiting").onclick = async () => {
    if (!lastStatus) return;
    const filteredMode = !!(query.trim() || facet !== "all");
    const scopeJobs = filteredMode
      ? Q.filter(lastStatus.jobs, group, query, facet)
      : lastStatus.jobs;
    const ids = Q.cancelIDs(scopeJobs);
    if (!ids.length) return;
    if (
      await confirm(
        "Отменить ожидающие?",
        ids.length +
          " отправлений будут отменены. Изображения в Figma сохранятся.",
      )
    ) {
      await action("batch", { operation: "cancel", ids });
      if (document.activeElement === document.body) {
        (filterButtons.find((b) => b.dataset.filter === group) || $("search"))?.focus?.();
      }
    }
  };
  $("clear-history").onclick = async () => {
    if (
      await confirm(
        "Очистить историю?",
        "Удалятся записи завершённых и отменённых отправлений и их миниатюры. Изображения в Figma сохранятся.",
      )
    ) {
      await action("batch", { operation: "clear_history" });
      if (document.activeElement === document.body) {
        (filterButtons.find((b) => b.dataset.filter === group) || $("search"))?.focus?.();
      }
    }
  };
  for (const b of tabButtons) {
    b.onclick = () => {
      for (const t of tabButtons) {
        const on = t === b;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        $(t.dataset.tab + "-panel").hidden = !on;
      }
      if (b.dataset.tab === "settings") {
        baselineSnapshot = {
          appearance: { ...appearance },
          preferences: { ...prefs },
        };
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
  document.addEventListener("keydown", (e) => {
    if ($("queue-panel").hidden) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector("dialog[open], .color-popover")) return;
    const activeEl = document.activeElement;
    if (
      ["INPUT", "TEXTAREA", "SELECT"].includes(activeEl?.tagName) ||
      activeEl?.isContentEditable
    )
      return;

    const code = e.code || "";
    const keyLow = String(e.key || "").toLowerCase();

    if (e.key === "/" || (!e.shiftKey && code === "Slash")) {
      e.preventDefault();
      $("search").focus();
      return;
    }

    const filterIdx =
      ["1", "2", "3", "4"].indexOf(e.key) >= 0
        ? ["1", "2", "3", "4"].indexOf(e.key)
        : !e.shiftKey
          ? ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(code)
          : -1;
    if (filterIdx >= 0 && filterButtons[filterIdx]) {
      e.preventDefault();
      filterButtons[filterIdx].click();
      return;
    }

    if (e.key === "0" || (!e.shiftKey && code === "Digit0")) {
      if (facet !== "all" || query.trim()) {
        e.preventDefault();
        facet = "all";
        query = "";
        $("search").value = "";
        renderList();
        toast("Фильтры сброшены");
      }
      return;
    }

    if (
      (code === "BracketLeft" || code === "BracketRight" || e.key === "[" || e.key === "]") &&
      visibleFacets.length
    ) {
      e.preventDefault();
      const cycle = ["all", ...visibleFacets];
      const curIdx = Math.max(0, cycle.indexOf(facet));
      const dir = code === "BracketRight" || e.key === "]" ? 1 : -1;
      facet = cycle[(curIdx + dir + cycle.length) % cycle.length];
      renderList();
      return;
    }

    if (code === "KeyP" || keyLow === "p") {
      if (!$("pause-queue").disabled) {
        e.preventDefault();
        $("pause-queue").click();
      }
      return;
    }
    if (code === "KeyR" || keyLow === "r") {
      e.preventDefault();
      refresh();
      return;
    }
    if (code === "KeyA" || keyLow === "a") {
      e.preventDefault();
      $("capture-area").click();
      return;
    }

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const jobNodes = [...document.querySelectorAll("#jobs .job")];
      if (!jobNodes.length) return;
      e.preventDefault();
      const curRow = activeEl?.closest?.(".job");
      const idx = curRow ? jobNodes.indexOf(curRow) : -1;
      const nextIdx =
        idx < 0
          ? e.key === "ArrowDown"
            ? 0
            : jobNodes.length - 1
          : (idx + (e.key === "ArrowDown" ? 1 : -1) + jobNodes.length) %
            jobNodes.length;
      jobNodes[nextIdx].focus();
      return;
    }

    const focusedRow = activeEl?.classList?.contains("job") ? activeEl : null;
    if (focusedRow) {
      if (e.key === "Enter") {
        const retryBtn = focusedRow.querySelector('[data-action="retry"]');
        if (retryBtn && !retryBtn.disabled) {
          e.preventDefault();
          retryBtn.click();
        }
      } else if (e.key === "Delete" || e.key === "Backspace") {
        const cancelBtn = focusedRow.querySelector('[data-action="cancel"]');
        if (cancelBtn && !cancelBtn.disabled) {
          e.preventDefault();
          const jobNodes = [...document.querySelectorAll("#jobs .job")];
          const curIdx = jobNodes.indexOf(focusedRow);
          const neighbor = jobNodes[curIdx + 1] || jobNodes[curIdx - 1];
          cancelBtn.click();
          if (neighbor) neighbor.focus();
          else $("search")?.focus?.();
        }
      }
    }
  });
  $("copy-pairing").onclick = async () => {
    try {
      if (!online || !lastStatus?.pairingToken)
        throw Error("Помощник не подключён");
      await navigator.clipboard.writeText(lastStatus.pairingToken);
      toast("Код скопирован. Вставь в приёмник Figma.");
    } catch (e) {
      error(e.message);
    }
  };
  $("copy-extension-id").onclick = () =>
    navigator.clipboard
      .writeText(chrome.runtime.id)
      .then(() => toast("ID расширения скопирован"))
      .catch((e) => error(e.message));
  $("capture-area").onclick = () => {
    chrome.runtime.sendMessage({ type: "capture-area" }).catch(() => {});
    window.close();
  };

  $("save-appearance").onclick = () => commitSettings("Вид панели сохранён");
  $("revert-appearance").onclick = () => {
    clearTimeout(autosaveTimer);
    autosaveTimer = 0;
    const base = baselineSnapshot || { appearance, preferences: prefs };
    loadIntoControls(base.appearance, base.preferences);
    commitSettings("Изменения отменены");
  };
  $("reset-appearance").onclick = () => {
    clearTimeout(autosaveTimer);
    autosaveTimer = 0;
    loadIntoControls(
      getActiveAppearanceDefaults(),
      getActivePrefsDefaults(),
    );
    setSaveState(
      isSettingsDirty() ? "dirty" : "saved",
      isSettingsDirty() ? "Предпросмотр…" : "Сохранено",
    );
  };
  $("promote-defaults").onclick = () => {
    const nextDefaults = {
      appearance: currentAppearance(),
      preferences: currentPrefs(),
    };
    commitSettings("Текущие настройки сохранены как стандарт", nextDefaults);
  };
  $("factory-reset").onclick = () => {
    loadIntoControls(S.APPEARANCE_DEFAULTS, S.POPUP_PREFS_DEFAULTS);
    commitSettings("Восстановлены заводские настройки", null);
  };

  $("copy-settings").onclick = async () => {
    const dirty = $("appearance-save-state").dataset.state !== "saved";
    const snap = S.createSnapshot({
      surface: "browser-popup",
      scope: "all",
      state: dirty ? "preview" : "saved",
      appearance: currentAppearance(),
      preferences: currentPrefs(),
    });
    const ok = await STFDiagnostics.copy(
      JSON.stringify(snap, null, 2),
      $("report-fallback"),
    );
    toast(
      ok ? "Снимок настроек скопирован" : "Нажмите Ctrl+C для копирования",
    );
  };
  $("export-settings").onclick = () => {
    const snap = S.createSnapshot({
      surface: "browser-popup",
      scope: "all",
      state: "saved",
      appearance: currentAppearance(),
      preferences: currentPrefs(),
    });
    const blob = new Blob([JSON.stringify(snap, null, 2)], {
        type: "application/json",
      }),
      a = document.createElement("a"),
      url = URL.createObjectURL(blob);
    a.href = url;
    a.download = "send-to-figma-popup-settings.json";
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
        appearance: currentAppearance(),
        preferences: currentPrefs(),
      },
      allowedSections: ["appearance", "preferences"],
      defaults: {
        appearance: getActiveAppearanceDefaults(),
        preferences: getActivePrefsDefaults(),
      },
      mode,
      wrongSurfaceError:
        "Этот снимок содержит только «Раскладку» Figma. Вставьте его в плагине Figma.",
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
  $("open-import-settings").onclick = () => {
    importOpener = document.activeElement;
    $("import-json").value = "";
    if ($("import-replace")) $("import-replace").checked = false;
    $("import-as-default").checked = false;
    validateImportInput();
    const d = $("import-dialog");
    if (typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
    $("import-json").focus();
  };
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
  $("import-apply").onclick = async () => {
    const parsed = validateImportInput();
    if (!parsed) return;
    const mode = $("import-replace")?.checked ? "replace" : "merge";
    const nextA = parsed.sections.appearance
      ? S.resolveSectionValues(
          "appearance",
          currentAppearance(),
          parsed,
          mode,
          getActiveAppearanceDefaults(),
        )
      : currentAppearance();
    const nextP = parsed.sections.preferences
      ? S.resolveSectionValues(
          "preferences",
          currentPrefs(),
          parsed,
          mode,
          getActivePrefsDefaults(),
        )
      : currentPrefs();
    const promote = $("import-as-default").checked;
    const nextDefaults = promote
      ? {
          appearance: parsed.sections.appearance
            ? nextA
            : getActiveAppearanceDefaults(),
          preferences: parsed.sections.preferences
            ? nextP
            : getActivePrefsDefaults(),
        }
      : undefined;
    loadIntoControls(nextA, nextP);
    $("import-dialog").close?.();
    await commitSettings(
      promote
        ? "Настройки импортированы и сохранены как стандарт"
        : "Настройки применены",
      nextDefaults,
    );
  };

  chrome.storage.local
    .get(["appearance", "preferences", "customDefaults"])
    .then((v) => {
      customDefaults =
        v?.customDefaults && typeof v.customDefaults === "object"
          ? v.customDefaults
          : null;
      appearance = S.normalizeAppearance(
        v?.appearance,
        getActiveAppearanceDefaults(),
      );
      prefs = S.normalizePopupPrefs(v?.preferences, getActivePrefsDefaults());
      loadIntoControls(appearance, prefs);
      baselineSnapshot = {
        appearance: { ...appearance },
        preferences: { ...prefs },
      };
      setSaveState("saved", "Сохранено");
      restartPollTimer();
    })
    .catch(() => {});

  refresh();
  restartPollTimer();
  let lastTitleMax = titleMaxChars();
  const onResize = () => {
    const nextMax = titleMaxChars();
    if (nextMax !== lastTitleMax) {
      lastTitleMax = nextMax;
      renderList();
    }
  };
  const onVisibilityChange = () => {
    if (!document.hidden) refresh();
  };
  window.addEventListener("resize", onResize);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pagehide", () => {
    clearInterval(pollTimer);
    clearTimeout(toastTimer);
    clearTimeout(autosaveTimer);
    accentControl.close();
    for (const s of Object.values(sliders)) s.destroy?.();
    window.removeEventListener("resize", onResize);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  });
})();
