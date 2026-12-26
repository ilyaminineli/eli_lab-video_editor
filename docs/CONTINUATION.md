# Continuation Guide

This document is the handoff point for future implementation sessions. Always inspect the latest `main` state before making changes; this file is guidance, not a substitute for reading the current code.

## Repository and working rules

- Repository: https://github.com/ilyaminineli/eli_lab-video_editor
- Work on `main` only. Do not create branches.
- Implement directly in the repository. Do not create ZIP handoffs or disconnected prototypes.
- Preserve the standalone local-first runtime: `index.html`, `styles.css`, `js/core.js`, `js/app.js`; classic scripts; browser-native APIs; no required framework, bundler, server or cloud processing.
- The project is one canonical model with multiple authoring views. Timeline, graph, viewer and Inspector must operate on the same project state.
- Shared source assets are preserved. Edits belong to clip instances or realisation composition snapshots, not shared source objects.
- Mutations go through project-core commands, with validation, provenance and undo/redo where applicable. UI-only viewport state must not masquerade as project semantics.
- Keep responsive authoring inside the existing MEDIA / VIEWER / GRAPH / INSPECTOR panel system. The compact layout keeps the timeline accessible.
- After implementation, run repository checks, inspect GitHub Actions and update the roadmap, architecture/UI notes and this continuation guide. Clearly distinguish automated verification from manual browser/device acceptance.

## Current implementation state

M2.1–M2.3 foundations are implemented: realisations with shared source assets, multi-layer video composition, and clip-local visual parameters.

M2.4 has an executable clip-local `color-adjust` node and a spatial GRAPH panel:

- Source, color-adjust and output nodes render at their saved composition-graph positions.
- Visible SVG paths are derived from actual typed graph connections.
- Nodes can be repositioned by pointer/touch drag. The drag preview is visual; pointer release commits one `move-graph-node` project command.
- The core command validates world coordinates, records provenance and participates in undo/redo. Node positions remain independent across realisations.
- Pan/zoom/fit are transient viewport state. Zoom controls, fit-to-content, background drag-to-pan and Ctrl/Cmd + wheel zoom are implemented.
- Selecting graph nodes opens contextual properties in the existing Inspector, including X/Y position fields. Color nodes expose their implemented parameters.
- Responsive panel navigation is reused; there is no separate desktop-only graph workspace.
- New color nodes are placed after the previous operation node in the clip's chain, and the output node is moved when needed to avoid immediate overlap.

Read `docs/M2.4-implementation-notes.md`, `docs/architecture.md`, `docs/roadmap.md` and `docs/ui-direction.md` for the current design and implementation detail.

## Next incomplete work

1. **Finish M2.4 connection authoring.** Add model commands and UI gestures for creating, reconnecting and removing typed edges. Validate node and port existence, media type compatibility, input cardinality/occupancy, duplicate edges and cycles. Every edit must be undoable and provenance-tracked. The UI must show clear port affordances, connection previews and invalid-drop feedback. Do not allow the canvas to display a connection that the canonical graph does not contain.
2. **Preserve clip-local evaluation semantics.** A color operation remains attached to a timeline clip instance; changing graph structure for one clip must not alter another use of the same source asset. Keep graph evaluation order derived from typed edges rather than arbitrary screen position.
3. **Only generalize the node registry with a second real operation.** Do not create decorative or non-executable node types. A new node needs input/output typing, parameter schema, command validation, evaluator support, preview implementation and tests.
4. **Then continue M2.5 viewer direct-manipulation handles** for clip transform properties, reusing the existing canonical clip visual command rather than adding parallel UI state.

## Verification and acceptance

- `npm test` runs the project model and standalone runtime tests; `npm run check` checks the classic scripts.
- Latest verified CI run for this implementation slice: https://github.com/ilyaminineli/eli_lab-video_editor/actions/runs/51960941854 (standalone script check passed; 30 tests passed, 0 failed). A later code change must be verified by its own run.
- Browser acceptance with real imported local media, compact touch layouts and pointer/touch graph gestures remains outstanding. Do not claim it is complete based only on Node tests or CI.

## Session start checklist

1. Read this file and the M2.4 notes.
2. Fetch the latest `main` SHA and inspect the relevant core, app, CSS and tests before editing.
3. Continue the next incomplete task above without replacing the runtime architecture.
4. Add focused model and runtime regression tests.
5. Run checks, inspect the latest Actions run and repair failures before finishing.
6. Update docs with what is actually implemented and what remains incomplete.
