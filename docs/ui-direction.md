# UI Direction — ELI LAB Video Editor

Status: **M2.4 responsive workstation and procedural controls implemented; browser acceptance pending**

## Design intent

The editor should feel like an audiovisual instrument: quiet, precise, tactile and spacious enough for material to dominate. The interface is a working environment, not a product-marketing dashboard.

The UI reference libraries VibeUI and VibePrompts are used as structural prompt catalogues, not as sources of visual identity. Their useful patterns for this product are:

- Three-pane workspace: source bin, central work area and context inspector.
- App bar with project identity and persistent actions.
- Searchable source list.
- Purposeful empty state with a direct next action.
- Clear working-area hierarchy and persistent timeline.

Do not transplant pricing cards, testimonial layouts, marketing hero sections or SaaS metric cards into the editor. See [VibeUI](https://vibeui.online/) and [VibePrompts](https://vibeprompts.dev/).

## Visual language

- Dark neutral base with restrained acid-green interaction accent.
- No gradients, glass effects, decorative glow, excessive rounding or gratuitous animation.
- Thin structural borders; square or subtly rounded corners.
- Compact uppercase labels for panel metadata, but readable body text for filenames, values and instructions.
- Let the source image/video be the strongest visual element in the center.
- Preserve the existing Bahnshift-first font stack, with system fallbacks.
- Motion is functional only; respect reduced-motion preferences.
- Keyboard focus remains visible.

## Workspace hierarchy

1. **Top bar:** project name, active-realisation selector, variation creation, undo/redo, open/save and project interchange; local-only state visible.
2. **Source bin:** import action, source filter, asset list, availability and timeline placement.
3. **Program viewer:** composition preview is visually dominant; A/B mode compares the active realisation with a selected inactive realisation at the same project time.
4. **Node editor:** show the real typed composition graph spatially, with visible routes, movable nodes, compact zoom/fit controls and contextual Inspector properties.
5. **Inspector:** show context-sensitive source or clip properties and only expose implemented actions.
6. **Timeline:** persistent time ruler/playhead, video-layer creation, top-to-bottom layer ordering, audio tracks and selectable clips.

## Interaction rules

- Controls must map to implemented project operations; no decorative fake tools.
- Empty states should provide the next real action.
- Search filters the visible source list only; it must not mutate project data.
- Project/media state remains local.
- Responsive layouts may stack panels, but must preserve access to import, viewer, inspector and timeline.
- Avoid hiding core editing actions behind hover-only controls.

## Current implementation notes

The M1 visual pass adds a source-bin search, clearer import action, more explicit viewer/graph/inspector labels, an actionable empty viewer state, and a refined three-pane workstation layout. The M1 interaction pass adds a generated local sample session, drag-to-place from the source bin, same-track clip repositioning and a timeline playhead marker.

M2.1 adds an active-realisation selector, a create-variation action and an A/B comparison mode. Creating a variation clones composition/graph/timeline identities while sharing source assets. Comparison is side-by-side and follows the shared project playhead.

M2.2 adds a **＋ VIDEO LAYER** timeline action and a play/pause transport. Video tracks are presented top-to-bottom while the project stores their compositing order bottom-to-top. The viewer composites active local image/video layers into a project-sized canvas; the same compositor is used independently for both sides of A/B comparison.

M2.3 adds clip-local transform, crop, opacity, fit and blend controls in the Inspector. Those values belong to the clip instance rather than the shared asset, so one source can be treated differently in each realisation and each timeline placement. M2.4 adds the spatial graph canvas and typed connection gestures while retaining the Inspector as the precise property editor. M2.5 will add direct manipulation handles in the viewer; those handles must write through the same clip-visual command rather than own a separate transform state.

Future visual changes should be reviewed against the actual project model and interaction flow. Prefer one clear hierarchy over accumulating panels and decorative controls.


## M2.4 — Spatial graph and procedural operations

The GRAPH panel renders the actual typed composition graph. Nodes have saved positions, port handles and visible connection paths. Drag output → input to create a connection; select a wire to inspect/remove it; with a wire selected, use the port gesture to reconnect it. Invalid types, occupied processing inputs and cycles are rejected by the project core. Node moves and edge edits are provenance-tracked and undoable.

Selecting a source, Color node or output opens contextual properties in the existing Inspector. Color nodes remain clip-local; their parameters affect only the timeline clip instance that owns the node. Graph pan/zoom/fit are transient view controls.

The TIMELINE panel is a focused compact workspace, not a miniature dock. On desktop, the timeline remains persistent. At compact widths, the fifth panel tab gives it the available application height while the title/transport remain accessible and the track lanes scroll independently. The timeline exposes explicit move and end-trim grips, frame snapping, lane scrubbing, playhead-aware source placement with a compatible target-track selector, and compatible video-layer moves. FIT and CENTER controls, persistent scroll position and drag-edge auto-scroll complete the navigation loop. The ruler, grid, clip placement and gestures share one zoom scale.

Auto Montage creates ordinary source-linked clips from a deterministic seeded cut plan. By default, it creates a clean new realisation while retaining shared source assets; appending to the active realisation is explicit. A 1–4 candidate batch creates separate realisations with deterministic derived seeds, allowing several arrangements to coexist without a winner-ranking. Auto Color creates a real editable clip-local Color node from a deterministic style recipe and seed. Neither generator flattens its result or silently overwrites source media.

## Generative workflow

Auto Montage and Auto Color follow the same interface rule: the user sees a recipe, source scope and seed before applying it. The result is a real set of timeline clips or graph nodes. The default montage branch preserves the active edit; append is a deliberate choice. Generated values remain inspectable and editable in the Inspector.

See [generative workflows](generative-workflows.md) for candidate lineage and the future audio-analysis contract. See [automation model](automation-model.md) for the proposed path from Auto Color into target-safe animated FX.

## Responsive workstation pass

The workspace retains its three-pane arrangement on desktop while widths permit. At compact widths, the five-way panel strip switches between MEDIA, VIEWER, GRAPH, INSPECTOR and TIMELINE without discarding project context. TIMELINE is an expanded working mode rather than a compressed strip; horizontal track navigation remains available and the video/audio layer labels stay readable.

Node and clip grips have explicit pointer/touch targets. Timeline zoom is shared by ruler spacing, lane-grid spacing, clip geometry, scrub/drop conversion and gesture mapping. Selection in the graph or timeline opens the existing Inspector, and all persistent edits still go through project commands.

Do not solve mobile by shrinking every desktop panel into one column. Preserve the program viewer as the default focus, reveal other work areas on demand, and let TIMELINE occupy the compact workspace when editing placement. Top-bar actions remain horizontally scrollable instead of wrapping into an unstructured stack.
