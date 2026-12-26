import type { Asset, ProjectDocument, TimelineClip } from "./types.js";

export interface EvaluatedClip {
  clip: TimelineClip;
  asset: Asset;
  sourceTimeTicks: number;
}

export interface CompositionEvaluation {
  playheadTicks: number;
  video: EvaluatedClip[];
  audio: EvaluatedClip[];
}

/**
 * Resolve the sources active at one project-time position.
 *
 * The timeline decides temporal placement; graph connections decide whether a
 * source participates in the composition output. This keeps both authoring
 * views attached to the same project state.
 */
export function evaluateCompositionAtTime(
  project: ProjectDocument,
  playheadTicks: number,
): CompositionEvaluation {
  if (!Number.isSafeInteger(playheadTicks) || playheadTicks < 0) {
    throw new RangeError("Playhead must be a non-negative safe integer tick value.");
  }

  const assets = new Map(project.assets.map((asset) => [asset.id, asset]));
  const sourceNodes = new Map(
    project.composition.graph.nodes
      .filter((node) => node.type === "source")
      .map((node) => [node.id, node]),
  );

  const resolveTrack = (trackKind: "video" | "audio"): EvaluatedClip[] => {
    const evaluated: EvaluatedClip[] = [];
    const connectedSourceIds = new Set(
      project.composition.graph.connections
        .filter((connection) =>
          connection.to.nodeId === project.composition.graph.outputNodeId &&
          connection.to.portId === trackKind,
        )
        .map((connection) => connection.from.nodeId),
    );

    for (const track of project.composition.timeline.tracks) {
      if (track.kind !== trackKind) continue;

      const active = track.clips
        .filter((clip) => playheadTicks >= clip.startTicks && playheadTicks < clip.startTicks + clip.durationTicks)
        .sort((left, right) => right.startTicks - left.startTicks)[0];

      if (!active) continue;

      const asset = assets.get(active.assetId);
      const sourceNode = sourceNodes.get(active.sourceNodeId);
      if (!asset || !sourceNode || sourceNode.assetId !== asset.id) continue;
      if (!connectedSourceIds.has(sourceNode.id) || sourceNode.mediaType !== trackKind) continue;
      if (asset.availability !== "available") continue;
      if (trackKind === "audio" && asset.kind !== "audio") continue;
      if (trackKind === "video" && asset.kind === "audio") continue;

      const elapsed = playheadTicks - active.startTicks;
      const rate = active.playbackRate;
      const sourceTimeTicks = active.sourceInTicks + Math.round(
        elapsed * rate.numerator / rate.denominator,
      );

      if (sourceTimeTicks < active.sourceOutTicks) {
        evaluated.push({ clip: active, asset, sourceTimeTicks });
      }
    }

    return evaluated;
  };

  return {
    playheadTicks,
    video: resolveTrack("video"),
    audio: resolveTrack("audio"),
  };
}
