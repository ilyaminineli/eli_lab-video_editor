# Automation Model — ELI LAB Video Editor

Status: **Design contract for M3; not yet implemented in the project runtime**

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
