export const PROJECT_SCHEMA_VERSION = 1 as const;
export const TICKS_PER_SECOND = 141_120_000;

export type MediaKind = "video" | "audio" | "image";
export type TrackKind = "video" | "audio";
export type GraphMediaType = "video" | "audio";

export interface Rational {
  numerator: number;
  denominator: number;
}

export interface ProjectSettings {
  canvas: { width: number; height: number };
  frameRate: Rational;
  timebase: number;
}

export interface AssetSourceReference {
  kind: "local-file";
  fileName: string;
  size: number;
  lastModified: number;
  relativePath?: string;
}

export interface AssetMetadata {
  mimeType: string;
  durationTicks?: number;
  width?: number;
  height?: number;
}

export interface Asset {
  id: string;
  kind: MediaKind;
  displayName: string;
  sourceReference: AssetSourceReference;
  availability: "available" | "missing";
  metadata: AssetMetadata;
  createdAt: string;
}

export interface SourceNode {
  id: string;
  type: "source";
  version: 1;
  assetId: string;
  mediaType: GraphMediaType;
  position: { x: number; y: number };
}

export interface OutputNode {
  id: string;
  type: "output";
  version: 1;
  position: { x: number; y: number };
}

export type GraphNode = SourceNode | OutputNode;

export interface GraphConnection {
  id: string;
  from: { nodeId: string; portId: "media" };
  to: { nodeId: string; portId: "video" | "audio" };
}

export interface CompositionGraph {
  nodes: GraphNode[];
  connections: GraphConnection[];
  outputNodeId: string;
}

export interface TimelineClip {
  id: string;
  assetId: string;
  sourceNodeId: string;
  startTicks: number;
  durationTicks: number;
  sourceInTicks: number;
  sourceOutTicks: number;
  playbackRate: Rational;
}

export interface TimelineTrack {
  id: string;
  name: string;
  kind: TrackKind;
  clips: TimelineClip[];
}

export interface Timeline {
  tracks: TimelineTrack[];
}

export interface Composition {
  id: string;
  name: string;
  graph: CompositionGraph;
  timeline: Timeline;
}

export interface ProvenanceRecord {
  id: string;
  operationId: string;
  inputEntityIds: string[];
  outputEntityIds: string[];
  operationType: string;
  parametersSnapshot: Record<string, unknown>;
  author: "user" | "system-assisted";
  timestamp: string;
  parentRecordIds: string[];
}

export interface ProjectDocument {
  id: string;
  schemaVersion: typeof PROJECT_SCHEMA_VERSION;
  name: string;
  createdAt: string;
  updatedAt: string;
  settings: ProjectSettings;
  assets: Asset[];
  composition: Composition;
  provenance: ProvenanceRecord[];
  editorState: {
    selectedAssetId?: string;
    selectedClipId?: string;
    playheadTicks: number;
  };
}

export interface MediaFileRuntime {
  file: File;
  objectUrl: string;
}
