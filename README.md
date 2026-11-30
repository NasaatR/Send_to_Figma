# Send to Figma

[Инструкция на русском](README.ru.md)

Send browser images directly into an ordered collection in Figma Desktop via right-click menu or keyboard shortcut. Requires Windows 10/11 (x64 or ARM64), Chrome/Edge, and an editable Figma Design file — no Node.js, Python, Figma API token, or cloud relay needed.

[Download Windows preview (v1.6.0)](https://github.com/NasaatR/Send_to_Figma/releases/tag/v1.6.0) · [Source repository](https://github.com/NasaatR/Send_to_Figma) · [Verification scope](TESTING.md)

---

## Core Capabilities

- **Ordered, crash-safe queue:** Reserves sequence numbers on click (`2` concurrent fetch pipelines, `1` decoder, up to `200` jobs / `256 MiB` queue / `20 MiB` per file). Preserves original PNG/JPEG/GIF bytes; rasterizes WebP/AVIF/SVG cleanly (`<= 4096 px`).
- **Overlay-piercing capture:** Context menu and `Alt+Click` snap resolve hidden `<img>` and layered CSS backgrounds beneath transparent click-overlays (`elementsFromPoint`, skipping buttons/inputs), while holding `Alt` shows an instant stationary preview and resets cleanly on window blur.
- **Pinned destination safety:** New captures target the active collection; selecting other layers in Figma never diverts queued jobs. Failed cards stay recoverable, and manual **Reflow** (`Ctrl+Z` undoable) restores sequence order.
- **Compact HUD Mode in Figma (`Alt+M`):** Collapse the Figma Receiver into a `340×120 px` floating monochrome strip with connection state, target name, live counters, Start/Stop, Reveal, and Quick Reflow—auto-expanding on errors and keeping keyboard focus anchored.
- **Strict monochrome (`R=G=B`) & WCAG 2.2 AA polish:** Pure neutral light/dark/forced-colors surfaces, `>= 4.5:1` text & `>= 3:1` control-border contrast, `>= 24×24 px` interactive targets, sticky-header `scroll-padding-top`, and `320 px` + `160%` UI scale reflow.
- **Precision controls:** Segmented `radiogroup` presets (`Grid`, `Strip`, `Compact`, `Board 0px`), `role="switch"` toggles, wheel-safe unbounded integer inputs paired with **double-click slider reset** (`Esc` draft revert), and `HEX`/`RGB`/`HSL` color pickers.
- **Actionable queue, facet chips & analytics:** Width-adaptive middle-truncated filenames preserving extensions, local thumbnails (`<= 128 px`), search, instant facet chips (`Оригиналы`, `Снимки`, `Уменьшено`, `Без получателя`, error categories) with scoped retry/cancel, live success-rate/mode breakdown, proactive queue capacity & network-fallback alerts, and one-click redacted diagnostics export.

---

## Settings Snapshot Workflow (Copy / Paste / Promote)

Export and share UI/layout configurations cleanly across extension popup, Figma plugin, and versions (`schemaVersion: 1`, strictly zero pairing tokens, filesystem paths, or URLs):

1. **Copy (`Скопировать`) / Export (`JSON`):** Copies a clean, allowlisted snapshot including explicit `0`/`false` values and units (marked `saved` or `preview`).
2. **Paste / Load (`Вставить`):** Displays a live **pre-flight diff** (`old → new` with units) and highlights any invalid fields before applying.
3. **Merge vs. Replace:** Defaults to non-destructive **Merge** (preserves untouched local settings); check **Заменить отсутствующие поля базовыми** for a full **Replace**.
4. **Promote Default (`Сделать стандартом`) / Factory Reset (`Заводские`):** Save the imported or current values as your local reset baseline across reloads, or restore factory defaults anytime.

---

## Keyboard Shortcuts

| Context | Shortcut | Action |
|---|---|---|
| Browser (global) | `Alt + Shift + A` | Capture screen area on active tab |
| Browser (global) | `Alt + Shift + P` | Pause / resume sending queue |
| Area capture | `Alt` / `Alt + Click` · `Esc` | Stationary snap preview / capture element · cancel |
| Popup | `/` *(EN/RU)* · `Esc` *(×2)* | Focus search · clear search / exit search |
| Popup | `1`–`4` · `[` / `]` · `0` | Queue tabs · cycle facet chips · reset search & facets |
| Popup | `P` · `A` · `R` | Pause · Area capture · Refresh |
| Popup list | `↑` / `↓` · `Enter` · `Del` | Select row · Retry failed · Cancel active job |
| Figma plugin | `Alt + M` | Toggle Compact HUD strip / full panel |
| Sliders & inputs | `Double-click slider` · `Esc` | Reset to active default · revert invalid number/color draft |

---

## Install, Update & Uninstall

### First-time setup

1. Extract the complete **Send-to-Figma-1.6.0-Windows.zip** and run **Setup.exe** (per-user install, no administrator prompt).
2. Open `chrome://extensions` or `edge://extensions`, enable **Developer mode**, click **Load unpacked**, and select `%LOCALAPPDATA%\SendToFigma\app\extension`.
3. In **Figma Desktop**, open a file → **Plugins → Development → Import plugin from manifest…** → paste `%LOCALAPPDATA%\SendToFigma\app\figma-plugin\manifest.json`.
4. Launch **Send to Figma · Receiver** (auto-paired by Setup) and click **Отправить тестовое изображение** on the connection guide page.

### Update & Uninstall

- **Update:** Close the Figma receiver, run the new **Setup.exe** (handles in-place file replacement even if hosts hold `app` open), click `↻` on the extension card, and reopen the plugin. Queue, pairing token, and Figma layers stay intact.
- **Uninstall:** Remove via **Windows Settings → Apps → Installed apps → Send to Figma**, then remove the browser extension and Figma development plugin. Queue data stays in `%LOCALAPPDATA%\SendToFigma\data` until removed manually.

---

## Local Security & Verification Scope

- Localhost helper binds strictly to `127.0.0.1:47821` with separate random 256-bit tokens for native RPC and WebSocket pairing (`ws://localhost:47821/receiver`).
- No telemetry, external relay, or clipboard monitoring. Never share installed `%LOCALAPPDATA%\SendToFigma` folders (they contain your local pairing token); distribute only the original release ZIP.
- **Verification boundary:** Windows binaries are unsigned. CI checks Go tests/vet, Windows `Setup.exe` install/update/lock/uninstall smoke, and real Chromium UI/decoding/reflow checks with explicit extension/Figma fixtures. Live **Figma Desktop**, **installed Chrome extension**, and **native ARM64 hardware** remain target-host checks.

---

## Source & Development

Requires **Node.js 22+** and **Go 1.24+** (for Windows binaries & native integration tests):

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

For UI-only asset bundling without a local Go toolchain: `node scripts/build.cjs --assets-only`. See [TESTING.md](TESTING.md) and [Actions](https://github.com/NasaatR/Send_to_Figma/actions).

Made by Nasaat
