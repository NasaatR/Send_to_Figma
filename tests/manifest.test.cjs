const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("shipped Figma receiver uses the permitted localhost WebSocket origin", () => {
  const root = path.join(__dirname, ".."),
    release = path.join(root, "release", "Send-to-Figma-" + require("../package.json").version, "figma-plugin"),
    manifest = JSON.parse(fs.readFileSync(path.join(release, "manifest.json"), "utf8")),
    html = fs.readFileSync(path.join(release, manifest.ui), "utf8"),
    sockets = [...html.matchAll(/new WebSocket\("([^"]+)"\)/g)];
  assert.equal(sockets.length, 1, "Check the actual emitted receiver connection");
  const endpoint = new URL(sockets[0][1]);
  assert.equal(endpoint.protocol, "ws:");
  assert.equal(endpoint.hostname, "localhost", "Figma rejects IP literals during manifest import");
  assert.equal(endpoint.port, "47821");
  assert.equal(endpoint.pathname, "/receiver");
  assert.deepEqual(manifest.networkAccess.allowedDomains, [endpoint.origin]);
  assert.ok(manifest.networkAccess.reasoning.trim());
  assert.equal(manifest.documentAccess, "dynamic-page");
  for (const file of [manifest.main, manifest.ui])
    assert.ok(fs.statSync(path.join(release, file)).isFile());
});

test("source extension manifest and START-HERE header match package.json version", () => {
  const root = path.join(__dirname, "..");
  const version = require("../package.json").version;
  const extManifest = JSON.parse(
    fs.readFileSync(path.join(root, "extension/manifest.json"), "utf8"),
  );
  assert.equal(extManifest.version, version);
  const startHeader = fs
    .readFileSync(path.join(root, "START-HERE.txt"), "utf8")
    .split(/\r?\n/, 1)[0];
  assert.ok(
    startHeader.includes(version),
    `Expected START-HERE.txt header "${startHeader}" to include ${version}`,
  );
});
