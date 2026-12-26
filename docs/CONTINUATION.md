# Continuation Guide

Always inspect the latest `main` state before editing. This guide records current boundaries and the next intended sequence; it does not replace reading the code.

## Repository rules

- Repository: https://github.com/ilyaminineli/eli_lab-video_editor
- Work on `main` only. Do not create branches.
- Implement directly in the repository. No ZIP handoffs or disconnected prototypes.
- Preserve the standalone local-first runtime: `index.html`, `styles.css`, `js/core.js`, `js/app.js`; classic scripts; no required framework, bundler, server or cloud processing.
- One canonical project model drives timeline, graph, viewer, Inspector and realisations.
- Shared source assets are preserved. Edits belong to clip instances, typed graph operations or independent realisation composition snapshots.
- Mutations go through core commands with validation, provenance and undo/redo.
- Distinguish durable project data from transient view state (panel selection, scroll, pan and zoom).
- Keep responsive authoring inside the existing MEDIA / VIEWER / GRAPH / INSPECTOR / TIMELINE panel strip. Do not add a detached mobile or desktop-only application.
- Update tests and documentation with every implementation slice. State clearly whether verification was automated or manually performed.

## Current implementation state

### M2.4 — typed graph editing

- The GRAPH panel is a spatial view of the active composition graph. Source, color-adjust and output nodes use saved composition positions; SVG paths are projections of the actual typed connections.
- Nodes are pointer/touch movable; one `move-graph-node` command commits a gesture with validation, provenance and undo/redo.
- Pan, zoom, fit and selection are integrated with the existing responsive workspace.
- Output ports support multiple inputs for layered sources. Color operation inputs are single-connection ports. Clip-local routes cannot cross between clip instances; duplicate edges, incompatible media types, occupied processing inputs and cycles are rejected.
- Output/input port gestures create routes; selecting a wire exposes contextual Inspector actions. A selected wire can be reconnected atomically, or removed. Each graph edit is a command with provenance and undo/redo.
- Evaluation follows actual typed graph routes, not screen positions or node-array order. Color-node insertion and removal preserve manually edited topology.
- The executable processing node remains clip-local `color-adjust`. Browser CSS-filter preview semantics are still an approximation, not color-managed grading.

### Responsive timeline and placement

- Compact navigation has five panels: MEDIA, VIEWER, GRAPH, INSPECTOR and TIMELINE. The timeline can expand to become the primary compact workspace while remaining persistent on desktop.
- Timeline zoom drives ruler grid, clip geometry, scrub/drop mapping and zoom-centered scrolling.
- Clicking a lane scrubs the playhead. The active source can be placed at the playhead. Clips can be pointer/touch moved, frame-snapped trimmed at the end, and moved between compatible video layers. Audio/video track-kind changes are rejected.
- Drag/drop from MEDIA remains available. The clip handles are explicit touch targets, not hover-only affordances.

### Procedural generation foundation

- **Auto Montage** is a deterministic, seeded, frame-aligned cut planner for local video and still-image sources. Generated clips are normal editable timeline clips with source in/out and recipe metadata.
- Auto Montage creates a clean new realisation by default. It clones the composition’s source/output graph structure, creates empty timeline tracks, and keeps the same project-level source assets. The previous edit remains unchanged. An explicit option appends into the active realisation.
- Each generated montage clip records generator ID/version, run ID, seed, style, sequence index and requested target duration; project provenance links selected source assets to generated clips.
- **Auto Color** uses a deterministic style recipe and seed to create a real clip-local `color-adjust` graph node. Its output parameters remain manually editable. Recipe/version/seed are recorded in node metadata and provenance.
- This is an intentionally small first generator surface, not a claim that automatic video editing or audio analysis is complete.

Read `docs/M2.4-implementation-notes.md`, `docs/generative-workflows.md`, `docs/architecture.md`, `docs/roadmap.md` and `docs/unfixed-product-principles.md`.

## Next incomplete work

1. **M2.5 — viewer direct manipulation.** Add handles for position, scale and rotation using the existing clip visual schema and `set-clip-visual` command. Support pointer/touch, visible snapping/guides where useful, modifier semantics, keyboard precision and undo grouping. Do not create parallel view-only transform state.
2. **Timeline finishing.** Validate touch behavior in a real browser at narrow and tablet widths. Review lane scrolling vs gesture capture, clip selection vs move grips, and trim affordances. Then consider slip edit, ripple/roll and track reorder as explicit commands rather than overloading move/trim.
3. **Richer procedural video workflows.** Build deterministic *plans* from user-selected sources and constraints; support candidate batches, A/B and per-run provenance. Keep generated clips, graph operations, transitions and timing independently editable. Do not bake a montage into one file as the primary result.
4. **Optional audio-informed montage.** Add a local analysis adapter that may produce beat, onset, phrase or energy markers as inspectable metadata. A cut plan may use these markers only when the user selects that timing mode. Manual markers and fixed-duration mode must remain available; analysis must not infer artistic intent or be required for ordinary editing.
5. **Expand effects only as executable graph operations.** Each operation needs typed ports, a versioned parameter schema, command validation, evaluator support, preview behavior and tests. Keep generated recipes as editable parameters, not flattened filters.
6. **Later M5 audio foundations.** Waveforms, audio clock, envelopes, routing and audiovisual modulation should reuse the same project time model and local-only source policy.

## Generator contract

Use the pattern already established in this repository and informed by the deterministic workflows in [Reawarp](https://github.com/ilyaminineli/eli_lab-reawarp):

`selected sources + constraints + recipe/version + seed → editable plan → clip/node instances → provenance`

Every generator must expose its input set, recipe, seed, version and constraints; produce inspectable editable entities; permit selective manual revision/rejection; and preserve the source. Multiple candidates should coexist as realisations rather than competing for one overwritten “best” result. Do not imply a feature is audio-aware until a real local analysis path and tests exist.

## Verification and acceptance

- `npm test` runs model and standalone-runtime tests; `npm run check` checks the browser scripts.
- Latest verified CI run: https://github.com/ilyaminineli/eli_lab-video_editor/actions/runs/51964562607 — standalone check passed; 40 tests passed, 0 failed.
- Direct browser acceptance with imported local media, mobile/tablet dimensions and touch gestures remains outstanding. Do not claim CI substitutes for this.

## Session start checklist

1. Read this guide and the relevant milestone notes.
2. Fetch latest `main` SHA and inspect the current core, app, CSS and tests.
3. Implement the next item above without replacing the architecture.
4. Add focused core/runtime regression tests.
5. Run the checks and inspect the workflow logs for the latest SHA.
6. Update the roadmap, architecture, UI direction and continuation documents to match the actual code.
