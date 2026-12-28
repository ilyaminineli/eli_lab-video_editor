# Continuation Guide

Always inspect the latest `main` state before editing. This guide records current boundaries and the next intended sequence; it does not replace reading the code.

## Repository rules

- Repository: https://github.com/ilyaminineli/eli_lab-video_editor
- Work on `main` only. Do not create branches.
- Implement directly in the repository. No ZIP handoffs or disconnected prototypes.
- Preserve the standalone local-first runtime: `index.html`, `styles.css`, `js/core.js`, `js/app.js`; classic scripts; no required framework, bundler, server or cloud processing.
- One canonical project model drives timeline, graph, viewer, Inspector and realisations.
- Shared source assets are preserved. Edits belong to clip instances, typed graph operations or independent realisation composition snapshots.
- Mutations go through core commands with validation, provenance and undo/redo.
- Distinguish durable project data from transient view state (panel selection, scroll, pan and zoom).
- Keep responsive authoring inside the existing MEDIA / VIEWER / GRAPH / INSPECTOR / TIMELINE panel strip. Do not add a detached mobile or desktop-only application.
- Update tests and documentation with every implementation slice. State clearly whether verification was automated or manually performed.

## Current implementation state

### M2.4 — typed graph editing

The GRAPH panel is a spatial view of the active composition graph. Source, color-adjust and output nodes use saved composition positions; SVG paths are projections of the actual typed connections. Nodes are pointer/touch movable; port gestures create/reconnect routes; selected wires can be removed. Validation rejects incompatible, duplicate, occupied, cross-clip and cyclic connections. Evaluation follows actual graph routes, not screen positions or node-array order. The first executable operation is clip-local `color-adjust`; CSS filter preview is an approximation, not color-managed grading.

### Responsive timeline and placement

The responsive panel strip exposes MEDIA, VIEWER, GRAPH, INSPECTOR and TIMELINE. Timeline zoom drives ruler/clip/drop/scrub mapping. Clips can be moved, end-trimmed, moved between compatible video layers and auto-scroll near viewport edges. Lane clicks scrub; selected sources can be placed at the playhead. Compact TIMELINE expands as the primary workspace while preserving the same project state.

### Procedural generation

Auto Montage is deterministic, seeded and creates editable source-linked clips. Multiple candidates become independent realisations by default. Auto Color creates editable clip-local Color graph nodes with recipe/version/seed metadata. Generation records provenance and retains source assets.

### M2.5 — viewer direct manipulation (complete · Chromium verified)

- The PROGRAM VIEWER exposes transform handles for the selected clip at the playhead when the VIEWER panel is active and the clip is part of the current composition output.
- Drag the selected clip bounds to move it; corner handles scale proportionally; the top handle rotates. Hold Shift while rotating to snap to 15-degree increments.
- The overlay shows composition centre axes and a 5% safe-area guide. Values are previewed live but only committed on pointer release as one `set-clip-visual` command, preserving validation, provenance, undo and redo.
- Arrow keys nudge the focused transform by one project pixel; Shift+Arrow nudges by ten.
- A/B comparison is intentionally non-editable; switch back to the active viewer before manipulating a clip.
- The overlay is view-only runtime UI. Canonical clip transform values remain the only persistent state; schema v2 requires no migration.
- Forward and inverse clip-space transforms now live in `js/core.js` and are shared by the viewer. The inverse applies the negative rotation before undoing non-uniform scale; this fixes rotated scale-handle coordinates and is covered by round-trip geometry tests.
- Viewer direct-manipulation handlers and helpers remain inside the application IIFE so they share the canonical editor state. A runtime-source regression check asserts that the viewer handler block is enclosed before the application closure.
- The compositor and transform overlay now use one shared crop-aware fit-geometry function for contain / cover / stretch / native modes. A ResizeObserver keeps the overlay aligned when the viewer stage or canvas changes size; a window-resize fallback covers browsers without ResizeObserver. Uniform corner scaling clamps resulting absolute scale values to the core command limits, and rotation uses the shortest angular delta across the ±180° seam.
- Chromium acceptance passed against imported local still and generated local video media: move/scale/rotate, 15° snapping, keyboard nudging, undo/redo, crop and all fit modes, desktop/tablet/mobile viewport resizing, touch dragging, A/B lockout, and JSON export/reopen. The overlay is a clip transform tool, not an advanced Bézier/corner-pin or independent crop tool.

## M3 — temporal and visual foundation (implementation in progress)

The core includes a versioned clip-visual automation registry; project-time and clip-local lanes; hold/linear interpolation; validated keyframe commands; provenance and undo/redo; compositor evaluation; direct Inspector keyframe selection/editing/removal; frame-snapped timeline keyframe retiming; cubic Bézier motion paths; and clip-local-to-source time remapping with reverse/variable-rate playback. Motion paths and time-remap points are editable in the existing clip Inspector; timeline rails show automation keys and motion anchors. The viewer now projects the active clip motion path over the letterboxed composition canvas and supports direct anchor dragging. A drag previews transiently and commits once through `set-motion-path-point`; cancellation restores canonical project state. Incoming and outgoing Bézier control handles are now directly draggable in the viewer; their default tangent positions match the core evaluator, and each drag previews transiently before one validated, undoable point update. Inspector offsets display the same evaluated defaults. Multi-keyframe editing remains open. Realisation cloning remaps temporal identities. See `docs/automation-model.md`.

Effect, text and audio automation targets are not implemented. M3 remains open for multi-keyframe editing, richer curve shaping, freeze/loop regions, transitions and further temporal tools.

## Next incomplete work

1. **M3.2 — multi-keyframe temporal editing.** Add range selection, additive selection, batch retiming/value edits and consistent undo/redo before speed/easing curve shaping, freeze/loop regions and richer temporal transitions.
2. **Audio-informed montage.** Optional local analysis may yield inspectable beat/onset/phrase/energy metadata; manual and fixed-duration modes remain available.
3. **M2 variation tooling.** Add selective adoption/diff between candidate realisations without changing source assets.
4. **M5 audio foundations.** Waveforms, audio clock, envelopes, routing and audiovisual modulation reuse the same project time model and local-only source policy.

Latest M3.1 verification: the standalone script checks and 64 model/runtime tests pass. A dedicated Chromium acceptance for motion-path Bézier control dragging, export persistence and undo/redo geometry has been added in `tests/browser.acceptance.mjs`; its latest run is https://github.com/ilyaminineli/eli_lab-video_editor/actions/runs/52401156538 and is pending completion. Do not claim direct Bézier interaction browser acceptance until that run succeeds. The prior M2.5 Chromium acceptance remains passed.

## Generator contract

`selected sources + constraints + recipe/version + seed → editable plan → clip/node instances → provenance`

Each generator exposes its inputs, recipe, seed, version and constraints; produces inspectable editable entities; permits selective revision/rejection; and preserves its sources. Multiple candidates coexist as realisations.

## HENKEI integration boundary

This repository develops an independent local-first video editing workflow. It is not a second HENKEI project model and must not fork HENKEI's app shell or renderer. HENKEI remains the owner of ELIHK, native composition objects, render/effect registries and delivery. Integration should be a deliberate adapter/import-export contract between editor compositions and HENKEI's shared project, using versioned JSON and preserving source references/provenance. No automatic mutation of the HENKEI repository is part of this editor milestone.

## Verification and acceptance

- `npm test` runs model and standalone-runtime tests; `npm run check` checks the browser scripts.
- M2.5 latest verified CI: https://github.com/ilyaminineli/eli_lab-video_editor/actions/runs/52108849803 — 48 model/runtime tests passed, 0 failed, and the Chromium M2.5 browser acceptance passed. M3 automation foundation checks are added in this implementation; exhaustive acceptance/debugging is deferred until the milestone implementation sequence is complete. The browser suite covers still/video imports, pointer and touch transforms, fit/crop, responsive resize, A/B lockout, undo/redo and JSON round-trip.
- Verification is automated in Chromium at desktop, tablet and narrow-mobile viewports; it does not claim a physical-device QA pass.

## Session start checklist

1. Read this guide and the relevant milestone notes.
2. Fetch latest `main` SHA and inspect current core, app, CSS and tests.
3. Implement the next item above without replacing the architecture.
4. Add focused core/runtime regression tests.
5. Run checks and inspect workflow logs for the latest SHA.
6. Update roadmap, architecture, UI direction and continuation documents to match actual code.


## HENKEI companion integration lane (parallel; does not replace this roadmap)

**Destination:** [HENKEI](https://github.com/ilyaminineli/eli_lab-henkei). HENKEI owns ELIHK, its native scene/project model, canonical renderer and delivery. This repository remains the independent local-first video-editor development home.

- Keep the current M3 advanced temporal-authoring sequence as the primary next implementation work: direct canvas path handles, multi-keyframe selection, curve shaping, freeze/loop regions and transitions.
- Continue the editor's own variation, audio and editorial roadmap after M3. Do not freeze feature development to prepare a port.
- Maintain a versioned capability manifest and portable project fixtures for automation lanes, motion paths, time remapping, clip/track data and realisation provenance. Update them when source contracts change.
- Integration work is coordinated by HENKEI's [Cross-Project Integration Roadmap](https://github.com/ilyaminineli/eli_lab-henkei/blob/main/docs/CROSS_PROJECT_INTEGRATION.md): I0 audits capabilities; I1 defines the shared contract; I3 adopts temporal behavior; I4 evaluates missing editorial workflows.
- Preserve this repository's exact rational tick timebase. Do not convert to floating-point seconds for interchange. HENKEI must map rational project/source time explicitly.
- Do not add HENKEI dependencies, mutate HENKEI state, fork ELIHK, or copy HENKEI's renderer into this application. Adapter fixtures and contract tests remain standalone and must pass without HENKEI installed.
- Candidate capabilities are not integration commitments: HENKEI will compare them with its M1.1–M1.12 and H2 implementation before adopting anything.

### VE-I0 — Interchange fixtures and capability manifest

- [x] Publish `interchange/capabilities.json` with project/automation/motion/remap versions, stable feature IDs, limits and unsupported semantics.
- [x] Add `interchange/fixtures/temporal-remap-v1.json` with project-time automation, cubic motion path, reverse source remap, symbolic source identity and realisation identity references.
- [x] Record the exact 141,120,000 ticks/second timebase and a 30000/1001 example (4,704,704 ticks/frame; 120 frames = 564,564,480 ticks).
- [x] Add `tests/interchange-contract.test.mjs` to validate manifest/fixture compatibility and exercise native automation, motion-path and remap validators/evaluators.

**Exit achieved:** representative temporal semantics are described and tested without importing HENKEI modules. This does not claim HENKEI import parity or exact cross-project frame conversion; those remain HENKEI I1.2–I1.3 work. VE-I0 remains a support lane and must not interrupt M3 product development.
