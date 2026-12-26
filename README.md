# ELI LAB Video Editor

A local-first experimental audiovisual editor. Timeline editing and node-based composition operate on one shared, non-destructive project model. The editor is intended to be opened and used locally, without a hosted service or a development toolchain.

## Open the editor

1. Download or clone this repository.
2. Open `index.html directly in a modern desktop browser.

There is no `npm install`, Node.js, Vite, React, build step or local server required to use the editor. The page loads ordinary local HTML, CSS and classic JavaScript files; it does not use JavaScript module imports, so it can run from a `file://` URL in browsers that permit local script execution.

For the most reliable local storage behavior, use a current Chromium-based browser. The editor attempts IndexedDB first and falls back to localStorage. Browser privacy policies vary for `file://` origins; **EXPORT JSON** is the portable fallback if browser storage is restricted.

## Current implementation

- Standalone `index.html`, `styles.css` and plain JavaScript runtime under `js/`.
- Local import and metadata probing for video, audio and still images.
- Source nodes connected to one shared composition output.
- Video/audio timeline tracks with append placement, drag-to-place and same-track drag-to-move.
- Project-time composition preview resolved through typed graph connections, with a timeline playhead scrubber and native media playback sync.
- Shared project model with stable IDs, immutable commands, provenance records, undo/redo and rational frame-rate time.
- Graph validation, versioned project documents and JSON project interchange.
- Browser-local project metadata persistence, with IndexedDB and localStorage fallback.
- Missing-source relinking that preserves asset, node and clip identity.
- Generated sample session for evaluating the interface without importing personal media.

This is an early editor, not a finished NLE. The evaluator currently resolves one active clip per video/audio track; it is not yet a multi-layer compositor or interactive node canvas. Ripple edits, synchronized multitrack mixing, waveform display and local media export remain future work.

## Optional development checks

Node.js is only needed to run the repository's automated checks; it is not part of the editor runtime and no npm dependencies are required.

    npm test
    npm run check

## Local data and privacy model

- Media is selected from the user's device and previewed through browser object URLs.
- Source media bytes are not uploaded or copied into the project database.
- Browser storage contains versioned project metadata and edit state, not original media files.
- JSON project files contain project metadata and local-file references, not source media.
- A project reopened in a later browser session marks its source references as missing until the user relinks those files.
- Export/rendering of a finished video is not implemented in this milestone.

## Project structure

- **index.html** — standalone application entry point.
- **styles.css** — workstation interface styles.
- **js/core.js** — project schema, commands, graph validation/evaluation, timebase and browser persistence.
- **js/app.js** — local media probing, user interface, timeline interaction and preview.
- **tests/** — Node-based tests for the same JavaScript project core used by the browser application.
- **docs/** — architecture, data model, UNFIXED principles and milestone records.

## Governing architecture

**One project model, multiple authoring views, multiple render backends.** The timeline and node overview must not become separate edit or rendering systems. Source media is immutable; transformations are explicit and reversible.
