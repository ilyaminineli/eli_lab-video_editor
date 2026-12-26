# M1 — Implementation Notes

Status: **Standalone browser-native vertical slice implemented; direct-browser acceptance pending**

## Runtime

The application is a local static web application:

- `index.html` is the entry point.
- `styles.css` contains the complete workstation UI.
- `js/core.js` is a plain JavaScript project core exposed to the browser shell.
- `js/app.js` owns local media probing, UI rendering, timeline interaction and preview.
- Runtime scripts use classic script tags rather than ES modules, so local execution does not depend on a module server or bundler.
- React, TypeScript, Vite and the previous `src/` application tree have been removed from the active implementation.

Open `index.html` directly. There is no dependency installation or build step for ordinary use. Node.js remains optional for automated repository checks only.

## Project core

- Versioned ProjectDocument schema (version 1).
- One composition with an output node, typed video/audio source nodes and video/audio timeline tracks.
- Integer project ticks at 141,120,000 ticks per second; this exactly represents common integer and 1001-based video frame rates plus 44.1/48/96/192 kHz audio sample boundaries. Frame rate remains a rational pair.
- Immutable reducers for adding assets/clips, relinking assets, moving/trimming clips and renaming projects.
- ProjectStore snapshot-based undo/redo.
- Provenance records for source import, relinking, clip placement and clip timing changes.
- Graph endpoint, node-type, port-type, duplicate-edge and cycle validation.
- Composition-time evaluator resolves active timeline clips against graph source-to-output connections and maps project time into source time through the clip playback-rate ratio.

## Local media and persistence

- Browser file input imports video, audio and still images.
- Media metadata is probed locally; preview uses browser object URLs and native media elements.
- Source file bytes are not written into browser project storage and are not sent to a server.
- Project metadata is stored in IndexedDB, with localStorage fallback where IndexedDB is unavailable.
- Project metadata can also be exported/imported as JSON.
- On reopen, source references become missing; relinking attaches a newly selected local file to the existing asset identity and preserves timeline/graph references.

## Timeline, graph and viewer

- Import creates a source asset and source node connected to the shared composition output.
- A source can be appended to its corresponding video/audio track.
- Assets can be dragged from the source bin onto a compatible timeline track.
- Clips can be moved within their existing track by dragging; cross-track clip moves are intentionally rejected for now.
- The timeline playhead scrubs project time; selecting a clip moves the playhead to its start.
- The viewer displays the source resolved at the current project time, when that source is routed to the composition output.
- Native video/audio playback updates the project playhead; seeking the timeline updates the viewer's source time.
- Inspector controls move a selected clip by one-second increments and trim its end by one-second increments.
- Timeline and node overview refer to the same asset and source-node IDs.
- A generated local sample session gives the user immediate material for inspecting the interface.

## Deliberate M1 limits

The graph panel is a readable source-to-output overview, not an interactive node canvas. The composition evaluator resolves active clips on the existing tracks; it does not yet provide multi-layer compositing, transforms, blend modes or effect processing. There is no ripple editing or waveform display. Audio can be previewed from its timeline position, but a synchronized multitrack mixer is not implemented.

No render/export controls are presented as working features. WebCodecs, muxing, WebGPU, proxy generation and media packaging remain out of scope until their capability and resource behavior is tested.

## Verification

- Project core tests exercise the browser JavaScript implementation directly; they no longer compile TypeScript copies.
- `npm run check` checks both standalone scripts with Node's parser.
- `npm test` runs the core model tests with Node's built-in test runner.
- Direct `file://` browser acceptance is still required for media import, playback/scrubbing, save/reopen, relinking and localStorage/IndexedDB behavior.

## Remaining acceptance work

1. Test direct opening of `index.html` in the target browser.
2. Verify local media import, playback, project-time scrubbing, save/reopen and relinking.
3. Confirm local storage fallback and clear user-facing messaging for browser storage restrictions.
4. Continue the next editing milestone only after this local runtime is stable.
