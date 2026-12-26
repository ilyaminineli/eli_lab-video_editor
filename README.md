# ELI LAB Video Editor

A local-first, browser-based audiovisual editing environment built around the creative principles of **THE UNFIXED**.

The editor combines a conventional multitrack timeline with a node-based composition graph and an experimental variation laboratory. It is designed as a creative instrument, not as a browser clone of an existing nonlinear editor.

## Confirmed product decisions

- **Media processing:** local to the user's device. No cloud media upload or remote rendering.
- **Editing experience:** hybrid timeline and node-based composition.
- **First-version priority:** experimental composition, visual exploration and multiple realisations.
- **Project principle:** source material remains distinct from its editable interpretations.
- **Creative authority:** automation proposes; the artist decides.

## Start here

- [M0 implementation specification](docs/M0-implementation-specification.md)
- [Architecture](docs/architecture.md)
- [Project data model](docs/project-data-model.md)
- [UNFIXED product principles](docs/unfixed-product-principles.md)
- [Milestones](docs/roadmap.md)
- [Decision log](docs/decision-log.md)

## Current status

**M0 — Foundation & specification.** The repository currently contains the specification and the existing GitHub Actions test workflow. No application runtime has been implemented yet.

## Architectural direction

The timeline and node editor are two authoring views over one composition graph. They must not become separate editing systems. A project is a portable, versioned document containing source references, editorial structure, graph operations, variants and provenance. Media files remain external/local and are never silently uploaded.

See the M0 specification before implementing application code.
