# Automation Model — ELI LAB Video Editor

Status: **M3 foundation implemented in the project runtime; see the implementation notes below.**

This document prepares the editor for automatic effects and animation without adding non-functional FX controls or baking generated output. It borrows patterns from the deterministic FX automation and variation workflows in [eli_lab-reawarp](https://github.com/ilyaminineli/eli_lab-reawarp), but defines a browser-native, visual-editor model. No Reawarp Python, plugin or audio runtime is imported.

## Governing distinction

Keep these entities separate:

- **Source asset:** the preserved local media identity.
- **Clip instance:** one use of a source on a timeline track, with its own source range and visual treatment.
- **Graph operation:** an executable, typed processing node owned by a clip or composition.
- **Automation lane:** a time-varying value curve targeting one explicitly registered parameter on one owner.
- **Recipe/generator run:** a reproducible proposal that may create operation parameters, automation points or candidate realisations.

An automation lane does not replace a node parameter. It evaluates a value for that parameter at a given time. A generator does not become a hidden runtime layer: it creates normal project entities that remain inspectable, editable, reversible and attributable.

## Target registry

Do not let automation write arbitrary object paths. Add a versioned target registry that explicitly describes every automatable parameter:

| Field                | Purpose                                               |
| -------------------- | ----------------------------------------------------- |
| `targetId`           | Stable identifier, e.g. `clip.visual.opacity`         |
| `ownerType`          | Clip, graph node, track or composition                |
| `valueType`          | Number, boolean, enum or structured value             |
| `unit`               | Normalized, pixels, degrees, seconds, decibels, etc.  |
| `minimum / maximum`  | Valid numeric range, where applicable                 |
| `timeDomains`        | Supported time bases for this target                  |
| `interpolationModes` | Explicitly supported curve modes                      |
| `read / write`       | Core accessors and validation, not DOM property paths |
| `version`            | Parameter semantics version                           |

Initial visual candidates include clip position, scale, rotation and opacity. Later candidates may include brightness, contrast, saturation, effect amount, transition progress and audio gain. A target is unavailable until it has a working evaluator and preview path. Graph topology, port connections and source identity are not scalar automation targets.

## Automation lane schema

A future lane should contain:

- stable lane ID and schema version;
- owner ID and registered target ID;
- declared time domain;
- ordered points with stable point IDs;
- interpolation mode per segment or point;
- optional recipe/generator metadata and provenance.

Conceptual point structure:

```json
{
  "id": "point_…",
  "time": 705600000,
  "value": 0.72,
  "interpolation": "linear"
}
```

This is a schema illustration, not a current accepted project document. The integer `time` is interpreted only through the lane's declared domain. Project time uses the existing exact tick timebase. Clip time maps through the clip's source in/out and playback-rate mapping. Source time is not interchangeable with project time. Beat/bar time must not be introduced until a local analysis adapter produces a versioned beat grid with explicit confidence and provenance.

## Evaluation and validation

1. Resolve the lane's owner and target through the registry.
2. Confirm the target's current version and allowed time domain.
3. Validate point IDs, monotonic time ordering, finite values, parameter range and supported interpolation.
4. Evaluate at project time by converting into the lane's declared domain.
5. Apply the resolved value through the same parameter path used by manual editing.
6. Keep manual and generated points visible and editable; do not mutate the source asset or silently bake the curve.

Start with `hold` and `linear` interpolation. Add Bezier/easing only with explicit handle semantics, deterministic evaluation and tests. Invalid lanes should be reported and isolated rather than corrupting the composition.

## Generator and variation contract

A generator request should be a frozen input snapshot:

`owner + target set + recipe/version + constraints + seed → candidate parameters/curves → project entities → provenance`

Borrow these Reawarp patterns:

- deterministic named seed streams rather than one global random stream;
- immutable base snapshots for candidate generation;
- candidate index/count and parent realisation lineage;
- explicit review states rather than automatic winner selection;
- separate candidate realisations when a result changes arrangement or identity;
- atomic undo/redo for one accepted generation batch.

A generated effect should instantiate real executable graph nodes or automation lanes. It must not serialize a decorative preset card that the evaluator ignores. Generated and manual changes should be distinguishable in provenance without making generated values second-class or read-only.

## Candidate and review states

Candidate review metadata may later use states such as `unreviewed`, `kept`, `discarded`, `promoted` and `branched`. These are annotations about the user's review workflow, not quality scores. Candidates remain available for comparison until the user explicitly removes them. Do not rank interpretations or select a winner automatically.

The current Auto Montage batch is the first implementation of this principle: one visible batch seed, deterministic derived candidate seeds, separate realisations, shared original assets and ordinary editable clips. General FX candidate batches are a later step.

## Relationship to local analysis

Audio and visual analysis should produce inspectable data, not automatic creative decisions. Possible future marker sources include beat/onset/phrase events, energy curves and visual shot/motion markers. Every analysis result needs source identity, method/version, time domain and confidence where relevant.

A recipe may consume those markers only when the user explicitly selects an analysis-informed mode. Manual keyframes, fixed-duration edits, manual source selection and non-analysed workflows remain fully supported. No beat-aware, phrase-aware or scene-aware claims until a real local analysis path exists and is tested.

## Implementation sequence

1. Implement a typed target registry with read/write contracts and parameter ranges.
2. Implement versioned automation lanes on project ticks and clip ticks, initially for a small set of existing clip visual parameters.
3. Add hold/linear evaluation and manual point editing through core commands with provenance and undo/redo.
4. Add deterministic curve recipes and multi-candidate realisations.
5. Add executable FX operations only when node typing, evaluator, preview and tests exist.
6. Add optional local audio/visual analysis adapters and explicit time-marker integration.

## Non-goals

- No arbitrary property-path writes.
- No hidden background automation.
- No cloud-based analysis or mandatory model/API calls.
- No flattening generated effects into shared sources.
- No automation lane that silently changes project time or frame rate.
- No quality metric that presents one interpretation as objectively best.
- No effect node without a working preview/evaluation path.

## Acceptance

- Same owner snapshot, target registry version, recipe/version, constraints and seed reproduce the same curve.
- All targets and time domains validate before a lane is committed.
- Manual edits and generated curves use the same parameter contract.
- Candidate curves remain independent and comparable.
- Undo/redo restores the whole generation/edit transaction.
- Source assets remain unchanged.
- Manual editing remains complete when generators and analysis are disabled.


## Implemented M3 foundation

The core exposes registry version 1 and automation lane schema version 1. Initial targets are clip visual position X/Y, scale X/Y, rotation and opacity. Each target declares clip ownership, numeric type, units, range, target version, supported time domains and interpolation modes. Targets resolve through the registry; arbitrary object-path writes are not accepted.

Composition data stores `automationLanes`. Each lane binds one registered target to one clip and declares either `project` (absolute project ticks) or `clip` (elapsed ticks from the clip's timeline start, independent of source in/out and playback-rate mapping). Points have stable IDs, non-negative integer tick positions, finite in-range values and outgoing `hold` or `linear` interpolation.

Core commands create/remove lanes and upsert/remove points, recording provenance and using the existing immutable ProjectStore undo/redo history. Composition evaluation resolves active clip lanes and applies values to the same evaluated visual parameter object used by the compositor. Realisation cloning remaps lane, owner and point identities; project JSON round-trips retain lane data. Empty lanes are permitted during authoring and have no evaluation effect.

This is a foundation, not a finished animation workspace: graph-node, track, composition, audio, text and effect targets; easing curves; direct canvas path-handle manipulation; and multi-keyframe editing remain future work. Do not expose controls for targets without an evaluator/preview path.


## Motion paths and time remapping

M3 extends clip time with two separate, explicit systems:

- A motion path belongs to a visual clip and uses either clip-local or project ticks. Ordered anchors carry canvas-space X/Y positions and optional incoming/outgoing control offsets. Linear segments interpolate directly; cubic segments evaluate a cubic Bézier. Motion-path evaluation runs after numeric X/Y automation and therefore owns final clip position while enabled.
- A clip time-remap curve maps clip-local elapsed ticks to source-media ticks. Its points are strictly ordered in clip time but source values may increase or decrease, allowing variable speed, pauses and reverse playback. Hold/linear interpolation is supported. Values remain bounded by the clip's source in/out range. Without a remap curve, the existing rational playback-rate mapping is unchanged.

Both models are versioned, command-driven, validated, provenance-tracked and undoable. Realisation cloning regenerates path/point and remap-point identities while preserving geometry and mappings. Source media remains immutable. The active clip's motion path is projected over the program viewer using the same canvas coordinate space as the compositor. Anchor dragging is transient during pointer movement and commits one validated `set-motion-path-point` command on release; pointer cancellation discards the preview. Bézier control offsets remain editable through the Inspector, with direct tangent-handle manipulation still pending.
