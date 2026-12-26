# Project Data Model

Status: implemented JavaScript contract, ProjectDocument schema version 2. This document records both the M2 realisation shape and the intended extension points.

## Design rules

1. Source assets are immutable references; edits create operations and references.
2. Timeline and node graph are views over one composition model.
3. Time is stored in integer ticks with a rational frame rate.
4. Every entity has a stable ID.
5. Multiple realisations share source assets but own independent edit states.
6. Provenance links every derived output to its inputs and operation history.
7. UI layout state is separated from render semantics.
8. The document is versioned and migratable.

## Top-level project

```text
Project
  id
  schemaVersion
  metadata
  settings
    canvas: width, height, pixelAspectRatio
    frameRate: numerator, denominator
    timebase
    color: workingSpace, transferFunction (future-ready)
  assets[]
  composition                 // active realisation's composition view
  realisations[]
    id
    name
    composition               // independent graph + timeline snapshot
    createdAt
  activeRealisationId
  provenance[]
  editorState
```

## Core entities

### Asset

Represents a local source or generated resource.

- `id`
- `kind`: video | audio | image | vector | text | generated
- `displayName`
- `sourceReference`: relative path, optional file handle metadata, or package reference
- `availability`: available | missing | permission-required
- `mediaMetadata`: duration, dimensions, frame rate, codecs, audio channels, sample rate
- `fingerprint`: optional size/hash/metadata identity for relinking
- `createdAt`

Do not serialize ephemeral object URLs as durable asset references.

### Composition

A named composition with canvas/time settings and a graph output.

- `id`
- `name`
- `settings`
- `graph`
- `timeline`
- `outputNodeId`

### Graph node

- `id`
- `type`
- `version`
- `parameters`
- `inputs`
- `outputs`
- `temporalPolicy`
- `provenance`
- Clip-local processing nodes carry `clipId` ownership; the current `color-adjust` node uses typed video input/output ports and versioned brightness, contrast, saturation and hue parameters.
- `position: {x, y}` is persistent composition-layout metadata. It does not affect evaluation order or render semantics.
- Optional `generation` metadata identifies generated nodes with a generator ID/version, recipe/style and deterministic seed. The generated node remains an ordinary editable node with normal parameters.

The current typed graph commands create, reconnect, remove and move nodes/edges through validated project mutations. A target input may have only one incoming connection for the current Color node; composition output is intentionally multi-input. Duplicate edges, incompatible ports, cross-clip processing routes and cycles are rejected. Evaluation follows edges, not visual positions.

Node definitions are registered by a versioned node type registry. Unknown node types must be preserved as opaque data where possible and reported, not silently discarded.

### Timeline

- `tracks[]`
- `clips[]`
- `keyframes[]`
- `markers[]`
- `playhead` (editor state, not necessarily semantic project data)

A clip stores source/graph reference, project start, source in/out, playback rate, enabled state, a visual parameter object (position, scale, rotation, crop, opacity, fit mode and blend mode), audio properties and optional automation. Optional `generation` metadata records generator ID/version, run ID, recipe/style, seed, sequence index and constraints such as requested target duration. It describes how the clip was proposed; it does not replace the clip's normal editable timing/source fields.

Visual parameters and generated clip instances are clip-local, serializable and therefore independent per realisation. Track ordering and clip overlap are explicit. For visual composition, video tracks are stored bottom-to-top: later video tracks composite over earlier ones. The timeline UI displays that order top-to-bottom, so the highest visual layer appears at the top of the track list. The evaluator returns each track's active clip with a stable layer index.

### Realisation

An independent interpretation of the shared source registry. In schema v2, each realisation owns a complete composition snapshot:

- `id`
- `name`
- `composition` — independently identified graph, output node, tracks and clips
- `createdAt`

The project stores `activeRealisationId` and exposes its composition at `project.composition` for the active authoring view. The active composition is mirrored into the matching realisation record on every project command. Switching realisations swaps the active composition; it does not copy or mutate source assets.

Creating a realisation deep-clones composition, graph-node, edge, track and clip IDs while retaining the project-level asset IDs referenced by source nodes and clips. This prevents branch edits from colliding while keeping the underlying source material shared.

Future realisation metadata such as creative mode, visual family, constraints and parent-branch lineage can be added without changing the shared-source invariant.

### Procedural generation run

A generator run is represented by ordinary project entities and provenance rather than a flattened media replacement. The provenance record stores the selected source IDs, operation type, recipe/version, seed, constraints and generated output IDs. Generated timeline clips or graph nodes carry compact per-entity metadata that points back to the run.

The current Auto Montage command generates frame-aligned timeline clip instances from a local source pool. Its default behavior creates a new realisation with a clean timeline and cloned source/output graph structure while retaining the same project asset registry. The current Auto Color command generates an ordinary clip-local Color node with seeded parameters. A future audio-analysis adapter may add beat/onset/phrase markers as inspectable metadata, but analysis is optional and is not part of the current generator contract.

### Provenance record

- `id`
- `operationId`
- `inputEntityIds[]`
- `outputEntityIds[]`
- `operationType`
- `parametersSnapshot`
- `author`: user | system-assisted
- `timestamp`
- `parentRecordIds[]`

## Time representation

Store project time as integer ticks. Store frame rate as a rational pair (for example 30000/1001), and define a project timebase capable of representing frame and audio sample boundaries. Never use floating-point seconds as the canonical persisted edit coordinate.

Keep these domains separate:

- source media timestamp;
- clip-local time;
- composition/project time;
- audio sample position;
- frame index.

All conversions must use explicit rounding policies.

## Graph constraints

- Typed ports and validated connections.
- Stable node IDs and versioned node implementations.
- No accidental cycles.
- Explicit delay/feedback semantics if feedback is introduced.
- Deterministic parameter serialization.
- Cache keys include node version, parameters, upstream revisions and evaluation time.
- A node failure must not corrupt the project document.

## Persistence

- Project document: versioned JSON.
- Local metadata/index: IndexedDB.
- Generated cache/proxies: OPFS where supported.
- Source media: user-managed original files; never silently copied to a cloud.
- Portable package: project JSON plus optional user-selected media inclusion and relative asset paths.
- Reopen: resolve asset references, request permission or offer relinking.

## Undo/redo

All user-visible changes are commands with reversible effects or immutable before/after snapshots. Undo history is project-local during the editing session; durable history/provenance is a separate concept and should not cause unbounded document growth.

## Migration policy

- Every project has `schemaVersion`.
- Migrations are sequential, deterministic and tested.
- Preserve unknown optional fields where possible.
- Back up the original project before destructive migration.
- Never silently drop unsupported nodes, assets or provenance.
