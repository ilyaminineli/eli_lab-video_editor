# ELI LAB Video Editor

A local-first experimental audiovisual editor. Timeline editing and node-based composition operate on one shared, non-destructive project model. The editor is a standalone browser application, opened locally without a hosted service or a development toolchain.

## Open the editor

1. Download or clone this repository.
2. Open `index.html` directly in a modern desktop browser.

There is no `npm install`, Node.js, Vite, React, build step or local server required to use the editor. The page loads ordinary local HTML, CSS and classic JavaScript files; it does not use JavaScript module imports, so it can run from a `file://` URL in browsers that permit local script execution.

For the most reliable local storage behavior, use a current Chromium-based browser. The editor attempts IndexedDB first and falls back to localStorage. Browser privacy policies vary for `file://` origins; **EXPORT JSON** is the portable fallback if browser storage is restricted.

## Current implementation

- Standalone `index.html`, `styles.css` and plain JavaScript runtime under `js/`.
- Local import and metadata probing for video, audio and still images.
- Shared project model with stable IDs, immutable commands, provenance, undo/redo and rational frame-rate time.
- Spatial typed node graph with movable source/processing/output nodes, visible connections, port-based create/reconnect/remove, cycle/type/occupancy validation, contextual Inspector and undoable graph commands.
- Graph evaluation follows actual typed routes; node positions are layout metadata and never determine processing order.
- Multiple video tracks with explicit bottom-to-top visual stacking order; the timeline shows the top layer first.
- Canvas2D program compositor for overlapping local images and videos, with play/pause and playhead-aware source seeking.
- Per-clip X/Y position, X/Y scale, rotation, crop, opacity, fit mode and blend mode, stored as editable project parameters and independently branchable across realisations.
- Direct PROGRAM VIEWER transform handles for selected timeline clips: drag to move, proportional corner scaling, rotation with Shift+15° snapping, centre/safe-area guides and keyboard nudging. Each pointer gesture previews transiently and commits once through the canonical validated project command.
- Direct motion-path anchor manipulation in the program viewer, with transient pointer preview and one validated, undoable project command per drag.
- Direct incoming/outgoing Bézier control-handle manipulation with evaluated default tangents and atomic undoable edits.
- A/B comparison composites each realisation independently at the same project time.
- Responsive five-panel workspace: MEDIA, VIEWER, GRAPH, INSPECTOR and focused TIMELINE on compact screens.
- Video/audio timeline tracks with source placement at the playhead, lane scrubbing, frame-snapped pointer/touch move and trim grips, and compatible cross-video-layer moves.
- Deterministic Auto Montage creates editable source-linked clips, with a clean new realisation as the default and explicit append mode.
- Deterministic Auto Color recipes create real editable clip-local Color graph nodes; seeds and recipe metadata are retained.
- Program viewer with source preview and multi-layer timeline composition.
- Editable realisations: create a variation, independently edit its timeline/graph state, and switch between interpretations.
- Side-by-side A/B preview comparison, using the same project playhead and shared source assets.
- Versioned project documents with schema v1 → v2 migration.
- Browser-local project metadata persistence with IndexedDB and localStorage fallback.
- JSON project import/export and missing-source relinking.
- Generated sample session for evaluating the workstation without importing personal media.

## Current milestone and limits

M1's standalone local runtime is accepted. M2.1–M2.5 first-slice implementation now includes realisation branching/A-B comparison, multilayer Canvas2D composition, clip-local visual properties, a spatial typed node editor, responsive timeline authoring, deterministic Auto Montage and seeded Auto Color recipes.

The editor is still an early experimental tool, not a finished NLE. Each realisation owns an independent composition graph and timeline but references the project's shared source assets. Video tracks composite bottom-to-top; each track currently resolves one active clip at a time. Generated montage clips and effects remain editable project entities, not baked results. Keyframes, masks, ripple/roll/slip editing, beat/phrase-aware analysis, waveforms, synchronized multitrack mixing and local video export remain future work. Audio is not yet mixed into the Canvas2D compositor.

## Optional development checks

Node.js is only needed to run automated repository checks; it is not part of the editor runtime and no npm dependencies are required.

    npm run check
    npm test

## Local data and privacy model

- Media is selected from the user's device and previewed through browser object URLs.
- Source media bytes are not uploaded or copied into browser project storage.
- Browser storage contains versioned project metadata and edit state, not original media files.
- Realisations share the same asset registry while retaining their own composition state.
- JSON project files contain project metadata and local-file references, not source media.
- A project reopened in a later browser session marks its source references as missing until the user relinks those files.
- Export/rendering of a finished video is not implemented in this milestone.

## Project structure

- **index.html** — standalone application entry point.
- **styles.css** — workstation and comparison layout.
- **js/core.js** — project schema, realisations, commands, graph validation/evaluation, timebase and browser persistence.
- **js/app.js** — local media probing, user interface, timeline interaction, realisation switching and A/B preview.
- **tests/** — Node-based tests for the same JavaScript project core used by the browser application.
- **docs/** — architecture, data model, milestones, decision log, [reference-project analysis](docs/reference-projects.md), [generative workflows](docs/generative-workflows.md), and UNFIXED principles.

## Governing architecture

**One project model, multiple authoring views, multiple render backends.** The timeline and node overview must not become separate edit or rendering systems. Source media is immutable; transformations are explicit and reversible.
