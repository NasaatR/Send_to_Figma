const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const root = path.join(__dirname, "..");
const wait = () => new Promise((r) => setImmediate(r));
async function popup(status) {
  const dom = new JSDOM(
      fs.readFileSync(path.join(root, "extension/popup.html"), "utf8"),
      { url: "https://fixture.local/popup", runScripts: "outside-only" },
    ),
    w = dom.window;
  const requests = [],
    saved = [];
  Object.defineProperty(w.navigator, "clipboard", {
    value: { writeText: async (text) => saved.push(text) },
  });
  w.chrome = {
    runtime: {
      id: "test-id",
      getManifest: () => ({version:"fixture"}),
      sendMessage: async (m) => {
        requests.push(m);
        return { ok: true, data: status };
      },
    },
    storage: {
      local: {
        get: async () => ({
          appearance: { theme: "light", density: "compact" },
        }),
        set: async (s) => saved.push(s),
      },
    },
  };
  w.eval(fs.readFileSync(path.join(root, "shared/diagnostics.js"), "utf8"));
  w.eval(fs.readFileSync(path.join(root, "shared/icons.js"), "utf8"));
  w.eval(fs.readFileSync(path.join(root, "shared/settings-kit.js"), "utf8"));
  w.eval(fs.readFileSync(path.join(root, "extension/queue-core.js"), "utf8"));
  w.eval(fs.readFileSync(path.join(root, "extension/popup.js"), "utf8"));
  await wait();
  return { dom, w, requests, saved };
}
test("popup shows frozen offline destination, copies pairing and preserves queue on appearance reset", async () => {
  const s = {
    targetId: "collection-a",
    targetLabel: "File A / References",
    pending: 1,
    queueBytes: 100,
    receivers: [{ targetId: "collection-b", label: "File B / References" }],
    pairingToken: "b".repeat(64),
    jobs: [
      {
        id: "request-first",
        sequence: 1,
        title: "Portrait",
        status: "ready",
        targetId: "collection-a",
        targetLabel: "File A / References",
        size: 100,
      },
    ],
  };
  const p = await popup(s);
  try {
    const d = p.w.document;
    assert.match(d.querySelector("#receiver-text").textContent, /закреплённую/);
    assert.match(
      d.querySelector("#destination").selectedOptions[0].textContent,
      /File A/,
    );
    assert.match(d.querySelector("#jobs").textContent, /Portrait/);
    d.querySelector("#settings-tab").click();
    assert.equal(d.querySelector("#queue-panel").hidden, true);
    d.querySelector("#copy-pairing").click();
    await wait();
    assert.equal(p.saved[0], "b".repeat(64));
    d.querySelector("#theme-group [data-value='dark']").click();
    assert.equal(d.documentElement.dataset.theme, "dark");
    d.querySelector("#reset-appearance").click();
    d.querySelector("#save-appearance").click();
    await wait();
    assert.equal(p.saved.at(-1).appearance.theme, "system");
    assert.equal(p.requests.filter((r) => r.command === "cancel").length, 0);
  } finally {
    p.dom.window.close();
  }
});
test("popup retry button sends the displayed operation id and exposes errors", async () => {
  const p = await popup({
    targetId: "",
    pending: 0,
    queueBytes: 100,
    receivers: [],
    jobs: [
      {
        id: "request-failed",
        sequence: 2,
        title: "A",
        status: "failed",
        size: 100,
        error: "Нет прав",
      },
    ],
  });
  try {
    const d = p.w.document;
    assert.match(d.querySelector("#jobs").textContent, /Нет прав/);
    d.querySelector('[title="Повторить вставку"]').click();
    await wait();
    const r = p.requests.find((r) => r.command === "retry");
    assert.equal(r.data.id, "request-failed");
  } finally {
    p.dom.window.close();
  }
});
function plugin() {
  let html = fs.readFileSync(path.join(root, "plugin/ui.html"), "utf8");
  html = html
    .replace("__STF_CHANNEL__", "fixture-channel")
    .replace("/*__DIAGNOSTICS_JS__*/", fs.readFileSync(path.join(root, "shared/diagnostics.js"), "utf8"))
    .replace("/*__ICONS_JS__*/", fs.readFileSync(path.join(root, "shared/icons.js"), "utf8"))
    .replace(
      "/*__CORE_JS__*/",
      fs.readFileSync(path.join(root, "plugin/core.js"), "utf8"),
    )
    .replace(
      "/*__SETTINGS_KIT_JS__*/",
      fs.readFileSync(path.join(root, "shared/settings-kit.js"), "utf8"),
    )
    .replace(
      "/*__UI_JS__*/",
      fs.readFileSync(path.join(root, "plugin/ui.js"), "utf8"),
    );
  const dom = new JSDOM(html, {
      url: "https://fixture.local/",
      runScripts: "dangerously",
    }),
    w = dom.window;
  const sends = [];
  w.postMessage = (m) => sends.push(m.pluginMessage);
  w.dispatchEvent(new w.MessageEvent("message", { source: null, data: { pluginMessage: {
    type:"init", channel:"fixture-channel", target:null,
    settings:{version:1,layout:{columns:4,width:320,gap:24,padding:24,maxHeight:480,radius:8,captions:false},appearance:{theme:"light",density:"compact"},pairingToken:""}
  } } }));
  return {
    dom,
    w,
    sends,
    deliver(m) {
      w.dispatchEvent(
        new w.MessageEvent("message", {
          source: null,
          data: { pluginMessage: { ...m, channel: "fixture-channel" } },
        }),
      );
    },
  };
}
test("plugin pairing starts only after persistence and layout save excludes pairing from export settings", async () => {
  const p = plugin();
  try {
    const d = p.w.document;
    p.deliver({
      type: "init",
      settings: {
        version: 1,
        layout: {
          columns: 4,
          width: 320,
          gap: 24,
          padding: 24,
          maxHeight: 480,
          radius: 8,
          captions: false,
        },
        appearance: { theme: "light", density: "compact" },
        pairingToken: "",
      },
      target: null,
    });
    d.querySelector("#pair-token").value = "a".repeat(64);
    d.querySelector("#start").click();
    assert.equal(p.sends.at(-1).type, "pair");
    p.deliver({
      type: "paired",
      settings: {
        version: 1,
        layout: {
          columns: 4,
          width: 320,
          gap: 24,
          padding: 24,
          maxHeight: 480,
          radius: 8,
          captions: false,
        },
        appearance: { theme: "light", density: "compact" },
        pairingToken: "a".repeat(64),
      },
    });
    assert.equal(p.sends.at(-1).type, "start");
    d.querySelector("#layout-tab").click();
    d.querySelector("#columns").value = "2";
    d.querySelector("#columns").dispatchEvent(new p.w.Event("input"));
    d.querySelector("#width").value = "200";
    d.querySelector("#width").dispatchEvent(new p.w.Event("input"));
    d.querySelector("#save-layout").click();
    assert.equal(p.sends.at(-1).layout.columns, 2);
    assert.equal(p.sends.at(-1).layout.width, 200);
    assert.equal("pairingToken" in p.sends.at(-1), false);
  } finally {
    p.dom.window.close();
  }
});

async function connectionPage() {
  const dom = new JSDOM(
      fs.readFileSync(path.join(root, "extension/setup.html"), "utf8"),
      { url: "https://fixture.local/setup", runScripts: "outside-only" },
    ),
    w = dom.window;
  const state = {
    version: "1.1.0",
    targetId: "collection-one",
    receivers: [{ targetId: "collection-one", label: "Private file name" }],
    pending: 0,
    failed: 0,
    pairingToken: "a".repeat(64),
    jobs: [],
  };
  let failure = "",
    offline = false;
  const copies = [];
  Object.defineProperty(w.navigator, "clipboard", {
    value: { writeText: async (text) => copies.push(text) },
  });
  w.chrome = {
    runtime: {
      getManifest: () => ({ version: "1.1.0" }),
      sendMessage: async (m) => {
        if (offline) return { ok: false, error: "Helper unavailable" };
        if (m.command === "status") return { ok: true, data: state };
        if (m.command === "installation")
          return {
            ok: true,
            data: {
              pluginPath:
                "C:\\Пользователь & Ref\\app\\figma-plugin\\manifest.json",
            },
          };
        if (m.type === "test-image") {
          if (failure) return { ok: false, error: failure };
          state.jobs = [
            {
              id: "test-request",
              status: "ready",
              pageUrl: "https://private.example/token",
            },
          ];
          return { ok: true, data: { id: "test-request" } };
        }
      },
    },
    storage: { local: { get: async () => ({}) } },
  };
  w.eval(fs.readFileSync(path.join(root, "shared/diagnostics.js"), "utf8"));
  w.eval(fs.readFileSync(path.join(root, "extension/setup.js"), "utf8"));
  await wait();
  return {
    dom,
    w,
    state,
    copies,
    setFailure: (m) => (failure = m),
    setOffline: (v) => (offline = v),
  };
}
test("connection guide waits for insertion ACK and report excludes pairing, URLs and document names", async () => {
  const p = await connectionPage();
  try {
    const d = p.w.document;
    assert.match(d.getElementById("plugin-path").value, /Пользователь/);
    d.getElementById("test-send").click();
    await wait();
    assert.doesNotMatch(d.getElementById("test-result").textContent, /Готово/);
    assert.equal(d.getElementById("test-send").disabled, true);
    p.state.jobs[0].status = "done";
    d.getElementById("refresh").click();
    await wait();
    assert.match(
      d.getElementById("test-result").textContent,
      /Figma подтвердила/,
    );
    assert.equal(d.getElementById("test-send").disabled, false);
    d.getElementById("copy-report").click();
    await wait();
    const report = p.copies.at(-1);
    assert.equal(JSON.parse(report).testState, "done");
    assert.ok(!report.includes("a".repeat(64)));
    assert.ok(!report.includes("private.example"));
    assert.ok(!report.includes("Private file name"));
  } finally {
    p.dom.window.close();
  }
});
test("connection guide retains action failures after a successful status refresh and disables stale pairing offline", async () => {
  const p = await connectionPage();
  try {
    const d = p.w.document;
    p.setFailure("Image upload failed");
    d.getElementById("test-send").click();
    await wait();
    assert.equal(d.getElementById("notice").hidden, false);
    assert.match(d.getElementById("notice").textContent, /Image upload failed/);
    p.setOffline(true);
    d.getElementById("refresh").click();
    await wait();
    assert.equal(d.getElementById("copy-pairing").disabled, true);
    assert.equal(d.getElementById("test-send").disabled, true);
  } finally {
    p.dom.window.close();
  }
});
test("stopped and superseded receiver sockets cannot send late images to the canvas", async () => {
  const p = plugin(),
    sockets = [];
  class Socket {
    static OPEN = 1;
    constructor() {
      this.readyState = 1;
      sockets.push(this);
    }
    send() {}
    close() {
      this.readyState = 3;
    }
  }
  p.w.WebSocket = Socket;
  try {
    const target = { targetId: "collection-one", label: "One", count: 0 };
    p.deliver({ type: "target", target });
    const old = sockets[0],
      late = old.onmessage;
    p.deliver({
      type: "target",
      target: { ...target, targetId: "collection-two" },
    });
    late({
      data: JSON.stringify({
        type: "image",
        job: { id: "late-image", data: "AQ==", targetId: "collection-one" },
      }),
    });
    assert.equal(p.sends.filter((m) => m.type === "import").length, 0);
    const current = sockets[1];
    assert.notEqual(current, old);
    p.w.document.getElementById("start").click();
    assert.equal(current.onmessage, null);
    assert.equal(current.readyState, 3);
  } finally {
    p.dom.window.close();
  }
});
test("receiver keeps reconnecting after a long outage with a capped delay and respects stop", async () => {
  const p = plugin(),
    sockets = [],
    scheduled = [];
  class Socket {
    static OPEN = 1;
    constructor() {
      this.readyState = 1;
      sockets.push(this);
    }
    send() {}
    close() {
      this.readyState = 3;
    }
  }
  p.w.WebSocket = Socket;
  p.w.setTimeout = (fn, ms) => {
    scheduled.push({ fn, ms });
    return scheduled.length;
  };
  p.w.clearTimeout = () => {};
  try {
    p.deliver({
      type: "target",
      target: { targetId: "collection-one", label: "One", count: 0 },
    });
    for (let i = 0; i < 8; i++) {
      sockets.at(-1).onclose();
      const timer = scheduled.at(-1);
      assert.ok(timer.ms <= 8000);
      timer.fn();
    }
    assert.equal(sockets.length, 9);
    assert.equal(
      p.w.document.getElementById("start").textContent,
      "Остановить приём",
    );
    p.w.document.getElementById("start").click();
    scheduled.at(-1).fn();
    assert.equal(sockets.length, 9);
  } finally {
    p.dom.window.close();
  }
});
test("popup keeps row identity and keyboard focus across unchanged polls, then updates a changed job", async () => {
  const s = {
    targetId: "collection-a",
    receivers: [],
    pending: 1,
    queueBytes: 10,
    jobs: [
      {
        id: "request-stable",
        sequence: 1,
        title: "Stable",
        status: "ready",
        size: 10,
      },
    ],
  };
  const p = await popup(s);
  try {
    const d = p.w.document,
      row = d.querySelector(".job"),
      button = row.querySelector("button");
    button.focus();
    d.getElementById("refresh").click();
    await wait();
    assert.equal(d.querySelector(".job"), row);
    assert.equal(d.activeElement, button);
    s.jobs[0].status = "done";
    d.getElementById("refresh").click();
    await wait();
    assert.equal(d.querySelector(".job").dataset.status, "done");
    assert.equal(d.getElementById("notice").hidden, true);
  } finally {
    p.dom.window.close();
  }
});
test("popup search and filter changes neither clear nor mutate queued jobs", async () => {
  const s = {
    targetId: "",
    receivers: [],
    pending: 1,
    failed: 1,
    jobs: [
      {
        id: "request-ready",
        sequence: 1,
        title: "Портрет",
        status: "ready",
        size: 10,
      },
      {
        id: "request-failed",
        sequence: 2,
        title: "Error",
        status: "failed",
        size: 10,
      },
    ],
  };
  const p = await popup(s);
  try {
    const d = p.w.document;
    d.querySelector("[data-filter=failed]").click();
    assert.equal(d.querySelectorAll(".job").length, 1);
    assert.match(d.querySelector(".job").textContent, /Error/);
    d.querySelector("[data-filter=all]").click();
    const search = d.getElementById("search");
    search.value = "порт";
    search.dispatchEvent(new p.w.Event("input"));
    assert.equal(d.querySelectorAll(".job").length, 1);
    search.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "Escape" }));
    assert.equal(d.querySelectorAll(".job").length, 2);
    assert.equal(
      p.requests.some((r) => r.command === "cancel" || r.command === "batch"),
      false,
    );
  } finally {
    p.dom.window.close();
  }
});
test("bulk cancellation requires confirmation and omits an inflight insertion", async () => {
  const s = {
    targetId: "collection-a",
    receivers: [],
    pending: 2,
    jobs: [
      {
        id: "request-ready",
        sequence: 1,
        title: "Ready",
        status: "ready",
        size: 10,
      },
      {
        id: "request-inflight",
        sequence: 2,
        title: "Busy",
        status: "inflight",
        size: 10,
      },
    ],
  };
  const p = await popup(s);
  try {
    const d = p.w.document,
      dialog = d.getElementById("confirm-dialog");
    dialog.showModal = () => {};
    d.querySelector("[data-filter=active]").click();
    d.getElementById("cancel-waiting").click();
    assert.equal(
      p.requests.some((r) => r.command === "batch"),
      false,
    );
    dialog.returnValue = "cancel";
    dialog.dispatchEvent(new p.w.Event("close"));
    await wait();
    assert.equal(
      p.requests.some((r) => r.command === "batch"),
      false,
    );
    d.getElementById("cancel-waiting").click();
    dialog.returnValue = "confirm";
    dialog.dispatchEvent(new p.w.Event("close"));
    await wait();
    const request = p.requests.find((r) => r.command === "batch");
    assert.deepEqual(Array.from(request.data.ids), ["request-ready"]);
  } finally {
    p.dom.window.close();
  }
});
test("popup preview uses the authenticated local preview and never loads a website image", async () => {
  const s = {
    targetId: "",
    receivers: [],
    pending: 1,
    jobs: [
      {
        id: "request-preview",
        sequence: 1,
        title: "Preview",
        status: "ready",
        size: 10,
        hasPreview: false,
      },
    ],
  };
  const p = await popup(s);
  try {
    p.w.chrome.runtime.sendMessage = async (m) => {
      p.requests.push(m);
      return {
        ok: true,
        data:
          m.command === "thumbnail"
            ? { data: "data:image/png;base64,AQ==" }
            : s,
      };
    };
    s.jobs[0].hasPreview = true;
    p.w.document.getElementById("refresh").click();
    await wait();
    await wait();
    assert.equal(
      p.w.document.querySelector(".job-thumb img").src,
      "data:image/png;base64,AQ==",
    );
    p.w.document.getElementById("refresh").click();
    await wait();
    assert.equal(p.requests.filter((r) => r.command === "thumbnail").length, 1);
  } finally {
    p.dom.window.close();
  }
});
test("layout presets modify only the draft until explicitly saved", () => {
  const p = plugin();
  try {
    const d = p.w.document;
    d.querySelector("#layout-preset-group [data-value='compact']").click();
    assert.equal(d.getElementById("columns").value, "6");
    assert.equal(d.getElementById("width").value, "180");
    assert.equal(
      p.sends.some((m) => m.type === "settings"),
      false,
    );
    assert.match(
      d.getElementById("layout-save-state").textContent,
      /после сохранения/,
    );
    d.getElementById("save-layout").click();
    assert.equal(p.sends.at(-1).layout.columns, 6);
    assert.equal(p.sends.at(-1).layout.gap, 12);
    assert.equal(
      p.sends.some((m) => m.type === "reflow"),
      false,
    );
  } finally {
    p.dom.window.close();
  }
});

test("receiver rejects a foreign channel and reports a synchronous WebSocket block", async () => {
  const p=plugin();
  try {
    p.w.dispatchEvent(new p.w.MessageEvent("message",{source:null,data:{pluginMessage:{type:"target",channel:"foreign",target:{label:"Foreign",targetId:"foreign-target",count:0}}}}));
    assert.notEqual(p.w.document.getElementById("target-name").textContent,"Foreign");
    p.w.WebSocket=class { constructor(){throw Error("CSP blocked")}};
    p.deliver({type:"target",target:{label:"Own",targetId:"own-target",count:0}});
    assert.match(p.w.document.getElementById("notice").textContent,/CSP blocked/);
    assert.match(p.w.document.getElementById("connection-text").textContent,/заблокировано/);
    assert.equal(p.w.document.getElementById("start").disabled,false);
  }finally{p.dom.window.close()}
});
test("receiver diagnostics can be copied without host replies or clipboard permission", async()=>{
  const p=plugin();
  try {
    p.w.document.getElementById("copy-report").click();await wait();
    const fallback=p.w.document.getElementById("report-fallback");
    assert.equal(fallback.hidden,false);
    assert.equal(JSON.parse(fallback.value).surface,"figma-receiver");
    assert.ok(!fallback.value.includes("fixture-channel"));
  }finally{p.dom.window.close()}
});

test("popup sliders support unbounded input, double-click reset without overwriting numeric selection, and preserve 0/false", async () => {
  const p = await popup({
    targetId: "",
    pending: 0,
    queueBytes: 0,
    receivers: [],
    jobs: [],
  });
  try {
    const d = p.w.document;
    d.getElementById("settings-tab").click();

    // Segmented keyboard navigation
    const lightBtn = d.querySelector("#theme-group [data-value='light']");
    lightBtn.focus();
    lightBtn.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    assert.equal(d.documentElement.dataset.theme, "dark");

    // Explicit 0 and false preservation
    const radiusInput = d.getElementById("panelRadius");
    radiusInput.value = "0";
    radiusInput.dispatchEvent(new p.w.Event("input"));
    const feedbackSwitch = d.getElementById("pageFeedback");
    feedbackSwitch.click();
    assert.equal(feedbackSwitch.getAttribute("aria-checked"), "false");

    // Unbounded input beyond rail max (popupWidth rail max 560 -> enter 680)
    const widthInput = d.getElementById("popupWidth");
    const widthRange = d.getElementById("popupWidth-range");
    widthInput.value = "680";
    widthInput.dispatchEvent(new p.w.Event("input"));
    assert.equal(widthRange.max, "680");
    assert.equal(d.getElementById("popupWidth-badge").hidden, false);

    // Double-click on numeric input MUST NOT reset
    widthInput.dispatchEvent(new p.w.MouseEvent("dblclick", { bubbles: true }));
    assert.equal(widthInput.value, "680");

    // Drag slider then immediately dblclick slider -> resets to 384 without trailing change overwriting it
    widthRange.value = "440";
    widthRange.dispatchEvent(new p.w.Event("input"));
    widthRange.dispatchEvent(new p.w.MouseEvent("dblclick", { bubbles: true }));
    widthRange.dispatchEvent(new p.w.Event("change"));
    await wait();
    assert.equal(widthInput.value, "384");
    assert.equal(d.getElementById("popupWidth-badge").hidden, true);

    d.getElementById("save-appearance").click();
    await wait();
    const lastSaved = p.saved.at(-1);
    assert.equal(lastSaved.appearance.panelRadius, 0);
    assert.equal(lastSaved.preferences.pageFeedback, false);
    assert.equal(lastSaved.preferences.popupWidth, 384);
  } finally {
    p.dom.window.close();
  }
});

test("popup copy/paste settings snapshot excludes secrets and promotes local defaults", async () => {
  const p = await popup({
    targetId: "collection-secret",
    targetLabel: "Private File",
    pairingToken: "f".repeat(64),
    pending: 0,
    queueBytes: 0,
    receivers: [],
    jobs: [],
  });
  try {
    const d = p.w.document;
    d.getElementById("settings-tab").click();
    d.getElementById("copy-settings").click();
    await wait();
    const copied = p.saved.find((v) => typeof v === "string" && v.includes("schemaVersion"));
    assert.ok(copied);
    assert.ok(!copied.includes("f".repeat(64)));
    assert.ok(!copied.includes("Private File"));
    const parsed = JSON.parse(copied);
    assert.equal(parsed.schemaVersion, 1);
    assert.equal(parsed.product, "send-to-figma");

    // Paste modified snapshot and promote to local defaults
    parsed.appearance.panelRadius = 0;
    parsed.appearance.theme = "dark";
    parsed.preferences.thumbSize = 64;
    d.getElementById("open-import-settings").click();
    d.getElementById("import-json").value = JSON.stringify(parsed);
    d.getElementById("import-json").dispatchEvent(new p.w.Event("input"));
    assert.equal(d.getElementById("import-apply").disabled, false);
    d.getElementById("import-as-default").checked = true;
    d.getElementById("import-apply").click();
    await wait();

    assert.equal(d.documentElement.dataset.theme, "dark");
    assert.equal(d.getElementById("panelRadius").value, "0");
    assert.equal(d.getElementById("thumbSize").value, "64");
    assert.match(d.getElementById("defaults-badge").textContent, /пользовательский/);

    // Reset restores promoted local default (64), while factory reset restores 44
    d.getElementById("thumbSize").value = "32";
    d.getElementById("thumbSize").dispatchEvent(new p.w.Event("input"));
    d.getElementById("thumbSize-range").dispatchEvent(new p.w.MouseEvent("dblclick", { bubbles: true }));
    assert.equal(d.getElementById("thumbSize").value, "64");

    d.getElementById("factory-reset").click();
    await wait();
    assert.equal(d.getElementById("thumbSize").value, "44");
    assert.equal(d.getElementById("panelRadius").value, "8");
  } finally {
    p.dom.window.close();
  }
});

test("plugin appearance autosave preserves unsaved layout draft and supports color popover + dblclick reset", async () => {
  const p = plugin();
  try {
    const d = p.w.document;
    // Edit layout draft without saving
    d.getElementById("layout-tab").click();
    d.getElementById("gap").value = "180";
    d.getElementById("gap").dispatchEvent(new p.w.Event("input"));
    assert.equal(d.getElementById("gap-range").max, "180");
    assert.equal(d.getElementById("gap-badge").hidden, false);

    // Switch to appearance and change theme (triggers immediate settings save with scope="appearance")
    d.getElementById("appearance-tab").click();
    d.querySelector("#theme-group [data-value='dark']").click();
    const sentApp = p.sends.at(-1);
    assert.equal(sentApp.scope, "appearance");
    assert.equal(sentApp.appearance.theme, "dark");

    // Deliver settings-saved with scope="appearance"
    p.deliver({
      type: "settings-saved",
      scope: "appearance",
      settings: {
        version: 1,
        layout: { columns: 4, width: 320, gap: 24, padding: 24, maxHeight: 480, radius: 8, captions: false, captionSize: 12, captionColor: "#333333" },
        appearance: sentApp.appearance,
        pairingToken: "",
      },
    });
    // Layout draft MUST still retain gap=180!
    assert.equal(d.getElementById("gap").value, "180");

    // Open caption color popover, switch format, close with Escape
    d.getElementById("layout-tab").click();
    d.getElementById("captions").checked = true;
    d.getElementById("captions").dispatchEvent(new p.w.Event("change"));
    assert.equal(d.getElementById("caption-options").hidden, false);
    const swatch = d.getElementById("captionColor-swatch");
    swatch.click();
    const pop = d.querySelector(".color-popover");
    assert.ok(pop);
    pop.querySelector("[data-value='rgb']").click();
    assert.match(d.getElementById("captionColor").value, /^rgb\(/);
    d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert.equal(d.querySelector(".color-popover"), null);

    // Double-click gap slider resets to 24 and shrinks rail
    d.getElementById("gap-range").dispatchEvent(new p.w.MouseEvent("dblclick", { bubbles: true }));
    assert.equal(d.getElementById("gap").value, "24");
    assert.equal(d.getElementById("gap-range").max, "64");
  } finally {
    p.dom.window.close();
  }
});

test("plugin compact HUD toggles cleanly, supports Alt+M, and auto-expands on errors", async () => {
  const p = plugin();
  try {
    const d = p.w.document;
    p.deliver({
      type: "target",
      target: { targetId: "col-1", label: "Design / Refs", count: 3 },
    });
    d.getElementById("toggle-compact").click();
    assert.equal(d.documentElement.dataset.compact, "true");
    assert.equal(d.getElementById("hud-bar").hidden, false);
    assert.equal(d.getElementById("hud-target").textContent, "Design / Refs");
    assert.equal(d.getElementById("hud-reveal").hidden, false);
    assert.equal(d.getElementById("hud-reflow").hidden, false);
    assert.equal(p.sends.at(-1).type, "ui-mode");
    assert.equal(p.sends.at(-1).compact, true);

    d.dispatchEvent(
      new p.w.KeyboardEvent("keydown", { key: "m", code: "KeyM", altKey: true, bubbles: true }),
    );
    assert.equal(d.documentElement.dataset.compact, "false");
    assert.equal(p.sends.at(-1).compact, false);

    d.getElementById("toggle-compact").click();
    assert.equal(d.documentElement.dataset.compact, "true");
    p.deliver({ type: "error", error: "Коллекция или родительский слой заблокированы" });
    assert.equal(d.documentElement.dataset.compact, "false");
    assert.equal(d.getElementById("notice").hidden, false);
    assert.ok(d.querySelector("#notice .notice-hint"));
    assert.equal(
      d.getElementById("appearance-save-state").dataset.state,
      "saved",
      "unrelated host error must not corrupt appearance save badge",
    );
  } finally {
    p.dom.window.close();
  }
});

test("popup power-user keyboard shortcuts, error hints, row actions, and dynamic truncation", async () => {
  const longName = "VeryLongArchitecturePortfolioReferenceShot_v03_final.png";
  const p = await popup({
    targetId: "col-1",
    receivers: [{ targetId: "col-1", label: "Design / Refs" }],
    pending: 1,
    failed: 1,
    queueBytes: 2048,
    paused: false,
    jobs: [
      { id: "job-ready", sequence: 1, title: longName, status: "ready", size: 100 },
      { id: "job-failed", sequence: 2, title: "Blocked", status: "failed", size: 100, error: "Коллекция заблокирована" },
      { id: "job-done", sequence: 3, title: "Done", status: "done", size: 100 },
    ],
  });
  try {
    const d = p.w.document;
    // Dynamic middle truncation expands when popupWidth increases
    const shortTitle = d.querySelector("[data-id='job-ready'] .job-title").textContent;
    assert.ok(shortTitle.length < longName.length);
    assert.match(shortTitle, /\.png$/);

    // Hint on failed job detail
    assert.match(d.querySelector("[data-id='job-failed'] .job-detail").title, /Разблокируйте/);

    // Filter shortcuts 2 (active), 3 (failed), 4 (history), 1 (all)
    d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "3", bubbles: true }));
    assert.equal(d.querySelectorAll(".job").length, 1);
    assert.equal(d.querySelector(".job").dataset.id, "job-failed");

    d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "1", bubbles: true }));
    assert.equal(d.querySelectorAll(".job").length, 3);

    // p toggles pause
    d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "p", code: "KeyP", bubbles: true }));
    await wait();
    assert.equal(p.requests.some((r) => r.command === "pause" && r.data.paused === true), true);

    // ArrowDown navigates rows, Enter retries failed row, Delete cancels active row
    d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    assert.equal(d.activeElement.dataset.id, "job-ready");
    d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    assert.equal(d.activeElement.dataset.id, "job-failed");
    d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await wait();
    assert.equal(p.requests.some((r) => r.command === "retry" && r.data.id === "job-failed"), true);

    d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    assert.equal(d.activeElement.dataset.id, "job-ready");
    d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    await wait();
    assert.equal(p.requests.some((r) => r.command === "cancel" && r.data.id === "job-ready"), true);

    // Widening popup reveals more characters in middle-truncated filename
    d.getElementById("settings-tab").click();
    d.getElementById("popupWidth").value = "680";
    d.getElementById("popupWidth").dispatchEvent(new p.w.Event("input"));
    d.getElementById("queue-tab").click();
    const wideTitle = d.querySelector("[data-id='job-ready'] .job-title").textContent;
    assert.ok(wideTitle.length > shortTitle.length);

    // Resetting appearance returns popupWidth to 384 and immediately re-truncates job titles
    d.getElementById("settings-tab").click();
    d.getElementById("reset-appearance").click();
    d.getElementById("queue-tab").click();
    assert.equal(
      d.querySelector("[data-id='job-ready'] .job-title").textContent,
      shortTitle,
    );
  } finally {
    p.dom.window.close();
  }
});

test("popup import pre-flight diff merge vs replace and color input Escape/Tab stress", async () => {
  const p = await popup({
    targetId: "",
    pending: 0,
    queueBytes: 0,
    receivers: [],
    jobs: [],
  });
  try {
    const d = p.w.document;
    d.getElementById("settings-tab").click();

    // Set initial overrides: uiScale=135, accentColor via rgb(...)
    d.getElementById("uiScale").value = "135";
    d.getElementById("uiScale").dispatchEvent(new p.w.Event("input"));

    const accentInput = d.getElementById("accentColor");
    accentInput.value = "rgb(59, 109, 232)";
    accentInput.dispatchEvent(new p.w.Event("input"));
    accentInput.dispatchEvent(new p.w.Event("change"));
    assert.equal(accentInput.value, "rgb(59, 109, 232)", "RGB format preserved after commit");

    // Partial typing keeps aria-invalid=false; Escape reverts to valid committed color
    accentInput.value = "#3b";
    accentInput.dispatchEvent(new p.w.Event("input"));
    assert.equal(accentInput.getAttribute("aria-invalid"), "false");
    accentInput.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert.equal(accentInput.value, "rgb(59, 109, 232)");

    // Open color popover and verify Tab wrap inside dialog
    d.getElementById("accentColor-swatch").click();
    const pop = d.querySelector(".color-popover");
    assert.ok(pop);
    const focusables = [...pop.querySelectorAll("button, input")].filter((el) => el.tabIndex >= 0);
    focusables.at(-1).focus();
    d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    assert.equal(d.activeElement, focusables[0]);
    d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert.equal(d.querySelector(".color-popover"), null);

    // Partial snapshot import in MERGE mode preserves uiScale=135 and accentColor=#3b6de8
    d.getElementById("open-import-settings").click();
    const partialSnap = JSON.stringify({
      schemaVersion: 1,
      appearance: { theme: "dark", panelRadius: 0 },
    });
    d.getElementById("import-json").value = partialSnap;
    d.getElementById("import-json").dispatchEvent(new p.w.Event("input"));
    assert.ok(d.querySelector("#import-status .diff-list"));
    assert.match(d.getElementById("import-status").textContent, /изменится 2/);
    d.getElementById("import-apply").click();
    await wait();
    assert.equal(d.documentElement.dataset.theme, "dark");
    assert.equal(d.getElementById("panelRadius").value, "0");
    assert.equal(d.getElementById("uiScale").value, "135");
    assert.equal(d.getElementById("accentColor").value, "rgb(59, 109, 232)");

    // Partial snapshot import in REPLACE mode resets omitted fields to defaults
    d.getElementById("open-import-settings").click();
    d.getElementById("import-json").value = partialSnap;
    d.getElementById("import-replace").checked = true;
    d.getElementById("import-replace").dispatchEvent(new p.w.Event("change"));
    d.getElementById("import-apply").click();
    await wait();
    assert.equal(d.getElementById("uiScale").value, "100");
    assert.equal(d.getElementById("accentColor").value, "auto");

    // Color Escape revert back to saved baseline returns save-state badge to "saved"
    accentInput.value = "#ff0000";
    accentInput.dispatchEvent(new p.w.Event("input"));
    assert.equal(d.getElementById("appearance-save-state").dataset.state, "dirty");
    accentInput.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert.equal(d.getElementById("appearance-save-state").dataset.state, "saved");

    // Closing import dialog returns focus to opener button
    const importBtn = d.getElementById("open-import-settings");
    importBtn.focus();
    importBtn.click();
    d.getElementById("import-dialog").dispatchEvent(new p.w.Event("close"));
    assert.equal(d.activeElement, importBtn);
  } finally {
    p.dom.window.close();
  }
});

test("plugin compact HUD manages focus safely on collapse/expand and restores appearance baseline state", async () => {
  const p = plugin();
  try {
    const d = p.w.document;
    p.deliver({
      type: "target",
      target: { targetId: "col-1", label: "Design / Refs", count: 1 },
    });
    const startBtn = d.getElementById("start");
    startBtn.focus();
    d.getElementById("copy-layout-settings").click();
    await wait();
    assert.equal(d.getElementById("toast").hidden, false);
    d.getElementById("toggle-compact").click();
    assert.equal(d.getElementById("toast").hidden, true, "Collapsing to compact HUD clears lingering pre-collapse toast");
    assert.equal(d.activeElement, d.getElementById("toggle-compact"));

    d.getElementById("hud-start").focus();
    d.getElementById("toggle-compact").click();
    assert.equal(d.activeElement, d.getElementById("toggle-compact"));

    d.getElementById("appearance-tab").click();
    const accInput = d.getElementById("accentColor");
    accInput.value = "#ff0000";
    accInput.dispatchEvent(new p.w.Event("input"));
    assert.equal(d.getElementById("appearance-save-state").dataset.state, "dirty");
    accInput.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert.equal(d.getElementById("appearance-save-state").dataset.state, "saved");
  } finally {
    p.dom.window.close();
  }
});

test("popup removes initial loading placeholder, supports quick-filter facets, filtered retry, smart alerts, analytics, and RU Slash shortcut", async () => {
  const p = await popup({
    targetId: "col-1",
    receivers: [{ targetId: "col-1", label: "Design / Refs" }],
    pending: 155,
    failed: 2,
    done: 1,
    queueBytes: 1048576,
    paused: false,
    jobs: [
      { id: "j1", sequence: 1, title: "Orig", status: "ready", captureMode: "original", size: 100, targetId: "col-1" },
      { id: "j2", sequence: 2, title: "Snap", status: "ready", captureMode: "screen", size: 100, targetId: "" },
      { id: "j3", sequence: 3, title: "Locked fail", status: "failed", captureMode: "original", error: "Коллекция заблокирована", size: 100, targetId: "col-1" },
      { id: "j4", sequence: 4, title: "Net fail", status: "failed", captureMode: "original", error: "Источник недоступен: HTTP 403", size: 100, targetId: "col-1" },
      { id: "j5", sequence: 5, title: "Done img", status: "done", captureMode: "resized", size: 100, targetId: "col-1" },
    ],
  });
  try {
    const d = p.w.document;
    // Initial static placeholder "Загрузка очереди…" must be removed once jobs render
    assert.equal(d.querySelectorAll("#jobs .empty").length, 0);
    assert.equal(d.querySelectorAll("#jobs .job").length, 5);

    // Smart capacity warning appears at >=150 pending
    assert.equal(d.getElementById("smart-alert").hidden, false);
    assert.equal(d.getElementById("smart-alert").dataset.tone, "warn");
    assert.match(d.getElementById("smart-alert-text").textContent, /78%/);

    // Queue analytics summary shows mode mix + success rate
    assert.equal(d.getElementById("queue-analytics").hidden, false);
    assert.match(d.getElementById("queue-analytics").textContent, /сним\. 1/);
    assert.match(d.getElementById("queue-analytics").textContent, /успех 33%/);

    // Facet chip click filters rows, preserves chip keyboard focus, & scopes retry button to visible failures
    const lockChip = d.querySelector("#facet-chips [data-facet='err:locked']");
    assert.ok(lockChip);
    lockChip.focus();
    lockChip.click();
    assert.equal(
      d.activeElement?.dataset?.facet,
      "err:locked",
      "Facet chip keyboard focus must stay inside facet bar after toggle",
    );
    assert.equal(d.querySelectorAll("#jobs .job").length, 1);
    assert.equal(d.querySelector("#jobs .job").dataset.id, "j3");
    assert.match(d.getElementById("retry-failed").textContent, /Повторить видимые \(1\)/);
    d.getElementById("retry-failed").click();
    await wait();
    const batchReq = p.requests.findLast((r) => r.command === "batch");
    assert.deepEqual(batchReq.data.ids, ["j3"]);

    // Keyboard [ / ] cycles facets and 0 resets
    d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "0", code: "Digit0", bubbles: true }));
    assert.equal(d.querySelectorAll("#jobs .job").length, 5);
    d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "]", code: "BracketRight", bubbles: true }));
    assert.equal(d.querySelectorAll("#jobs .job").length, 3); // original

    // Physical Slash key focuses search even under Russian layout (key: ".")
    d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: ".", code: "Slash", bubbles: true }));
    assert.equal(d.activeElement, d.getElementById("search"));
  } finally {
    p.dom.window.close();
  }
});

test("plugin appearance-only snapshot import preserves unsaved layout draft", () => {
  const p = plugin();
  try {
    const d = p.w.document;
    d.getElementById("layout-tab").click();
    d.getElementById("columns").value = "6";
    d.getElementById("columns").dispatchEvent(new p.w.Event("input"));
    d.getElementById("appearance-tab").click();
    d.getElementById("open-import-appearance").click();
    d.getElementById("import-json").value = JSON.stringify({
      schemaVersion: 1,
      appearance: { theme: "dark", panelRadius: 4 },
    });
    d.getElementById("import-json").dispatchEvent(new p.w.Event("input"));
    d.getElementById("import-apply").click();
    const sent = p.sends.at(-1);
    assert.equal(sent.type, "settings");
    assert.equal(sent.scope, "appearance");
    assert.equal("layout" in sent, false);
    p.deliver({
      type: "settings-saved",
      scope: "appearance",
      settings: {
        version: 1,
        layout: { columns: 4, width: 320, gap: 24, padding: 24, maxHeight: 480, radius: 8, captions: false },
        appearance: sent.appearance,
      },
    });
    d.getElementById("layout-tab").click();
    assert.equal(d.getElementById("columns").value, "6", "unsaved layout draft must survive appearance import");
  } finally {
    p.dom.window.close();
  }
});
