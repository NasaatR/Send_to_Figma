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
  assert.equal(S.contrastOnColor("#ffffff"), "#0f0f0f");
  assert.equal(S.contrastOnColor("#b4690e"), "#0f0f0f");
  assert.equal(S.contrastOnColor("#3b6de8"), "#ffffff");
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

test("extreme numeric bounds, 0/false fidelity, color variants, and partial snapshot diff work cleanly", () => {
  const aMin = S.normalizeAppearance({ uiScale: 70, panelRadius: 0, reduceMotion: false, accentColor: "#abc" });
  assert.equal(aMin.uiScale, 70);
  assert.equal(aMin.panelRadius, 0);
  assert.equal(aMin.reduceMotion, false);
  assert.equal(aMin.accentColor, "#aabbcc");

  const aMax = S.normalizeAppearance({ uiScale: 160, panelRadius: 32, reduceMotion: true, accentColor: "hsl(222deg, 79%, 57%)" });
  assert.equal(aMax.uiScale, 160);
  assert.equal(aMax.panelRadius, 32);
  assert.equal(aMax.reduceMotion, true);
  assert.match(aMax.accentColor, /^#[0-9a-f]{6}$/);

  const aBad = S.normalizeAppearance({ uiScale: 69, panelRadius: 33, theme: "neon", reduceMotion: "false" });
  assert.equal(aBad.uiScale, 100);
  assert.equal(aBad.panelRadius, 8);
  assert.equal(aBad.theme, "system");
  assert.equal(aBad.reduceMotion, false);

  // Partial snapshot merge vs replace & warnings
  const partial = S.parseSnapshot(
    JSON.stringify({
      schemaVersion: 1,
      appearance: { theme: "dark", panelRadius: 0, uiScale: "invalid" },
      preferences: { pageFeedback: false },
    }),
  );
  assert.equal(partial.ok, true);
  assert.deepEqual(partial.warnings, ["appearance.uiScale"]);
  assert.deepEqual(partial.patches.appearance, { theme: "dark", panelRadius: 0 });
  assert.deepEqual(partial.patches.preferences, { pageFeedback: false });

  const current = {
    appearance: S.normalizeAppearance({ theme: "light", uiScale: 135, panelRadius: 8, accentColor: "#3b6de8" }),
    preferences: S.normalizePopupPrefs({ popupWidth: 500, pageFeedback: true }),
  };
  const mergedApp = S.resolveSectionValues("appearance", current.appearance, partial, "merge");
  assert.equal(mergedApp.theme, "dark");
  assert.equal(mergedApp.panelRadius, 0);
  assert.equal(mergedApp.uiScale, 135);
  assert.equal(mergedApp.accentColor, "#3b6de8");

  const replacedApp = S.resolveSectionValues("appearance", current.appearance, partial, "replace");
  assert.equal(replacedApp.uiScale, 100);
  assert.equal(replacedApp.accentColor, "auto");

  const diffMerge = S.diffSnapshot({ current, parsed: partial, mode: "merge" });
  assert.deepEqual(
    diffMerge.map((d) => d.key),
    ["theme", "panelRadius", "pageFeedback"],
  );
  assert.equal(diffMerge.find((d) => d.key === "pageFeedback").to, "выкл");
});

test("segmented radiogroup keeps keyboard tabIndex on custom empty state and slider allows off-step exact integers", () => {
  const { JSDOM } = require("jsdom");
  const dom = new JSDOM(`
    <div id="seg" role="radiogroup">
      <button type="button" role="radio" data-value="a">A</button>
      <button type="button" role="radio" data-value="b" disabled>B</button>
      <button type="button" role="radio" data-value="c">C</button>
    </div>
    <input id="r" type="range"><input id="n" type="number"><span id="b"></span><span id="e"></span><button id="rst"></button>
  `);
  const d = dom.window.document;
  try {
    const seg = S.bindSegmented(d.getElementById("seg"), { value: "a" });
    seg.setValue("");
    const radios = [...d.querySelectorAll('[role="radio"]')];
    assert.equal(radios[0].tabIndex, 0, "first enabled radio remains tab-reachable when preset is custom");
    assert.equal(radios[1].tabIndex, -1);
    assert.equal(radios[2].tabIndex, -1);
    radios[0].dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    assert.equal(seg.getValue(), "c", "ArrowRight skips disabled option B");

    let previews = 0;
    const slider = S.bindSliderPair({
      rangeEl: d.getElementById("r"),
      numberEl: d.getElementById("n"),
      resetEl: d.getElementById("rst"),
      badgeEl: d.getElementById("b"),
      errorEl: d.getElementById("e"),
      railMin: 120,
      railMax: 1200,
      step: 20,
      domainMin: 60,
      domainMax: 4096,
      deferClickGeometry: true,
      getDefault: () => 480,
      onPreview: () => previews++,
    });
    assert.equal(d.getElementById("n").step, "1");
    d.getElementById("n").value = "455";
    d.getElementById("n").dispatchEvent(new dom.window.Event("input"));
    assert.equal(slider.getValue(), 455);
    assert.equal(d.getElementById("r").step, "1");
    assert.equal(d.getElementById("r").value, "455");

    // Keyboard arrow on deferClickGeometry slider updates immediately without waiting 260ms
    const prevBefore = previews;
    d.getElementById("r").value = "456";
    d.getElementById("r").dispatchEvent(new dom.window.Event("input"));
    assert.ok(previews > prevBefore);

    // Numeric Escape reverts invalid entry without leaving aria-invalid="true"
    const numEl = d.getElementById("n");
    assert.equal(numEl.inputMode, "decimal");
    numEl.value = "99999";
    numEl.dispatchEvent(new dom.window.Event("input"));
    assert.equal(numEl.getAttribute("aria-invalid"), "true");
    assert.equal(numEl.getAttribute("aria-describedby"), "e");
    numEl.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert.equal(numEl.value, "456");
    assert.equal(numEl.getAttribute("aria-invalid"), "false");
    assert.equal(numEl.getAttribute("aria-describedby"), null);

    // Focused numeric input prevents accidental mouse-wheel stepping; destroy() removes listener
    numEl.focus();
    const wheelEv = new dom.window.WheelEvent("wheel", { deltaY: -100, cancelable: true, bubbles: true });
    numEl.dispatchEvent(wheelEv);
    assert.equal(wheelEv.defaultPrevented, true);
    slider.destroy();
    const afterDestroyWheel = new dom.window.WheelEvent("wheel", { deltaY: -100, cancelable: true, bubbles: true });
    numEl.dispatchEvent(afterDestroyWheel);
    assert.equal(afterDestroyWheel.defaultPrevented, false);

    // -0 normalizes strictly to +0
    const r0 = dom.window.document.createElement("input");
    r0.type = "range";
    const n0 = dom.window.document.createElement("input");
    n0.type = "number";
    d.body.append(r0, n0);
    const zeroSlider = S.bindSliderPair({
      rangeEl: r0,
      numberEl: n0,
      railMin: 0,
      railMax: 32,
      step: 1,
      domainMin: 0,
      domainMax: 32,
      getDefault: () => 8,
    });
    n0.value = "-0";
    n0.dispatchEvent(new dom.window.Event("input"));
    assert.equal(Object.is(zeroSlider.getValue(), 0), true);
  } finally {
    dom.window.close();
  }
});

test("color control Escape reverts uncommitted valid preview and popover focuses active format radio", () => {
  const { JSDOM } = require("jsdom");
  const dom = new JSDOM(`
    <button id="sw" type="button"><span class="swatch-fill"></span></button>
    <input id="inp" type="text">
    <button id="rst" type="button"></button>
  `);
  const d = dom.window.document;
  try {
    const reverted = [];
    const col = S.bindColorControl({
      swatchEl: d.getElementById("sw"),
      inputEl: d.getElementById("inp"),
      resetEl: d.getElementById("rst"),
      allowAuto: true,
      getDefault: () => "#3b6de8",
      onPreview: (v, meta) => { if (meta?.revert) reverted.push(v); },
    });
    const inp = d.getElementById("inp");
    inp.value = "#ff0000";
    inp.dispatchEvent(new dom.window.Event("input"));
    assert.equal(col.getValue(), "#ff0000");
    // Pressing Escape before commit must revert to committed #3b6de8
    inp.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert.equal(col.getValue(), "#3b6de8");
    assert.equal(inp.value, "#3b6de8");
    assert.equal(reverted.at(-1), "#3b6de8");

    // Switch to RGB format via text commit, open popover -> active RGB radio gets focus
    inp.value = "rgb(21, 127, 80)";
    inp.dispatchEvent(new dom.window.Event("input"));
    inp.dispatchEvent(new dom.window.Event("change"));
    assert.equal(col.getFormat(), "rgb");
    d.getElementById("sw").click();
    assert.equal(d.activeElement.dataset.value, "rgb");
    // Short viewport clamping never places popover above top edge (top >= 8px)
    dom.window.innerHeight = 180;
    dom.window.dispatchEvent(new dom.window.Event("resize"));
    const pop = d.querySelector(".color-popover");
    assert.ok(parseInt(pop.style.top, 10) >= 8, "popover top must stay >= 8px on short viewports");
    col.close();
  } finally {
    dom.window.close();
  }
});
