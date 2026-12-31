# StitchLab
An interactive, kid-friendly and advanced-friendly curve stitching playground inspired by Mary Everest Boole, focused on geometric pattern discovery, animated thread construction, and export-ready design workflows.

## App Script Ownership (Current)

The runtime is loaded in deterministic order from stitchlab.html, and ownership is currently organized as follows.

| Load order | Script | Primary ownership | Notes |
| --- | --- | --- | --- |
| 1 | js/app/piper-bridge.js (module) | Prebuilt narration audio bridge registration (`window.stitchlabPiperTts`) | Resolves narration text to static audio assets via `assets/audio/narration/manifest.json`. |
| 2 | js/app/tts.js | Shared narration speech adapter (prebuilt-audio first with offline-safe fallback) | Central voice/runtime contract for all app TTS entry points. |
| 3 | js/app/onboarding.js | Onboarding state, overlays, hint/tour flow, onboarding narration controls | Keeps onboarding-specific UI behavior isolated from core drawing logic. |
| 4 | js/app/experience-library.js | Experience metadata/config catalog | Source of experience labels/content metadata used by runtime and UI. |
| 5 | js/app/narration.js | About-page narration extraction, iframe allowlist, narration bridge helpers | Handles doc-path safety and narration text exchange. |
| 6 | js/app/state-url-persistence.js | URL schema, sanitizers, per-experience state serialization and hydration helpers | Canonical place for state shape and normalization logic. |
| 7 | js/app/platform-services.js | Runtime packaging adapter (`web`/`tauri-desktop`/`tauri-mobile`) for native-sensitive file operations | Owns `saveFile`, `openFile`, `exportAndShare`, and runtime detection contract for feature modules. |
| 8 | js/app/pattern-library.js | Pattern library persistence and schema normalization (IndexedDB runtime adapter + deploy-target bridge surface) | Owns save/load records, discovery seeding/upserts, and import/export JSON payloads. |
| 9 | js/app/experience-runtime.js | Global runtime orchestration, theme/audio state, experience switching, shared visibility rules | Owns cross-experience lifecycle coordination. |
| 10 | js/app/stitching-core.js | Stitching geometry, point computation, frame fitting, thread drawing, animation rendering | Canonical stitching render/animation engine. |
| 11 | js/app/triangula.js | Triangula geometry, timeline, static/animated rendering | Experience-specific implementation. |
| 12 | js/app/squarus.js | Squarus polyomino generation, sequencing, layout/animation helpers | Experience-specific implementation. |
| 13 | js/app/mashrabiya.js | Mashrabiya geometry, fill classification, timeline, static/animated rendering | Experience-specific implementation. |
| 14 | js/app/export.js | Export modals, naming normalization, SVG/guide/zip generation | Export-only workflow and asset builders. |
| 15 | js/app/acknowledgments.js | Acknowledgments modal flow and stage renderer, plus currently coupled wiring/helpers needed by that flow | This file is intentionally in a mixed-ownership state right now because that is the known passing configuration. |
| 16 | js/app/sewing-cards.js | Sewing cards modal runtime, card deck navigation, and PDF.js viewer lifecycle/render state | Owns card image + PDF sync behavior, modal open/close lifecycle, and sewing-cards debug telemetry. |
| 17 | js/app/ui-wiring.js | Shared DOM event wiring and startup initialization | Wires controls/events and bootstraps initial runtime state. |

## Development Notes

### 1) Current stability boundary

- The known-green baseline currently depends on a mixed-ownership state in js/app/acknowledgments.js.
- Until a targeted follow-up refactor lands with full regression coverage, treat js/app/acknowledgments.js as a stability-sensitive module.

### 2) Safe refactor workflow for module moves

- Move in very small batches (one function group or one listener cluster at a time).
- After each batch, run diagnostics on touched files and then run tests/e2e/stitchlab.regressions.spec.js.
- Prefer mechanical moves (copy then delete) over rewrites, and preserve script load order expectations.
- If a move introduces broad regressions, revert to the last passing baseline first, then narrow scope.

### 3) Practical ownership guidance

- Keep experience-specific math/render logic in its experience module (triangula.js, squarus.js, mashrabiya.js).
- Keep export surface area in export.js.
- Keep URL/state normalization in state-url-persistence.js.
- Keep pure runtime orchestration in experience-runtime.js.
- Keep DOM wiring and startup sequence in ui-wiring.js unless a flow is tightly coupled and proven to require local ownership.

### 4) Verification gate for ownership edits

- Required gate before merging ownership refactors:
	1. No diagnostics in changed files.
	2. All Playwright regressions in tests/e2e/stitchlab.regressions.spec.js passing.
	3. Updated ownership notes in this README if boundaries changed.

![E2E Playwright](https://github.com/jburb/curve_stitcher/actions/workflows/e2e-playwright.yml/badge.svg)](https://github.com/jburb/curve_stitcher/actions/workflows/e2e-playwright.yml)

## E2E Regression Tests (Playwright)

This repository includes dev-only Playwright tests for repeatable regression coverage.

Current covered checks:

| Category | Covered regression check |
| --- | --- |
| URL & Experience State | Stitching shape selection persists to URL and survives refresh. |
| Export & Download | SVG export flow opens/closes correctly and does not throw the export failure alert. |
| URL & Experience State | Squarus squares selection snaps pieces placed to max for that polyomino set. |
| URL & Experience State | Experience switching updates visible control groups correctly. |
| Onboarding & Splash | Onboarding tour uses stitching-only intro and startup opt-out control. |
| Onboarding & Splash | Onboarding autoplay preference and hear-all stop-all flow work across reloads. |
| Onboarding & Splash | Paramless splash continue routes onboarding autoplay narration through Piper bridge. |
| Onboarding & Splash | Paramless splash shows random tip preview and opens startup tips modal from preview link. |
| Onboarding & Splash | Paramless splash continue still starts onboarding after opening startup tips modal. |
| Narration & Audio | Prebuilt narration playback succeeds when clip is available. |
| Narration & Audio | Prebuilt narration manifest covers all splash onboarding and about narration texts. |
| Controls & Interaction | Basic and advanced shared controls stay in sync. |
| Controls & Interaction | Advanced hole limit selector supports 144 and 1024 with clamping. |
| Controls & Interaction | Advanced stitch-by help is collapsed by default and expandable. |
| Controls & Interaction | Thread add controls stop at max thread cap. |
| Controls & Interaction | Advanced formula input syncs immediately to basic formula input. |
| Controls & Interaction | Stitching active-connection overlay shows displayed pair and persists on pause. |
| Controls & Interaction | Stitching active-thread overlay shows non-styling playback values. |
| Controls & Interaction | Basic palette custom dropper applies selected thread color. |
| About & Acknowledgments | Acknowledgments viewer opens from about controls and cycles styles by line. |
| About & Acknowledgments | Acknowledgments viewer opens from About actions. |
| About & Acknowledgments | Viewing all acknowledgments unlocks acknowledgments song in picker. |
| About & Acknowledgments | Sewing cards viewer opens from About actions and defaults to series 1 card 0 page 34. |
| About & Acknowledgments | Sewing cards image navigation is independent from PDF page navigation. |
| Controls & Interaction | Advanced pane stays open during thread-card interactions. |
| Controls & Interaction | Advanced thread-card drag reorders stack, keeps picker order synced, and persists via URL. |
| Controls & Interaction | First thread card can be dragged downward to reorder. |
| Controls & Interaction | Thread-card reorder is disabled when only one thread exists. |
| Controls & Interaction | Kid thread picker selection does not reorder thread stack. |
| Controls & Interaction | Advanced pane stays open for top and lower control bars, closes on canvas click. |
| Controls & Interaction | Squarus basic and advanced squares controls stay synchronized. |
| Mobile & Input Resilience | Slider touchmove events are not canceled by global handlers. |
| Mobile & Input Resilience | Playback remains operable after orientation-style viewport changes. |
| Mobile & Input Resilience | Mobile layout baseline remains usable at phone viewport. |
| Mashrabiya Geometry | Mashrabiya debug SVG export closes sequence stitch paths. |
| Mashrabiya Geometry | Mashrabiya fold 8 classification and fills match expected point IDs and area coverage. |
| Mashrabiya Geometry | Mashrabiya fold 8 and 12 fills are invariant to debug-label toggle. |
| Stitch Routing & Formula | List type variants produce the expected stitch routing. |
| Stitch Routing & Formula | Paramless sequence randomization is ordered and yields at least three segments. |
| Stitch Routing & Formula | Paramless randomization does not choose star frame shape. |
| Stitch Routing & Formula | Start hole is hidden and ignored for list modes. |
| Stitch Routing & Formula | Start hole affects only addition mode threads. |
| Stitch Routing & Formula | Hole number rotation remaps labels and stitch targeting for add, multiply, and Holes list modes. |
| Stitch Routing & Formula | Formula mode uses evaluated values as absolute target holes. |
| Stitch Routing & Formula | Formula constant target is not interpreted as add-by. |
| Stitch Routing & Formula | Formula validity accepts whitespace expression and keeps it valid. |
| Stitch Routing & Formula | Formula validity rolls back invalid input to last valid or default fallback. |
| Stitch Routing & Formula | Formula validity feedback is delayed while typing. |
| Stitch Routing & Formula | Invalid formula does not serialize to URL and resolves to fallback on commit. |
| Discovery & Pattern Library | Stitching discovery candidates unlock their corresponding discovery cards. |
| Discovery & Pattern Library | Square discovery candidates are constrained to square and circle frames. |
| Discovery & Pattern Library | Pattern library supports save rename and delete for user patterns. |
| Discovery & Pattern Library | Saved user patterns are alpha-sorted. |
| Discovery & Pattern Library | Pattern save and edit allow parentheses and colon chars in names and descriptions. |
| Discovery & Pattern Library | Deleting a matching saved pattern does not corrupt discovered pattern records. |
| Discovery & Pattern Library | Pattern save and edit block profanity and JSON-like text. |
| Discovery & Pattern Library | Pattern library import restores exported user pattern records. |
| Discovery & Pattern Library | Pattern library import accepts file-origin pattern URLs from exported JSON. |
| Discovery & Pattern Library | Single-pattern export produces stitchlab.pattern payload. |
| Discovery & Pattern Library | Single-pattern import accepts stitchlab.pattern JSON payload. |
| Discovery & Pattern Library | Pattern library import rename conflict prompt can apply imported rename. |
| Discovery & Pattern Library | Pattern detail load restores saved stitching state to app controls. |
| Discovery & Pattern Library | Pattern detail load for user patterns preserves currently active song and tempo. |
| Discovery & Pattern Library | Pattern detail load for discovery patterns performs navigation and can reset playback position. |
| Discovery & Pattern Library | Pattern save preview and saved load respect border and hole-number toggles. |
| Discovery & Pattern Library | Pattern detail export flow uses pattern name for filename and creates a download blob. |
| Discovery & Pattern Library | Pattern detail maker ZIP forces hole numbers, respects border toggle, and includes pattern description in guide. |
| Discovery & Pattern Library | Locked discovery cards keep view action disabled and do not open detail modal. |
| Runtime Safety & Contracts | Core interaction sweep does not raise runtime reference/type errors. |
| About & Acknowledgments | Acknowledgments viewer autoplay lifecycle resets cleanly across reopen. |
| URL & Experience State | Triangula URL state roundtrip persists key controls on reload. |
| URL & Experience State | Squarus URL state roundtrip persists key controls on reload. |
| URL & Experience State | Mashrabiya URL state roundtrip persists key controls on reload. |
| Export & Download | Export fallback path works when JSZip is unavailable. |
| Squarus Determinism | Squarus seeded piece sequencing is deterministic for fixed seed. |
| Runtime Safety & Contracts | Runtime load-order contract exposes required global functions. |
| Narration & Audio | About narration uses paragraph text and excludes figure captions. |
| Narration & Audio | About narration resolves from file even when the About panel was never opened. |
| Narration & Audio | About narration text hashes resolve to prebuilt manifest clips. |
| Narration & Audio | About narration hash remains manifest-aligned after about iframe cache priming. |
| Narration & Audio | About and onboarding Hear this buttons include speaker icon. |

### Run Locally

1. Install dependencies:
	- `npm install`
1. Generate/update prebuilt narration manifest (and optionally audio clips):
	- `npm run setup:tts:prebuilt:manifest` (manifest only)
	- `npm run setup:tts:prebuilt` (manifest + audio via local `piper` CLI)
2. Install Playwright browser (Chromium):
	- `npm run test:e2e:install`
3. Run tests:
	- `npm run test:e2e`

For manual app checks in a browser, serve the workspace over HTTP (do not open `stitchlab.html` via `file://`):
- `python3 -m http.server 4173 --bind 127.0.0.1`
- open `http://127.0.0.1:4173/stitchlab.html`

Why this matters:
- The sewing-cards PDF viewer uses PDF.js worker loading and fetches PDF assets; these can fail or behave inconsistently under `file://`.
- Other fetch-based assets can also be impacted by browser local-file security restrictions.

Optional:
- Headed run: `npm run test:e2e:headed`
- Interactive UI mode: `npm run test:e2e:ui`

### Startup splash policy and last-pattern restore

- Startup splash preference is stored in `localStorage` key `stitchlab.startupSplashPolicy.v1`.
- `splashMode` supports:
  - `always`: show startup splash each app launch.
  - `disabled`: skip startup splash on launch.
- The same key persists `lastOpenedPatternRef` and `lastOpenedAt` for splash "Load last pattern" restore.

## Tauri Desktop (Phase 0)

This repo now includes a Tauri v2 shell under `src-tauri/` for desktop packaging work.

Prerequisites:
- Rust toolchain installed (`rustup`, `cargo`, `rustc`)
- Node dependencies installed (`npm install`)

Linux system packages (Debian/Ubuntu/Pop!_OS):
- `sudo apt update`
- `sudo apt install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev`

If Tauri build fails with `gdk-3.0` or `pkg-config` errors, install the packages above and retry.

Commands:
- `npm run tauri:dev`
	- starts a local static server at `http://127.0.0.1:4173`
	- launches StitchLab in a Tauri desktop window
- `npm run tauri:build`
	- builds desktop artifacts using a generated frontend dist snapshot (`.tauri-dist/`)
- `npm run tauri:build -- --bundles deb`
	- Linux unsigned smoke artifact build (Debian package)

Notes:
- No frontend bundling step is required for this app currently (`npm run build:web` is a no-op helper used by Tauri build hooks).
- `npm run prepare:tauri:dist` copies required static frontend assets into `.tauri-dist/` and excludes test/report folders from packaged output.
- Tauri desktop permissions currently include core + dialog + filesystem defaults (`src-tauri/capabilities/default.json`).
- Sewing cards PDF runtime diagnostics can be inspected with `window.getSewingPdfDiagnosticsSnapshot()` in DevTools.
- Packaged-runtime error diagnostics are stored in `localStorage` key `stitchlab.packagedRuntimeErrors.v1` and can be inspected with `window.getPackagedRuntimeErrorLog()`.

Build output and initial desktop test:
- Binary path (Linux): `src-tauri/target/release/app`
- Debian bundle path: `src-tauri/target/release/bundle/deb/*.deb`
- Quick smoke run:
	1. `npm run tauri:build -- --bundles deb`
	2. Launch `src-tauri/target/release/app`
	3. Verify startup splash flow, export modal save, pattern library import/export, and sewing cards PDF navigation.

### What's New GIF Generation (Repeatable)

You can programmatically generate GIF demos for the highlighted feature list and assemble them into a "What's New" page with per-feature notes.

Files involved:
- `docs/whats-new/manifest.json`
	- Source-of-truth list for featured items.
	- Each item declares `id`, `scenario`, `title`, `note`, and target `gif` path.
- `scripts/capture-whats-new.mjs`
	- Uses Playwright to run deterministic capture scenarios.
	- Before capture begins, uses app UI controls to disable onboarding autoplay and reuses that persisted state for all scenarios.
	- Renders a demo cursor overlay and animates movement/click/type interactions so GIFs clearly show user-like input during scripted flows.
	- Records short per-feature videos, then converts each to GIF with `ffmpeg`.
	- Writes GIF output under `docs/whats-new/gifs/`.
	- Deletes intermediate videos by default after successful GIF conversion (to reduce disk usage).
- `scripts/build-whats-new.mjs`
	- Builds `docs/whats-new/index.html` and `docs/whats-new/README.md` from the manifest.
	- Annotates each GIF with the matching note text from the manifest.

Commands:
- `npm run whats-new:capture`
	- Runs scripted captures + GIF conversion.
	- Full run behavior: clears and rebuilds all `docs/whats-new/gifs/` assets.
	- Partial run behavior: when filters are provided, preserves existing GIFs and only regenerates selected items.
- `npm run whats-new:capture -- --list-items`
	- Shows the current capture item list (`id`, `scenario`, GIF path, file existence) without recording anything.
- `npm run whats-new:capture -- --only thread-reordering-advanced-pane`
	- Regenerates a single item by id (can pass multiple comma-separated ids).
- `npm run whats-new:capture -- --scenario formula-mode-improvements`
	- Regenerates items by scenario name.
- `npm run whats-new:capture -- --only-missing`
	- Captures only items whose GIF output file is currently missing.
- `npm run whats-new:reorder`
	- Prints the current What's New order and prompts for a new comma-separated order (numbers or ids).
- `npm run whats-new:reorder -- --list-only`
	- Prints the current order only.
- `npm run whats-new:build`
	- Rebuilds the "What's New" HTML/Markdown pages from manifest + generated assets.
- `npm run whats-new:generate`
	- Full pipeline (`capture` then `build`).

Requirements:
- `ffmpeg` must be available on PATH.
- Playwright browser installed (`npm run test:e2e:install`).

Optional environment overrides:
- `WHATS_NEW_URL`
	- App URL to capture from (default: `http://127.0.0.1:4173/stitchlab.html`).
- `WHATS_NEW_GIF_FPS`
	- GIF frame rate (default: `10`).
- `WHATS_NEW_GIF_WIDTH`
	- GIF width in pixels (default: `1200`).
- `WHATS_NEW_GIF_SLOWDOWN`
	- Playback slowdown multiplier applied before GIF conversion (default: `1.35`).
- `WHATS_NEW_TRIM_START_SECONDS`
	- Optionally trims this many seconds from the start of each captured clip before GIF encoding (default: `0`).
	- Use `1` to hide first-second flash-of-unstyled-content artifacts in generated GIFs.
- `WHATS_NEW_KEEP_VIDEOS`
	- Set to `1` (or `true`) to keep per-scenario videos in `docs/whats-new/videos/` after conversion (default: videos are removed).
- `WHATS_NEW_ONLY`
	- Comma-separated item ids to capture selectively (same effect as `--only`).
- `WHATS_NEW_SCENARIOS`
	- Comma-separated scenario names to capture selectively (same effect as `--scenario`).
- `WHATS_NEW_REORDER`
	- Comma-separated ids or positions for non-interactive ordering in `whats-new:reorder`.
- `WHATS_NEW_PROMPT_DESCRIPTIONS`
	- Set to `1` (or `true`) to prompt for a more user-friendly description per item during `whats-new:build`.
	- Press Enter to keep the existing item note (the completed-milestone text already in `manifest.json`).
- `WHATS_NEW_SHOW_CURSOR`
	- Set to `0` (or `false`) to disable the demo cursor overlay during capture (default: enabled).
- `WHATS_NEW_CURSOR_MOVE_MS`
	- Base cursor movement duration in milliseconds before distance scaling (default: `280`).
- `WHATS_NEW_CURSOR_STEP_PX`
	- Approximate cursor animation granularity in pixels per step (default: `20`).
- `WHATS_NEW_CURSOR_POST_ACTION_MS`
	- Pause duration in milliseconds after each cursor-driven action (default: `100`).
- `WHATS_NEW_CURSOR_TYPE_DELAY_MS`
	- Per-character typing delay in milliseconds for text inputs (default: `28`).
- `WHATS_NEW_CURSOR_CLICK_HOLD_MS`
	- Press-and-hold duration in milliseconds for click gestures (default: `55`).

Maintenance notes:
- To add or remove showcased features, update `docs/whats-new/manifest.json` and rerun `npm run whats-new:generate`.
- To reorder showcased features without touching GIFs, run `npm run whats-new:reorder`, then `npm run whats-new:build`.
- To refresh only one new/changed GIF, run `npm run whats-new:capture -- --only <item-id>`, then `npm run whats-new:build`.
- Keep scenario IDs stable where possible so generated asset filenames remain predictable.

### Packaging Safety Guardrails

- Playwright is in `devDependencies` only.
- Tests are isolated under `tests/e2e/`.
- Local test artifacts are ignored via `.gitignore`:
  - `node_modules/`
  - `playwright-report/`
  - `test-results/`

This setup does not change runtime app behavior and should not be included in mobile/desktop packaged artifacts.

### Prebuilt Narration Audio Contract

- All app narration routes through js/app/tts.js and first attempts static clip playback through `window.stitchlabPiperTts`.
- `window.stitchlabPiperTts` resolves clips from `assets/audio/narration/manifest.json` using normalized text SHA-256 keys.
- If a matching clip is missing (or fails to play), StitchLab automatically falls back to Web Speech synthesis.
- Runtime flow:
	- narration text is normalized (`collapse whitespace + trim`)
	- normalized text is hashed with SHA-256
	- hash is looked up in the manifest
	- mapped clip is played from `assets/audio/narration/clips/`
	- fallback to Web Speech is used only if manifest lookup or clip playback fails

### Prebuilt Narration Assets

- Build script: `scripts/build-prebuilt-narration.mjs`.
- CLI reference: `https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/CLI.md`
- Install prerequisite: `pip install piper-tts`
- Voice model is downloaded on demand by Piper into `assets/audio/narration/voices/` when needed.
- Commands:
	- `npm run setup:tts:prebuilt:manifest` generates only `assets/audio/narration/manifest.json`.
	- `npm run setup:tts:prebuilt` generates/refreshes WAV clips in `assets/audio/narration/clips/` using `python3 -m piper`.
	- `npm run setup:tts:prebuilt:force` regenerates all clips.
- Manifest lookup format:
	- `textHash` is computed from normalized narration text (collapse whitespace + trim).
	- each clip entry points to a static file path under `assets/audio/narration/clips/`.
	- clip entries include `source`, `textHash`, `charCount`, and `preview` for easier auditing.

### Adding Or Updating Narration Audio

- Voice model setup (download on demand):
	- install Piper CLI package (`pip install piper-tts`)
	- run `npm run setup:tts:prebuilt` and Piper will download required voice assets into `assets/audio/narration/voices/` if missing

- Default incremental behavior (only new blocks):
	- run `npm run setup:tts:prebuilt`
	- the generator skips existing clip files by hash filename
	- only newly introduced narration text hashes generate new `.wav` files
- Manifest-only refresh (no audio generation):
	- run `npm run setup:tts:prebuilt:manifest`
	- useful when validating coverage before generating audio
- Full rebuild:
	- run `npm run setup:tts:prebuilt:force`
	- regenerates all clips regardless of existing files
- If narration text changes in code/docs:
	- changed text produces a new SHA-256 hash and therefore a new clip filename
	- old clip files remain until manually cleaned up
- Orphaned clip cleanup:
	- `npm run setup:tts:prebuilt:prune` shows clip files that are not referenced by the manifest (dry run)
	- `npm run setup:tts:prebuilt:prune:apply` deletes those orphaned files

### Narration Integrity Tests

- Playback path test confirms prebuilt clip playback succeeds when a clip exists.
- Manifest integrity test verifies:
	- every expected narration text hash exists in the manifest
	- no stale manifest hashes remain after narration text changes
	- each manifest `source` still maps to a matching hash in the current source text

### Narration Troubleshooting

- If `window.stitchlabPiperTts` is undefined, hard-refresh `stitchlab.html` after pulling latest changes.
- If `window.stitchlabPiperTts.getStatus().lastError` is populated, static clip lookup/playback failed and narration should fall back to browser speech.
- If clips are missing, run `npm run setup:tts:prebuilt` and verify audio files exist under `assets/audio/narration/clips/`.
- `localhost`, `127.0.0.1`, and `0.0.0.0` are treated as different browser origins; stale cache on one host can make narration appear outdated while another host shows latest behavior.

## Adding A New Experience (Example: Zoobaz)

This section describes the practical steps for adding a new experience named zoobaz, using the current architecture and load order.

### 1) Files to create

- Create js/app/zoobaz.js
	- Ownership: all zoobaz-specific geometry, timeline, static draw, and animation behavior.
	- Typical public functions expected by runtime routing:
		- drawZoobazStatic()
		- animateZoobaz()
		- runZoobazAnimationFrame(event)
		- syncZoobazControls()
	- Keep helper math/internal routines local to this file.

- Create docs/about/zoobaz.html
	- About page content shown in the experience info panel.
	- Keep paragraph text narration-friendly (narration extraction prioritizes paragraph content).

- Optional create: assets/images/experience_title_zoobaz.svg
	- If you want a custom stitched title path in-canvas.

### 2) Files to modify (required)

- Modify stitchlab.html
	- Add script include for js/app/zoobaz.js in the app script block (before ui-wiring.js).
	- Add zoobaz control elements (basic and/or advanced) with unique IDs if zoobaz has dedicated controls.
	- Add DOM variable bindings for new zoobaz controls in the bottom script variable section.

- Modify js/app/experience-library.js
	- Add a zoobaz entry to EXPERIENCE_LIBRARY with:
		- id, title, infoTitle, infoText
		- aboutHtmlPath: docs/about/zoobaz.html
		- uiProfile describing allowedShapes, fixedShape, control visibility, and palette mode
		- optional titleFontFamily and titleSvgPath

- Modify js/app/experience-runtime.js
	- Route experience behavior and visibility policy for zoobaz:
		- applyBasicControlPolicy / applyAdvancedControlPolicy visibility for zoobaz controls
		- applyExperienceUiPolicy hooks to call syncZoobazControls when active
		- setCurrentExperience and related orchestration where existing experiences are enumerated
		- default song mapping in getDefaultSongIdForExperience if zoobaz uses a specific track
	- Add any zoobaz unlock/access policy if it should be gated like Mashrabiya.

- Modify js/app/stitching-core.js
	- Extend drawStatic() routing so currentExperienceId === zoobaz calls drawZoobazStatic().
	- Extend animateStitch() routing so currentExperienceId === zoobaz calls animateZoobaz().

- Modify js/app/state-url-persistence.js
	- If zoobaz has stateful controls, add URL keys in URL_STATE_PARAM_KEYS.
	- Add zoobaz defaults in appState.
	- Add sanitize/normalize helpers for zoobaz parameters.
	- Add hydration and serialization branches so URL roundtrip works.
	- If zoobaz has its own playback/song preferences, include it in playback state helpers.

- Modify js/app/export.js
	- Add zoobaz export routing in buildCurrentDesignSvgString and any experience-specific guide/export builders.
	- Ensure export modal copy/options remain correct when zoobaz is active.

- Modify js/app/ui-wiring.js (and currently js/app/acknowledgments.js only if needed)
	- Wire zoobaz-specific control listeners.
	- Keep startup/init ordering stable.
	- Note: acknowledgments.js is currently stability-sensitive; avoid moving logic through it unless tests remain green.

### 3) Files to modify (usually needed)

- Modify stitchlab.html constants section
	- MUSIC_LIBRARY: add a zoobaz song only if zoobaz has dedicated audio.
	- DISCOVERY_LIBRARY: add a zoobaz card only if access is discovery-driven.
	- ACKNOWLEDGMENTS_STYLE_SEQUENCE: include zoobaz only if you want it in acknowledgments visual rotation.

- Modify docs/about/indexed links/navigation if present
	- Add zoobaz link where other experience about pages are listed.

- Modify tests/e2e/stitchlab.regressions.spec.js
	- Add/extend tests for:
		- experience switching visibility (zoobaz control groups)
		- URL roundtrip for zoobaz state
		- playback operability for zoobaz
		- export behavior for zoobaz (if custom)
		- load-order contract (required zoobaz global functions exist)

### 4) Minimal zoobaz integration shape

- Experience metadata:
	- Add EXPERIENCE_LIBRARY.zoobaz with uiProfile flags controlling which existing bars/controls are shown.

- Runtime routing:
	- drawStatic and animateStitch route into zoobaz functions.

- Control sync:
	- syncZoobazControls updates labels, ranges, and mirrors basic/advanced control values.

- URL state:
	- serialize: write zoobaz params when current experience is zoobaz.
	- hydrate: read zoobaz params when URL experience is zoobaz.

- About and narration:
	- docs/about/zoobaz.html paragraphs become narration source via existing narration bridge.

### 5) Recommended implementation order

1. Create js/app/zoobaz.js with static draw + animation skeleton.
2. Add zoobaz metadata to js/app/experience-library.js.
3. Add runtime routing in js/app/experience-runtime.js and js/app/stitching-core.js.
4. Add zoobaz controls in stitchlab.html and wire listeners.
5. Add URL persistence branch in js/app/state-url-persistence.js.
6. Add export support in js/app/export.js.
7. Add docs/about/zoobaz.html and optional title asset.
8. Add/extend Playwright tests.

### 6) Validation checklist before merge

- No diagnostics in edited files.
- Existing regressions pass: tests/e2e/stitchlab.regressions.spec.js.
- New zoobaz tests pass.
- Experience switch works both ways (stitching <-> zoobaz).
- URL reload preserves zoobaz state.
- Export does not regress for all existing experiences.

## Current Milestones

1. Experience title bar (animated stitched reveal)
1. Advanced stitch ribbon motion (Optional)
1. Improve full regression suite runtime by introducing safe caching of immutable static assets (images, songs, narration clips/manifest) across test runs while preserving test integrity and per-test independence.

## Recently Completed

1. Square canvas enforcement hardening (promoted to complete; reopen if regressions appear)
1. Shape border support (paired inner+outer Stitching borders, advanced toggle, and improved hole-number placement)
1. Stitch motion realism (progressive pull + settle accent, tempo-locked)
1. Arithmetic-first stitch controls in kid and advanced UI
1. Multiplication mapping mode (cardioid/nephroid capable)
1. Formula UX pass (math-friendly input normalization and clearer guidance)
1. Multiplication mapping aligned to visible hole numbering semantics
1. SVG export workflows (single ZIP bundle with optional stitched threads, stitching guide with embedded parameters, and preview image)
1. Playback control refinement (play/pause/resume stitching plus kid-friendly tempo icon controls synced with advanced BPM)
1. Known pattern discovery detector (geometry-based discovery unlocks, song picker unlock flow, and discovery affordance cues)
1. Experience about docs/viewer
1. Triangula
1. Dynamic add/multiply bounds guardrail
1. Squarus
1. Mashrabiya
1. Discovery Preview Cards 
1. Acknowledgments viewer
1. Fix start hole implementation for threads stitched by multiplication
1. Code Modularization
1. Enable "list" stitch mode to treat numbers as either a sequence of hole numbers or of addition amounts
1. Autoplay of onboarding hints as tutorial
1. Random thread value selection on paramless load, including startup preview of the last three stitching steps with acknowledgments fanfare accompaniment
1. Enable hole number rotation in Stitching for all stitch-by modes, as a new advanced frame slider control with label+target remapping.
1. Active thread config values overlay shown during Stitching playback, with current thread non-styling control values and frame mode when nested frame is enabled.
1. Re-enable formula stitch mode with improvements 
1. Refactor for cleanliness: moved non-acknowledgments code from the acknowledgments module into proper modules
1. Stitch library (offline-first)
1. Curve sewing cards viewer
1. Enable thread re-ordering from advanced pane (including first-card downward drag and in-drag visual lift feedback; picker remains select-only)
1. Improved and re-enabled formula mode
1. Random thread generation constraints for all three enabled stitch-by modes, such that a minimum of three stitching segments are guaranteed to exist.
1. Paramless random thread generation excludes star frame selection
1. Use better voice for narration.
1. What's New refresh: improved formula copy, added advanced thread-reordering highlight item, and reordered highlights by impact/interest
1. Added selective What's New capture filters (capture only selected ids/scenarios or only missing GIFs) and an interactive reorder workflow
1. Add thank you note to Cambridge in acknowledgments
1. Add mashrabiya animation sample among acknowledgments experience animations 
1. When user finds the acknowledgments, then views them all, add acknowledgements song to song picker options. 
1. Tips library and modal
1. Block vulgarity, profanity, and json injection when creating /editing pattern names and descriptions.
1. Add a reasonable thread count per frame limit eg 64, 128, etc.
1. Fix library import not respecting pattern rename, with an alert allowing the user option to accept or reject it.
1. Move stitch by jump-help text in advanced pane to interaction based reveal eg by info icon beside stitch by picker, or at least just move it next to stitch by field.
1. Add import pattern (single) button to pattern library pane.
1. Fix issue wherein discovered pattern can get corrupted if a matching saved pattern gets deleted.
1. Allow single pattern export and import, for sharing.
1. Enable selection of a higher frame hole limit in advanced controls or as a cached or persisted setting, e.g. 1024 or 900, instead of 144.
1. Add an active connection numbers (ordered pair) overlay in stitching when the hole count > 80.
1. **add what’s new items for:**
  A. Enable selection of a higher frame hole limit in advanced controls or as a cached or persisted setting, e.g. 1024 or 900, instead of 144. Let’s use square frame with multiply by 5 for nice effect in the gif. 
  B. Allow single pattern export and import, for sharing.
1. Alpha sort saved patterns
1. Constrain square discovery candidates to square and circle frames
1. Allow parentheses and colon chars in saved pattern name and description

## TODO Backlog

1. **Experience title bar (animated stitched reveal)**
	- ~~Add a visible active-experience title bar (for example: "Stitching", "Triangula", "Squarus", "Mashrabiya").~~
	- Animate title reveal as if stitched along the writing path, rather than a static fade/slide.
	- Trigger the reveal on initial page load and on transition into a new experience/world.
	- ~~Support experience-specific typography/path styling so each world can have its own font/letterform identity.~~
	- Keep the motion language consistent with current discovery and transition cues (kid-friendly, clear, not visually noisy).

1. **Advanced stitch ribbon motion (Option 4, lowest priority)**
	- Explore a richer thread-brush/ribbon rendering mode with tapered trail and smoother pull dynamics.
	- Keep BPM timing behavior unchanged; visual enhancement only.
	- Treat as post-core polish after all other roadmap priorities.
	- Implementation guidance:
	  - Start with an "Option 4 lite" mode: one trailing ribbon behind the pull head (no twist/noise initially).
	  - Reuse the existing BPM segment scheduler; only replace per-frame rendering for active segment visuals.
	  - Build a short sampled trail from current pull position backward along recent movement.
	  - Apply width and opacity taper along the trail (largest/brightest at head, fading toward tail).
	  - Add quality levels (low/medium/high) that adjust trail sample count and update frequency.
	  - Keep a feature toggle so users can switch between current motion style and ribbon mode.
	  - Profile at high hole counts and high BPM; auto-fallback to lightweight mode when needed.
	  - Defer advanced polish (thread twist texture, multi-layer fibers, noise jitter) until baseline performance is stable.

1. Improve full regression suite runtime by introducing safe caching of immutable static assets (images, songs, narration clips/manifest) across test runs while preserving test integrity and per-test independence.

## License

This project is licensed under GNU General Public License v3.0. See [LICENSE](LICENSE).

Copyright (c) 2026 Josh Hicken.

Attribution and notices:
- Keep copyright and license notices intact in copies and derivatives.

Future relicensing path:
- The maintainer may offer future versions under additional or different licenses, including Apache-2.0 or MIT.
- Prior distributed copies remain under the license they were released under.

Contributor terms:
- By submitting a contribution, you agree that your contribution is licensed under GPL-3.0-or-later for this project.
- You also grant the project maintainer (Josh Hicken) permission to relicense your contributed code in future versions of this project under other open source licenses, including Apache-2.0 and MIT.
- See [CONTRIBUTING.md](CONTRIBUTING.md) for the contributor agreement details.
