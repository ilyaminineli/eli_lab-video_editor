import { createId } from "./id.js";
import { createSourceConnection, validateGraph } from "./graph.js";
import type { Asset, GraphNode, ProjectDocument, ProvenanceRecord, TimelineClip, TimelineTrack } from "./types.js";

export type ProjectCommand =
  | { type: "add-asset"; asset: Asset; sourceNode: Extract<GraphNode, { type: "source" }> }
  | { type: "add-clip"; clip: TimelineClip; trackId: string }
  | { type: "relink-asset"; assetId: string; sourceReference: Asset["sourceReference"]; metadata: Asset["metadata"] }
  | { type: "move-clip"; clipId: string; startTicks: number }
  | { type: "trim-clip"; clipId: string; durationTicks: number }
  | { type: "rename-project"; name: string };

function touch(project: ProjectDocument, patch: Partial<ProjectDocument>): ProjectDocument {
  return { ...project, ...patch, updatedAt: new Date().toISOString() };
}

export function reduceProject(project: ProjectDocument, command: ProjectCommand): ProjectDocument {
  switch (command.type) {
    case "add-asset": {
      if (project.assets.some((asset) => asset.id === command.asset.id)) throw new Error("Asset already exists.");
      if (command.sourceNode.assetId !== command.asset.id) throw new Error("Source node does not reference the imported asset.");
      const graph = {
        ...project.composition.graph,
        nodes: [...project.composition.graph.nodes, command.sourceNode],
        connections: [...project.composition.graph.connections, createSourceConnection(command.sourceNode, project.composition.graph.outputNodeId)],
      };
      const validation = validateGraph(graph);
      if (!validation.valid) throw new Error(validation.errors.join(" "));
      const record = makeProvenanceRecord(project, "import-source", [], [command.asset.id], { kind: command.asset.kind, fileName: command.asset.displayName });
      return touch(project, {
        assets: [...project.assets, command.asset],
        composition: { ...project.composition, graph },
        provenance: [...project.provenance, record],
        editorState: { ...project.editorState, selectedAssetId: command.asset.id, selectedClipId: undefined },
      });
    }
    case "relink-asset": {
      let found = false;
      const assets = project.assets.map((asset) => {
        if (asset.id !== command.assetId) return asset;
        found = true;
        return { ...asset, sourceReference: command.sourceReference, metadata: command.metadata, availability: "available" as const };
      });
      if (!found) throw new Error("Asset to relink does not exist.");
      const record = makeProvenanceRecord(project, "relink-source", [command.assetId], [command.assetId], { fileName: command.sourceReference.fileName });
      return touch(project, { assets, provenance: [...project.provenance, record] });
    }
    case "add-clip": {
      const track = project.composition.timeline.tracks.find((item) => item.id === command.trackId);
      if (!track) throw new Error("Timeline track does not exist.");
      const asset = project.assets.find((item) => item.id === command.clip.assetId);
      if (!asset) throw new Error("Clip asset does not exist.");
      const node = project.composition.graph.nodes.find((item) => item.id === command.clip.sourceNodeId);
      if (!node || node.type !== "source" || node.assetId !== asset.id) throw new Error("Clip source node is invalid.");
      if ((asset.kind === "audio") !== (track.kind === "audio")) throw new Error("Asset kind does not match the selected track.");
      if (command.clip.durationTicks <= 0 || command.clip.startTicks < 0) throw new Error("Clip timing must be positive.");
      const tracks = project.composition.timeline.tracks.map((item) => item.id === track.id
        ? { ...item, clips: [...item.clips, command.clip].sort((a, b) => a.startTicks - b.startTicks) }
        : item);
      const record = makeProvenanceRecord(project, "place-clip", [asset.id, node.id], [command.clip.id], {
        trackId: track.id, startTicks: command.clip.startTicks, durationTicks: command.clip.durationTicks,
      });
      return touch(project, {
        composition: { ...project.composition, timeline: { tracks } },
        provenance: [...project.provenance, record],
        editorState: { ...project.editorState, selectedAssetId: asset.id, selectedClipId: command.clip.id },
      });
    }
    case "move-clip": {
      if (!Number.isSafeInteger(command.startTicks) || command.startTicks < 0) throw new Error("Clip start must be a non-negative integer tick value.");
      return updateClip(project, command.clipId, (clip) => ({ ...clip, startTicks: command.startTicks }), "move-clip", { startTicks: command.startTicks });
    }
    case "trim-clip": {
      if (!Number.isSafeInteger(command.durationTicks) || command.durationTicks <= 0) throw new Error("Clip duration must be a positive integer tick value.");
      return updateClip(project, command.clipId, (clip) => ({
        ...clip,
        durationTicks: command.durationTicks,
        sourceOutTicks: clip.sourceInTicks + command.durationTicks,
      }), "trim-clip", { durationTicks: command.durationTicks });
    }
    case "rename-project": {
      const name = command.name.trim();
      if (!name) throw new Error("Project name cannot be empty.");
      return touch(project, { name });
    }
  }
}

function updateClip(
  project: ProjectDocument,
  clipId: string,
  update: (clip: TimelineClip) => TimelineClip,
  operationType: "move-clip" | "trim-clip",
  parametersSnapshot: Record<string, unknown>,
): ProjectDocument {
  let found = false;
  const tracks = project.composition.timeline.tracks.map((track) => ({
    ...track,
    clips: track.clips.map((clip) => {
      if (clip.id !== clipId) return clip;
      found = true;
      return update(clip);
    }).sort((a, b) => a.startTicks - b.startTicks),
  }));
  if (!found) throw new Error("Timeline clip does not exist.");
  const record = makeProvenanceRecord(project, operationType, [clipId], [clipId], parametersSnapshot);
  return touch(project, {
    composition: { ...project.composition, timeline: { tracks } },
    provenance: [...project.provenance, record],
  });
}

function makeProvenanceRecord(
  project: ProjectDocument,
  operationType: string,
  inputEntityIds: string[],
  outputEntityIds: string[],
  parametersSnapshot: Record<string, unknown>,
): ProvenanceRecord {
  const parentRecordIds = project.provenance
    .filter((record) => record.outputEntityIds.some((id) => inputEntityIds.includes(id)))
    .map((record) => record.id);
  return {
    id: createId("provenance"),
    operationId: createId("operation"),
    inputEntityIds,
    outputEntityIds,
    operationType,
    parametersSnapshot,
    author: "user",
    timestamp: new Date().toISOString(),
    parentRecordIds,
  };
}

export class ProjectStore {
  private current: ProjectDocument;
  private past: ProjectDocument[] = [];
  private future: ProjectDocument[] = [];
  private listeners = new Set<(project: ProjectDocument) => void>();

  constructor(project: ProjectDocument) {
    this.current = project;
  }

  get project(): ProjectDocument { return this.current; }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }

  subscribe(listener: (project: ProjectDocument) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispatch(command: ProjectCommand): ProjectDocument {
    const next = reduceProject(this.current, command);
    this.past.push(this.current);
    this.future = [];
    this.current = next;
    this.emit();
    return next;
  }

  undo(): ProjectDocument {
    const previous = this.past.pop();
    if (!previous) return this.current;
    this.future.push(this.current);
    this.current = previous;
    this.emit();
    return this.current;
  }

  redo(): ProjectDocument {
    const next = this.future.pop();
    if (!next) return this.current;
    this.past.push(this.current);
    this.current = next;
    this.emit();
    return this.current;
  }

  replace(project: ProjectDocument): void {
    this.current = project;
    this.past = [];
    this.future = [];
    this.emit();
  }

  private emit(): void { for (const listener of this.listeners) listener(this.current); }
}

export function createClip(assetId: string, sourceNodeId: string, startTicks: number, durationTicks: number): TimelineClip {
  return {
    id: createId("clip"), assetId, sourceNodeId, startTicks, durationTicks,
    sourceInTicks: 0, sourceOutTicks: durationTicks, playbackRate: { numerator: 1, denominator: 1 },
  };
}

export function appendStartTicks(track: TimelineTrack): number {
  return track.clips.reduce((end, clip) => Math.max(end, clip.startTicks + clip.durationTicks), 0);
}
