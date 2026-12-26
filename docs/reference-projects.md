# Reference Projects — Product Capabilities and UNFIXED Direction

These projects are product and architecture references, not implementation dependencies. The editor remains a standalone local HTML/CSS/JavaScript application with a browser UI, shared project model and non-destructive source handling.

## Why these references matter

### FilmCraft — editing depth, command model, rendering discipline

Repository: https://github.com/storytold/filmcraft

Useful ideas:

- A headless editing engine behind multiple front ends, with every edit exposed as a named command.
- Exact integer timeline time and rational frame rates.
- A project model separated from UI/view state.
- CPU reference rendering with a faster GPU path tested against it.
- Familiar source/program monitors, multi-track timeline, markers, track targeting, sync locks and dedicated editing tools.
- Colour workspaces, scopes, audio mixing, keyframes, interchange and export treated as coherent parts of the same engine.
- The same core made available through a browser/WASM frontend and a control API.

UNFIXED adaptation:

- Keep the command-first project core and exact time model.
- Treat browser rendering as a backend, not the definition of the project format.
- Use reference rendering and deterministic test scenes to catch silent pixel regressions before optimizing.
- Provide useful inspectable operations without forcing the interface to become a conventional Premiere clone.

Not adopted:

- Rust, Cargo workspace, egui, native FFI or FilmCraft's codec implementation are not runtime dependencies.
- FilmCraft's source is Apache-2.0 licensed; no code or assets are copied by this project.

### Olive — compositional thinking and typed visual operations

Repository: https://github.com/olive-editor/olive

Useful ideas:

- A node is a processing unit with typed inputs and outputs; connecting nodes creates a visual processing system.
- Nodes have clear categories such as generators, colour, filters, keying, distortion, time, transitions and output.
- Timeline items and effects can participate in a common render graph rather than maintaining an unrelated effects stack.
- Node inputs can be user-set or connected to upstream values; parameters can be keyframed and cached.

UNFIXED adaptation:

- A node should communicate what an operation does to a source, not merely decorate a graph.
- Preserve stable node identity, typed ports, per-node parameters, validation and explicit evaluation order.
- Build the graph progressively: source → transform → effect → composite/output.
- Keep a readable timeline even when a realisation becomes graph-heavy.

Not adopted:

- Olive's Qt/C++ desktop architecture and GPL-3.0 source are not copied or linked into this project. Its node model is a conceptual reference only.

### FFCreator — scene objects, procedural composition and motion language

Repository: https://github.com/tnfe/FFCreator

Useful ideas:

- A scene is assembled from independent visual and audio objects: images, video, text, shapes, music and data-driven graphics.
- Objects can receive animation with explicit from/to values, duration, delay and easing.
- Scenes have durations and transitions.
- Reusable objects and declarative parameters make it possible to generate many materially different compositions from a small set of inputs.
- Charts and text are treated as composition elements rather than flattened assets.

UNFIXED adaptation:

- Add generated text, shape, vector and data objects as first-class source types.
- Treat motion curves and scene transitions as editable project data.
- Make procedural compositions inspectable and revisable instead of locking them into templates.
- Allow a source object to become several different realisations through different parameter states.

Not adopted:

- FFCreator is a Node.js/FFmpeg rendering library, not a browser-native interactive editor. It does not define this app's runtime or local data model.

### FreeCut — browser-native editing capabilities

Repository: https://github.com/walterlow/freecut

Useful ideas:

- Local media and project workspaces, multi-track editing, multiple sequences and compound clips.
- Source monitor, frame-accurate preview, thumbnails, waveforms, markers and keyboard shortcuts.
- Clip and track controls, masks, transforms, keyframes, colour tools, scopes and effects.
- Capability-based use of WebGPU, WebCodecs, Web Workers, OPFS and the File System Access API.
- Feature modules separated from the playback/render runtime and browser-specific infrastructure.

UNFIXED adaptation:

- Keep the editor browser-first and local-first, with capabilities detected at runtime.
- Give the timeline, viewer, source bin and inspector consistent behavior across workspaces.
- Introduce higher-performance browser APIs only behind explicit capability checks and a Canvas2D fallback.
- Consider workspace presets as presentation changes, never as a second project state.

Not adopted:

- FreeCut's React/TypeScript/Vite stack is not adopted. The required entry point remains static HTML/CSS/JavaScript that can be opened locally without a build toolchain.

## The UNFIXED interpretation

The goal is not to reproduce a conventional NLE feature checklist. Those features are useful when they expand the number of ways material can be interpreted.

**Identity ≠ Realisation** remains the central principle:

- A source is preserved material, not a disposable timeline clip.
- A clip is one use of a source in a particular composition.
- A realisation is an editable interpretation with its own graph, timeline, parameters and provenance.
- Several realisations can disagree without one overwriting the others.
- An operation should remain inspectable, reversible and available for recombination.
- Procedural and generated objects should remain editable rather than being flattened prematurely.
- The interface should make experimentation feel safe: fork, compare, alter, adopt, or abandon.

The editor should support both deliberate construction and uncertain exploration: layered collage, typographic motion, image/video juxtaposition, time distortion, sound/image relationships, procedural graphics and non-linear documentary structures. It should not force every work into a conventional beginning-middle-end video.

## Capability roadmap derived from the references

| Area                   | Capability direction                                                      | Planned milestone |
| ---------------------- | ------------------------------------------------------------------------- | ----------------- |
| Realisations           | Branch, compare, preserve and selectively adopt interpretations           | M2.1–M2.6         |
| Layers and composition | Transform, opacity, blend, crop, masks and true compositing               | M2.2–M2.5         |
| Node system            | Typed processing operations, generators, effects, validation and graph UI | M2.4 / M7         |
| Motion                 | Keyframes, easing, speed, loops, freeze, reverse and scene transitions    | M3                |
| Generative materials   | Text, vector, shape, data/diagram and procedural source objects           | M4                |
| Audio                  | Waveforms, envelopes, mixing, routing, effects and visual relationships   | M5                |
| Delivery               | Local capability-based rendering, encoding, muxing and queue recovery     | M6                |
| Workstation            | Edit/Compose/Color/Motion workspaces, shortcuts, markers and diagnostics  | M7                |

## Engineering guardrails

1. **One canonical project model.** Timeline, node graph, viewer, comparison and export must evaluate the same composition data.
2. **Command-first mutation.** UI controls call validated project commands; no panel owns a private edit model.
3. **Local-first by default.** Imported media is never uploaded. Project metadata and references are stored locally; the user controls exports and packages.
4. **Static browser runtime.** The shipped editor remains HTML/CSS/JavaScript, without requiring npm, Node, React, Vite or a server to open it.
5. **Progressive capability.** Canvas2D and browser media elements are the baseline. WebGPU, WebCodecs, workers, OPFS and File System Access are optional enhancements, not hidden prerequisites.
6. **Test behavior, not only structure.** Model tests are necessary. Compositor changes also need known-scene pixel checks and manual browser review.
7. **No premature export promises.** A preview compositor is not an export pipeline. Encoding/container support remains a separately tested milestone.
8. **No direct code reuse from reference repositories in this milestone.** Study their models and workflows; any future dependency or copied implementation requires a separate license, provenance and compatibility review.

## Reference status checked

The descriptions and feature lists were reviewed against the repositories and their documentation on 26 December 2026. Repositories may evolve; this document records the design lessons relevant to this project, not a claim of feature parity.
