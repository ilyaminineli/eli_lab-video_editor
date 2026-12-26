# M0 — Implementation Specification

Status: **Approved foundation**  
Product: **ELI LAB Video Editor**  
Repository: `ilyaminineli/eli_lab-video_editor`  
Baseline branch: `main`

## 1. Product definition

A local-first web-based audiovisual editor in which timeline editing, node-based composition and experimental variation operate on the same non-destructive composition model.

The product is not an imitation of Premiere Pro, DaVinci Resolve or an AI video generator. It is a professional creative instrument whose defining capability is the ability to explore multiple intentional realisations of the same source material.

### Confirmed decisions

| Area                   | Decision                                                |
| ---------------------- | ------------------------------------------------------- |
| Media processing       | Local device only                                       |
| Editing model          | Hybrid timeline + node-based composition                |
| First-version priority | Experimental composition                                |
| Cloud dependency       | None for core editing, preview, save or export          |
| Source handling        | Non-destructive; original media is not overwritten      |
| Creative automation    | Optional, inspectable, reversible and artist-controlled |

## 2. Product goals

1. Import local video, audio and image material.
2. Compose material through a conventional multitrack timeline and a node graph.
3. Make multiple distinct realisations from shared source material.
4. Transform time, space, image, typography and sound independently or relationally.
5. Preserve provenance from source through every derived operation.
6. Save, reopen and export projects locally.
7. Keep creative decisions explicit and reversible.

## 3. Non-goals for the first experimental release

- Cloud collaboration, cloud rendering or hosted project storage.
- Account/login requirements.
- Automatic editing that silently changes a project.
- Full parity with mature NLEs (multicam, advanced colour management, proxy farms, broadcast finishing).
- A mandatory generative-AI service or external API.
- A single prescribed UNFIXED aesthetic.
- A plugin marketplace before the core extension contracts stabilize.

## 4. User and runtime model

The application runs in a modern desktop browser, initially optimized for desktop-sized workspaces. All media processing is performed on the user's device.

### Local data rules

- User-selected media is read locally; media bytes are not sent to a server.
- Project metadata is stored locally.
- Large media should not be copied into IndexedDB as a default persistence strategy.
- Use browser-managed local storage such as OPFS for generated/cache data where supported; IndexedDB for project metadata and indexes.
- File System Access handles are optional conveniences, not the only way to reopen a project. Permission can expire or be unavailable.
- A portable project package must record relative asset references and offer a relink workflow when paths cannot be resolved.
- Clearly distinguish source files, generated cache, proxies and rendered outputs.
- Provide storage usage visibility and cache cleanup that never deletes original user media.

## 5. Application architecture

### 5.1 Architectural layers

1. **Application shell** — workspace layout, commands, panels, shortcuts and accessibility.
2. **Project core** — versioned project document, transactions, undo/redo and migrations.
3. **Media layer** — import, metadata probing, thumbnails, waveform and asset relinking.
4. **Composition model** — shared graph of sources, operations, tracks, clips, layers and outputs.
5. **Timeline adapter** — maps tracks/clips/keyframes to graph operations and graph time.
6. **Node editor adapter** — visualizes and edits the same graph.
7. **Evaluation engine** — resolves graph dependencies and evaluates a composition at a time.
8. **Render backends** — preview and export implementations behind stable interfaces.
9. **Persistence layer** — project serialization, local asset index and cache management.

### 5.2 One composition model

The timeline and node editor are not independent renderers. They are different views/controllers for a shared graph.

A timeline clip is a time-bounded reference to a source or graph output with transforms and automation. A node graph expresses processing and compositing relationships. Editing in either view must update the same underlying project state.

### 5.3 Rendering strategy

Use a capability-based rendering abstraction:

- **Preview:** HTML media elements for robust playback and seeking where appropriate; Canvas/WebGL for compositing; WebGPU only as an optional accelerated backend.
- **Frame-level processing/export:** WebCodecs when supported and verified for the selected codec/configuration.
- **Audio:** Web Audio API and AudioWorklet for realtime playback/mixing.
- **Workers:** move media probing, thumbnail generation, graph evaluation and encoding off the UI thread where APIs permit.
- **Container muxing:** separate demux/mux layer; WebCodecs does not itself parse or produce complete media containers.
- **Fallback:** provide a documented compatibility path. Do not promise export support solely because preview works.

Do not make WebGPU or WebCodecs mandatory at application boot. Detect capabilities per device and codec. Show a clear explanation when a requested export configuration is unavailable. Evaluate a local WASM encoder fallback only after measuring bundle size, memory pressure and performance.

### 5.4 Time model

- Use integer project ticks as the canonical time representation.
- Store frame rate as a rational numerator/denominator, not a floating-point approximation.
- Convert to seconds and media timestamps only at API boundaries.
- Keep source time, clip-local time and project time distinct.
- Define explicit rounding rules for frame boundaries.
- Support variable-frame-rate source metadata without silently assuming constant frame rate.

### 5.5 Performance and memory

- Never decode an entire long source into memory for routine preview.
- Use bounded decode queues and backpressure.
- Close/release decoded frame resources deterministically.
- Cache thumbnails, waveforms and proxies separately from originals.
- Use proxy/preview quality as an explicit performance choice.
- Avoid full-resolution graph evaluation when a lower preview scale is selected.
- Keep the UI responsive during import, analysis and export.

## 6. Initial technology direction

M0 selects architectural boundaries, not a permanent dependency list.

Recommended initial implementation:

- TypeScript for the application and core model.
- Vite for the development/build toolchain.
- React for the application shell and panel UI.
- A small explicit state/command layer with immutable project transactions.
- Web Workers for background tasks.
- IndexedDB for project/index metadata.
- OPFS where supported for application-managed generated data and cache.
- Canvas/WebGL baseline composition backend; optional WebGPU backend behind an adapter.
- Web Audio API for audio preview.
- WebCodecs behind feature and codec capability checks.
- A maintained container demux/mux library selected after a compatibility spike.

Before adding dependencies, record the reason, license, maintenance state, browser support and bundle impact. Keep the composition engine framework-independent.

## 7. Initial workspace

The first workspace should contain:

- **Viewer:** current composition and direct manipulation.
- **Timeline:** tracks, clips, playhead, ranges and keyframes.
- **Graph:** nodes and connections for composition/processing.
- **Media library:** imported source material and generated assets.
- **Inspector:** context-sensitive properties of the selected item.
- **UNFIXED panel:** visual family, variation mode, constraints and realisation comparison.
- **Project/status area:** save state, media availability, render progress and capability warnings.

Panels must be resizable and collapsible. Workspace layout must not dictate the project's semantic structure.

## 8. First experimental release acceptance criteria

A user can:

1. Open the application without signing in or connecting to a service.
2. Import a local video, audio file and still image.
3. Create a project with a defined rational frame rate and canvas size.
4. Place, trim, move and layer clips on a timeline.
5. Create a graph operation and connect it to a composition output.
6. See timeline and graph edits reflected in the same viewer.
7. Create at least two realisations that share source assets but have different graph/timeline states.
8. Compare realisations without overwriting one another.
9. Save and reopen the project locally.
10. Relink a missing source asset.
11. Export a supported local render with clear codec/container capability reporting.
12. Undo and redo editing operations without corrupting graph references or provenance.

The first experimental release is not complete if the UI looks finished but the shared project model, persistence or export path is fake.

## 9. Quality requirements

- No network requests carrying user media.
- No silent destructive edits.
- Deterministic project serialization for equivalent project state.
- Versioned schema and tested migrations.
- Undo/redo for user-visible mutations.
- Recoverable export failures and visible progress.
- Keyboard-operable primary editing actions.
- Clear distinction between unsupported capability and application error.
- Unit tests for time math, graph evaluation, transactions and migrations.
- Integration tests for import → edit → save → reopen → export.
- Performance tests using representative long/high-resolution media.

## 10. M0 exit criteria

- Product decisions documented.
- Architecture and data model documented.
- UNFIXED principles translated into testable product constraints.
- Milestones and decision log established.
- Browser/media capability risks recorded.
- No premature application stack or rendering backend lock-in beyond the approved initial direction.

M0 does not claim an implemented editor. M1 begins application scaffolding and the first executable vertical slice.
