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
**Status: in progress · M2.1, M2.2 and M2.3 implemented; browser acceptance pending**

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
- [x] Per-layer position, scale, rotation, fit, crop, opacity and blend parameters.
- [x] Inspector controls write visual changes through project commands with provenance and undo/redo.
- [x] Canvas compositor applies per-layer transforms, crop, opacity and blend in track order.
- [ ] Direct manipulation in the viewer.
- [x] Typed clip-local color-processing nodes with validated parameters, provenance and undo/redo.
- [x] Graph evaluation exposes node operations to the Canvas2D compositor; realisation cloning remaps node ownership.
- [x] Compact workspace panel navigation for media, viewer, graph and Inspector on tablet/mobile widths.
- [x] Responsive timeline sizing, touch-sized clip/control targets and zoom controls that also drive drop-position mapping.
- [x] Graph operation nodes are selectable and route directly to their owning clip in the Inspector.
- [ ] Spatial node-canvas editing, explicit connection manipulation and multi-node parameter routing.
- [ ] Selective adoption of edits or nodes between realisations.

**M2.1 exit:** create a variation from shared sources, make a different timeline edit, switch between the two, and compare them without losing either state. Core model coverage is in place; direct-browser acceptance of the realisation workflow remains to be completed.

**M2.2 exit:** add at least two video layers, place overlapping sources on separate tracks, and see them composited in track order in the program viewer. The canvas compositor and transport are implemented; direct-browser acceptance with actual local video and image files remains to be completed.

**M2.3 exit:** edit visual properties on one layer and see those properties apply in the program compositor; compare independent treatments across realisations; save/reopen without losing visual parameters. Model and runtime wiring tests are in place; browser acceptance using overlapping local image/video sources remains pending.

**M2.4 slice:** the first typed color node is implemented as a real clip-local processing operation and reaches the preview compositor. The GRAPH panel is now a spatial node editor: source, color-operation and output nodes use the composition graph's saved positions; typed connections render as visible paths; nodes can be moved with one undoable, provenance-tracked command; and the canvas supports fit, zoom and background pan. Selecting any node opens contextual Inspector properties, including exact X/Y position fields and color parameters. The editor uses the existing responsive panel navigation and does not introduce a separate desktop workspace. Port rewiring, interactive connection creation/deletion and a general-purpose node registry remain open.

**M2 exit:** produce and compare at least two materially different editable interpretations of the same source, including graph-level or visual-processing differences rather than timeline-only changes.

M2 feature direction is informed by [FilmCraft](https://github.com/storytold/filmcraft), [Olive](https://github.com/olive-editor/olive), [FFCreator](https://github.com/tnfe/FFCreator) and [FreeCut](https://github.com/walterlow/freecut), interpreted through the UNFIXED principle that sources remain shared and preserved while realisations hold independent, editable interpretations. See [reference-project analysis](reference-projects.md).

## M3 — Temporal and visual instruments

- Frame-accurate time model with explicit source, clip and composition time domains.
- Keyframe tracks for transform, opacity, effect and text parameters.
- Interpolation modes, easing curves and editable motion paths.
- Freeze, repeat, reverse, speed changes and time remapping.
- Scene transitions and transition alignment.
- Visual processing nodes, masks and keyable parameters.
- Preview-quality controls, frame cache and deterministic cache invalidation.
- Optional ARCHIVE PLATE, COLLAGE and DOCUMENT material grammars.
- Temporal realisation branching: alternate timing structures over shared source assets.

## M4 — Generative materials, typography and motion

- Text/vector/shape source objects and editable layer hierarchies.
- Procedural generators: solid, pattern, noise, geometry, grids, charts and data-driven graphics.
- Kinetic typography, typographic systems and layout animation.
- Motion presets as editable parameter/keyframe structures, not baked templates.
- Scene/object composition with explicit duration, transition and animation curves.
- Reusable compositions, compound scenes and multi-format adaptation.
- Typography and generative output treated as first-class composition material.

## M5 — Audio and audiovisual relationships

- Multitrack audio timeline with clip, track and master controls.
- Waveforms, envelopes, fades, gain, pan and pitch/time behavior.
- Mixing, routing, submixes and effects.
- AudioWorklet playback with an audio-clock-driven playhead.
- Loudness, spectral and transient analysis as optional data sources.
- Keyframeable audio parameters and automation lanes.
- Explicit, editable audio-to-visual relationships and reactive modulation.

## M6 — Local rendering and export

- Capability-based decode/encode/container selection with a visible compatibility report.
- WebCodecs encode/decode where supported; optional local WASM fallback only after size/performance review.
- Container muxing/demuxing separated from codecs.
- Worker-based render queue with immutable project snapshots.
- Export profiles for dimensions, frame rate, alpha, audio and quality.
- Progress, cancellation, pause/resume and recovery.
- Audio/video sync, deterministic frame-count checks and export validation tests.
- Local fallback strategy for unsupported codec combinations.

## M7 — Advanced workstation

- Task-based workspaces (EDIT, COMPOSE, COLOR, MOTION, AUDIO, OUTPUT) that only rearrange views over the same project.
- Advanced graph operations, compound compositions and reusable node groups.
- Performance-oriented/live operation mode and controlled real-time input.
- Extensible node registry, command registry and documented extension API.
- Advanced variation laboratory: branch lineage, diff, compare, merge and selective adoption.
- Proxy/thumbnail/waveform management and larger-project optimization.
- Diagnostics, cache inspection, events and performance profiling.
- Further colour management, interchange and delivery workflows.
- Optional local automation/control API for reproducible, auditable operations.

Milestones may overlap only when shared foundations are stable. Do not implement later-stage UI as disconnected mock functionality.
