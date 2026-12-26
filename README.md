# ELI LAB Video Editor

A local-first experimental audiovisual editor. Timeline editing and node-based composition operate on one shared, non-destructive project model. The first build focuses on source material, structural editing and multiple possible interpretations—not feature parity with a conventional NLE.

## Live browser preview

The hosted preview URL is:

**https://ilyaminineli.github.io/eli_lab-video_editor/**

One-time repository setup is still required: in **Settings → Pages**, set **Build and deployment → Source** to **GitHub Actions**. The GitHub Actions integration available to this session can commit the workflow but cannot create the Pages site itself (GitHub rejects that API operation for this connection). After that setting is enabled, pushes to `main` automatically run tests, build the app and deploy the preview. The workflow can also be run manually from the Actions tab.

No Node.js, npm install or local server is required to use the hosted preview. The same app can still be run locally for development.

The hosted page serves the application code only. Media you import is processed in your browser; source media is not uploaded to GitHub or sent to an application server. Project persistence uses that browser's IndexedDB, so projects are local to the browser/device. Do not treat the public preview as a private or authenticated workspace.

## Current implementation

The M1 application shell and first project-core slice are under active development:

- TypeScript, Vite and React workspace.
- Local import and metadata probing for video, audio and still images.
- Source nodes connected to one composition output.
- Video/audio timeline tracks with append placement, drag-to-place, same-track drag-to-move and clip-end trimming.
- Project-time composition preview resolved through typed graph connections, with a timeline playhead scrubber and native media playback sync.
- Project commands with undo/redo, rational frame-rate time and graph validation.
- Provenance records for import, relinking and timeline changes.
- IndexedDB project metadata storage, JSON project interchange and missing-source relinking.

This is not yet a finished editor. The first evaluator resolves active clips from the existing tracks and their source-to-output graph connections; it is not yet a multi-layer compositor or interactive node canvas. Drag-based placement, ripple edits, a synchronized multitrack mixer, local export, multi-realisation comparison and advanced temporal tools remain future work.

## Run locally

Requires Node.js 22 or newer.

    npm install
    npm run dev

Open the local address printed by Vite. The development server is bound to 127.0.0.1 by default.

    npm test
    npm run build

## Local data and privacy model

- Media is selected from the user's device and previewed through browser object URLs.
- Source media bytes are not uploaded, and are not copied into the project database.
- IndexedDB stores versioned project metadata and edit state.
- JSON project files contain project metadata and references, not source media.
- A project reopened in a later browser session marks its source references as missing until the user relinks those files.
- Export/rendering is not implemented in this milestone.

## Project structure

- **src/core/** — framework-independent project model, commands, time, graph validation and persistence.
- **src/media/** — local media probing and runtime object URL setup.
- **src/App.tsx** — workspace shell and panel composition.
- **tests/** — Node-based project-core tests.
- **docs/** — product specification, architecture, data model, UNFIXED constraints and milestone records.

## Governing architecture

**One project model, multiple authoring views, multiple render backends.** The timeline and node graph must not become separate edit or rendering systems. Source media is immutable; transformations are explicit and reversible. See the architecture and UNFIXED principles documents, plus the M1 implementation notes.
