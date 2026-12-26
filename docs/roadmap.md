# Development Roadmap

## M0 — Foundation & specification
**Status: specification established**

- [x] Confirm local-only media processing.
- [x] Confirm hybrid timeline + node editing.
- [x] Confirm experimental-first priority.
- [x] Define product goals and non-goals.
- [x] Define architecture boundaries.
- [x] Define project data model.
- [x] Translate UNFIXED principles into product constraints.
- [x] Record browser/media capability risks.
- [x] Review and approve M0 specification before M1.

## M1 — Application shell and first vertical slice
**Status: standalone browser-native vertical slice implemented; direct-browser acceptance pending**

- [x] Standalone HTML/CSS/JavaScript application entry point; no hosted runtime.
- [x] Remove React, TypeScript and Vite from the active application.
- [x] Shared JavaScript project core, immutable commands, provenance, undo/redo and rational project timebase.
- [x] Local video, audio and still-image import with metadata probing.
- [x] One composition output and source nodes with typed source connections.
- [x] Basic video/audio timeline tracks, append placement and clip-end trimming.
- [x] Inspector controls for moving and trimming selected clips.
- [x] Local media preview and media library.
- [x] Project-time composition evaluator connected to timeline and graph source routes.
- [x] Timeline playhead scrubber and native media playback time synchronization.
- [x] IndexedDB project metadata persistence with localStorage fallback and JSON project interchange.
- [x] Missing-source relinking while preserving source/clip/node identity.
- [x] Core tests run directly against the same JavaScript project core used by the browser.
- [x] Drag-based timeline placement and same-track clip repositioning.
- [x] Generated local sample session for immediate UI evaluation without importing personal media.
- [ ] Direct-browser acceptance for import, scrub/preview, save/reopen and source relinking.
- [ ] Verify storage behavior in each target browser under a `file://` origin.

**Exit:** open `index.html` directly, import a local clip, append it to the timeline, route its source node to the graph output, preview it at project time, save/reopen the project and relink missing sources. Automated model tests are in place; browser acceptance remains pending. The viewer resolves one active clip per track and is not a multi-layer compositor. The generated sample session is an evaluation aid, not a substitute for browser acceptance.

## M2 — Experimental composition

- Typed graph nodes and graph editor.
- Multiple visual layers and compositing.
- Transform, crop, opacity and blend operations.
- Direct manipulation in viewer.
- Multiple realisations sharing source assets.
- Side-by-side or rapid comparison.
- Provenance and selective adoption of changes.

**Exit:** produce and compare at least two materially different editable interpretations of the same source.

## M3 — Temporal and visual instruments

- Frame-accurate time model.
- Keyframes and interpolation.
- Freeze, repeat, reverse, speed changes and time remapping.
- Visual processing nodes.
- Preview-quality controls and cache invalidation.
- Optional ARCHIVE PLATE, COLLAGE and DOCUMENT material grammars.

## M4 — Typography and motion

- Text/vector source objects.
- Kinetic typography and layout animation.
- Motion curves and reusable structures.
- Multi-format composition adaptation.
- Typography treated as a first-class composition material.

## M5 — Audio and audiovisual relationships

- Multitrack audio timeline.
- Waveforms and envelopes.
- Mixing, routing and effects.
- AudioWorklet playback.
- Spectral/transient analysis as optional data sources.
- Explicit, editable audio-to-visual relationships.

## M6 — Local rendering and export

- Capability-based codec selection.
- WebCodecs encode/decode where supported.
- Container muxing/demuxing.
- Worker-based render queue.
- Export profiles, progress, cancellation and recovery.
- Audio/video sync and validation tests.
- Local fallback strategy for unsupported codec combinations.

## M7 — Advanced workstation

- Advanced graph operations and compositing.
- Performance-oriented/live operation mode.
- Extensible node registry and documented extension API.
- Advanced variation laboratory.
- Proxy management and larger-project optimization.
- Further colour-management and delivery workflows.

Milestones may overlap only when shared foundations are stable. Do not implement later-stage UI as disconnected mock functionality.
