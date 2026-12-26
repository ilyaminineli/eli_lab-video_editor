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

### M2.4 — Typed clip-local processing nodes

The first executable graph operation is color-adjust. Each node belongs to a timeline clip instance (not the shared asset), stores versioned parameters (brightness, contrast, saturation and hue), and is connected through typed image ports. The original direct source-to-output connection remains as the base route; the processing route is additive and clip-scoped. The evaluator resolves the node parameters for each active clip, and the Canvas2D backend applies them through its filter pipeline. Commands add, update and remove nodes, with validation, provenance and undo/redo. Realisation cloning remaps each operation's owning clip ID.

The GRAPH panel is a spatial view of the canonical composition graph. Source, color-adjust and output nodes are positioned from each node's saved `position` metadata, and connection paths are projected from the actual typed `connections` array rather than inferred from a visual layout. Dragging a node commits one `move-graph-node` command on pointer release; the command validates world coordinates, records provenance and participates in undo/redo. Node positions are part of each realisation's composition snapshot and are remapped/copied when a realisation is forked. Selection exposes context-specific properties in the existing Inspector. Canvas pan/zoom/fit are transient view state and do not alter project semantics. The current editor displays existing routes but does not yet create, reconnect or delete edges interactively. Multiple operation nodes can be stored per clip; their current evaluation order is the order in which they appear in the composition graph. This first pass uses browser CSS filter semantics and is a preview operation, not a color-managed grading pipeline.

Audio preview remains outside this compositor. This slice does not claim synchronized multi-track audio mixing; that remains M5.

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


### Responsive workstation behavior

The application shell keeps one canonical project state while compact layouts switch the visible authoring panel. The panel switcher changes only presentation; media, viewer, graph, Inspector and timeline remain adapters over the same project. Timeline zoom is a view parameter shared by ruler spacing, clip geometry and pointer-to-time conversion, so responsive changes do not alter project timing. The compact layout keeps the timeline persistent and uses progressive disclosure for source bin, graph and Inspector access.
