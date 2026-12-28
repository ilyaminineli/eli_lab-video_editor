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

**Status: M2.1–M2.4 implementation complete; M2.5 direct-manipulation implementation and Chromium acceptance complete**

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
- [x] Direct manipulation in the viewer with shared crop-aware geometry and Chromium pointer/touch acceptance.
- [x] Typed clip-local color-processing nodes with validated parameters, provenance and undo/redo.
- [x] Graph evaluation exposes node operations to the Canvas2D compositor; realisation cloning remaps node ownership.
- [x] Responsive five-panel navigation for MEDIA, VIEWER, GRAPH, INSPECTOR and TIMELINE.
- [x] Timeline-focused compact workspace with persistent desktop timeline, zoom-aware ruler/grid, lane scrubbing, track-aware playhead placement, FIT/CENTER controls, scroll preservation and drag-edge auto-scroll.
- [x] Pointer/touch clip move and frame-snapped trim grips; cross-video-layer moves with audio/video type validation.
- [x] Spatial node canvas with visible typed routes, movable nodes, contextual properties, zoom, pan and fit.
- [x] Typed graph connection creation, reconnection and removal, including port compatibility, occupied-input, duplicate-edge, clip-ownership and cycle validation.
- [x] Graph mutations are provenance-tracked and undoable; evaluation follows actual edges and node insertion/removal preserves manually edited route topology.
- [x] Deterministic Auto Montage creates source-linked editable clips with recipe metadata; new clean realisation is the default and append is explicit.
- [x] Seeded montage batches produce 1–4 separately editable candidate realisations with deterministic candidate seeds, lineage metadata and atomic undo.
- [x] Deterministic Auto Color recipes create editable clip-local graph operations with versioned style/seed metadata.
- [x] Viewer direct manipulation for clip transform handles (M2.5; Chromium acceptance passed).
- [ ] Optional local audio-informed montage timing (beats/phrases/onsets), weighted source pools, transitions and event-aware cut planning.
- [ ] Selective adoption of edits or nodes between realisations.

**M2.1 exit:** create a variation from shared sources, make a different timeline edit, switch between the two, and compare them without losing either state. Core model coverage is in place; direct-browser acceptance of the realisation workflow remains to be completed.

**M2.2 exit:** add at least two video layers, place overlapping sources on separate tracks, and see them composited in track order in the program viewer. The canvas compositor and transport are implemented; direct-browser acceptance with actual local video and image files remains to be completed.

**M2.3 exit:** edit visual properties on one layer and see those properties apply in the program compositor; compare independent treatments across realisations; save/reopen without losing visual parameters. Model and runtime wiring tests are in place; browser acceptance using overlapping local image/video sources remains pending.

**M2.4 complete (implementation):** the GRAPH panel is a spatial node editor over the canonical typed composition graph. Source, clip-local Color and output nodes use saved positions; port gestures create/reconnect routes; selected wires can be inspected and removed. Core commands validate media types, occupied inputs, clip ownership, duplicate edges and cycles, with provenance and undo/redo. Evaluation follows actual graph routes, and add/remove operations preserve manually edited topology. The responsive workstation now has five panel modes, including a viewport-filling compact TIMELINE view with track-aware playhead placement, lane scrubbing, FIT/CENTER, scroll preservation, drag-edge auto-scroll, frame-snapped move/trim and compatible cross-layer moves. GRAPH connection authoring is complete and validated by the project core. Deterministic Auto Montage creates editable source-linked clips in a clean new realisation by default and can generate 1–4 independent candidates from a reproducible seed batch; Auto Color creates editable seeded Color nodes. Automated CI passes; direct browser/touch acceptance remains pending.

**M2 exit:** produce and compare at least two materially different editable interpretations of the same source, including graph-level or visual-processing differences rather than timeline-only changes.

M2 feature direction is informed by [FilmCraft](https://github.com/storytold/filmcraft), [Olive](https://github.com/olive-editor/olive), [FFCreator](https://github.com/tnfe/FFCreator) and [FreeCut](https://github.com/walterlow/freecut), interpreted through the UNFIXED principle that sources remain shared and preserved while realisations hold independent, editable interpretations. See [reference-project analysis](reference-projects.md). For deterministic, source-preserving procedural editing, see [generative workflows](generative-workflows.md) and the [Reawarp reference workflow](https://github.com/ilyaminineli/eli_lab-reawarp).

## M3 — Temporal and visual instruments

**Status: automation, initial keyframe authoring, motion-path and time-remap foundations implemented; advanced temporal authoring remains.**

- [x] Versioned automation target registry with explicit owner, value type, units, ranges, target versions and permitted time domains ([automation model](automation-model.md)).
- [x] Clip visual automation lanes for position, scale, rotation and opacity in project-tick or clip-local-tick domains.
- [x] Hold/linear evaluation, strict lane/point validation, stable identities, provenance and undo/redo commands.
- [x] Composition evaluator applies automation values to compositor-facing clip visual state.
- [x] Realisation cloning remaps automation lane, clip owner and keyframe identities; JSON round-trip retains lane data.
- [x] Automation lane authoring in the existing clip Inspector: create lane, keyframe current value at playhead, inspect points and remove lanes.
- [x] Direct keyframe selection and Inspector time/value/interpolation editing with removal.
- [x] Timeline automation rails with frame-snapped drag retiming.
- [ ] Keyframe tracks for effect and text parameters after those target contracts and evaluators exist.
- [x] Hold/linear interpolation modes for automation and time-remap segments.
- [x] Direct viewer/canvas Bézier control-handle manipulation with evaluated default tangents, transient preview and atomic validated commits.
- [ ] Easing curves and speed-profile shaping.
- [x] Versioned clip motion paths with clip/project time domains, linear/cubic Bézier evaluation, validated anchors/control offsets, commands, provenance, undo/redo and realisation-safe identity cloning.
- [x] Versioned clip-local-to-source time-remap curves with hold/linear interpolation, reverse and variable-rate playback, source-range validation and playback-rate fallback.
- [x] Motion-path anchor/handle editing and time-remap point editing in the existing clip Inspector.
- [x] Timeline marker rails for automation keyframes and motion-path anchors.
- [x] Direct viewer/canvas motion-path anchor manipulation with transient pointer preview and one validated, undoable commit per gesture.
- [x] Direct Bézier control-handle manipulation, including incoming/outgoing tangent editing in the viewer and Inspector.
- [ ] Multi-keyframe selection/editing and speed-curve shaping.
- [ ] Freeze, repeat and loop regions.
- Scene transitions and transition alignment.
- Visual processing nodes, masks and keyable parameters.
- Preview-quality controls, frame cache and deterministic cache invalidation.
- Optional local audio-analysis adapter for user-approved beat/onset/phrase markers; generated cut plans may consume those markers but must remain reproducible and editable.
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


## M2.5 — Viewer direct manipulation

**Status: complete · Chromium acceptance passed.** Selected clips support direct move, proportional scale and rotate through atomic `set-clip-visual` commands. Forward/inverse transforms and crop-aware fit geometry are shared in the project core. ResizeObserver maintains overlay alignment; desktop viewer editing remains available independently of mobile panel selection; scale limits and angular wrap are guarded. Chromium verified imported still/video media, pointer/touch interaction, snapping, keyboard nudging, undo/redo, crop and fit modes, responsive resizing, A/B lockout and JSON export/reopen.


## VE-I0 — HENKEI interchange fixtures and capability manifest (parallel support milestone)

**Status: proposed; non-blocking for M3–M7.**

- [ ] Publish a versioned capability manifest for automation lanes, motion paths, time remapping, clips/tracks and realisation lineage.
- [ ] Add deterministic fixture projects for project-time and clip-local automation, cubic paths, reverse/variable-rate playback and identity-safe realisation cloning.
- [ ] Document rational tick timebase semantics and exact conversion examples, including non-integer project frame rates.
- [ ] Add standalone tests for fixture export/import and unsupported-feature reporting.
- [ ] Link the fixture/manifest revision from the HENKEI integration register when updated.

**Boundary:** this milestone does not add a HENKEI dependency or change the editor's project model for HENKEI's convenience. M3 advanced temporal authoring remains the next primary product milestone; subsequent M4–M7 goals remain active.

See [HENKEI Cross-Project Integration Roadmap](https://github.com/ilyaminineli/eli_lab-henkei/blob/main/docs/CROSS_PROJECT_INTEGRATION.md) for I0–I5 sequencing.
