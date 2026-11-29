# Send to Figma

[Инструкция на русском](README.ru.md)

Send browser images directly into an ordered collection in Figma Desktop from the right-click menu or keyboard shortcut. Requires Windows 10/11 (x64 or ARM64), Chrome/Edge, and an editable Figma Design file — no Node.js, Python, Figma API token, or cloud relay needed for end users.

[Download Windows preview](https://github.com/NasaatR/Send_to_Figma/releases/tag/v1.5.1) · [Source repository](https://github.com/NasaatR/Send_to_Figma) · [Verification scope](TESTING.md)

---

## Core Capabilities

- **Ordered, crash-safe queue:** Click order is reserved before fetching (`2` concurrent fetch pipelines, `1` image decoder, up to `200` jobs / `256 MiB` total / `20 MiB` per file). Original PNG/JPEG/GIF bytes are preserved; WebP/AVIF/SVG are rasterized cleanly (`<= 4096 px`).
- **Overlay-piercing image capture:** Right-click capture and `Alt+Click` element snapping resolve underlying `<img>` and layered CSS background targets through transparent click-shield overlays on visual boards (with instant live `Alt` preview even when stationary).
- **Pinned destination safety:** New captures target the active collection; selecting other layers in Figma never diverts queued items. Failed insertions stay recoverable in place, and manual **Reflow** restores sequence order (`Ctrl+Z` undoable).
- **Compact HUD Mode in Figma (`Alt+M`):** Collapse the Figma Receiver into a minimal `340×120 px` monochrome strip showing connection status, target name, live counters, Start/Stop, Reveal, and Quick Reflow—leaving the canvas clear and auto-expanding if an error needs attention.
- **Strict neutral monochrome (`R=G=B`) UI:** Pure achromatic light and dark surfaces across extension popup, setup page, in-page Shadow DOM overlays, and Figma plugin UI, with color reserved strictly for status, focus, and optional user accent.
- **Settings, Sliders & Color Pickers:**
  - Segmented radio controls for Theme, Density, and Layout Presets (`Grid`, `Strip`, `Compact`, `Board 0px`), plus `role="switch"` toggles.
  - Smooth sliders paired with **unbounded exact integer inputs** (`px`, `%`, `ms`, `кол.`) and **double-click slider reset** (keeps text selection in numeric boxes and guards against save races).
  - Compact `HEX`/`RGB`/`HSL` color pickers with themed popovers for **UI Accent** and **Figma Caption Ink**.
- **Actionable Queue & Diagnostics:** Width-aware middle-truncated filenames preserving extensions, live thumbnails (`<= 128 px`, `<= 12 KiB`), search, filters, actionable error recovery hints, and one-click redacted diagnostics export.

---

## Settings Snapshots & Shortcuts

- **Copy / Pre-Flight Diff Import / Promote Defaults:** Export clean, versioned (`schemaVersion: 1`), allowlisted JSON snapshots without tokens or local paths. Pasting or loading a snapshot displays a **pre-flight diff** (`old → new`) and supports **Merge** (preserve untouched settings) or full **Replace**, plus **Promote to local default** (`Сделать стандартом`) and **Factory Reset** (`Заводские`).

| Context | Shortcut | Action |
|---|---|---|
| Global (browser) | `Alt + Shift + A` | Capture screen area on active tab |
| Global (browser) | `Alt + Shift + P` | Pause / resume sending queue |
| Area capture | `Alt + Click` | Snap and capture DOM element under cursor |
| Popup | `/` · `Esc` *(×2)* | Focus search · clear search / exit search |
| Popup | `1` – `4` · `P` · `A` · `R` | Filter queue · Pause · Area capture · Refresh |
| Popup list | `↑` / `↓` · `Enter` · `Del` | Select row · Retry failed · Cancel active job |
| Figma plugin | `Alt + M` | Toggle Compact HUD strip / full panel |
| Sliders & inputs | `Double-click slider` · `Esc` | Reset to active default · revert invalid number/color draft |

---

## Install, Update & Remove

### First-time setup

1. Extract the complete **Send-to-Figma-1.5.1-Windows.zip** and run **Setup.exe** (per-user install, no administrator prompt).
2. Open `chrome://extensions` or `edge://extensions`, enable **Developer mode**, click **Load unpacked**, and select `%LOCALAPPDATA%\SendToFigma\app\extension`.
3. In **Figma Desktop**, open a file → **Plugins → Development → Import plugin from manifest…** → paste `%LOCALAPPDATA%\SendToFigma\app\figma-plugin\manifest.json`.
4. Launch **Send to Figma · Receiver** (auto-paired by Setup) and click **Отправить тестовое изображение** on the connection guide page.

### Update & Uninstall

- **Update:** Close the Figma receiver, run the new **Setup.exe** (supports in-place replacement even if hosts hold `app` open), click `↻` on the extension card, and reopen the plugin. Your queue, pairing token, and Figma layers are preserved.
- **Uninstall:** Remove via **Windows Settings → Apps → Installed apps → Send to Figma**, then remove the browser extension and Figma development plugin. Queue recovery data stays in `%LOCALAPPDATA%\SendToFigma\data` until removed manually.

---

## Local Security & Verification Scope

- Localhost helper binds only `127.0.0.1:47821` with separate random 256-bit tokens for native RPC and WebSocket pairing (`ws://localhost:47821/receiver`).
- No telemetry, remote servers, or clipboard monitoring. Never share installed `%LOCALAPPDATA%\SendToFigma` folders (they hold your local pairing key); share only the original release ZIP.
- **Honest verification boundary:** Windows executables are unsigned. Automated CI verifies Go unit tests/vet, Windows `Setup.exe` install/update/unlock/uninstall smoke, and real Chromium UI/image decoding with explicit extension/Figma API fixtures. Live **Figma Desktop**, **installed Chrome extension**, and **native ARM64 hardware** remain target-host checks.

---

## Source & Development

Requires **Node.js 22+** and **Go 1.24+** (for cross-compiling Windows binaries):

```sh
npm ci --ignore-scripts
go -C bridge test -mod=vendor ./...
go -C bridge vet -mod=vendor ./...
go -C installer test ./...
go -C installer vet ./...
npm run build
npm test
npm run check
npm run browser-check
npm run package
```

For UI-only asset bundling without a local Go toolchain: `node scripts/build.cjs --assets-only`. See [TESTING.md](TESTING.md) and [Actions](https://github.com/NasaatR/Send_to_Figma/actions) for exact check coverage.

Made by Nasaat
