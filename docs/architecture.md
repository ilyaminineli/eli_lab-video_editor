# Architecture

## Governing rule

**One project model, multiple authoring views, multiple render backends.**

The timeline, node graph, viewer and variation laboratory are not separate products. They operate on the same versioned project document and composition graph.

## System map

```text
Application Shell
  ├── Workspace / Panels / Commands
  ├── Timeline View ─────────────┐
  ├── Node Graph View ──────────┤
  ├── Viewer / Inspector ───────┤
  └── Variation Laboratory ────┤
                                ▼
                         Project Core
                   Commands / Transactions
                     Undo / Redo / History
                                │
                                ▼
                         Project Document
                                │
                       Composition Graph
             ┌──────────────────┼──────────────────┐
             ▼                  ▼                  ▼
        Media Sources      Timeline Tracks     Graph Operations
             └──────────────────┼──────────────────┘
                                ▼
                         Graph Evaluator
                                │
                  Render Backend Abstraction
                  ├── Preview (Canvas/WebGL)
                  ├── Optional WebGPU
                  ├── Audio (Web Audio)
                  └── Export (WebCodecs + muxer)
                                │
                                ▼
                       Local Persistence
                IndexedDB / OPFS / Project Package
```

## Runtime shell

The current M1 application is delivered as local static files: `index.html`, `styles.css`, `js/core.js` and `js/app.js`. Browser runtime code uses classic script tags rather than module imports so the project can be opened directly from a local `file://` URL without a bundler or local server. Node.js is optional and used only by repository checks.

The browser shell owns DOM presentation and event wiring. The JavaScript project core owns the canonical project schema, commands, provenance, undo/redo, graph validation/evaluation, timebase and browser-local persistence. Media bytes remain in browser object URLs; only project metadata and local-file references are persisted.

### M2.2 — Multi-layer composition

Video tracks are stored in bottom-to-top order in the composition timeline. The evaluator returns one active visual clip per video track at a project time, preserving that stable track order and the original track index. The timeline presents the stack in reverse vertical order so the uppermost visual layer appears first.

The program viewer uses a Canvas2D compositor for timeline output. It draws image and video sources into the project canvas in evaluator order, fitting each source into the project frame. Source video elements remain browser-managed local object URLs and are cached per timeline clip and preview surface; they are not persisted as project data. The playhead clock drives video seeking and playback-rate mapping. In A/B mode, the active and comparison realisations are evaluated independently at the same project time and drawn to separate canvases.

### M2.4 — Typed spatial processing graph

The first executable graph operation is clip-local `color-adjust`. A node owns parameters (brightness, contrast, saturation and hue) on a timeline clip instance, never on the shared source asset. The Canvas2D preview applies the operation through browser CSS-filter semantics; this is a preview approximation, not color-managed grading.

The GRAPH panel is a spatial view of the canonical graph. Node coordinates are saved composition layout metadata; viewport pan/zoom/fit and selection remain transient UI state. Typed SVG connection paths are derived from `graph.connections`. Source, Color and output nodes expose typed input/output ports. Pointer/touch gestures create routes, reconnect selected edges and remove selected edges through project commands. Core validation rejects missing nodes/ports, incompatible media types, duplicate edges, occupied Color inputs, cross-clip operation routes and cycles. Composition output remains multi-input for video layers and audio. Each edit records provenance and participates in undo/redo.

Evaluation walks the actual source → processing → output path for the active clip. It does not infer processing order from screen position or node-array order. Adding a Color node inserts it at the end of the currently evaluated clip-local path; removing a node bridges its immediate neighbors when valid. These commands preserve manually edited routes rather than silently rebuilding an assumed default chain. Node positions and graph connections belong to each realisation's composition snapshot.

### Responsive timeline authoring

The workspace panel strip exposes MEDIA, VIEWER, GRAPH, INSPECTOR and TIMELINE. In compact layouts, TIMELINE expands as the primary work panel while keeping the same project and composition state. Desktop retains its persistent timeline. Timeline zoom is a view parameter shared by the ruler, lane grid, clip geometry, scrub/drop conversion and pointer gestures; it does not alter project time.

Timeline commands support frame-snapped clip movement, compatible video-layer moves and end trimming with source-range validation. Lane clicks scrub project time and a selected source can be placed at the playhead on an explicitly selected compatible track; the default video target is the topmost layer. Fit-to-content and center-playhead controls operate on the same zoom/time mapping used by the ruler, clip geometry, drops and pointer gestures. Timeline scroll position survives normal UI rerenders, and clip drags auto-scroll near horizontal/vertical viewport edges. In compact mode the TIMELINE panel uses the available app viewport, with sticky title and transport controls; desktop retains the persistent timeline dock. Audio/video track-kind changes are rejected.

### Procedural generation contract

Generators create editable plans and project entities, not flattened replacement media. A generation run records its selected sources, recipe/style, version, seed, constraints and output IDs in project data/provenance.

Auto Montage uses a deterministic seeded planner to produce frame-aligned, source-linked timeline clips. Its default is a new realisation with cloned graph/track identities, a clean timeline and the same project-level source registry. Appending into the current realisation is an explicit choice. A batch can produce one to four independent candidate realisations: the visible batch seed is retained, candidate seeds are derived deterministically using a versioned namespace, and every generated clip records run, batch/candidate seed, candidate index/count and recipe metadata. The first candidate becomes active but none is ranked; each remains an ordinary editable realisation and the whole batch is one undoable core command.

Auto Color currently emits an ordinary clip-local Color node with deterministic recipe parameters. The parameters remain editable in the existing Inspector. This is the first procedural effect path; it does not constitute a general auto-FX registry.

The next FX/automation layer is constrained by the [automation model](automation-model.md): explicit target registry, owner and time-domain validation, versioned lanes and deterministic recipes. These are design contracts for M3; arbitrary property-path mutation and placeholder effect nodes are intentionally excluded.

This contract borrows from the deterministic generation → event/score → stems → routing/automation → project lineage pattern used in [Reawarp](https://github.com/ilyaminineli/eli_lab-reawarp), but does not import its Python/audio architecture. The video-editor equivalent is selected sources + constraints + recipe/seed → cut/node plan → clip/node instances → provenance. Optional local audio analysis may later expose beat/onset/phrase markers as inspectable timing metadata; it is not implemented yet and must never be required for manual editing or presented as inferred creative intent.

Audio preview and synchronized multi-track mixing remain M5.

### M2.3 — Per-clip visual parameters

Visual treatments are stored on the clip instance, not on the shared source asset. The command layer validates position, scale, rotation, normalized crop, opacity, fit mode and blend mode, then records the edit in provenance. Canvas2D applies crop → fit → position → rotation → scale → opacity/blend in a saved drawing context. A/B comparison evaluates the same clip-level visual schema independently for each realisation. Existing schema-v2 clips without a visual object receive neutral defaults at evaluation time.

## Realisation model (M2.1)

A project owns one immutable source asset registry and one or more editable realisations. Each realisation stores an independently identified composition snapshot (graph, tracks and clips). `project.composition` is the active realisation's composition view for the authoring shell; project commands synchronize that view back into the active realisation record. A switch changes the active ID and composition together.

A new realisation clones composition, graph node/edge, track and clip identities while retaining asset IDs. This makes source material shared but edit state independent. A/B comparison evaluates the selected inactive realisation at the same project playhead; it does not create a second project or a duplicate media library.

Schema version 2 adds the realisation registry and active-realisation pointer. Version 1 projects migrate into a single initial realisation without changing their composition or asset identities.

## Boundaries

### Project core

Owns the canonical project state, IDs, commands, transactions, undo/redo, schema versions and migrations. It must not depend on React or DOM APIs.

### Composition graph

A directed graph of typed operations. Nodes declare input/output types, parameters, temporal behavior and evaluation requirements. Graph validation rejects missing inputs, invalid types and cycles except where an explicitly designed feedback/delay node defines safe temporal feedback.

### Timeline adapter

Tracks and clips are authoring structures that resolve to graph sources and operations. Timeline operations are translated into project commands. Timeline UI does not own a parallel copy of edit state.

### Node editor adapter

Provides a spatial view of graph nodes and connections. Node positions, zoom and selection are editor-layout metadata, not render semantics.

### Evaluation engine

Evaluates the graph at a project time and preview quality. It must support caching, invalidation, cancellation and bounded resource use.

### Render backends

A backend advertises capabilities and accepts a normalized render request. The application chooses a backend based on actual capability checks, not browser brand assumptions.

## Local-first guarantees

- No cloud processing dependency.
- No upload of user media.
- Offline core after application assets are available.
- Local project metadata and user-controlled asset references.
- Export runs on-device.
- Optional update checks, if ever introduced, must not include project/media contents and must be disableable.

## Reliability contracts

- Every persistent entity has a stable ID.
- Mutations occur through commands/transactions.
- A failed transaction leaves the project unchanged.
- A graph evaluation failure is isolated and reported at the affected node/output.
- Missing media does not delete dependent edits.
- A render job captures an immutable project snapshot/revision.
- Cache eviction never removes original sources.
- All decoded frame/audio resources have explicit lifecycle management.

## Browser capability strategy

WebCodecs, WebGPU, OPFS and File System Access are capability-enhancing APIs, not assumptions. Detect availability and specific codec support at runtime. Maintain a tested baseline path for preview and project editing when advanced APIs are unavailable.

## Reference documentation

- [MDN — WebCodecs API](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API)
- [MDN — Using WebCodecs](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Using_the_WebCodecs_API)
- [MDN — VideoEncoder compatibility](https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder)

WebCodecs provides codec primitives, not a complete media-container demux/mux system. That boundary must remain explicit.

## Related design notes

- [Generative workflows](generative-workflows.md) defines reproducible editable cut/effect plans, provenance and optional audio-informed timing.
- [UNFIXED product principles](unfixed-product-principles.md) governs generated outputs as proposals and independent realisations.



### Responsive workstation behavior

The application shell keeps one canonical project state while compact layouts switch the visible authoring panel. The five-panel switcher changes only presentation; MEDIA, VIEWER, GRAPH, INSPECTOR and TIMELINE remain adapters over the same project. On compact screens, the timeline has a focused panel state rather than being compressed into the viewer/graph area. On desktop it remains persistent below the primary workspace. Timeline and graph viewport navigation never alters project timing or graph semantics.
