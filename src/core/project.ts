import { createId } from "./id.js";
import { PROJECT_SCHEMA_VERSION, TICKS_PER_SECOND, type Asset, type ProjectDocument } from "./types.js";

export function createProject(name = "Untitled composition"): ProjectDocument {
  const now = new Date().toISOString();
  const outputNodeId = createId("node");
  return {
    id: createId("project"),
    schemaVersion: PROJECT_SCHEMA_VERSION,
    name,
    createdAt: now,
    updatedAt: now,
    settings: {
      canvas: { width: 1920, height: 1080 },
      frameRate: { numerator: 30, denominator: 1 },
      timebase: TICKS_PER_SECOND,
    },
    assets: [],
    composition: {
      id: createId("composition"),
      name: "Composition 01",
      graph: {
        nodes: [{ id: outputNodeId, type: "output", version: 1, position: { x: 590, y: 180 } }],
        connections: [],
        outputNodeId,
      },
      timeline: {
        tracks: [
          { id: createId("track"), name: "Video 01", kind: "video", clips: [] },
          { id: createId("track"), name: "Audio 01", kind: "audio", clips: [] },
        ],
      },
    },
    provenance: [],
    editorState: { playheadTicks: 0 },
  };
}

export function normalizeProjectForReopen(project: ProjectDocument): ProjectDocument {
  return {
    ...project,
    assets: project.assets.map((asset: Asset) => ({ ...asset, availability: "missing" })),
    editorState: { ...project.editorState, selectedAssetId: undefined },
  };
}

export function parseProjectDocument(raw: string): ProjectDocument {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object") throw new Error("Project file is not a JSON object.");
  const project = parsed as Partial<ProjectDocument>;
  if (project.schemaVersion !== PROJECT_SCHEMA_VERSION) {
    throw new Error(`Unsupported project schema version: ${String(project.schemaVersion)}.`);
  }
  if (!project.id || !project.name || !project.composition || !Array.isArray(project.assets) || !Array.isArray(project.provenance)) {
    throw new Error("Project file is missing required project data.");
  }
  return normalizeProjectForReopen(project as ProjectDocument);
}
