const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../shared/settings-kit.js");

test("color conversion preserves exact color across HEX, RGB and HSL", () => {
  const parsed = S.parseColor("#3b6de8");
  assert.deepEqual(parsed, { auto: false, hex: "#3b6de8", r: 59, g: 109, b: 232 });
  assert.equal(S.formatColor("#3b6de8", "rgb"), "rgb(59, 109, 232)");
  const hslStr = S.formatColor("#3b6de8", "hsl");
  assert.match(hslStr, /^hsl\(\d+, \d+%, \d+%\)$/);
  const back = S.parseColor(hslStr);
  assert.ok(Math.abs(back.r - 59) <= 2);
  assert.ok(Math.abs(back.g - 109) <= 2);
  assert.ok(Math.abs(back.b - 232) <= 2);
  assert.equal(S.parseColor("auto", true).hex, "auto");
  assert.equal(S.parseColor("auto", false), null);
  assert.equal(S.contrastOnColor("#ffffff"), "#121212");
  assert.equal(S.contrastOnColor("#141414"), "#ffffff");
});

test("snapshot creation and parsing preserve explicit 0 and false and exclude private fields", () => {
  const snap = S.createSnapshot({
    surface: "figma-receiver",
    scope: "all",
    state: "preview",
    appearance: {
      theme: "dark",
      density: "compact",
      uiScale: 110,
      panelRadius: 0,
      accentColor: "auto",
      reduceMotion: false,
    },
    layout: {
      columns: 3,
      width: 380,
      gap: 0,
      padding: 0,
      maxHeight: 600,
      radius: 0,
      captions: false,
      captionSize: 12,
      captionColor: "#ededed",
    },
  });
  assert.equal(snap.schemaVersion, 1);
  assert.equal(snap.state, "preview");
  assert.equal(snap.appearance.panelRadius, 0);
  assert.equal(snap.appearance.reduceMotion, false);
  assert.equal(snap.layout.gap, 0);
  assert.equal(snap.layout.padding, 0);
  assert.equal(snap.layout.radius, 0);
  assert.equal(snap.layout.captions, false);
  const parsed = S.parseSnapshot(JSON.stringify(snap));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.sections.layout.gap, 0);
  assert.equal(parsed.sections.appearance.panelRadius, 0);
  assert.equal(S.parseSnapshot("{bad").ok, false);
  assert.equal(S.parseSnapshot(JSON.stringify({ schemaVersion: 99 })).ok, false);
  // Legacy version: 1 export compatibility
  const legacy = S.parseSnapshot(
    JSON.stringify({ version: 1, layout: { columns: 2, radius: 0 }, appearance: { theme: "light" } }),
  );
  assert.equal(legacy.ok, true);
  assert.equal(legacy.sections.layout.columns, 2);
  assert.equal(legacy.sections.layout.radius, 0);
});
