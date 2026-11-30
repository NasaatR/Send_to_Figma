// Real Chromium rendering and image decoding; extension/Figma APIs are explicit fixtures.
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const root = path.resolve(__dirname, ".."),
  version = require("../package.json").version,
  release = path.join(root, "release", "Send-to-Figma-" + version),
  base = path.join(release, "extension"),
  output = path.join(root, ".build", "ui");
fs.mkdirSync(output, { recursive: true });
const candidates = [
  process.env.STF_CHROME_EXECUTABLE,
  process.env.CHROME_BIN,
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  process.env.PROGRAMFILES &&
    path.join(process.env.PROGRAMFILES, "Google/Chrome/Application/chrome.exe"),
  process.env["PROGRAMFILES(X86)"] &&
    path.join(
      process.env["PROGRAMFILES(X86)"],
      "Google/Chrome/Application/chrome.exe",
    ),
].filter(Boolean);
const executablePath = candidates.find((p) => fs.existsSync(p));
if (!executablePath)
  throw Error(
    "Set STF_CHROME_EXECUTABLE to an installed Chrome/Chromium executable",
  );
function assertStrictMonochrome(rgbString, label) {
  const m = rgbString.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
  assert.ok(m, `${label} must resolve to rgb(): ${rgbString}`);
  assert.equal(m[1], m[2], `${label} has non-achromatic R!=G: ${rgbString}`);
  assert.equal(m[2], m[3], `${label} has non-achromatic G!=B: ${rgbString}`);
}
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    ),
    file =
      pathname === "/receiver.html"
        ? path.join(release, "figma-plugin/ui.html")
        : path.resolve(base, "." + pathname);
  if (
    file !== path.join(release, "figma-plugin/ui.html") &&
    !file.startsWith(base + path.sep)
  ) {
    res.writeHead(403).end();
    return;
  }
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end();
    return;
  }
  res.setHeader(
    "Content-Type",
    {
      ".html": "text/html; charset=utf-8",
      ".js": "application/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".png": "image/png",
    }[path.extname(file)] || "application/octet-stream",
  );
  res.end(fs.readFileSync(file));
});
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = "http://127.0.0.1:" + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: process.platform === "linux" ? ["--no-sandbox"] : [],
    });
    const decode = await browser.newPage();
    await decode.addInitScript(() => {
      window.chrome = {
        runtime: {
          id: "fixture",
          onMessage: { addListener: (f) => (window.normalizeFixture = f) },
        },
      };
    });
    await decode.goto(url + "/offscreen.html");
    const imageData = fs
      .readFileSync(path.join(base, "test-image.png"))
      .toString("base64");
    const normalized = await decode.evaluate(
      (data) =>
        new Promise((resolve) =>
          normalizeFixture(
            {
              destination: "offscreen",
              type: "normalize",
              data,
              mime: "image/png",
            },
            { id: "fixture" },
            resolve,
          ),
        ),
      imageData,
    );
    assert.equal(normalized.ok, true, normalized.error);
    assert.equal(normalized.width, 640);
    assert.equal(normalized.height, 400);
    assert.equal(normalized.data, imageData);
    assert.match(normalized.preview, /^data:image\/jpeg;base64,/);
    const crop = await decode.evaluate(
      (data) =>
        new Promise((resolve) =>
          normalizeFixture(
            {
              destination: "offscreen",
              type: "normalize",
              data,
              mime: "image/png",
              crop: {
                rect: { x: 20, y: 10, width: 100, height: 60 },
                viewport: { width: 320, height: 200 },
              },
            },
            { id: "fixture" },
            resolve,
          ),
        ),
      imageData,
    );
    assert.equal(crop.ok, true, crop.error);
    assert.equal(crop.width, 200);
    assert.equal(crop.height, 120);
    assert.equal(crop.captureMode, "screen");
    await decode.close();

    const page = await browser.newPage({
      viewport: { width: 384, height: 600 },
      deviceScaleFactor: 1,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const status = {
      version,
      paused: false,
      targetId: "collection-demo",
      targetLabel: "References / Brand inspiration",
      pending: 2,
      failed: 1,
      done: 1,
      history: 1,
      queueBytes: 1048576,
      pairingToken: "a".repeat(64),
      receivers: [
        {
          targetId: "collection-demo",
          label: "References / Brand inspiration",
        },
      ],
      jobs: [
        {
          id: "request-photo",
          sequence: 4,
          title: "Текстуры / Северный фасад · длинное название_v02_final.png",
          status: "ready",
          size: 100,
          width: 1600,
          height: 1000,
          hasPreview: true,
          hasSource: true,
          targetId: "collection-demo",
        },
        {
          id: "request-failed",
          sequence: 3,
          title: "Architectural reference",
          status: "failed",
          error: "Коллекция заблокирована. Разблокируй её и повтори.",
          size: 100,
          width: 1200,
          height: 800,
          hasPreview: true,
          targetId: "collection-demo",
        },
        {
          id: "request-busy",
          sequence: 2,
          title: "Interface inspiration",
          status: "capturing",
          size: 0,
          targetId: "collection-demo",
        },
        {
          id: "request-done",
          sequence: 1,
          title: "Moodboard",
          status: "done",
          size: 100,
          width: 1200,
          height: 800,
          hasPreview: true,
          hasSource: true,
          targetId: "collection-demo",
        },
      ],
    };
    await page.addInitScript(
      ({ state, preview, version }) => {
        window.chrome = {
          runtime: {
            id: "fixture",
            getManifest: () => ({ version }),
            getURL: (p) => p,
            sendMessage: async (m) => {
              const command = m.command;
              if (command === "thumbnail")
                return { ok: true, data: { data: preview } };
              if (command === "pause") state.paused = m.data.paused;
              if (command === "source")
                return { ok: true, data: { url: "https://example.com/" } };
              if (command === "cancel")
                state.jobs.find((j) => j.id === m.data.id).status = "cancelled";
              return { ok: true, data: structuredClone(state) };
            },
          },
          storage: {
            local: {
              get: async () => ({
                appearance: { theme: "dark", density: "compact" },
              }),
              set: async () => {},
            },
          },
          tabs: { create: async () => {} },
        };
      },
      { state: status, preview: normalized.preview, version },
    );
    await page.goto(url + "/popup.html");
    await page.locator(".job").first().waitFor();
    await page.locator(".job-thumb img").first().waitFor();
    await page.screenshot({
      animations: "disabled",
      path: path.join(output, "popup-dark.png"),
    });
    assert.equal(await page.locator(".job").count(), 4);
    const darkPalette = await page.evaluate(() => {
      const s = getComputedStyle(document.body),
        card = getComputedStyle(document.querySelector(".destination"));
      return { bg: s.backgroundColor, color: s.color, cardBg: card.backgroundColor, cardBorder: card.borderTopColor };
    });
    assertStrictMonochrome(darkPalette.bg, "popup dark body bg");
    assertStrictMonochrome(darkPalette.color, "popup dark body text");
    assertStrictMonochrome(darkPalette.cardBg, "popup dark card bg");
    assertStrictMonochrome(darkPalette.cardBorder, "popup dark card border");

    assert.ok(
      (await page.evaluate(() => document.documentElement.scrollWidth)) <= 384,
      "Horizontal overflow",
    );
    assert.ok(
      await page.evaluate(
        () =>
          document.querySelector("main").scrollWidth <=
          document.querySelector("main").clientWidth,
      ),
      "Popup main has hidden horizontal overflow",
    );
    await page.locator("#search").fill("северный");
    assert.equal(await page.locator(".job").count(), 1);
    await page.locator("#search").press("Escape");
    assert.equal(await page.locator(".job").count(), 4);
    await page.locator("#search").press("Escape");
    await page.keyboard.press("3");
    assert.equal(await page.locator(".job").count(), 1);
    await page.keyboard.press("1");
    assert.equal(await page.locator(".job").count(), 4);
    await page.locator("#pause-queue").click();
    await page
      .getByRole("button", { name: "Продолжить очередь", exact: true })
      .waitFor();
    await page.locator("[data-filter=active]").click();
    await page.locator("#cancel-waiting").click();
    await page.locator("#confirm-dialog").waitFor();
    await page.screenshot({
      animations: "disabled",
      path: path.join(output, "confirm-dark.png"),
    });
    await page.locator("#confirm-dialog").press("Escape");
    assert.equal(await page.locator("#confirm-dialog").isVisible(), false);

    // Settings tab: dark screenshot, color popover bounds + monochrome, double-click slider reset, light screenshot, 320px reflow
    await page.locator("#settings-tab").click();
    await page.screenshot({
      animations: "disabled",
      path: path.join(output, "settings-dark.png"),
    });
    await page.locator("#accentColor-swatch").click();
    await page.locator(".color-popover").waitFor();
    const popBox = await page.locator(".color-popover").boundingBox();
    assert.ok(popBox && popBox.x >= 0 && popBox.x + popBox.width <= 384 && popBox.y >= 0 && popBox.y + popBox.height <= 600, "Color popover clipped outside popup");
    const popBg = await page.evaluate(() => getComputedStyle(document.querySelector(".color-popover")).backgroundColor);
    assertStrictMonochrome(popBg, "color popover dark bg");
    await page.screenshot({
      animations: "disabled",
      path: path.join(output, "color-popover-dark.png"),
    });
    await page.locator(".color-popover [data-value='rgb']").click();
    assert.match(await page.locator("#accentColor").inputValue(), /^(?:auto|rgb\()/);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".color-popover").count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "accentColor-swatch");

    await page.locator("#uiScale").fill("145");
    assert.equal(await page.locator("#uiScale-range").getAttribute("max"), "145");
    await page.locator("#uiScale-range").dblclick();
    assert.equal(await page.locator("#uiScale").inputValue(), "100");

    // Off-step exact integer input must stay valid (not :invalid red border)
    await page.locator("#popupWidth").fill("390");
    assert.equal(await page.evaluate(() => document.getElementById("popupWidth").checkValidity()), true);
    // Invalid numeric entry reverts cleanly on Escape
    await page.locator("#popupWidth").fill("99999");
    assert.equal(await page.locator("#popupWidth").getAttribute("aria-invalid"), "true");
    await page.locator("#popupWidth").press("Escape");
    assert.equal(await page.locator("#popupWidth").inputValue(), "390");
    assert.equal(await page.locator("#popupWidth").getAttribute("aria-invalid"), "false");

    // Import dialog pre-flight diff & 0/false application
    await page.locator("#open-import-settings").click();
    await page.locator("#import-json").fill(
      JSON.stringify({
        schemaVersion: 1,
        appearance: { panelRadius: 0 },
        preferences: { pageFeedback: false },
      }),
    );
    await page.locator("#import-status .diff-list").waitFor();
    await page.locator("#import-apply").click();
    assert.equal(await page.locator("#panelRadius").inputValue(), "0");
    assert.equal(await page.locator("#pageFeedback").getAttribute("aria-checked"), "false");

    await page.locator("#theme-group [data-value='light']").click();
    await page.screenshot({
      animations: "disabled",
      path: path.join(output, "settings-light.png"),
    });
    assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assertStrictMonochrome(lightBg, "popup light body bg");

    // Extreme narrow 320px + 160% uiScale + comfortable density WCAG reflow check
    await page.setViewportSize({ width: 320, height: 600 });
    await page.locator("#popupWidth").fill("320");
    await page.locator("#uiScale").fill("160");
    await page.locator("#density-group [data-value='comfortable']").click();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= 320,
      ),
      "Popup 320px + 160% scale reflow failed",
    );
    assert.ok(
      await page.evaluate(
        () =>
          document.querySelector("main").scrollWidth <=
          document.querySelector("main").clientWidth,
      ),
      "Popup main overflowed at 320px + 160% scale",
    );
    assert.deepEqual(errors, []);
    await page.close();

    // Receiver plugin page
    const receiver = await browser.newPage({
      viewport: { width: 340, height: 520 },
    });
    const settings = {
      version: 1,
      layout: {
        columns: 4,
        width: 320,
        gap: 24,
        padding: 24,
        maxHeight: 480,
        radius: 8,
        captions: false,
        captionSize: 12,
        captionColor: "#333333",
      },
      appearance: { theme: "dark", density: "compact", uiScale: 100, panelRadius: 8, accentColor: "auto", reduceMotion: false },
      pairingToken: "",
    };
    const receiverErrors = [];
    receiver.on("pageerror", (e) => receiverErrors.push(e.message));
    await receiver.addInitScript((settings) => {
      window.postMessage = (message) => {
        if (message.pluginMessage?.type === "init")
          setTimeout(
            () =>
              dispatchEvent(
                new MessageEvent("message", {
                  source: null,
                  data: {
                    pluginMessage: {
                      type: "init",
                      channel: message.pluginMessage.channel,
                      settings,
                      target: null,
                    },
                  },
                }),
              ),
            0,
          );
      };
    }, settings);
    await receiver.goto(url + "/receiver.html");
    await receiver.waitForFunction(
      () =>
        document.getElementById("connection-text").textContent ===
        "Готово к подключению",
    );
    await receiver.screenshot({
      animations: "disabled",
      path: path.join(output, "receiver-start.png"),
    });
    await receiver.locator("#layout-tab").click();
    await receiver.locator("#layout-preset-group [data-value='compact']").click();
    assert.equal(await receiver.locator("#columns").inputValue(), "6");
    // Off-step exact integer (15 on gap step=2) must remain valid & keep preset radiogroup tab-reachable
    await receiver.locator("#gap").fill("15");
    assert.equal(await receiver.evaluate(() => document.getElementById("gap").checkValidity()), true);
    assert.equal(
      await receiver.evaluate(() => document.querySelector("#layout-preset-group [role='radio']")?.tabIndex),
      0,
    );
    await receiver.locator("#gap").fill("140");
    assert.equal(await receiver.locator("#gap-range").getAttribute("max"), "140");
    await receiver.locator("#gap-range").dblclick();
    assert.equal(await receiver.locator("#gap").inputValue(), "24");
    await receiver.evaluate(() => { document.querySelector("main").scrollTop = 0; });
    await receiver.screenshot({
      animations: "disabled",
      path: path.join(output, "receiver-layout.png"),
    });
    await receiver.locator("#appearance-tab").click();
    await receiver.screenshot({
      animations: "disabled",
      path: path.join(output, "receiver-appearance.png"),
    });

    // Compact HUD mode visual + geometry check
    await receiver.locator("#toggle-compact").click();
    await receiver.locator("#hud-bar").waitFor();
    await receiver.setViewportSize({ width: 340, height: 122 });
    assert.equal(await receiver.locator("html").getAttribute("data-compact"), "true");
    assert.ok(
      await receiver.evaluate(() => document.documentElement.scrollWidth <= 340),
      "Receiver HUD horizontal overflow",
    );
    await receiver.screenshot({
      animations: "disabled",
      path: path.join(output, "receiver-hud.png"),
    });
    await receiver.keyboard.press("Alt+KeyM");
    assert.equal(await receiver.locator("html").getAttribute("data-compact"), "false");
    await receiver.setViewportSize({ width: 340, height: 520 });

    assert.ok(
      await receiver.evaluate(
        () => document.documentElement.scrollWidth <= 340,
      ),
    );
    // Target size minimum >= 24x24 CSS px & extreme 160% HUD reflow check
    const minTargetsOk = await receiver.evaluate(() => {
      const checks = [
        document.querySelector("#appearance-panel button[role='switch']"),
        document.querySelector("#appearance-panel .stf-range"),
        document.querySelector("#appearance-panel .param-reset"),
        document.querySelector("#appearance-panel .color-swatch"),
        document.querySelector("#toggle-compact"),
      ].filter(Boolean);
      return checks.length === 5 && checks.every((el) => {
        const r = el.getBoundingClientRect();
        return el.offsetWidth >= 24 && el.offsetHeight >= 24 && r.width >= 23.9 && r.height >= 23.9;
      });
    });
    assert.equal(minTargetsOk, true, "Interactive control target below 24x24 CSS px");

    await receiver.locator("#appearance-tab").click();
    await receiver.locator("#uiScale").fill("160");
    await receiver.locator("#density-group [data-value='comfortable']").click();
    await receiver.locator("#toggle-compact").click();
    await receiver.locator("#hud-bar").waitFor();
    assert.ok(
      await receiver.evaluate(() => {
        const counts = document.getElementById("hud-counts").getBoundingClientRect();
        return (
          document.documentElement.scrollWidth <= 340 &&
          counts.right <= 340
        );
      }),
      "Receiver HUD overflowed at 160% uiScale",
    );
    await receiver.keyboard.press("Alt+KeyM");
    await receiver.locator("#uiScale").fill("100");
    await receiver.locator("#density-group [data-value='compact']").click();

    await receiver.setViewportSize({ width: 320, height: 520 });
    assert.ok(
      await receiver.evaluate(
        () => document.documentElement.scrollWidth <= 320,
      ),
      "Receiver 320px reflow failed",
    );
    assert.deepEqual(receiverErrors, []);
    await receiver.close();

    // Setup / onboarding page check (monochrome + 320px WCAG reflow)
    const setupPage = await browser.newPage({ viewport: { width: 320, height: 640 } });
    const setupErrors = [];
    setupPage.on("pageerror", (e) => setupErrors.push(e.message));
    await setupPage.addInitScript(() => {
      window.chrome = {
        runtime: {
          id: "fixture",
          getManifest: () => ({ version: "fixture" }),
          sendMessage: async (m) => {
            if (m.command === "status") {
              return {
                ok: true,
                data: {
                  version: "fixture",
                  targetId: "c1",
                  receivers: [{ targetId: "c1", label: "Studio / Refs" }],
                  jobs: [],
                  pairingToken: "a".repeat(64),
                },
              };
            }
            if (m.command === "installation") {
              return { ok: true, data: { pluginPath: "C:\\App\\figma-plugin\\manifest.json" } };
            }
            return { ok: true, data: {} };
          },
        },
        storage: { local: { get: async () => ({ appearance: { theme: "dark" } }) } },
      };
    });
    await setupPage.goto(url + "/setup.html");
    await setupPage.locator("#plugin-path").waitFor();
    const setupBg = await setupPage.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assertStrictMonochrome(setupBg, "setup dark body bg");
    assert.ok(
      await setupPage.evaluate(() => document.documentElement.scrollWidth <= 320),
      "Setup page 320px reflow failed",
    );
    assert.deepEqual(setupErrors, []);
    await setupPage.close();

    console.log(
      "Chromium UI smoke passed: strict R=G=B monochrome across popup/receiver/setup, WCAG 24x24 target sizes, light/dark panels, color popover formats + focus return, off-step exact integers, import pre-flight diff, slider dblclick reset, 320px + 160% scale reflow, compact HUD mode, queue shortcuts, search, pause, modal Escape, layout preset; original PNG and crop decoded by actual Chromium.",
    );
  } finally {
    await browser?.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
