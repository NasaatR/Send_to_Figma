# Changelog

## 1.6.1

- **Release Alignment & Final Polish:** Synchronized source `extension/manifest.json` and `START-HERE.txt` to `1.6.1` (matching `package.json`), added automated manifest/header version parity checks in `scripts/check.cjs` and `tests/manifest.test.cjs`, and added `--assets-only` support to `scripts/check.cjs` for Go-free local UI verification while keeping strict PE/checksum enforcement in full builds and CI.
- **UI & Accessibility Polish:** Preserved keyboard focus inside `#facet-chips` across chip toggles in `extension/popup.js`, cleared lingering pre-collapse toasts when entering Compact HUD mode in `plugin/ui.js` so the `340×120 px` strip stays unobstructed, and aligned `receiver-integration.test.cjs` / `e2e.test.cjs` to skip only locally when the native Go helper has not been built while staying mandatory on GitHub Actions CI.
- **Documentation Polish:** Refreshed `README.md` and `README.ru.md` with release/CI/platform/license badges, structured feature and Settings Snapshot tables, complete shortcut reference, and `--assets-only` local dev instructions.

## 1.6.0

- **Quick-Filter Facet Chips, Queue Analytics & Smart Alerts (`extension/queue-core.js`, `popup`):** Added Eagle/Figscreen-inspired dynamic facet chips (`Оригиналы`, `Снимки`, `Уменьшено`, `Без получателя`, `Сбой сети`, `Блокировка`) with live counts, scoped batch retry/cancel (`Повторить видимые`), compact queue telemetry (capture mode mix + success rate %), proactive queue capacity warning (`>= 75%` of 200 jobs / 256 MiB), and contextual network-fallback / missing-receiver recovery banners.
- **Layout-Independent Shortcuts (`popup.js`):** Physical `Slash` key now focuses search even under an active Russian keyboard layout; added `[` / `]` to cycle visible facet chips and `0` to reset active search and facet filters.
- **Headless Chromium Verification & Bug Fixes:**
  - Fixed stale `"Загрузка очереди…"` initial empty placeholder remaining visible below loaded queue rows in `popup.html`.
  - Clamped color popover height and `top` coordinate safely on short `256 px` WCAG reflow viewports and made `.hsl-row` and `.diff-item` grids wrap/scale cleanly without clipping.
  - Preserved unsaved Figma Receiver Layout drafts when applying appearance-only JSON snapshots (`import-apply` now scopes updates precisely to present snapshot sections).
  - Added extension page `<link rel="icon">` and eliminated `/favicon.ico` 404 console errors; expanded `scripts/browser-check.cjs` to assert zero `console.error` / `pageerror` and zero horizontal/child overflow across Dark & Light themes and `320px` / `390px` / `780px` / `1440px` + `256px` viewports, open color popovers, dialogs, slider `dblclick` resets, and Copy/Paste JSON round-trips.

## 1.5.2

- **WCAG 2.2 AA accessibility, contrast & Windows High Contrast:** Fixed Light-theme `--good`/`--warn` badge text contrast and `contrastOnColor` (`0.179` luminance threshold) for `>= 4.5:1` AA compliance; added neutral `--control-border` (`>= 3.2:1` UI boundary contrast); enforced `>= 24×24 CSS px` target sizes across switches, range sliders, small buttons, compact radios, swatches, and HUD actions; added full `@media (forced-colors: active)` styles across extension, plugin, and Shadow DOM overlays; added `scroll-padding-top`/`scroll-margin-top` clearance under sticky Figma layout actions; promoted header brand titles to semantic `<h1>` and added `aria-keyshortcuts`, `aria-describedby` error linking, and dialog/HUD focus return.
- **Performance, reflow & listener lifecycle:** Prevented accidental mouse-wheel stepping on focused numeric inputs (`{ passive: false }` + `inputMode="decimal"`), added explicit `destroy()` timer/listener cleanup on `pagehide`, eliminated idle `requestAnimationFrame` repaints when `Alt` is not held in `chooseArea()`, cleared stationary `Alt` snap previews on window `blur`, paused hidden plugin WebSocket status polling, fixed baseline dirty-state revert detection across partial/legacy payloads, scaled `middleTruncate` to actual viewport width, and tightened `320 px` + `160%` reflow across tabs, segmented controls, HUD rows, and `setup.html`.
- **Docs & release verification:** Refreshed `README.md` / `README.ru.md` with concise snapshot Copy/Paste/Promote workflow and shortcut docs, and expanded `browser-check.cjs` to verify `24×24 px` targets, `160%` HUD overflow, and `setup.html` reflow.

## 1.5.1

- **Overlay-piercing image capture & instant `Alt` snap (`content.js`):** Right-click context capture and `Alt+Click` element snapping now pierce transparent sibling click-overlays and layered CSS backgrounds (`document.elementsFromPoint`) commonly used on visual galleries while ignoring interactive buttons/inputs, and holding/releasing `Alt` updates the snap outline immediately even while the cursor is stationary.
- **Settings & focus edge-case fixes:** Normalized `-0` to `+0`, added `Escape` revert on numeric slider inputs, preserved `committedValue` across uncommitted color preview edits so `Escape`/invalid blur cleanly restores the last saved color, focused the active `[tabindex="0"]` format radio when reopening color popovers, kept Figma receiver's appearance save badge clean across unrelated host errors, and immediately refreshed middle-truncated queue titles on appearance reset.

## 1.5.0

- **Figma Receiver Compact HUD Mode (`figma.ui.resize` + `Alt+M`):** Collapse the Figma receiver into a sleek `340×120 px` monochrome floating strip showing live connection state, target collection name, added/queued counts, Start/Stop, Reveal, and Quick Reflow—leaving your canvas unobstructed while persisting your view preference and auto-expanding cleanly if an error or setup prompt requires attention.
- **Power-User Queue Navigation & Shortcuts:** Added layout-independent queue shortcuts in the popup (`1–4` filters, `P` pause/resume, `A` area capture, `R` refresh, `↑`/`↓` row selection, `Enter` retry failed, `Delete` cancel row, double-`Esc` to clear and exit search) plus dynamic middle-truncation width scaling with `popupWidth`.
- **Actionable Error Diagnostics:** Categorizes common insertion/network/lock/pairing/size errors (`STFDiagnostics.classifyError`) with concise recovery hints in error banners and job tooltips, plus structured `errorCategory` tags in redacted diagnostics reports.
- **Snapshot Pre-Flight Diff & Merge/Replace Import:** Pasting or loading a settings JSON snapshot now previews exact changed parameters (`old → new` with units) and flags invalid fields before applying, defaulting to non-destructive **Merge** (preserving unmodified settings and `0`/`false`) with an optional full **Replace** toggle.
- **Settings & UX Hardening:** Fixed exact integer entry validity on stepped sliders (`numberEl.step = "1"` + dynamic rail step alignment), preserved keyboard reachability on custom layout presets (`tabIndex = 0` fallback), eliminated `deferClickGeometry` lag on keyboard slider arrows, added color input format auto-detection / `Escape` revert / popover `Tab` focus containment / HSL track fill sync, and tightened narrow `320 px` + `160%` UI scale reflow.

## 1.4.0

- **Strict neutral monochrome (`R=G=B`) UI across all surfaces:** Removed subtle slate/blue tint from light, dark, shadow-DOM feedback, area-capture veil, and installer `START-HERE.html` surfaces; synchronized `<meta name="color-scheme">` and dynamic CSS tokens.
- **Control semantics & cohesive settings:** Replaced mismatched `<select>` dropdowns for Theme, Density, and Layout Presets with keyboard-accessible segmented radio groups (`role="radiogroup"`), added instant `role="switch"` toggles (`pageFeedback`, `systemNotifications`, `reduceMotion`), and added a 4th zero-radius `Board` layout preset (`Доска`).
- **Sliders with unbounded exact numeric inputs & double-click reset:** Paired sliders with exact numeric inputs + units (`px`, `%`, `мс`, `кол.`) for layout (`columns`, `width`, `gap`, `padding`, `maxHeight`, `radius`, `captionSize`) and panel preferences (`uiScale`, `panelRadius`, `popupWidth`, `thumbSize`, `pollMs`). Double-clicking a slider thumb/track resets to the active default (preserving double-click text selection in numeric boxes and guarding against trailing `change`/autosave races), while numeric fields accept valid values beyond the rail sweet spot.
- **Compact themed color pickers:** Added `accentColor` (extension & plugin appearance) and `captionColor` (Figma caption ink for light or dark canvases) with clickable swatches, editable `HEX`/`RGB`/`HSL` input, format switcher, preset chips, HSL sliders, and viewport-clamped `Escape`-dismissible popovers.
- **One-click Copy, Paste/Import & Local Default Promotion:** Export/copy allowlisted `schemaVersion: 1` JSON snapshots (zero pairing tokens, paths, or private data), paste/import with live validation, promote settings to custom local defaults (`Сделать стандартом`), and restore factory defaults (`Заводские`).
- **Workflow upgrades:** Added global MV3 shortcuts (`Alt+Shift+A` area capture, `Alt+Shift+P` pause toggle), `Alt`-click DOM element snap in area capture, `/` quick queue search, middle-truncation for long filenames preserving extensions, one-click error copy on failed jobs, and tab-switch scroll reset.
- **CI modernization:** Upgraded GitHub Actions workflow steps to Node 24-compatible major versions.

## 1.3.1

- Fix Windows updates when a browser, Figma or another process holds the installed app directory open. If the directory swap is denied, update individual files at stable paths after backing up all affected originals.
- Roll back modified files and registration on failure; retain the backup if restoration is itself blocked. Queue, pairing and unrelated app files are preserved. Locked-file failures now explain how to retry without deleting data or requesting elevation.
- Reproduce real Windows directory/file locks in installer tests and update the actual Setup.exe with a process holding the app directory as its working directory.

## 1.3.0

- Replace the browser parent-window identity assumption with a per-launch channel in Figma UI/main messages; show startup/host timeouts instead of leaving an inert Start button.
- Setup provisions the installed receiver with its local pairing token. Existing queue/config are preserved; public packages keep the placeholder and contain no machine credentials.
- Auto-start and restore the collection on plugin launch, recover helper connections with a capped 8-second delay, and keep manual pairing as a collapsed fallback.
- Automatically accept first-use captures without a destination. If a default receiver is offline, new captures use the newly opened receiver; already assigned jobs and online destinations remain protected.
- Add one-click redacted diagnostics in Figma, popup and setup, a bounded persistent browser event log and a selectable clipboard fallback.
- Show preparation/waiting/confirmed insertion/errors on the website and clearer toolbar badges, independent of desktop notification settings.
- Exercise emitted UI/main together through a null-source host relay and real native transport, including reopen, queue drain, credential provisioning and privacy regressions.

## 1.2.2

- Fix Figma manifest import: declare `ws://localhost:47821` instead of the rejected IP literal. The receiver now uses the same hostname; helper binding and authentication remain unchanged.
- Add a built-manifest/receiver URL regression check and exercise real WebSocket delivery through localhost in native integration tests.
- Document updating after a failed manifest import; existing queue and pairing data are preserved.

## 1.2.1

- Fix intrinsic grid sizing that clipped long queue titles and right-hand controls inside the popup scroll area.
- Keep layout save/revert/reset controls visible in the Figma layout panel while scrolling.
- Avoid theme-change button background crossfades and capture stable light/dark QA screenshots.
- Browser checks now assert the popup scroll container itself has no hidden horizontal overflow.

## 1.2.0

- Compact image-first popup: consistent SVG controls, local thumbnails, search and active/error/history filters. Destination stays visible; unchanged polls preserve row identity and keyboard focus.
- At most two capture pipelines and one image decode at a time. Deferred reservations preserve click order; the receiver receives a compact status summary instead of full image history.
- Persistent queue pause; a leased insertion completes before pausing subsequent work.
- Atomic retry/cancel batches, explicit confirmation before cancellation/history cleanup, and protection for inflight insertions. Original destination and sequence remain frozen.
- Bounded preview files survive ACK/browser restart without embedding image bytes into status. History pruning removes stale previews. Source actions accept only HTTP(S) and remove credentials/query/fragment.
- Grid, Strip and Compact layout presets edit drafts; saving and explicit reflow remain separate.
- GitHub source, Windows/Linux checks, Windows installer/native smoke, actual Chromium UI/image smoke with explicit API fixtures, and versioned preview-release packaging.
- No Figma Desktop or ARM64 runtime certification; executables remain unsigned.

## 1.1.0

- Native Windows Setup.exe replaces the PowerShell installation path. Installs the helper, extension and Figma receiver at stable per-user paths and provides Windows Apps uninstallation.
- Staged installation verifies payload hashes; registration failure restores the previous application. Existing queue and pairing data remain intact.
- Guided connection page with copyable Figma manifest path, pairing, separate component status, real test image and a sanitized connection report.
- Automatically restart a crashed helper after a failed connection attempt. Never blindly replay an uncertain HTTP operation.
- Receiver retries connection with bounded delay, ignores stale sockets and rejects deliveries for another collection. Duplicate active collection IDs cannot take over the receiver; damaged payloads become actionable errors without blocking later images.
- Recheck locked/deleted destinations after asynchronous image decoding; reveal the pinned collection on its actual page.
- Compile the Figma sandbox bundle for ES2017, embed executable versions and asInvoker manifests, and use one product version source.
- Preserve the last confirmed settings if Figma settings storage fails.
- Preserve existing Russian UI, add the requested product credit and simplify English/Russian installation instructions.
- Add focused regression tests, installer rollback tests and a portable CI configuration. See TESTING.md for actual execution evidence.

## 1.0.0

Initial local browser extension, native queue and Figma receiver with ordered image collection, area capture and configurable layout.
