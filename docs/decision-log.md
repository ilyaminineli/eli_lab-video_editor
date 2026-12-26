# Decision Log

Decisions are recorded with status and rationale. Reversing a confirmed decision requires an explicit review entry.

## D-001 — Local-first media processing

**Status:** Confirmed  
**Decision:** Media import, preview, editing, persistence and export run on the user's device. No cloud media upload or remote rendering dependency.  
**Rationale:** Privacy, ownership, offline capability and predictable creative control.  
**Consequences:** Browser memory/storage limits and codec support must be treated as first-class engineering constraints.

## D-002 — Hybrid editing model

**Status:** Confirmed  
**Decision:** Conventional multitrack timeline and node-based composition are two views over one shared project/composition model.  
**Rationale:** Preserve familiar editing actions while allowing experimental graph-based relationships.  
**Consequences:** Timeline and graph must not maintain separate render state.

## D-003 — Experimental-first first version

**Status:** Confirmed  
**Decision:** The first usable version prioritizes experimental composition, multiple realisations and visual exploration.  
**Rationale:** This is the project's defining difference, not an afterthought.  
**Consequences:** The first vertical slice must prove shared source material and distinct editable realisations, while retaining a functional timeline.

## D-004 — Non-destructive source model

**Status:** Confirmed  
**Decision:** Original media is immutable from the editor's perspective. Transformations are represented as editable operations and graph state.  
**Rationale:** Preserve provenance and enable alternate interpretations.  
**Consequences:** Missing source media must not erase edit structure.

## D-005 — Capability-based rendering

**Status:** Confirmed as architectural direction  
**Decision:** WebCodecs, WebGPU, OPFS and File System Access are optional capabilities selected after runtime detection.  
**Rationale:** Browser support and codec support vary.  
**Consequences:** Preview, editing and export capability must be reported separately.

## D-006 — Initial implementation stack

**Status:** Proposed for M1  
**Decision:** TypeScript + Vite + React shell; framework-independent project/composition core; worker-based processing; IndexedDB metadata and OPFS cache where supported.  
**Rationale:** Practical browser application foundation without coupling the editing model to the UI framework.  
**Review required:** Confirm after a minimal build and browser capability spike.

## D-007 — Shared graph is canonical

**Status:** Confirmed architectural invariant  
**Decision:** Timeline clips, node operations and composition outputs resolve through one project model.  
**Rationale:** Prevent disconnected editing subsystems and inconsistent preview/export behavior.  
**Consequences:** Every editing action becomes a project command/transaction.

## Open decisions for M1/M2

- Exact graph library strategy: custom typed graph model versus adopting a focused library.
- Rendering implementation: Canvas2D baseline, WebGL backend and the scope of optional WebGPU.
- Container mux/demux dependency and licensing.
- Project package format and relinking UX.
- Minimum supported browser/version matrix.
- First supported import/export codec and container combinations.
- Whether proxies are generated automatically or only on request.

## D-009 — Standalone local browser runtime

**Decision:** Deliver the editor as plain HTML, CSS and JavaScript opened locally from `index.html`. Do not require GitHub Pages, a hosted runtime, Node.js, npm dependency installation, React, TypeScript, Vite or a local development server to use the editor.

**Rationale:** The editor is a local authoring instrument and will later be integrated into the HENKEI local workspace. A standalone browser runtime keeps media handling and project data on the user's device, reduces setup friction and avoids binding the editor to a hosted deployment model.

**Implementation:** `index.html` loads `styles.css`, `js/core.js` and `js/app.js` as local static files. Classic scripts are used so the application does not depend on ES module loading from `file://`. Node remains optional for tests and syntax checks only.

**Trade-off:** Browser persistence behavior on local-file origins varies. The application attempts IndexedDB and falls back to localStorage; JSON export remains the portable project backup. Browser-based acceptance is required for each target browser.

## D-010 — Realisations own composition snapshots

**Status:** Confirmed in M2.1

**Decision:** A project keeps one shared source-asset registry and stores one or more independently editable realisations. Each realisation owns a composition snapshot with its own graph, node, track and clip identities. The active composition is exposed as `project.composition` and synchronized into the active realisation record by the project core.

**Rationale:** A realisation must be a durable, editable interpretation, not a rendered output or a duplicate project. Sources remain shared; edits remain isolated.

**Consequences:** Create/switch/rename operations are project commands with provenance. A/B comparison evaluates both snapshots at the same project playhead. Project schema v2 migrates v1 projects into one initial realisation while preserving composition and asset identities.

## D-011 — Video track order defines compositing order

**Status:** Confirmed in M2.2

**Decision:** A composition may contain multiple video tracks. They are stored bottom-to-top in project order; later video tracks composite above earlier tracks. The timeline displays video tracks in reverse order so the uppermost layer appears first. The evaluator returns all active visual clips with stable track/layer indices.

**Rendering:** The local browser preview composites image and video sources into the project canvas using Canvas2D. Source media remains in local object URLs and is cached per clip/preview surface, not serialized. Each realisation is evaluated independently for A/B comparison.

**Trade-off:** This is the baseline compositor. Per-layer transforms, crop, opacity and blend modes remain M2.3. Audio remains outside the video compositor; synchronized multitrack mixing remains M5.

## D-012 — External editors are capability references, not runtime dependencies

**Status:** Confirmed

**Decision:** FilmCraft, Olive, FFCreator and FreeCut inform product capability, workflow and validation goals. Their code, UI frameworks, rendering libraries and runtime architectures are not adopted as dependencies in the standalone editor.

**Rationale:** The product combines the editing depth of an NLE, graph-based visual composition, declarative scene/object motion and browser-local processing, but its defining behavior is UNFIXED: preserve sources and make interpretations branchable, inspectable and reversible.

**Consequences:** Maintain the static HTML/CSS/JavaScript entry point and one canonical project model. Use capability-detected browser APIs with a Canvas2D baseline. Any future code or dependency reuse requires an explicit license, provenance, size and compatibility review. See `docs/reference-projects.md`.

## D-013 — Visual treatment belongs to the clip instance

**Status:** Confirmed in M2.3

**Decision:** Position, scale, rotation, crop, opacity, fit and blend are stored on each clip instance, not on the shared source asset. Visual properties are project commands with validation and provenance.

**Rationale:** The same source can appear in multiple places and realisations with different visual interpretations. Changing one use of a source must not alter its other uses.

**Consequences:** The evaluator carries clip visual state into the compositor. A/B comparison evaluates each realisation's clip parameters independently. Neutral defaults preserve compatibility with older schema-v2 projects. Keyframing these parameters is M3; direct viewer manipulation is M2.5.

## D-014 — Clip-local graph operations

The first executable processing node is attached to a clip instance rather than a shared source asset. This preserves the ability to use the same source differently in one realisation and keeps each variation independent. The initial node type is color-adjust; its typed image route and parameters are evaluated by the existing compositor. The graph overview is an inspection surface only until spatial editing and connection manipulation are implemented.
