# Generative Workflows — ELI LAB Video Editor

Status: **M2.4 foundations and first deterministic candidate batches implemented; local analysis and general automation remain future work**

This document defines how procedural editing should grow without turning the editor into a black box. It borrows workflow principles from [eli_lab-reawarp](https://github.com/ilyaminineli/eli_lab-reawarp): deterministic configuration, explicit structure plans, editable downstream operations, variation ancestry, human review and source preservation. It does not import Reawarp's Python/audio runtime or dependency stack.

## Governing sequence

`selected sources + constraints + recipe/version + seed → editable plan → clip/node instances → provenance`

The output of a generator is a proposal represented by normal project entities. It is not a baked video, a hidden mode switch or a replacement for source material.

A generator run must answer:

1. Which exact local source asset IDs were selected?
2. Which generator and version produced the result?
3. Which recipe, seed and user constraints were used?
4. What editable clip/node/marker IDs were created?
5. Can the same inputs reproduce the plan?
6. Can the user inspect, revise, reject, branch or undo it?

The run belongs in project provenance. Concise generation metadata may also live on individual clip/node instances so each object remains understandable when selected or moved independently.

## Implemented generators

### Auto Montage

The current Auto Montage planner uses a deterministic seed, a selected visual source pool, a duration style and a target duration. It creates contiguous frame-aligned clip placements with source in/out points. Styles currently describe cut-length bands (Steady, Balanced, Rapid and Long), not quality judgments or genre classifications.

Generated results are ordinary timeline clips:

- each clip points to the original shared asset and source graph node;
- source in/out and project timing remain editable;
- move, trim and layer placement continue to work;
- generator ID/version, run ID, seed, style, sequence index and requested duration remain inspectable;
- provenance connects selected source IDs to all generated clip IDs.

**Default: create a separate realisation.** The new realisation has its own cloned graph/track identities and an empty timeline before the generated cut plan is inserted. The project-level source asset registry remains shared. The current edit is preserved unchanged and can be compared against the generated result. Appending into the active realisation is an explicit opt-in.

**Candidate batches (1–4) are implemented.** A batch seed produces a deterministic, version-namespaced seed for each candidate; candidate 01 uses the entered batch seed and later candidates derive distinct seeds. Each plan becomes a separate clean realisation, with candidate index/count and both batch/candidate seeds retained on clip instances and in provenance. The first candidate becomes active for immediate inspection; the remaining candidates stay available in the realisation selector and A/B comparison. No candidate is ranked or declared the winner. The batch is a single undoable project command.

Reproducibility is bounded by the complete input contract: same source IDs and media metadata, project frame rate, selected recipe/version, target duration and seed. A future generator version must not silently reinterpret the meaning of an older saved recipe.

### Auto Color

Auto Color currently creates an ordinary clip-local `color-adjust` graph node. A deterministic recipe and seed produce brightness, contrast, saturation and hue parameters. The resulting values remain editable through the Inspector and graph view.

Current recipe families (Warm Memory, Cool Signal, Mono Study, High Energy and Soft Document) are named starting points, not identity categories or required looks. Users can ignore them and edit parameters directly. Recipe ID/version, seed and generated parameter snapshot are retained in the node and provenance.

This is a real executable operation using the existing Canvas2D preview path. It is not a promise of color-managed grading, LUT support, AI scene understanding or arbitrary auto-effects.

## Creative modes: intervention, not ranking

The future generator interface should expose levels of intervention rather than label outcomes as good/bad:

- **Neighbour:** small local variations around a selected edit.
- **Explore:** a batch of distinct candidates under explicit constraints.
- **Remix:** rearrange relationships among selected sources, phrases and operations.
- **Wild:** permit larger structural departures while keeping the user's boundaries visible.

These modes are opt-in recipe presets. They must never auto-select a “winner” or collapse plural outcomes. Multiple generated realisations can coexist and be inspected with A/B comparison.

## Proposed Auto Montage evolution

The next montage system should grow in bounded stages:

### Stage A — deterministic structural controls

The planner now exposes cut rhythm, target duration, seed, video layer and a 1–4 candidate batch. Each candidate becomes its own editable realisation. Extend carefully with:

- source inclusion/exclusion and per-source weights;
- minimum/maximum shot lengths and target duration;
- explicit repetition rules, such as avoid adjacent repeats or allow motif returns;
- ordered pools and hand-authored source groups;
- transitions as editable timeline operations, not burned-in pixels;
- optional keep/avoid ranges and user-authored markers;
- per-source inclusion/exclusion and weights;
- ordered pools and user-authored source groups;
- transitions as editable timeline operations, not burned-in pixels;
- optional keep/avoid ranges and user-authored markers.

Each setting must affect a testable plan field. Avoid vague “vibe” sliders without a defined relationship to the output.

### Stage B — optional local temporal analysis

An analysis adapter may inspect local audio and/or video and emit **data**, not editorial decisions. Possible outputs include:

- audio onset/transient markers;
- beat grid and confidence values;
- phrase/section candidates;
- energy/loudness curves;
- visual shot-change or motion-density markers.

Analysis results should be local, inspectable, versioned and cacheable. Each marker records its time domain, source asset ID, analysis method/version and confidence where relevant. A confidence value is not a truth claim.

The cut planner may use these markers only when the user explicitly chooses an audio-/visual-informed timing mode. Manual markers, fixed-duration cutting and ordinary drag editing must remain fully available. Analysis must not be required for the editor to open, edit or preview a project.

### Stage C — phrase-aware composition

Once markers are stable, build candidate plans from phrases and events rather than merely random clip lengths:

- align cuts to selected beats, phrase starts/ends or transients;
- let users choose strict, loose or deliberately displaced alignment;
- preserve negative space and let omissions be authored;
- support repeated motifs, returns and asymmetrical structures;
- expose a plan preview before materializing timeline clips;
- create separate realisations for candidate plans by default.

The generated plan should retain event-to-clip mapping so the user can inspect why each cut was proposed and then freely change it.

## Proposed Auto FX evolution

Auto FX should expand the graph with **real executable operations**, not generic decorative node cards. Every new operation requires:

- versioned node type and typed input/output ports;
- parameter schema and valid ranges;
- core command validation and provenance;
- evaluator semantics;
- a working preview implementation;
- undo/redo and realisation independence;
- tests for valid parameters, invalid routes and source preservation.

Possible future families include transform/motion, crop/reframe, speed/time remap, blend/composite, mask, blur/distortion, grain/noise, color, opacity and transitions. They should be added only when they have a concrete implementation path.

A recipe should instantiate actual nodes/parameters on a selected clip or a separate realisation. It must never flatten its operations into the source. An effect may be keyframed later, but generator parameters and keyframes must remain separate, inspectable data.

The proposed target registry and automation-lane contract is specified in [automation model](automation-model.md). This is a design boundary for M3, not a claim that keyframeable FX automation exists in the current runtime.

## Relationship to Reawarp

Reawarp demonstrates a useful production pattern:

`GenerationConfig → Composition / Role Plan → Score → Dry Stems → FX Routing + Automation → Project Archive`

The video-editor analogue is:

`Source Pool → Cut / Scene Plan → Timeline Clip Instances → Typed Graph Operations → Realisation / Review`

The transferable ideas are determinism, role/phrase-aware planning, explicit intermediate structures, editable downstream processing, candidate ancestry, human audition/review and preserved source identity. The implementation remains browser-native and local-first. Do not introduce Reawarp's Python packages, audio plug-in dependencies or audio-specific stem-routing architecture into the video editor.

## UX contract

Generator controls should live where their effects are authored:

- source-pool selection in MEDIA;
- cut duration, seed and arrangement constraints in TIMELINE;
- per-clip effect recipes and generated parameters in INSPECTOR/GRAPH;
- candidate comparison in the existing realisation controls and viewer.

A generator action must report what it created. Before applying a plan to the active realisation, the user should know whether it will branch or append. The branch option defaults to a new realisation. Undo must restore the prior document. Generated clips/nodes must look and behave like editable project entities, with a subtle generated marker and readable provenance in context.

## Non-goals

- No cloud upload or server-side media analysis.
- No mandatory model/API integration.
- No hidden auto-editing or source overwrite.
- No quality score that ranks interpretations as objectively best.
- No beat-aware claims until a real local analysis adapter, marker schema and tests exist.
- No automatic flattening of a graph or montage into a new master file as the main editable result.

## Acceptance checklist for future generator work

- [ ] Same complete inputs produce the same versioned plan.
- [ ] Seed, recipe/version, constraints and selected sources are inspectable.
- [ ] Candidate outputs can coexist as realisations.
- [ ] Generated outputs remain ordinary editable timeline/node entities.
- [ ] Original sources and current realisation remain unchanged by default.
- [ ] Every generated output has provenance and can be undone/rejected.
- [ ] Manual editing remains possible with all generators and analysis disabled.
- [ ] Optional analysis markers are distinguishable from human-authored markers.
- [ ] No feature is described as beat-/phrase-aware until implemented and tested.
