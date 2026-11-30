const test = require("node:test"),
  assert = require("node:assert/strict"),
  Q = require("../extension/queue-core.js");
const jobs = [
  {
    id: "one",
    sequence: 1,
    title: "Портрет",
    status: "ready",
    size: 10,
    targetLabel: "File A",
  },
  { id: "two", sequence: 2, title: "Landscape", status: "failed", size: 10 },
  { id: "three", sequence: 3, title: "No source", status: "failed", size: 0 },
  { id: "four", sequence: 4, title: "Done", status: "done" },
  { id: "five", sequence: 5, title: "Busy", status: "inflight" },
];
test("queue filters find Cyrillic titles, frozen destinations and active work", () => {
  assert.deepEqual(
    Q.filter(jobs, "active").map((j) => j.id),
    ["one", "five"],
  );
  assert.equal(Q.filter(jobs, "all", "порт")[0].id, "one");
  assert.equal(Q.filter(jobs, "all", "file a")[0].id, "one");
  assert.equal(Q.filter(jobs, "history")[0].id, "four");
  assert.deepEqual(Q.retryIDs(jobs), ["two"]);
  assert.deepEqual(Q.cancelIDs(jobs), ["one", "two", "three"]);
});
test("preview URLs are bounded and source actions reject executable schemes", () => {
  assert.equal(Q.preview("https://example.com/image.png"), "");
  assert.equal(Q.preview("data:image/svg+xml;base64,PHN2Zz4="), "");
  assert.equal(Q.preview("data:image/jpeg;base64," + "A".repeat(17000)), "");
  assert.equal(
    Q.preview("data:image/png;base64,AQ=="),
    "data:image/png;base64,AQ==",
  );
  assert.equal(Q.source("javascript:alert(1)"), "");
  assert.equal(
    Q.source("https://user:secret@example.com/path?token=a#secret"),
    "https://example.com/path",
  );
});
test("middleTruncate preserves prefix and filename extension on collisions", () => {
  const a = Q.middleTruncate("001 · character_concept_lighting_pass_v04_final.png", 38);
  const b = Q.middleTruncate("001 · character_concept_lighting_pass_v05_final.png", 38);
  assert.ok(a.includes("…"));
  assert.ok(a.endsWith("_v04_final.png"));
  assert.notEqual(a, b);
  assert.equal(Q.middleTruncate("Short title", 38), "Short title");
});
test("queue facets, error classification, and live analytics work accurately", () => {
  const rich = [
    { id: "a", sequence: 1, title: "Hero", status: "ready", captureMode: "original", size: 100, targetId: "c1" },
    { id: "b", sequence: 2, title: "Crop", status: "ready", captureMode: "screen", size: 100, targetId: "" },
    { id: "c", sequence: 3, title: "Huge", status: "done", captureMode: "resized", size: 100, targetId: "c1" },
    { id: "d", sequence: 4, title: "Blocked", status: "failed", captureMode: "original", error: "Коллекция заблокирована", size: 100, targetId: "c1" },
    { id: "e", sequence: 5, title: "Net", status: "failed", captureMode: "original", error: "Источник недоступен: HTTP 403", size: 100, targetId: "c1" },
  ];
  assert.deepEqual(Q.filter(rich, "all", "", "screen").map((j) => j.id), ["b"]);
  assert.deepEqual(Q.filter(rich, "all", "", "unassigned").map((j) => j.id), ["b"]);
  assert.deepEqual(Q.filter(rich, "all", "", "err:locked").map((j) => j.id), ["d"]);
  assert.deepEqual(Q.filter(rich, "all", "", "err:network").map((j) => j.id), ["e"]);
  assert.deepEqual(Q.filter(rich, "all", "403").map((j) => j.id), ["e"]);

  const facetList = Q.facets(rich, "all", "");
  assert.equal(facetList.find((f) => f.id === "original").count, 3);
  assert.equal(facetList.find((f) => f.id === "screen").count, 1);
  assert.equal(facetList.find((f) => f.id === "resized").count, 1);
  assert.equal(facetList.find((f) => f.id === "unassigned").count, 1);
  assert.equal(facetList.find((f) => f.id === "err:network").count, 1);
  assert.equal(facetList.find((f) => f.id === "err:locked").count, 1);

  const stats = Q.analytics(rich, { pending: 155, queueBytes: 50 * 1024 * 1024 });
  assert.equal(stats.total, 5);
  assert.equal(stats.done, 1);
  assert.equal(stats.failed, 2);
  assert.equal(stats.successRate, 33);
  assert.equal(stats.unassigned, 1);
  assert.equal(stats.nearLimit, true);
  assert.equal(stats.capacityPct, 78);
});
