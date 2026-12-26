# UNFIXED Product Principles

This document translates THE UNFIXED into observable product behavior. It is a product specification, not a replacement for the source manual.

Source: [eli_lab-unfixed](https://github.com/ilyaminineli/eli_lab-unfixed)

## 1. Identity is not realisation

A source, composition or project identity is distinct from any one rendered result.

**Product behavior:** one source can support many realisations. Creating a variant does not duplicate or overwrite the source. Realisations can coexist and be compared.

## 2. Neutrality is not a midpoint

There is no universal neutral visual style and no requirement that every composition appear balanced between familiar categories.

**Product behavior:** do not impose a default neutral palette, symmetry, average, softness, desaturation or generic visual treatment. Visual families are optional languages, not identity categories.

## 3. Authorship before inference

The system must not infer the artist's intention from footage or silently replace it with automated judgments.

**Product behavior:** automated suggestions are explicit proposals. The user can inspect parameters, accept selectively, reject, revise or disable assistance. No hidden auto-correction.

## 4. Perception is contextual

A viewer's reading is not an objective truth about the source or the artist's intention.

**Product behavior:** comparison and annotation can record intended reading, observed reading and contextual notes as separate fields. Never present inferred labels as facts.

## 5. Plurality over forced resolution

Multiple interpretations can remain valid simultaneously.

**Product behavior:** variants are first-class editable entities. The interface does not force a single "best" realisation or automatically collapse alternatives.

## 6. Transformation can alter continuity

A transformation may preserve, obscure, fragment or deliberately break source continuity.

**Product behavior:** provide temporal, spatial, visual, typographic and sonic operations without enforcing continuity as a universal quality metric. Preserve source provenance even when the output is heavily transformed.

## 7. Preserve provenance

The artist should be able to understand where a visual/audio result came from and which operations produced it.

**Product behavior:** source-to-output relationships and transformation history remain inspectable. Generated material is marked as generated and linked to its inputs and parameters.

## 8. No mandatory aesthetic

ARCHIVE PLATE, COLLAGE and DOCUMENT are proposed material grammars, not exhaustive categories or locked presets. Stable, conventional, minimal, maximal, ambiguous and contradictory work are equally legitimate.

**Product behavior:** visual families are optional starting points. Users can combine, modify or ignore them.

## 9. Creative modes are degrees of intervention

Initial modes:

- **Neighbour:** bounded local changes with strong continuity to the current state.
- **Explore:** multiple distinct candidates under user-defined constraints.
- **Remix:** reorganize relationships among selected sources and operations.
- **Wild:** intentionally large departures within explicit boundaries.

Modes must not be a quality ranking. Wild does not mean arbitrary noise. Each generated candidate records its inputs, constraints and operations.

## 10. Accessibility and control

Experimental tools must not make the application unpredictable or inaccessible.

**Product behavior:** provide keyboard access, undo/redo, visible selection, reduced-motion support for the interface, adjustable preview quality and clear operation feedback.

## 11. Automation is a proposal, not authorship

A generator may offer structure, sequencing or processing, but it does not know what the artist intended.

**Product behavior:** generated cuts and effects remain ordinary editable clip/node instances. A generation run exposes its source set, recipe/version, seed and constraints. The default Auto Montage path creates a separate realisation so the current edit remains intact. The user may inspect, reorder, trim, reconnect, parameter-edit, reject or branch a result. There is no hidden “best result” ranking or automatic application of analysis-derived judgments.

## Product review questions

Before accepting a feature, ask:

1. Does it preserve the distinction between source and interpretation?
2. Can the artist inspect and reverse its actions?
3. Does it impose one visual or temporal norm?
4. Does it confuse inference with fact?
5. Can multiple outcomes coexist?
6. Is provenance preserved?
7. Can the feature be used manually without automation?
8. Does it remain useful when every experimental mode is disabled?
