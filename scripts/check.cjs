const fs = require("node:fs"),
  path = require("node:path"),
  cp = require("node:child_process"),
  crypto = require("node:crypto");
const root = path.resolve(__dirname, "..");
const assetsOnly = process.argv.includes("--assets-only");
const version = require("../package.json").version;
const srcManifest = JSON.parse(
  fs.readFileSync(path.join(root, "extension/manifest.json"), "utf8"),
);
if (srcManifest.version !== version) {
  throw Error(
    `Version mismatch: extension/manifest.json (${srcManifest.version}) !== package.json (${version})`,
  );
}
const startHereFirstLine = fs
  .readFileSync(path.join(root, "START-HERE.txt"), "utf8")
  .split(/\r?\n/, 1)[0];
if (!startHereFirstLine.includes(version)) {
  throw Error(
    `Version mismatch: START-HERE.txt header ("${startHereFirstLine}") missing ${version}`,
  );
}
let count = 0;
for (const dir of ["extension", "plugin", "shared", "scripts"])
  for (const f of fs.readdirSync(path.join(root, dir))) {
    if (!/\.(js|cjs)$/.test(f)) continue;
    const r = cp.spawnSync(
      process.execPath,
      ["--check", path.join(root, dir, f)],
      { encoding: "utf8" },
    );
    if (r.status !== 0) throw Error(r.stderr);
    count++;
  }
const release = path.join(root, "release/Send-to-Figma-" + version);
if (fs.existsSync(release)) {
  const m = JSON.parse(
      fs.readFileSync(path.join(release, "extension/manifest.json")),
    ),
    base = path.join(release, "extension");
  if (m.version !== version)
    throw Error(`Release manifest version ${m.version} !== ${version}`);
  for (const file of [
    m.background.service_worker,
    m.action.default_popup,
    ...m.content_scripts.flatMap((s) => s.js),
    ...Object.values(m.icons),
  ])
    if (!fs.existsSync(path.join(base, file)))
      throw Error("Missing extension resource " + file);
  const p = JSON.parse(
    fs.readFileSync(path.join(release, "figma-plugin/manifest.json")),
  );
  for (const file of [p.main, p.ui])
    if (!fs.existsSync(path.join(release, "figma-plugin", file)))
      throw Error("Missing plugin resource " + file);
  const id = [
    ...crypto
      .createHash("sha256")
      .update(Buffer.from(m.key, "base64"))
      .digest("hex")
      .slice(0, 32),
  ]
    .map((x) => String.fromCharCode(97 + parseInt(x, 16)))
    .join("");
  if (
    fs.readFileSync(path.join(release, "extension-id.txt"), "utf8").trim() !==
    id
  )
    throw Error("Extension ID mismatch");
  for (const name of [
    "setup.html",
    "setup.js",
    "settings-kit.js",
    "test-image.png",
    "popup.html",
  ]) {
    const assetPath = path.join(base, name);
    if (!fs.existsSync(assetPath))
      throw Error("Missing onboarding asset " + name);
    if (
      name.endsWith(".html") &&
      fs.readFileSync(assetPath, "utf8").includes("__VERSION__")
    )
      throw Error("Unexpanded version");
  }
  for (const f of ["figma-plugin/ui.html", "figma-plugin/code.js"])
    if (fs.readFileSync(path.join(release, f), "utf8").includes("/*__"))
      throw Error("Unexpanded build placeholder");
  if (!assetsOnly) {
    const { inspect } = require("./pe.cjs");
    for (const [relative, expected] of [
      ["Setup.exe", 0x14c],
      ["windows/amd64/send-to-figma-bridge.exe", 0x8664],
      ["windows/arm64/send-to-figma-bridge.exe", 0xaa64],
    ]) {
      const pe = inspect(path.join(release, relative));
      if (pe.machine !== expected || pe.subsystem !== 2)
        throw Error("Wrong architecture/subsystem: " + relative);
      if (
        !pe.resources
          .get(24)
          ?.some((b) => b.toString("utf8").includes('level="asInvoker"'))
      )
        throw Error("Missing non-elevating manifest: " + relative);
      if (
        !pe.resources
          .get(16)
          ?.some((b) => b.includes(Buffer.from(version, "utf16le")))
      )
        throw Error("Wrong executable version: " + relative);
    }
    const payload = JSON.parse(
      fs.readFileSync(path.join(release, "payload-sha256.json"), "utf8"),
    );
    for (const [rel, want] of Object.entries(payload))
      if (
        crypto
          .createHash("sha256")
          .update(fs.readFileSync(path.join(release, rel)))
          .digest("hex") !== want
      )
        throw Error("Installer payload checksum mismatch " + rel);
    for (const line of fs
      .readFileSync(path.join(release, "SHA256SUMS.txt"), "utf8")
      .trim()
      .split("\n")) {
      const i = line.indexOf("  "),
        want = line.slice(0, i),
        file = line.slice(i + 2);
      if (
        crypto
          .createHash("sha256")
          .update(fs.readFileSync(path.join(release, file)))
          .digest("hex") !== want
      )
        throw Error("Checksum mismatch " + file);
    }
    console.log(
      "Release resources, extension ID, PE architectures and checksums verified.",
    );
  } else {
    console.log(
      "Release web assets, manifests and extension ID verified (--assets-only: Go binaries and checksums skipped).",
    );
  }
}
console.log("JavaScript syntax:", count, "files.");
