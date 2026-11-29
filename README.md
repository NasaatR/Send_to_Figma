# Send to Figma

[Инструкция на русском](README.ru.md)

Send browser images directly into an ordered collection in Figma Desktop from the right-click menu or keyboard shortcut. Requires Windows 10/11 (x64 or ARM64), Chrome/Edge, and an editable Figma Design file — no Node.js, Python, Figma API token, or cloud relay needed for end users.

[Download Windows preview](https://github.com/NasaatR/Send_to_Figma/releases/tag/v1.4.0) · [Source repository](https://github.com/NasaatR/Send_to_Figma) · [Verification scope](TESTING.md)

---

## Purpose & Core Features

- **Ordered durable queue:** Click order is reserved before fetching (`2` concurrent capture pipelines, `1` image decoder, up to `200` pending jobs / `256 MiB` total / `20 MiB` per file). Original PNG/JPEG/GIF bytes are preserved; WebP/AVIF/SVG are rasterized cleanly (`<= 4096 px`).
- **Pinned destination safety:** New captures target the active collection; selecting other layers in Figma never diverts queued items. Failed insertions stay recoverable in place, and explicit **Reflow** restores sequence order (`Ctrl+Z` undoable).
- **Strict neutral monochrome (`R=G=B`) UI:** Pure achromatic light and dark surfaces across extension popup, setup page, in-page Shadow DOM overlays, and Figma plugin UI, with color reserved strictly for status, focus, and optional user accent.
- **Cohesive Settings & Layout controls:**
  - Segmented radio controls for Theme (`System`/`Light`/`Dark`), Density (`Compact`/`Comfortable`), and Layout Presets (`Grid`, `Strip`, `Compact`, `Board 0px`).
  - Instant `role="switch"` toggles for in-page feedback, OS notifications, and reduced motion.
  - Smooth sliders paired with **unbounded exact numeric inputs** (`px`, `%`, `мс`, `кол.`) + **double-click slider reset** (preserves text selection in numeric boxes and guards against save races).
  - Compact color pickers with `HEX`/`RGB`/`HSL` conversion and themed popovers for **UI Accent** and **Figma Caption Ink** (dark or light Figma canvas support).
- **Queue ergonomics:** Middle-truncated long filenames preserving extensions, live thumbnails (`<= 128 px`, `<= 12 KiB`), search, status filters, batch retry/cancel with confirmation, and one-click error/diagnostics copy.

---

## Settings Snapshot & Keyboard Shortcuts

- **One-click Copy / Paste / Promote Settings:** Export a clean, versioned (`schemaVersion: 1`), allowlisted JSON snapshot across extension and plugin panels (zero pairing tokens, URLs, or local paths). Paste or import snapshots with live validation, apply immediately, or **promote to local defaults** (`Сделать стандартом`) with separate Factory Reset (`Заводские`).

| Shortcut | Action |
|---|---|
| `Alt + Shift + A` | Capture screen area directly on the active tab |
| `Alt + Shift + P` | Pause / resume sending queue |
| `Alt + Click` *(in area mode)* | Snap and capture the element under the cursor |
| `/` *(in popup)* | Focus queue search (`Esc` clears search) |
| `Double-click slider` | Reset that parameter to its active default |

---

## Install, Update & Remove

### First-time setup

1. Extract the complete **Send-to-Figma-1.4.0-Windows.zip** and run **Setup.exe** (per-user install, no administrator prompt).
2. Open `chrome://extensions` or `edge://extensions`, enable **Developer mode**, click **Load unpacked**, and select `%LOCALAPPDATA%\SendToFigma\app\extension`.
3. In **Figma Desktop**, open your file → **Plugins → Development → Import plugin from manifest…** → paste `%LOCALAPPDATA%\SendToFigma\app\figma-plugin\manifest.json`.
4. Launch **Send to Figma · Receiver** (auto-paired by Setup) and click **Отправить тестовое изображение** on the opened connection page.

### Update & Uninstall

- **Update:** Close the Figma receiver, run the new **Setup.exe** (supports in-place replacement even if hosts hold `app` open), click `↻` on the extension card, and reopen the plugin. Your queue, pairing token, and Figma layers are preserved.
- **Uninstall:** Remove via **Windows Settings → Apps → Installed apps → Send to Figma**, then remove the browser extension and Figma development plugin. Queue recovery data stays in `%LOCALAPPDATA%\SendToFigma\data` until deleted manually.

---

## Local Data, Security & Boundaries

- Localhost helper binds only `127.0.0.1:47821` with separate random 256-bit tokens for native RPC and WebSocket pairing (`ws://localhost:47821/receiver`).
- No telemetry, remote server, or clipboard monitoring. Never share installed `%LOCALAPPDATA%\SendToFigma` folders (they contain your local key); share only the original release ZIP.
- **Honest verification boundary:** Windows executables are unsigned. Automated CI verifies Go unit tests/vet, Windows `Setup.exe` install/update/unlock/uninstall smoke, and real Chromium UI/image decoding with explicit extension/Figma API fixtures. Live **Figma Desktop**, **installed Chrome extension**, and **native ARM64 hardware** remain uncertified target-host boundaries.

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
