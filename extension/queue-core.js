var STFQueue = (function () {
  "use strict";
  const active = new Set(["queued", "capturing", "ready", "inflight"]),
    terminal = new Set(["done", "cancelled"]),
    unassignedStatuses = new Set(["queued", "capturing", "ready", "failed"]);

  function classifyErrorCategory(error) {
    const raw = String(error || "");
    if (!raw.trim()) return "none";
    if (/заблок|locked/i.test(raw)) return "locked";
    if (/код подключения|токен|pairing/i.test(raw)) return "pairing";
    if (/получател|коллекци|приёмник|выберите файл/i.test(raw))
      return "destination";
    if (/помощник|не установлен|связи|native|host|csp|websocket/i.test(raw))
      return "helper";
    if (/больше 20 МБ|пустое|размер|некорректное изображ/i.test(raw))
      return "size";
    if (/источник|http|тайм-аут|недоступ|сеть|cors|fetch/i.test(raw))
      return "network";
    return "general";
  }

  function matchesFacet(j, facet = "all") {
    if (!facet || facet === "all") return true;
    const mode = j.captureMode || "original";
    if (facet === "original" || facet === "screen" || facet === "resized")
      return mode === facet;
    if (facet === "unassigned")
      return unassignedStatuses.has(j.status) && !j.targetId;
    if (facet === "err:network")
      return j.status === "failed" && classifyErrorCategory(j.error) === "network";
    if (facet === "err:locked")
      return j.status === "failed" && classifyErrorCategory(j.error) === "locked";
    if (facet === "err:other") {
      if (j.status !== "failed") return false;
      const cat = classifyErrorCategory(j.error);
      return cat !== "network" && cat !== "locked" && cat !== "none";
    }
    return true;
  }

  function filterByGroupAndQuery(jobs, group = "all", query = "") {
    const text = String(query).trim().toLocaleLowerCase();
    return (Array.isArray(jobs) ? jobs : []).filter(
      (j) =>
        (group === "all" ||
          (group === "active" && active.has(j.status)) ||
          (group === "failed" && j.status === "failed") ||
          (group === "history" && terminal.has(j.status))) &&
        (!text ||
          [j.title, j.sequence, j.targetLabel, j.error]
            .join(" ")
            .toLocaleLowerCase()
            .includes(text)),
    );
  }

  function filter(jobs, group = "all", query = "", facet = "all") {
    const base = filterByGroupAndQuery(jobs, group, query);
    if (!facet || facet === "all") return base;
    return base.filter((j) => matchesFacet(j, facet));
  }

  function facets(jobs, group = "all", query = "") {
    const base = filterByGroupAndQuery(jobs, group, query);
    const defs = [
      { id: "original", label: "Оригиналы" },
      { id: "screen", label: "Снимки" },
      { id: "resized", label: "Уменьшено" },
      { id: "unassigned", label: "Без получателя" },
      { id: "err:network", label: "Сбой сети" },
      { id: "err:locked", label: "Блокировка" },
      { id: "err:other", label: "Прочие ошибки" },
    ];
    const items = [];
    for (const def of defs) {
      let count = 0;
      for (const j of base) if (matchesFacet(j, def.id)) count++;
      if (count > 0) items.push({ id: def.id, label: def.label, count });
    }
    return items;
  }

  function analytics(jobs, status = {}) {
    const list = Array.isArray(jobs) ? jobs : [];
    const modes = { original: 0, screen: 0, resized: 0 };
    const errorCategories = {
      network: 0,
      locked: 0,
      size: 0,
      destination: 0,
      helper: 0,
      pairing: 0,
      general: 0,
    };
    let activeCount = 0,
      failed = 0,
      done = 0,
      cancelled = 0,
      unassigned = 0;
    for (const j of list) {
      const mode =
        j.captureMode === "screen" || j.captureMode === "resized"
          ? j.captureMode
          : "original";
      modes[mode]++;
      if (active.has(j.status)) activeCount++;
      if (j.status === "failed") {
        failed++;
        const cat = classifyErrorCategory(j.error);
        if (cat !== "none")
          errorCategories[cat] = (errorCategories[cat] || 0) + 1;
      } else if (j.status === "done") done++;
      else if (j.status === "cancelled") cancelled++;
      if (unassignedStatuses.has(j.status) && !j.targetId) unassigned++;
    }
    const pending =
      typeof status.pending === "number" ? status.pending : activeCount;
    const queueBytes =
      typeof status.queueBytes === "number" ? status.queueBytes : 0;
    const pctJobs = Math.round((pending / 200) * 100);
    const pctBytes = Math.round((queueBytes / (256 * 1024 * 1024)) * 100);
    const capacityPct = Math.min(100, Math.max(pctJobs, pctBytes));
    const settled = done + failed;
    return {
      total: list.length,
      active: activeCount,
      failed,
      done,
      cancelled,
      unassigned,
      modes,
      errorCategories,
      successRate: settled > 0 ? Math.round((done / settled) * 100) : null,
      pending,
      queueBytes,
      capacityPct,
      nearLimit: pending >= 150 || queueBytes >= 192 * 1024 * 1024,
    };
  }
  function middleTruncate(value, max = 46) {
    const s = String(value || "").trim();
    if (!s || s.length <= max || max < 10) return s;
    const extMatch = s.match(/(\.[a-z0-9]{2,5})$/i);
    const tailKeep = extMatch
      ? Math.max(12, Math.min(20, extMatch[1].length + 10))
      : Math.floor((max - 1) * 0.38);
    const headKeep = Math.max(8, max - tailKeep - 1);
    return s.slice(0, headKeep).trimEnd() + "…" + s.slice(s.length - tailKeep).trimStart();
  }
  function preview(data) {
    return typeof data === "string" &&
      data.length <= 16500 &&
      /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)
      ? data
      : "";
  }
  function retryIDs(jobs) {
    return jobs
      .filter((j) => j.status === "failed" && j.size > 0)
      .map((j) => j.id);
  }
  function cancelIDs(jobs) {
    return jobs
      .filter((j) =>
        ["queued", "capturing", "ready", "failed"].includes(j.status),
      )
      .map((j) => j.id);
  }
  function source(link) {
    try {
      const u = new URL(link);
      if (!["http:", "https:"].includes(u.protocol)) return "";
      u.username = u.password = u.search = u.hash = "";
      return u.href;
    } catch {
      return "";
    }
  }
  return {
    classifyErrorCategory,
    filter,
    facets,
    analytics,
    middleTruncate,
    preview,
    retryIDs,
    cancelIDs,
    source,
  };
})();
if (typeof module === "object" && module.exports) module.exports = STFQueue;
