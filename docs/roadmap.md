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

- TypeScript/Vite application scaffold.
- Desktop workspace shell and panel layout.
- Project core, command transactions and undo/redo.
- Versioned project JSON and local persistence.
- Local import of video, audio and still images.
- Basic viewer and media library.
- One composition, one source node and one output node.
- Minimal timeline with clip placement and trimming.
- Save/reopen and missing-asset relink.
- Automated tests for time math, graph validation and persistence.

**Exit:** import a local clip, place it on the timeline, connect it through the graph, preview it, save, reopen and retain the edit.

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
