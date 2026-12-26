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
**Status: complete · user-accepted**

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
- [x] Direct-browser acceptance for the standalone local application confirmed by the user.

**Exit:** user opens `index.html` directly and confirms the local editor works. Source media stays local; the project can be edited, saved/reopened and exported as JSON. The viewer resolves one active clip per track and is not a multi-layer compositor.

## M2 — Experimental composition
**Status: in progress · M2.1 and M2.2 implemented; browser acceptance pending**

- [x] Multiple editable realisations in one project, sharing the same source asset registry.
- [x] Independent cloned composition, graph, track and clip identities per realisation.
- [x] Switch between active realisations without overwriting inactive edits.
- [x] Side-by-side A/B preview comparison at the same project playhead.
- [x] Provenance records for creating, switching and renaming realisations.
- [x] Project schema v1 → v2 migration for existing M1 projects.
- [x] Additional video-layer tracks with explicit bottom-to-top compositing order.
- [x] Canvas2D compositor for simultaneous image/video layers in the program viewer.
- [x] Playhead-aware layer seeking and a project-clock play/pause transport.
- [x] A/B comparison evaluates and composites each realisation independently at the shared playhead.
- [ ] Typed graph operations and an editable graph canvas.
- [ ] Transform, crop, opacity and blend operations.
- [ ] Direct manipulation in the viewer.
- [ ] Selective adoption of edits or nodes between realisations.

**M2.1 exit:** create a variation from shared sources, make a different timeline edit, switch between the two, and compare them without losing either state. Core model coverage is in place; direct-browser acceptance of the realisation workflow remains to be completed.

**M2.2 exit:** add at least two video layers, place overlapping sources on separate tracks, and see them composited in track order in the program viewer. The canvas compositor and transport are implemented; direct-browser acceptance with actual local video and image files remains to be completed.

**M2 exit:** produce and compare at least two materially different editable interpretations of the same source, including graph-level or visual-processing differences rather than timeline-only changes.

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
