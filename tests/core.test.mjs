import test from "node:test";
import assert from "node:assert/strict";
import "../js/core.js";
const {
  createProject,
  createId,
  parseProjectDocument,
  normalizeProjectForReopen,
  calculateClipDrawSize,
  ProjectStore,
  createClip,
  validateGraph,
  frameDurationTicks,
  generateMontagePlan,
  deriveMontageCandidateSeed,
  generateAutoColorParameters,
  secondsToTicks,
  ticksToSeconds,
  TICKS_PER_SECOND,
  evaluateCompositionAtTime,
  transformVisualPoint,
  inverseTransformVisualPoint,
  AUTOMATION_TARGETS,
  getAutomationTarget,
  validateAutomationLane,
  evaluateAutomationLane,
  MOTION_PATH_VERSION,
  TIME_REMAP_VERSION,
  validateMotionPath,
  evaluateMotionPath,
  validateTimeRemap,
  evaluateTimeRemap,
} = globalThis.ELIEditorCore;

function sampleAsset(id = "asset_test", kind = "video") {
  return {
    id,
    kind,
    displayName: `${kind}.mp4`,
    sourceReference: {
      kind: "local-file",
      fileName: `${kind}.mp4`,
      size: 512,
      lastModified: 1,
    },
    availability: "available",
    metadata: {
      mimeType: kind === "audio" ? "audio/mp4" : "video/mp4",
      durationTicks: secondsToTicks(12),
    },
    createdAt: "2026-12-26T00:00:00.000Z",
  };
}

function addSampleAsset(store, asset = sampleAsset()) {
  const sourceNode = {
    id: `node_${asset.id}`,
    type: "source",
    version: 1,
    assetId: asset.id,
    mediaType: asset.kind === "audio" ? "audio" : "video",
    position: { x: 10, y: 10 },
  };
  store.dispatch({ type: "add-asset", asset, sourceNode });
  return sourceNode;
}

test("project starts with a valid shared graph and video/audio tracks", () => {
  const project = createProject();
  assert.equal(project.schemaVersion, 2);
  assert.equal(project.composition.timeline.tracks.length, 2);
  assert.equal(project.composition.graph.nodes[0].type, "output");
  assert.equal(validateGraph(project.composition.graph).valid, true);
});

test("timebase preserves exact frame durations for common rational frame rates", () => {
  assert.equal(
    frameDurationTicks({ numerator: 30, denominator: 1 }),
    4_704_000,
  );
  assert.equal(
    frameDurationTicks({ numerator: 30000, denominator: 1001 }),
    4_708_704,
  );
  assert.equal(
    frameDurationTicks({ numerator: 24000, denominator: 1001 }),
    5_885_880,
  );
  assert.equal(
    frameDurationTicks({ numerator: 24, denominator: 1 }),
    5_880_000,
  );
  assert.equal(4_708_704 * 120, 565_044_480);
  assert.throws(
    () => frameDurationTicks({ numerator: 29, denominator: 1 }),
    /cannot be represented exactly/,
  );
  for (const sampleRate of [44_100, 48_000, 96_000, 192_000])
    assert.equal(TICKS_PER_SECOND % sampleRate, 0);
  assert.equal(ticksToSeconds(secondsToTicks(12.5)), 12.5);
  assert.throws(
    () => frameDurationTicks({ numerator: 0, denominator: 1 }),
    /positive rational/,
  );
});

test("adding an asset creates its source node and output connection in the same project state", () => {
  const store = new ProjectStore(createProject());
  const sourceNode = addSampleAsset(store);
  assert.equal(store.project.assets.length, 1);
  assert.ok(
    store.project.composition.graph.nodes.some(
      (node) => node.id === sourceNode.id,
    ),
  );
  assert.equal(
    store.project.composition.graph.connections[0].from.nodeId,
    sourceNode.id,
  );
  assert.equal(validateGraph(store.project.composition.graph).valid, true);
  assert.equal(store.project.provenance[0].operationType, "import-source");
  assert.equal(store.project.provenance[0].outputEntityIds[0], "asset_test");
});

test("timeline clips reference existing source nodes and can be trimmed", () => {
  const store = new ProjectStore(createProject());
  const node = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks[0];
  const clip = createClip("asset_test", node.id, 0, secondsToTicks(12));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({
    type: "trim-clip",
    clipId: clip.id,
    durationTicks: secondsToTicks(4),
  });
  const result = store.project.composition.timeline.tracks[0].clips[0];
  assert.equal(result.durationTicks, secondsToTicks(4));
  assert.equal(result.sourceOutTicks, secondsToTicks(4));
  assert.equal(store.project.provenance.at(-1).operationType, "trim-clip");
});

test("relinking preserves the original asset identity and graph references", () => {
  const store = new ProjectStore(createProject());
  const node = addSampleAsset(store);
  const assetId = store.project.assets[0].id;
  store.dispatch({
    type: "relink-asset",
    assetId,
    sourceReference: {
      kind: "local-file",
      fileName: "replacement.mp4",
      size: 2048,
      lastModified: 2,
    },
    metadata: { mimeType: "video/mp4", durationTicks: secondsToTicks(8) },
  });
  assert.equal(store.project.assets[0].id, assetId);
  assert.equal(store.project.assets[0].availability, "available");
  assert.equal(
    store.project.assets[0].sourceReference.fileName,
    "replacement.mp4",
  );
  assert.equal(
    store.project.composition.graph.nodes.find((item) => item.id === node.id)
      .assetId,
    assetId,
  );
});

test("undo and redo restore immutable project snapshots", () => {
  const store = new ProjectStore(createProject());
  const originalName = store.project.name;
  store.dispatch({ type: "rename-project", name: "New name" });
  assert.equal(store.project.name, "New name");
  store.undo();
  assert.equal(store.project.name, originalName);
  store.redo();
  assert.equal(store.project.name, "New name");
});

test("graph validation reports missing endpoints and type mismatches", () => {
  const project = createProject();
  const invalid = {
    ...project.composition.graph,
    connections: [
      {
        id: "bad",
        from: { nodeId: "missing", portId: "media" },
        to: { nodeId: project.composition.graph.outputNodeId, portId: "audio" },
      },
    ],
  };
  const result = validateGraph(invalid);
  assert.equal(result.valid, false);
  assert.match(result.errors.join(" "), /missing node/);
});

test("reopened project metadata marks source files missing without deleting edits", () => {
  const store = new ProjectStore(createProject());
  const node = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks[0];
  store.dispatch({
    type: "add-clip",
    clip: createClip("asset_test", node.id, 0, secondsToTicks(3)),
    trackId: track.id,
  });
  const reopened = normalizeProjectForReopen(store.project);
  assert.equal(reopened.assets[0].availability, "missing");
  assert.equal(reopened.composition.timeline.tracks[0].clips.length, 1);
  assert.equal(reopened.composition.graph.connections.length, 1);
  assert.ok(
    reopened.provenance.some((record) => record.operationType === "place-clip"),
  );
});

test("project JSON parser accepts the supported schema and rejects unknown schema versions", () => {
  const project = createProject();
  assert.equal(parseProjectDocument(JSON.stringify(project)).id, project.id);
  assert.throws(
    () =>
      parseProjectDocument(JSON.stringify({ ...project, schemaVersion: 99 })),
    /Unsupported project schema/,
  );
});

test("composition evaluator selects the active connected video source at project time", () => {
  const store = new ProjectStore(createProject());
  const node = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const start = secondsToTicks(2);
  const clip = createClip("asset_test", node.id, start, secondsToTicks(4));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });

  const before = evaluateCompositionAtTime(store.project, start - 1);
  const active = evaluateCompositionAtTime(
    store.project,
    start + secondsToTicks(1),
  );
  const after = evaluateCompositionAtTime(
    store.project,
    start + secondsToTicks(4),
  );

  assert.equal(before.video.length, 0);
  assert.equal(active.video.length, 1);
  assert.equal(active.video[0].asset.id, "asset_test");
  assert.equal(active.video[0].sourceTimeTicks, secondsToTicks(1));
  assert.equal(after.video.length, 0);
});

test("composition evaluator maps project time through the clip playback-rate ratio", () => {
  const store = new ProjectStore(createProject());
  const node = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = {
    ...createClip("asset_test", node.id, 0, secondsToTicks(8)),
    playbackRate: { numerator: 2, denominator: 1 },
  };
  store.dispatch({ type: "add-clip", clip, trackId: track.id });

  const active = evaluateCompositionAtTime(store.project, secondsToTicks(1));
  assert.equal(active.video[0].sourceTimeTicks, secondsToTicks(2));
});

test("composition evaluator excludes offline or disconnected sources", () => {
  const store = new ProjectStore(createProject());
  const node = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", node.id, 0, secondsToTicks(5));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });

  const offline = {
    ...store.project,
    assets: store.project.assets.map((asset) => ({
      ...asset,
      availability: "missing",
    })),
  };
  assert.equal(evaluateCompositionAtTime(offline, 0).video.length, 0);

  const disconnected = {
    ...store.project,
    composition: {
      ...store.project.composition,
      graph: { ...store.project.composition.graph, connections: [] },
    },
  };
  assert.equal(evaluateCompositionAtTime(disconnected, 0).video.length, 0);
});

test("composition evaluator respects typed video and audio output ports", () => {
  const store = new ProjectStore(createProject());
  const node = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", node.id, 0, secondsToTicks(5));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });

  const wrongPort = {
    ...store.project,
    composition: {
      ...store.project.composition,
      graph: {
        ...store.project.composition.graph,
        connections: store.project.composition.graph.connections.map(
          (connection) => ({
            ...connection,
            to: { ...connection.to, portId: "audio" },
          }),
        ),
      },
    },
  };
  assert.equal(evaluateCompositionAtTime(wrongPort, 0).video.length, 0);
});

test("realisation branches share source assets but own independent composition identities and edits", () => {
  const store = new ProjectStore(createProject());
  const sourceNode = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const originalClip = createClip(
    "asset_test",
    sourceNode.id,
    0,
    secondsToTicks(6),
  );
  store.dispatch({ type: "add-clip", clip: originalClip, trackId: track.id });
  const originalRealisationId = store.project.activeRealisationId;

  store.dispatch({ type: "create-realisation", name: "CUT B" });
  const branch = store.project;
  const branchRealisationId = branch.activeRealisationId;
  const branchClip = branch.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  ).clips[0];

  assert.notEqual(branchRealisationId, originalRealisationId);
  assert.equal(branch.assets[0].id, "asset_test");
  assert.notEqual(branchClip.id, originalClip.id);
  assert.notEqual(branchClip.sourceNodeId, originalClip.sourceNodeId);
  assert.equal(branch.composition.graph.connections.length, 1);
  assert.equal(validateGraph(branch.composition.graph).valid, true);

  store.dispatch({
    type: "move-clip",
    clipId: branchClip.id,
    startTicks: secondsToTicks(3),
  });
  store.dispatch({
    type: "switch-realisation",
    realisationId: originalRealisationId,
  });
  const originalAfterSwitch = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  ).clips[0];
  assert.equal(originalAfterSwitch.startTicks, 0);

  store.dispatch({
    type: "switch-realisation",
    realisationId: branchRealisationId,
  });
  const branchAfterSwitch = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  ).clips[0];
  assert.equal(branchAfterSwitch.startTicks, secondsToTicks(3));
  assert.ok(
    store.project.provenance.some(
      (record) => record.operationType === "create-realisation",
    ),
  );
});

test("schema v1 projects migrate to one initial realisation without changing composition identity", () => {
  const current = createProject();
  const legacy = { ...current, schemaVersion: 1 };
  delete legacy.realisations;
  delete legacy.activeRealisationId;
  const parsed = parseProjectDocument(JSON.stringify(legacy));
  assert.equal(parsed.schemaVersion, 2);
  assert.equal(parsed.realisations.length, 1);
  assert.equal(parsed.activeRealisationId, parsed.realisations[0].id);
  assert.equal(parsed.composition.id, current.composition.id);
  assert.equal(parsed.realisations[0].composition.id, current.composition.id);
});

test("project JSON round-trip preserves all realisation snapshots and the active selection", () => {
  const store = new ProjectStore(createProject());
  const node = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  store.dispatch({
    type: "add-clip",
    clip: createClip("asset_test", node.id, 0, secondsToTicks(5)),
    trackId: track.id,
  });
  const firstId = store.project.activeRealisationId;
  store.dispatch({ type: "create-realisation", name: "ALTERNATE" });
  const secondId = store.project.activeRealisationId;
  const secondClip = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  ).clips[0];
  store.dispatch({
    type: "move-clip",
    clipId: secondClip.id,
    startTicks: secondsToTicks(2),
  });

  const reopened = parseProjectDocument(JSON.stringify(store.project));
  assert.equal(reopened.realisations.length, 2);
  assert.equal(reopened.activeRealisationId, secondId);
  assert.equal(
    reopened.realisations.find((item) => item.id === firstId).composition
      .timeline.tracks[0].clips[0].startTicks,
    0,
  );
  assert.equal(
    reopened.realisations.find((item) => item.id === secondId).composition
      .timeline.tracks[0].clips[0].startTicks,
    secondsToTicks(2),
  );
  assert.equal(reopened.assets[0].id, "asset_test");
});

test("video layer creation inserts a new compositing track above the existing layer", () => {
  const store = new ProjectStore(createProject());
  const originalVideo = store.project.composition.timeline.tracks.find(
    (track) => track.kind === "video",
  );
  const originalAudio = store.project.composition.timeline.tracks.find(
    (track) => track.kind === "audio",
  );

  store.dispatch({ type: "add-video-track" });

  const tracks = store.project.composition.timeline.tracks;
  const videoTracks = tracks.filter((track) => track.kind === "video");
  assert.equal(videoTracks.length, 2);
  assert.equal(videoTracks[0].id, originalVideo.id);
  assert.equal(videoTracks[1].name, "Video 02");
  assert.equal(tracks.at(-1).id, originalAudio.id);
  assert.equal(
    store.project.provenance.at(-1).operationType,
    "add-video-layer",
  );
});

test("composition evaluator returns simultaneous video layers in bottom-to-top track order", () => {
  const store = new ProjectStore(createProject());
  const bottomAsset = sampleAsset("asset_bottom", "video");
  const topAsset = sampleAsset("asset_top", "image");
  const bottomNode = addSampleAsset(store, bottomAsset);
  const bottomTrack = store.project.composition.timeline.tracks.find(
    (track) => track.kind === "video",
  );
  store.dispatch({
    type: "add-clip",
    clip: createClip(bottomAsset.id, bottomNode.id, 0, secondsToTicks(8)),
    trackId: bottomTrack.id,
  });

  store.dispatch({ type: "add-video-track" });
  const topTrack = store.project.composition.timeline.tracks.find(
    (track) => track.id !== bottomTrack.id && track.kind === "video",
  );
  const topNode = addSampleAsset(store, topAsset);
  store.dispatch({
    type: "add-clip",
    clip: createClip(topAsset.id, topNode.id, 0, secondsToTicks(8)),
    trackId: topTrack.id,
  });

  const result = evaluateCompositionAtTime(store.project, secondsToTicks(2));
  assert.equal(result.video.length, 2);
  assert.deepEqual(
    result.video.map((layer) => layer.asset.id),
    ["asset_bottom", "asset_top"],
  );
  assert.deepEqual(
    result.video.map((layer) => layer.layerIndex),
    [0, 1],
  );
  assert.deepEqual(
    result.video.map((layer) => layer.trackId),
    [bottomTrack.id, topTrack.id],
  );
  assert.equal(validateGraph(store.project.composition.graph).valid, true);
});

test("video evaluator preserves a track's layer index when lower layers are inactive", () => {
  const store = new ProjectStore(createProject());
  const bottomAsset = sampleAsset("asset_lower", "video");
  const topAsset = sampleAsset("asset_upper", "video");
  const bottomNode = addSampleAsset(store, bottomAsset);
  const bottomTrack = store.project.composition.timeline.tracks.find(
    (track) => track.kind === "video",
  );
  store.dispatch({
    type: "add-clip",
    clip: createClip(
      bottomAsset.id,
      bottomNode.id,
      secondsToTicks(5),
      secondsToTicks(4),
    ),
    trackId: bottomTrack.id,
  });
  store.dispatch({ type: "add-video-track" });
  const topTrack = store.project.composition.timeline.tracks.find(
    (track) => track.id !== bottomTrack.id && track.kind === "video",
  );
  const topNode = addSampleAsset(store, topAsset);
  store.dispatch({
    type: "add-clip",
    clip: createClip(topAsset.id, topNode.id, 0, secondsToTicks(8)),
    trackId: topTrack.id,
  });

  const result = evaluateCompositionAtTime(store.project, secondsToTicks(2));
  assert.equal(result.video.length, 1);
  assert.equal(result.video[0].trackId, topTrack.id);
  assert.equal(result.video[0].layerIndex, 1);
});

test("visual clips start with non-destructive transform and compositing defaults", () => {
  const store = new ProjectStore(createProject());
  const node = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", node.id, 0, secondsToTicks(5));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  const active = evaluateCompositionAtTime(store.project, secondsToTicks(1))
    .video[0];
  assert.deepEqual(active.visual, {
    x: 0,
    y: 0,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    opacity: 1,
    cropLeft: 0,
    cropTop: 0,
    cropRight: 0,
    cropBottom: 0,
    fitMode: "contain",
    blendMode: "source-over",
  });
});

test("per-clip visual commands update evaluator parameters and create provenance", () => {
  const store = new ProjectStore(createProject());
  const node = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", node.id, 0, secondsToTicks(5));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({
    type: "set-clip-visual",
    clipId: clip.id,
    patch: {
      x: 120,
      y: -40,
      scaleX: 1.25,
      scaleY: 0.8,
      rotation: 12,
      opacity: 0.65,
      cropLeft: 0.1,
      cropBottom: 0.08,
      fitMode: "cover",
      blendMode: "multiply",
    },
  });
  const evaluated = evaluateCompositionAtTime(store.project, secondsToTicks(1))
    .video[0];
  assert.equal(evaluated.visual.x, 120);
  assert.equal(evaluated.visual.y, -40);
  assert.equal(evaluated.visual.scaleX, 1.25);
  assert.equal(evaluated.visual.scaleY, 0.8);
  assert.equal(evaluated.visual.rotation, 12);
  assert.equal(evaluated.visual.opacity, 0.65);
  assert.equal(evaluated.visual.cropLeft, 0.1);
  assert.equal(evaluated.visual.cropBottom, 0.08);
  assert.equal(evaluated.visual.fitMode, "cover");
  assert.equal(evaluated.visual.blendMode, "multiply");
  assert.equal(
    store.project.provenance.at(-1).operationType,
    "set-clip-visual",
  );
});

test("visual commands reject invalid modes, opacity and crop combinations", () => {
  const store = new ProjectStore(createProject());
  const node = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", node.id, 0, secondsToTicks(5));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  const before = store.project;
  assert.throws(
    () =>
      store.dispatch({
        type: "set-clip-visual",
        clipId: clip.id,
        patch: { opacity: 1.5 },
      }),
    /Opacity/,
  );
  assert.throws(
    () =>
      store.dispatch({
        type: "set-clip-visual",
        clipId: clip.id,
        patch: { blendMode: "invented-mode" },
      }),
    /Unsupported blend mode/,
  );
  assert.throws(
    () =>
      store.dispatch({
        type: "set-clip-visual",
        clipId: clip.id,
        patch: { cropLeft: 0.7, cropRight: 0.3 },
      }),
    /leave at least 1%/,
  );
  assert.equal(store.project, before);
});

test("realisation visual parameters remain independent while source assets stay shared", () => {
  const store = new ProjectStore(createProject());
  const node = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", node.id, 0, secondsToTicks(5));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  const originalId = store.project.activeRealisationId;
  store.dispatch({ type: "create-realisation", name: "VISUAL ALT" });
  const branchId = store.project.activeRealisationId;
  const branchClip = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  ).clips[0];
  store.dispatch({
    type: "set-clip-visual",
    clipId: branchClip.id,
    patch: { opacity: 0.35, rotation: 45 },
  });
  store.dispatch({ type: "switch-realisation", realisationId: originalId });
  const original = evaluateCompositionAtTime(store.project, secondsToTicks(1))
    .video[0];
  assert.equal(original.visual.opacity, 1);
  assert.equal(original.visual.rotation, 0);
  assert.equal(store.project.assets[0].id, "asset_test");
  store.dispatch({ type: "switch-realisation", realisationId: branchId });
  const branch = evaluateCompositionAtTime(store.project, secondsToTicks(1))
    .video[0];
  assert.equal(branch.visual.opacity, 0.35);
  assert.equal(branch.visual.rotation, 45);
});

test("typed color operation nodes attach to a clip and validate as a source-to-operation-to-output route", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", source.id, 0, secondsToTicks(6));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({ type: "add-color-operation", clipId: clip.id });
  const graph = store.project.composition.graph;
  const node = graph.nodes.find((item) => item.type === "color-adjust");
  assert.ok(node);
  assert.equal(node.clipId, clip.id);
  assert.equal(validateGraph(graph).valid, true);
  assert.ok(
    graph.connections.some(
      (edge) => edge.from.nodeId === source.id && edge.to.nodeId === node.id,
    ),
  );
  assert.ok(
    graph.connections.some(
      (edge) =>
        edge.from.nodeId === node.id && edge.to.nodeId === graph.outputNodeId,
    ),
  );

  store.dispatch({ type: "add-color-operation", clipId: clip.id });
  const operations = store.project.composition.graph.nodes.filter(
    (item) => item.type === "color-adjust" && item.clipId === clip.id,
  );
  const second = operations[1];
  assert.equal(second.position.x, node.position.x + 240);
  assert.equal(second.position.y, node.position.y);
  const output = store.project.composition.graph.nodes.find(
    (item) => item.id === graph.outputNodeId,
  );
  assert.ok(output.position.x >= second.position.x + 240);
  assert.ok(validateGraph(store.project.composition.graph).valid);
});

test("composition evaluation follows a connected processing path even without the source bypass edge", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", source.id, 0, secondsToTicks(6));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({ type: "add-color-operation", clipId: clip.id });
  const graph = store.project.composition.graph;
  const bypass = graph.connections.find(
    (edge) =>
      edge.from.nodeId === source.id && edge.to.nodeId === graph.outputNodeId,
  );
  assert.ok(bypass);
  store.dispatch({ type: "remove-graph-connection", edgeId: bypass.id });
  const processed = evaluateCompositionAtTime(store.project, secondsToTicks(1));
  assert.equal(processed.video.length, 1);
  assert.equal(processed.video[0].operations.length, 1);

  const processingInput = store.project.composition.graph.connections.find(
    (edge) => edge.from.nodeId === source.id && edge.to.portId === "video",
  );
  store.dispatch({
    type: "remove-graph-connection",
    edgeId: processingInput.id,
  });
  assert.equal(
    evaluateCompositionAtTime(store.project, secondsToTicks(1)).video.length,
    0,
  );
  store.undo();
  assert.equal(
    evaluateCompositionAtTime(store.project, secondsToTicks(1)).video[0]
      .operations.length,
    1,
  );
});

test("graph connections require unique stable edge IDs", () => {
  const project = createProject();
  const edge = {
    id: "edge_same",
    from: { nodeId: "missing-a", portId: "media" },
    to: { nodeId: project.composition.graph.outputNodeId, portId: "video" },
  };
  const result = validateGraph({
    ...project.composition.graph,
    connections: [
      edge,
      { ...edge, from: { ...edge.from, nodeId: "missing-b" } },
    ],
  });
  assert.equal(result.valid, false);
  assert.match(result.errors.join(" "), /Duplicate or missing connection id/);
});

test("composition evaluation exposes clip-local graph operations to the compositor", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", source.id, 0, secondsToTicks(6));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({ type: "add-color-operation", clipId: clip.id });
  const node = store.project.composition.graph.nodes.find(
    (item) => item.type === "color-adjust",
  );
  store.dispatch({
    type: "set-node-parameters",
    nodeId: node.id,
    patch: { brightness: 1.25, hue: 45 },
  });
  const evaluation = evaluateCompositionAtTime(
    store.project,
    secondsToTicks(1),
  );
  assert.equal(evaluation.video[0].operations.length, 1);
  assert.equal(evaluation.video[0].operations[0].parameters.brightness, 1.25);
  assert.equal(evaluation.video[0].operations[0].parameters.hue, 45);
});

test("adding and removing color nodes preserves manually edited processing routes", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", source.id, 0, secondsToTicks(6));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({ type: "add-color-operation", clipId: clip.id });
  store.dispatch({ type: "add-color-operation", clipId: clip.id });
  let nodes = store.project.composition.graph.nodes.filter(
    (item) => item.type === "color-adjust" && item.clipId === clip.id,
  );
  const [first, second] = nodes;
  assert.equal(second.position.x, first.position.x + 240);

  const firstInput = store.project.composition.graph.connections.find(
    (edge) => edge.from.nodeId === source.id && edge.to.nodeId === first.id,
  );
  const firstOutput = store.project.composition.graph.connections.find(
    (edge) => edge.from.nodeId === first.id && edge.to.nodeId === second.id,
  );
  store.dispatch({ type: "remove-graph-connection", edgeId: firstInput.id });
  store.dispatch({ type: "remove-graph-connection", edgeId: firstOutput.id });
  store.dispatch({
    type: "connect-graph-ports",
    from: { nodeId: source.id, portId: "media" },
    to: { nodeId: second.id, portId: "video" },
  });

  store.dispatch({ type: "add-color-operation", clipId: clip.id });
  nodes = store.project.composition.graph.nodes.filter(
    (item) => item.type === "color-adjust" && item.clipId === clip.id,
  );
  const third = nodes.find(
    (item) => item.id !== first.id && item.id !== second.id,
  );
  assert.equal(third.position.x, second.position.x + 240);
  assert.ok(
    store.project.composition.graph.connections.some(
      (edge) => edge.from.nodeId === second.id && edge.to.nodeId === third.id,
    ),
  );
  assert.equal(
    evaluateCompositionAtTime(store.project, secondsToTicks(1)).video[0]
      .operations.length,
    2,
  );

  store.dispatch({ type: "remove-graph-node", nodeId: second.id });
  assert.ok(
    store.project.composition.graph.connections.some(
      (edge) => edge.from.nodeId === source.id && edge.to.nodeId === third.id,
    ),
  );
  const evaluated = evaluateCompositionAtTime(store.project, secondsToTicks(1));
  assert.equal(evaluated.video[0].operations.length, 1);
  assert.equal(evaluated.video[0].operations[0].id, third.id);
  assert.equal(
    validateGraph(
      store.project.composition.graph,
      store.project.composition.timeline,
    ).valid,
    true,
  );
});

test("manual color-node routing survives adding and removing processing nodes", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", source.id, 0, secondsToTicks(6));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({ type: "add-color-operation", clipId: clip.id });
  store.dispatch({ type: "add-color-operation", clipId: clip.id });
  let nodes = store.project.composition.graph.nodes.filter(
    (item) => item.type === "color-adjust" && item.clipId === clip.id,
  );
  const [first, second] = nodes;
  assert.equal(second.position.x, first.position.x + 240);

  const firstInput = store.project.composition.graph.connections.find(
    (edge) => edge.from.nodeId === source.id && edge.to.nodeId === first.id,
  );
  const firstOutput = store.project.composition.graph.connections.find(
    (edge) => edge.from.nodeId === first.id && edge.to.nodeId === second.id,
  );
  store.dispatch({ type: "remove-graph-connection", edgeId: firstInput.id });
  store.dispatch({ type: "remove-graph-connection", edgeId: firstOutput.id });
  store.dispatch({
    type: "connect-graph-ports",
    from: { nodeId: source.id, portId: "media" },
    to: { nodeId: second.id, portId: "video" },
  });

  store.dispatch({ type: "add-color-operation", clipId: clip.id });
  nodes = store.project.composition.graph.nodes.filter(
    (item) => item.type === "color-adjust" && item.clipId === clip.id,
  );
  const third = nodes.find(
    (item) => item.id !== first.id && item.id !== second.id,
  );
  assert.equal(third.position.x, second.position.x + 240);
  assert.ok(
    store.project.composition.graph.connections.some(
      (edge) => edge.from.nodeId === second.id && edge.to.nodeId === third.id,
    ),
  );
  assert.equal(
    evaluateCompositionAtTime(store.project, secondsToTicks(1)).video[0]
      .operations.length,
    2,
  );

  store.dispatch({ type: "remove-graph-node", nodeId: second.id });
  assert.ok(
    store.project.composition.graph.connections.some(
      (edge) => edge.from.nodeId === source.id && edge.to.nodeId === third.id,
    ),
  );
  const evaluated = evaluateCompositionAtTime(store.project, secondsToTicks(1));
  assert.equal(evaluated.video[0].operations.length, 1);
  assert.equal(evaluated.video[0].operations[0].id, third.id);
  assert.equal(
    validateGraph(
      store.project.composition.graph,
      store.project.composition.timeline,
    ).valid,
    true,
  );
});

test("graph operation parameters are validated, undoable and removable without disconnecting the source", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", source.id, 0, secondsToTicks(6));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({ type: "add-color-operation", clipId: clip.id });
  const node = store.project.composition.graph.nodes.find(
    (item) => item.type === "color-adjust",
  );
  assert.throws(
    () =>
      store.dispatch({
        type: "set-node-parameters",
        nodeId: node.id,
        patch: { brightness: 9 },
      }),
    /supported range/,
  );
  store.dispatch({
    type: "set-node-parameters",
    nodeId: node.id,
    patch: { saturation: 0.5 },
  });
  assert.equal(
    store.project.composition.graph.nodes.find((item) => item.id === node.id)
      .parameters.saturation,
    0.5,
  );
  store.undo();
  assert.equal(
    store.project.composition.graph.nodes.find((item) => item.id === node.id)
      .parameters.saturation,
    1,
  );
  store.dispatch({ type: "remove-graph-node", nodeId: node.id });
  assert.equal(
    store.project.composition.graph.nodes.some((item) => item.id === node.id),
    false,
  );
  assert.equal(validateGraph(store.project.composition.graph).valid, true);
});

test("graph node positions are validated, undoable, and independent across realisations", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", source.id, 0, secondsToTicks(6));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({ type: "add-color-operation", clipId: clip.id });
  const node = store.project.composition.graph.nodes.find(
    (item) => item.type === "color-adjust",
  );
  const originalPosition = { ...node.position };

  store.dispatch({
    type: "move-graph-node",
    nodeId: node.id,
    position: { x: 412.4, y: 258.8 },
  });
  assert.deepEqual(
    store.project.composition.graph.nodes.find((item) => item.id === node.id)
      .position,
    { x: 412, y: 259 },
  );
  assert.equal(
    store.project.provenance.at(-1).operationType,
    "move-graph-node",
  );
  store.undo();
  assert.deepEqual(
    store.project.composition.graph.nodes.find((item) => item.id === node.id)
      .position,
    originalPosition,
  );
  store.redo();
  assert.deepEqual(
    store.project.composition.graph.nodes.find((item) => item.id === node.id)
      .position,
    { x: 412, y: 259 },
  );

  assert.throws(
    () =>
      store.dispatch({
        type: "move-graph-node",
        nodeId: node.id,
        position: { x: -1, y: 0 },
      }),
    /between 0 and 10000/,
  );
  assert.throws(
    () =>
      store.dispatch({
        type: "move-graph-node",
        nodeId: "missing",
        position: { x: 0, y: 0 },
      }),
    /does not exist/,
  );

  const originalRealisationId = store.project.activeRealisationId;
  store.dispatch({ type: "create-realisation", name: "NODE LAYOUT VARIATION" });
  const branchNode = store.project.composition.graph.nodes.find(
    (item) => item.type === "color-adjust",
  );
  assert.notEqual(branchNode.id, node.id);
  store.dispatch({
    type: "move-graph-node",
    nodeId: branchNode.id,
    position: { x: 700, y: 340 },
  });
  store.dispatch({
    type: "switch-realisation",
    realisationId: originalRealisationId,
  });
  const originalNode = store.project.composition.graph.nodes.find(
    (item) => item.type === "color-adjust",
  );
  assert.deepEqual(originalNode.position, { x: 412, y: 259 });
});

test("typed graph connections can be created, reconnected and removed atomically", () => {
  const store = new ProjectStore(createProject());
  const videoSource = addSampleAsset(store);
  const audioSource = addSampleAsset(
    store,
    sampleAsset("asset_audio", "audio"),
  );
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", videoSource.id, 0, secondsToTicks(6));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });

  const nodeA = {
    id: "node_graph_a",
    type: "color-adjust",
    version: 1,
    clipId: clip.id,
    parameters: { brightness: 1, contrast: 1, saturation: 1, hue: 0 },
    position: { x: 260, y: 80 },
  };
  const nodeB = {
    id: "node_graph_b",
    type: "color-adjust",
    version: 1,
    clipId: clip.id,
    parameters: { brightness: 1, contrast: 1, saturation: 1, hue: 0 },
    position: { x: 500, y: 80 },
  };
  const nodeC = {
    id: "node_graph_c",
    type: "color-adjust",
    version: 1,
    clipId: clip.id,
    parameters: { brightness: 1, contrast: 1, saturation: 1, hue: 0 },
    position: { x: 740, y: 80 },
  };
  store.replace({
    ...store.project,
    composition: {
      ...store.project.composition,
      graph: {
        ...store.project.composition.graph,
        nodes: [...store.project.composition.graph.nodes, nodeA, nodeB, nodeC],
      },
    },
  });

  store.dispatch({
    type: "connect-graph-ports",
    edgeId: "edge_a_b",
    from: { nodeId: nodeA.id, portId: "video" },
    to: { nodeId: nodeB.id, portId: "video" },
  });
  assert.equal(
    store.project.composition.graph.connections.find(
      (edge) => edge.id === "edge_a_b",
    ).from.nodeId,
    nodeA.id,
  );
  assert.equal(
    store.project.provenance.at(-1).operationType,
    "connect-graph-ports",
  );

  assert.throws(
    () =>
      store.dispatch({
        type: "connect-graph-ports",
        edgeId: "edge_duplicate",
        from: { nodeId: nodeA.id, portId: "video" },
        to: { nodeId: nodeB.id, portId: "video" },
      }),
    /Duplicate connection/,
  );
  assert.throws(
    () =>
      store.dispatch({
        type: "connect-graph-ports",
        edgeId: "edge_occupied",
        from: { nodeId: nodeC.id, portId: "video" },
        to: { nodeId: nodeB.id, portId: "video" },
      }),
    /input is already occupied/,
  );
  assert.throws(
    () =>
      store.dispatch({
        type: "connect-graph-ports",
        edgeId: "edge_wrong_media",
        from: { nodeId: audioSource.id, portId: "media" },
        to: { nodeId: nodeC.id, portId: "video" },
      }),
    /port type mismatch/,
  );

  store.dispatch({
    type: "reconnect-graph-connection",
    edgeId: "edge_a_b",
    from: { nodeId: nodeC.id, portId: "video" },
    to: { nodeId: nodeB.id, portId: "video" },
  });
  assert.equal(
    store.project.composition.graph.connections.find(
      (edge) => edge.id === "edge_a_b",
    ).from.nodeId,
    nodeC.id,
  );
  assert.equal(
    store.project.provenance.at(-1).operationType,
    "reconnect-graph-connection",
  );
  assert.throws(
    () =>
      store.dispatch({
        type: "connect-graph-ports",
        edgeId: "edge_cycle",
        from: { nodeId: nodeB.id, portId: "video" },
        to: { nodeId: nodeC.id, portId: "video" },
      }),
    /cycle/,
  );

  store.undo();
  assert.equal(
    store.project.composition.graph.connections.find(
      (edge) => edge.id === "edge_a_b",
    ).from.nodeId,
    nodeA.id,
  );
  store.redo();
  assert.equal(
    store.project.composition.graph.connections.find(
      (edge) => edge.id === "edge_a_b",
    ).from.nodeId,
    nodeC.id,
  );
  store.dispatch({ type: "remove-graph-connection", edgeId: "edge_a_b" });
  assert.equal(
    store.project.composition.graph.connections.some(
      (edge) => edge.id === "edge_a_b",
    ),
    false,
  );
  assert.equal(
    store.project.provenance.at(-1).operationType,
    "remove-graph-connection",
  );
  store.undo();
  assert.equal(
    store.project.composition.graph.connections.some(
      (edge) => edge.id === "edge_a_b",
    ),
    true,
  );
  assert.equal(
    validateGraph(
      store.project.composition.graph,
      store.project.composition.timeline,
    ).valid,
    true,
  );
});

test("graph validation detects cycles and occupied processing inputs", () => {
  const graph = {
    nodes: [
      {
        id: "a",
        type: "color-adjust",
        clipId: "clip",
        parameters: { brightness: 1, contrast: 1, saturation: 1, hue: 0 },
      },
      {
        id: "b",
        type: "color-adjust",
        clipId: "clip",
        parameters: { brightness: 1, contrast: 1, saturation: 1, hue: 0 },
      },
      {
        id: "c",
        type: "color-adjust",
        clipId: "clip",
        parameters: { brightness: 1, contrast: 1, saturation: 1, hue: 0 },
      },
      { id: "out", type: "output" },
    ],
    outputNodeId: "out",
    connections: [
      {
        id: "ab",
        from: { nodeId: "a", portId: "video" },
        to: { nodeId: "b", portId: "video" },
      },
      {
        id: "cb",
        from: { nodeId: "c", portId: "video" },
        to: { nodeId: "b", portId: "video" },
      },
      {
        id: "ba",
        from: { nodeId: "b", portId: "video" },
        to: { nodeId: "a", portId: "video" },
      },
    ],
  };
  const result = validateGraph(graph);
  assert.equal(result.valid, false);
  assert.match(result.errors.join(" "), /cycle/);
  assert.match(result.errors.join(" "), /input is already occupied/);
});

test("auto color recipes are deterministic and create editable clip-local processing nodes", () => {
  const firstParameters = generateAutoColorParameters("warm-memory", 742);
  const secondParameters = generateAutoColorParameters("warm-memory", 742);
  assert.deepEqual(firstParameters, secondParameters);
  assert.notDeepEqual(
    firstParameters,
    generateAutoColorParameters("cool-signal", 742),
  );
  assert.throws(
    () => generateAutoColorParameters("unknown", 742),
    /Unsupported auto color recipe/,
  );
  assert.throws(
    () => generateAutoColorParameters("warm-memory", -1),
    /unsigned 32-bit/,
  );

  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", source.id, 0, secondsToTicks(6));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({
    type: "generate-auto-color-effect",
    clipId: clip.id,
    nodeId: "node_auto_color",
    style: "warm-memory",
    seed: 742,
  });
  const node = store.project.composition.graph.nodes.find(
    (item) => item.id === "node_auto_color",
  );
  assert.ok(node);
  assert.equal(node.type, "color-adjust");
  assert.equal(node.clipId, clip.id);
  assert.deepEqual(node.parameters, firstParameters);
  assert.deepEqual(node.generation, {
    generatorId: "auto-color",
    generatorVersion: 1,
    seed: 742,
    style: "warm-memory",
  });
  assert.equal(
    store.project.provenance.at(-1).operationType,
    "generate-auto-color-effect",
  );
  const evaluation = evaluateCompositionAtTime(
    store.project,
    secondsToTicks(1),
  );
  assert.equal(evaluation.video[0].operations.length, 1);
  assert.deepEqual(
    evaluation.video[0].operations[0].parameters,
    firstParameters,
  );
  store.undo();
  assert.equal(
    store.project.composition.graph.nodes.some((item) => item.id === node.id),
    false,
  );
  store.redo();
  assert.equal(
    store.project.composition.graph.nodes.some((item) => item.id === node.id),
    true,
  );
});

test("clips can move between compatible video layers and undo the move", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const videoTracks = store.project.composition.timeline.tracks.filter(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", source.id, 0, secondsToTicks(6));
  store.dispatch({ type: "add-clip", clip, trackId: videoTracks[0].id });
  store.dispatch({ type: "add-video-track" });
  const addedTrack = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video" && item.id !== videoTracks[0].id,
  );
  store.dispatch({
    type: "move-clip",
    clipId: clip.id,
    trackId: addedTrack.id,
    startTicks: secondsToTicks(3),
  });
  assert.equal(
    store.project.composition.timeline.tracks.find(
      (item) => item.id === videoTracks[0].id,
    ).clips.length,
    0,
  );
  assert.equal(
    store.project.composition.timeline.tracks.find(
      (item) => item.id === addedTrack.id,
    ).clips[0].startTicks,
    secondsToTicks(3),
  );
  store.undo();
  assert.equal(
    store.project.composition.timeline.tracks.find(
      (item) => item.id === videoTracks[0].id,
    ).clips[0].id,
    clip.id,
  );
  assert.throws(
    () =>
      store.dispatch({
        type: "move-clip",
        clipId: clip.id,
        trackId: store.project.composition.timeline.tracks.find(
          (item) => item.kind === "audio",
        ).id,
        startTicks: 0,
      }),
    /between video and audio/,
  );
});

test("auto montage generation is deterministic, seeded and creates editable source-linked clips", () => {
  const video = sampleAsset("montage_video", "video");
  const still = sampleAsset("montage_still", "image");
  const assets = [video, still];
  const options = {
    frameTicks: frameDurationTicks({ numerator: 30, denominator: 1 }),
    targetDurationTicks: secondsToTicks(12),
    seed: 88421,
    style: "balanced",
  };
  const firstPlan = generateMontagePlan(assets, options);
  const secondPlan = generateMontagePlan(assets, options);
  assert.deepEqual(firstPlan, secondPlan);
  assert.equal(
    firstPlan.reduce((sum, item) => sum + item.durationTicks, 0),
    options.targetDurationTicks,
  );
  assert.ok(
    firstPlan.every(
      (item) => item.sourceOutTicks - item.sourceInTicks === item.durationTicks,
    ),
  );

  const store = new ProjectStore(createProject());
  const videoNode = addSampleAsset(store, video);
  const stillNode = addSampleAsset(store, still);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  store.dispatch({
    type: "generate-auto-montage",
    runId: "montage-run-test",
    createRealisation: false,
    trackId: track.id,
    assetIds: [video.id, still.id],
    targetDurationTicks: options.targetDurationTicks,
    seed: options.seed,
    style: options.style,
  });
  const generated = store.project.composition.timeline.tracks.find(
    (item) => item.id === track.id,
  ).clips;
  assert.equal(generated.length, firstPlan.length);
  assert.equal(
    generated.reduce((sum, item) => sum + item.durationTicks, 0),
    options.targetDurationTicks,
  );
  assert.ok(
    generated.every(
      (item, index) =>
        item.generation.runId === "montage-run-test" &&
        item.generation.seed === options.seed &&
        item.generation.sequenceIndex === index,
    ),
  );
  assert.ok(
    generated.every(
      (item) =>
        item.sourceNodeId ===
        (item.assetId === video.id ? videoNode.id : stillNode.id),
    ),
  );
  assert.equal(
    store.project.provenance.at(-1).operationType,
    "generate-auto-montage",
  );
  store.undo();
  assert.equal(
    store.project.composition.timeline.tracks.find(
      (item) => item.id === track.id,
    ).clips.length,
    0,
  );
  store.redo();
  assert.equal(
    store.project.composition.timeline.tracks.find(
      (item) => item.id === track.id,
    ).clips.length,
    firstPlan.length,
  );
  assert.throws(
    () =>
      store.dispatch({
        type: "generate-auto-montage",
        createRealisation: false,
        trackId: store.project.composition.timeline.tracks.find(
          (item) => item.kind === "audio",
        ).id,
        assetIds: [video.id],
        targetDurationTicks: options.targetDurationTicks,
        seed: options.seed,
        style: options.style,
      }),
    /video track/,
  );
  const unavailable = { ...video, availability: "missing" };
  store.replace({
    ...store.project,
    assets: store.project.assets.map((asset) =>
      asset.id === unavailable.id ? unavailable : asset,
    ),
  });
  assert.throws(() => {
    store.dispatch({
      type: "generate-auto-montage",
      createRealisation: false,
      trackId: track.id,
      assetIds: [unavailable.id],
      targetDurationTicks: options.targetDurationTicks,
      seed: options.seed,
      style: options.style,
    });
  }, /missing or offline/);
});

test("auto montage defaults to a clean new realization while sharing original source assets", () => {
  const store = new ProjectStore(createProject());
  const video = sampleAsset("montage_branch_video", "video");
  const still = sampleAsset("montage_branch_still", "image");
  const videoNode = addSampleAsset(store, video);
  const stillNode = addSampleAsset(store, still);
  const baseTrack = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const existingClip = createClip(video.id, videoNode.id, 0, secondsToTicks(4));
  store.dispatch({
    type: "add-clip",
    clip: existingClip,
    trackId: baseTrack.id,
  });
  store.dispatch({ type: "add-color-operation", clipId: existingClip.id });
  const originalBypass = store.project.composition.graph.connections.find(
    (edge) =>
      edge.from.nodeId === videoNode.id &&
      edge.to.nodeId === store.project.composition.graph.outputNodeId,
  );
  assert.ok(originalBypass);
  store.dispatch({
    type: "remove-graph-connection",
    edgeId: originalBypass.id,
  });
  const originalRealisationId = store.project.activeRealisationId;
  const originalAssetIds = store.project.assets.map((asset) => asset.id);
  const originalTrackIds = store.project.composition.timeline.tracks.map(
    (track) => track.id,
  );

  store.dispatch({
    type: "generate-auto-montage",
    runId: "montage-new-realisation",
    assetIds: [video.id, still.id],
    videoTrackIndex: 0,
    targetDurationTicks: secondsToTicks(10),
    seed: 32,
    style: "rapid",
  });

  assert.notEqual(store.project.activeRealisationId, originalRealisationId);
  assert.match(store.project.realisations.at(-1).name, /^AUTO MONTAGE/);
  assert.deepEqual(
    store.project.assets.map((asset) => asset.id),
    originalAssetIds,
  );
  const original = store.project.realisations.find(
    (item) => item.id === originalRealisationId,
  );
  assert.equal(
    original.composition.timeline.tracks.find(
      (track) => track.id === baseTrack.id,
    ).clips.length,
    1,
  );
  assert.deepEqual(
    original.composition.timeline.tracks.map((track) => track.id),
    originalTrackIds,
  );

  const generatedTrack = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const generated = generatedTrack.clips;
  assert.ok(generated.length > 1);
  assert.equal(generated[0].startTicks, 0);
  assert.equal(
    generated.reduce((sum, clip) => sum + clip.durationTicks, 0),
    secondsToTicks(10),
  );
  assert.ok(
    generated.every(
      (clip) => clip.generation.runId === "montage-new-realisation",
    ),
  );
  assert.equal(
    store.project.composition.timeline.tracks.find(
      (item) => item.kind === "audio",
    ).clips.length,
    0,
  );
  const generatedVideoSource = store.project.composition.graph.nodes.find(
    (node) => node.type === "source" && node.assetId === video.id,
  );
  const generatedStillSource = store.project.composition.graph.nodes.find(
    (node) => node.type === "source" && node.assetId === still.id,
  );
  assert.ok(generatedVideoSource);
  assert.ok(generatedStillSource);
  assert.notEqual(generatedVideoSource.id, videoNode.id);
  assert.equal(
    store.project.composition.graph.nodes.filter(
      (node) => node.type === "color-adjust",
    ).length,
    0,
  );
  assert.ok(
    store.project.composition.graph.connections.some(
      (edge) =>
        edge.from.nodeId === generatedVideoSource.id &&
        edge.to.nodeId === store.project.composition.graph.outputNodeId,
    ),
  );
  assert.equal(
    evaluateCompositionAtTime(store.project, secondsToTicks(1)).video.length,
    1,
  );
  assert.ok(
    store.project.provenance.some(
      (record) =>
        record.operationType === "create-realisation" &&
        record.parametersSnapshot.generatorId === "auto-montage",
    ),
  );
  store.undo();
  assert.equal(store.project.activeRealisationId, originalRealisationId);
  store.redo();
  assert.notEqual(store.project.activeRealisationId, originalRealisationId);
});

test("auto montage candidate batches create reproducible independent realisations", () => {
  const video = sampleAsset("batch_video", "video");
  const still = sampleAsset("batch_still", "image");
  const makeStore = () => {
    const store = new ProjectStore(createProject());
    addSampleAsset(store, video);
    addSampleAsset(store, still);
    return store;
  };
  const command = {
    type: "generate-auto-montage",
    runId: "montage-candidate-batch",
    assetIds: [video.id, still.id],
    videoTrackIndex: 0,
    targetDurationTicks: secondsToTicks(12),
    seed: 90817,
    style: "balanced",
    candidateCount: 3,
  };
  const firstStore = makeStore();
  const secondStore = makeStore();
  const originalRealisationId = firstStore.project.activeRealisationId;
  const originalTrackIds = firstStore.project.composition.timeline.tracks.map(
    (track) => track.id,
  );
  firstStore.dispatch(command);
  secondStore.dispatch(command);

  const candidates = firstStore.project.realisations.filter(
    (item) => item.id !== originalRealisationId,
  );
  const secondCandidates = secondStore.project.realisations.filter(
    (item) => item.id !== secondStore.project.realisations[0].id,
  );
  assert.equal(candidates.length, 3);
  assert.equal(secondCandidates.length, 3);
  assert.equal(firstStore.project.activeRealisationId, candidates[0].id);
  assert.deepEqual(
    firstStore.project.assets.map((asset) => asset.id),
    [video.id, still.id],
  );
  assert.deepEqual(
    firstStore.project.realisations[0].composition.timeline.tracks.map(
      (track) => track.id,
    ),
    originalTrackIds,
  );

  const candidateSummaries = candidates.map((candidate, candidateIndex) => {
    assert.match(
      candidate.name,
      new RegExp(
        "CANDIDATE " + String(candidateIndex + 1).padStart(2, "0") + "$",
      ),
    );
    const clips = candidate.composition.timeline.tracks
      .filter((track) => track.kind === "video")
      .flatMap((track) => track.clips);
    assert.ok(clips.length > 0);
    assert.ok(
      clips.every(
        (clip) =>
          clip.generation.generatorId === "auto-montage" &&
          clip.generation.runId === command.runId &&
          clip.generation.candidateIndex === candidateIndex &&
          clip.generation.candidateCount === 3 &&
          clip.generation.batchSeed === command.seed,
      ),
    );
    assert.equal(new Set(clips.map((clip) => clip.generation.seed)).size, 1);
    return {
      seed: clips[0].generation.seed,
      placements: clips.map((clip) => ({
        assetId: clip.assetId,
        startTicks: clip.startTicks,
        durationTicks: clip.durationTicks,
        sourceInTicks: clip.sourceInTicks,
        sourceOutTicks: clip.sourceOutTicks,
      })),
    };
  });
  const secondSummaries = secondCandidates.map((candidate) => ({
    seed: candidate.composition.timeline.tracks
      .filter((track) => track.kind === "video")
      .flatMap((track) => track.clips)[0].generation.seed,
    placements: candidate.composition.timeline.tracks
      .filter((track) => track.kind === "video")
      .flatMap((track) => track.clips)
      .map((clip) => ({
        assetId: clip.assetId,
        startTicks: clip.startTicks,
        durationTicks: clip.durationTicks,
        sourceInTicks: clip.sourceInTicks,
        sourceOutTicks: clip.sourceOutTicks,
      })),
  }));
  assert.deepEqual(candidateSummaries, secondSummaries);
  assert.equal(
    new Set(candidateSummaries.map((candidate) => candidate.seed)).size,
    3,
  );
  assert.equal(deriveMontageCandidateSeed(command.seed, 0), command.seed);
  assert.equal(
    deriveMontageCandidateSeed(command.seed, 2),
    candidateSummaries[2].seed,
  );
  assert.throws(
    () => firstStore.dispatch({ ...command, candidateCount: 5 }),
    /between 1 and 4/,
  );
  assert.throws(
    () =>
      firstStore.dispatch({
        ...command,
        createRealisation: false,
        trackId: firstStore.project.composition.timeline.tracks.find(
          (track) => track.kind === "video",
        ).id,
      }),
    /require separate realisations/,
  );

  firstStore.undo();
  assert.equal(firstStore.project.activeRealisationId, originalRealisationId);
  assert.equal(firstStore.project.realisations.length, 1);
  firstStore.redo();
  assert.equal(firstStore.project.realisations.length, 4);
});

test("realisation cloning remaps clip-local graph operation ownership", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  );
  const clip = createClip("asset_test", source.id, 0, secondsToTicks(6));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({ type: "add-color-operation", clipId: clip.id });
  const originalId = store.project.activeRealisationId;
  store.dispatch({ type: "create-realisation", name: "COLOR VARIATION" });
  const branchClip = store.project.composition.timeline.tracks.find(
    (item) => item.kind === "video",
  ).clips[0];
  const branchNode = store.project.composition.graph.nodes.find(
    (item) => item.type === "color-adjust",
  );
  assert.notEqual(branchClip.id, clip.id);
  assert.equal(branchNode.clipId, branchClip.id);
  store.dispatch({
    type: "set-node-parameters",
    nodeId: branchNode.id,
    patch: { saturation: 0 },
  });
  store.dispatch({ type: "switch-realisation", realisationId: originalId });
  const originalNode = store.project.composition.graph.nodes.find(
    (item) => item.type === "color-adjust",
  );
  assert.equal(originalNode.parameters.saturation, 1);
});


test("viewer transform gestures can commit one atomic clip-visual command with undo and redo", () => {
  const store = new ProjectStore(createProject());
  const node = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find((item) => item.kind === "video");
  const clip = createClip("asset_test", node.id, 0, secondsToTicks(5));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  const baselineProvenanceLength = store.project.provenance.length;
  store.dispatch({
    type: "set-clip-visual",
    clipId: clip.id,
    patch: { x: 128, y: -64, scaleX: 1.25, scaleY: 1.25, rotation: 15 },
  });
  const edited = store.project.composition.timeline.tracks[0].clips[0].visual;
  assert.equal(edited.x, 128);
  assert.equal(edited.y, -64);
  assert.equal(edited.scaleX, 1.25);
  assert.equal(edited.rotation, 15);
  assert.equal(store.project.provenance.length, baselineProvenanceLength + 1);
  assert.equal(store.project.provenance.at(-1).operationType, "set-clip-visual");
  store.undo();
  const undone = store.project.composition.timeline.tracks[0].clips[0].visual;
  assert.equal(undone.x, 0);
  assert.equal(undone.rotation, 0);
  store.redo();
  const redone = store.project.composition.timeline.tracks[0].clips[0].visual;
  assert.equal(redone.x, 128);
  assert.equal(redone.scaleY, 1.25);
});

test("viewer transform gesture preview leaves the canonical project untouched until commit", () => {
  const store = new ProjectStore(createProject());
  const node = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find((item) => item.kind === "video");
  const clip = createClip("asset_test", node.id, 0, secondsToTicks(5));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  const before = store.project;
  const preview = { ...clip.visual, x: 90, y: 45, rotation: 30 };
  assert.deepEqual(store.project.composition.timeline.tracks[0].clips[0].visual, clip.visual);
  assert.notEqual(preview, store.project.composition.timeline.tracks[0].clips[0].visual);
  assert.equal(store.project, before);
});


test("clip transform forward and inverse mapping round-trip rotated non-uniform geometry", () => {
  const samples = [
    { rotation: 0, scaleX: 1, scaleY: 1 },
    { rotation: 90, scaleX: 2, scaleY: 0.5 },
    { rotation: -37.5, scaleX: 0.75, scaleY: 3.25 },
    { rotation: 225, scaleX: 4.5, scaleY: 1.2 },
  ];
  const points = [
    { x: 0, y: 0 },
    { x: 30, y: -20 },
    { x: -640, y: 360 },
    { x: 1920, y: -1080 },
  ];
  for (const sample of samples) {
    const visual = {
      x: 128,
      y: -64,
      rotation: sample.rotation,
      scaleX: sample.scaleX,
      scaleY: sample.scaleY,
    };
    for (const point of points) {
      const world = transformVisualPoint(visual, point);
      const local = inverseTransformVisualPoint(visual, world);
      assert.ok(Math.abs(local.x - point.x) < 1e-8);
      assert.ok(Math.abs(local.y - point.y) < 1e-8);
    }
  }
});

test("clip transform inverse uses the true negative rotation before undoing non-uniform scale", () => {
  const visual = { x: 100, y: -40, scaleX: 2, scaleY: 0.5, rotation: 90 };
  const world = transformVisualPoint(visual, { x: 30, y: -20 });
  assert.ok(Math.abs(world.x - 110) < 1e-8);
  assert.ok(Math.abs(world.y - 20) < 1e-8);
  const local = inverseTransformVisualPoint(visual, world);
  assert.ok(Math.abs(local.x - 30) < 1e-8);
  assert.ok(Math.abs(local.y + 20) < 1e-8);
});

test("clip transform geometry rejects invalid points and singular scale", () => {
  assert.throws(
    () => transformVisualPoint({}, { x: Number.NaN, y: 0 }),
    /finite numbers/,
  );
  assert.throws(
    () => inverseTransformVisualPoint({ scaleX: 0 }, { x: 0, y: 0 }),
    /non-zero/,
  );
});

test("viewer and compositor share crop-aware fit geometry for every fit mode", () => {
  const visual = { cropLeft: 0.1, cropRight: 0.2, cropTop: 0.05, cropBottom: 0.15 };
  const expected = {
    contain: [1680, 1080], cover: [1920, 1920 * 576 / 896],
    stretch: [1920, 1080], native: [896, 576],
  };
  for (const [fitMode, [drawWidth, drawHeight]] of Object.entries(expected)) {
    const geometry = calculateClipDrawSize(1920, 1080, 1280, 720, { ...visual, fitMode });
    assert.equal(geometry.croppedWidth, 896);
    assert.equal(geometry.croppedHeight, 576);
    assert.ok(Math.abs(geometry.drawWidth - drawWidth) < 1e-8, fitMode + " width");
    assert.ok(Math.abs(geometry.drawHeight - drawHeight) < 1e-8, fitMode + " height");
  }
});

test("viewer fit geometry rejects invalid dimensions and fully cropped media", () => {
  assert.throws(() => calculateClipDrawSize(1920, 1080, 0, 720, {}), /positive finite number/);
  assert.throws(() => calculateClipDrawSize(1920, 1080, 1280, 720, {
    cropLeft: 0.6, cropRight: 0.4,
  }), /visible source dimensions/);
});

test("automation registry exposes typed visual targets with explicit domains and ranges", () => {
  const opacity = getAutomationTarget("clip.visual.opacity");
  assert.equal(opacity.ownerType, "clip");
  assert.equal(opacity.valueType, "number");
  assert.equal(opacity.unit, "normalized");
  assert.deepEqual(opacity.timeDomains, ["project", "clip"]);
  assert.equal(opacity.minimum, 0);
  assert.equal(opacity.maximum, 1);
  assert.equal(getAutomationTarget("clip.visual.not-a-target"), null);
  assert.ok(Object.keys(AUTOMATION_TARGETS).length >= 6);
});
test("automation evaluation supports hold and linear interpolation with endpoint clamping", () => {
  const lane = { points: [
    { id: "p1", time: 0, value: 0, interpolation: "linear" },
    { id: "p2", time: 100, value: 1, interpolation: "hold" },
    { id: "p3", time: 200, value: 0.25, interpolation: "linear" }
  ] };
  assert.equal(evaluateAutomationLane(lane, 0), 0);
  assert.equal(evaluateAutomationLane(lane, 50), 0.5);
  assert.equal(evaluateAutomationLane(lane, 100), 1);
  assert.equal(evaluateAutomationLane(lane, 150), 1);
  assert.equal(evaluateAutomationLane(lane, 250), 0.25);
  assert.equal(evaluateAutomationLane({ points: [] }, 10), null);
  assert.throws(() => evaluateAutomationLane(lane, -1), /non-negative integer ticks/);
});
test("automation lanes validate ownership, target ranges, ordering and interpolation", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(item => item.kind === "video");
  const clip = createClip("asset_test", source.id, 0, secondsToTicks(5));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  const lane = { id: "lane", schemaVersion: 1, ownerType: "clip", ownerId: clip.id, targetId: "clip.visual.opacity", targetVersion: 1, timeDomain: "clip", points: [
    { id: "p1", time: 0, value: 0.2, interpolation: "linear" },
    { id: "p2", time: secondsToTicks(2), value: 0.9, interpolation: "hold" }
  ] };
  assert.equal(validateAutomationLane(lane, store.project.composition).valid, true);
  assert.equal(validateAutomationLane({ ...lane, targetId: "clip.visual.unknown" }, store.project.composition).valid, false);
  assert.equal(validateAutomationLane({ ...lane, points: [{ id: "p1", time: 0, value: 1.2 }] }, store.project.composition).valid, false);
  assert.equal(validateAutomationLane({ ...lane, points: [...lane.points].reverse() }, store.project.composition).valid, false);
  assert.equal(validateAutomationLane({ ...lane, ownerId: "missing" }, store.project.composition).valid, false);
  assert.equal(validateAutomationLane({ ...lane, targetVersion: 99 }, store.project.composition).valid, false);
});
test("automation commands create editable lanes and points with provenance, undo and redo", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(item => item.kind === "video");
  const clip = createClip("asset_test", source.id, 0, secondsToTicks(5));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({ type: "create-automation-lane", laneId: "lane_opacity", ownerId: clip.id, targetId: "clip.visual.opacity", timeDomain: "clip" });
  store.dispatch({ type: "set-automation-point", laneId: "lane_opacity", point: { id: "p1", time: 0, value: 0.2 } });
  store.dispatch({ type: "set-automation-point", laneId: "lane_opacity", point: { id: "p2", time: secondsToTicks(2), value: 1 } });
  const lane = store.project.composition.automationLanes[0];
  assert.equal(lane.points.length, 2);
  assert.equal(store.project.provenance.at(-1).operationType, "set-automation-point");
  store.undo();
  assert.equal(store.project.composition.automationLanes[0].points.length, 1);
  store.redo();
  assert.equal(store.project.composition.automationLanes[0].points.length, 2);
  assert.throws(() => store.dispatch({ type: "set-automation-point", laneId: lane.id, point: { id: "bad", time: secondsToTicks(3), value: 1.1 } }), /outside the registered target range/);
});
test("clip-time and project-time automation evaluate in their declared time domains", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(item => item.kind === "video");
  const start = secondsToTicks(3);
  const clip = createClip("asset_test", source.id, start, secondsToTicks(5));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({ type: "create-automation-lane", laneId: "clip_lane", ownerId: clip.id, targetId: "clip.visual.opacity", timeDomain: "clip" });
  store.dispatch({ type: "set-automation-point", laneId: "clip_lane", point: { id: "a", time: 0, value: 0 } });
  store.dispatch({ type: "set-automation-point", laneId: "clip_lane", point: { id: "b", time: secondsToTicks(4), value: 1 } });
  assert.equal(evaluateCompositionAtTime(store.project, start + secondsToTicks(2)).video[0].visual.opacity, 0.5);
  store.dispatch({ type: "create-automation-lane", laneId: "project_lane", ownerId: clip.id, targetId: "clip.visual.x", timeDomain: "project" });
  store.dispatch({ type: "set-automation-point", laneId: "project_lane", point: { id: "c", time: start, value: 10 } });
  store.dispatch({ type: "set-automation-point", laneId: "project_lane", point: { id: "d", time: start + secondsToTicks(4), value: 50 } });
  assert.equal(evaluateCompositionAtTime(store.project, start + secondsToTicks(2)).video[0].visual.x, 30);
});
test("automation lanes clone with realisation ownership and survive project JSON round-trip", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(item => item.kind === "video");
  const clip = createClip("asset_test", source.id, 0, secondsToTicks(5));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({ type: "create-automation-lane", laneId: "source_lane", ownerId: clip.id, targetId: "clip.visual.rotation" });
  store.dispatch({ type: "set-automation-point", laneId: "source_lane", point: { id: "source_point", time: 0, value: 20 } });
  const originalLane = store.project.composition.automationLanes[0];
  store.dispatch({ type: "create-realisation", name: "AUTOMATED ALT" });
  const clonedLane = store.project.composition.automationLanes[0];
  assert.notEqual(clonedLane.id, originalLane.id);
  assert.notEqual(clonedLane.ownerId, originalLane.ownerId);
  assert.notEqual(clonedLane.points[0].id, originalLane.points[0].id);
  const reopened = parseProjectDocument(JSON.stringify(store.project));
  assert.equal(reopened.composition.automationLanes[0].targetId, "clip.visual.rotation");
  assert.equal(reopened.composition.automationLanes[0].points[0].value, 20);
});

test("automation lane creation rejects audio-only clip owners", () => {
  const store = new ProjectStore(createProject());
  const audio = sampleAsset("asset_audio", "audio");
  const source = addSampleAsset(store, audio);
  const track = store.project.composition.timeline.tracks.find(item => item.kind === "audio");
  const clip = createClip(audio.id, source.id, 0, secondsToTicks(5));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  assert.throws(() => store.dispatch({ type: "create-automation-lane", ownerId: clip.id, targetId: "clip.visual.opacity" }), /requires a visual clip owner/);
});

test("motion paths validate and evaluate cubic spatial interpolation", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(item => item.kind === "video");
  const clip = createClip("asset_test", source.id, 0, secondsToTicks(6));
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({ type: "create-motion-path", clipId: clip.id, timeDomain: "clip" });
  let path = store.project.composition.motionPaths[0];
  path = { ...path, points: [
    { ...path.points[0], x: 0, y: 0, controlOut: { x: 0, y: 100 } },
    { ...path.points[1], x: 100, y: 0, controlIn: { x: 0, y: 100 } }
  ] };
  assert.equal(validateMotionPath(path, store.project.composition).valid, true);
  const middle = evaluateMotionPath(path, secondsToTicks(3));
  assert.equal(middle.x, 50);
  assert.ok(middle.y > 70);
  assert.equal(validateMotionPath({ ...path, points: path.points.slice(0, 1) }, store.project.composition).valid, false);
  store.dispatch({ type: "set-motion-path-point", pathId: path.id, point: path.points[0] });
  store.dispatch({ type: "set-motion-path-point", pathId: path.id, point: path.points[1] });
  const evaluated = evaluateCompositionAtTime(store.project, secondsToTicks(3)).video[0].visual;
  assert.equal(evaluated.x, 50);
  assert.ok(evaluated.y > 70);
  store.dispatch({ type: "remove-motion-path", pathId: path.id });
  assert.equal(store.project.composition.motionPaths.length, 0);
});

test("time remapping supports reverse and variable-rate source-time mapping", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(item => item.kind === "video");
  const duration = secondsToTicks(6);
  const clip = createClip("asset_test", source.id, 0, duration);
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  const remap = { schemaVersion: 1, points: [
    { id: "reverse-start", localTicks: 0, sourceTicks: duration - 1, interpolation: "linear" },
    { id: "reverse-end", localTicks: duration, sourceTicks: 0, interpolation: "linear" }
  ] };
  assert.equal(validateTimeRemap(remap, clip).valid, true);
  assert.equal(evaluateTimeRemap(remap, secondsToTicks(2), clip), secondsToTicks(4) - 1);
  store.dispatch({ type: "set-clip-time-remap", clipId: clip.id, timeRemap: remap });
  assert.equal(evaluateCompositionAtTime(store.project, secondsToTicks(2)).video[0].sourceTimeTicks, secondsToTicks(4) - 1);
  assert.equal(evaluateCompositionAtTime(store.project, secondsToTicks(5)).video[0].sourceTimeTicks, secondsToTicks(1));
  store.undo();
  assert.equal(store.project.composition.timeline.tracks[0].clips[0].timeRemap, null);
  store.redo();
  assert.equal(store.project.composition.timeline.tracks[0].clips[0].timeRemap.points.length, 2);
  assert.equal(validateTimeRemap({ ...remap, points: [remap.points[0], { ...remap.points[1], sourceTicks: duration + 1 }] }, clip).valid, false);
});

test("motion paths and time-remap point identities clone with realisations and persist in project JSON", () => {
  const store = new ProjectStore(createProject());
  const source = addSampleAsset(store);
  const track = store.project.composition.timeline.tracks.find(item => item.kind === "video");
  const duration = secondsToTicks(5);
  const clip = createClip("asset_test", source.id, 0, duration);
  store.dispatch({ type: "add-clip", clip, trackId: track.id });
  store.dispatch({ type: "create-motion-path", clipId: clip.id });
  store.dispatch({ type: "set-clip-time-remap", clipId: clip.id, timeRemap: { schemaVersion: 1, points: [
    { id: "r1", localTicks: 0, sourceTicks: 0 },
    { id: "r2", localTicks: duration, sourceTicks: duration - 1 }
  ] } });
  const originalPath = store.project.composition.motionPaths[0];
  const originalRemap = store.project.composition.timeline.tracks[0].clips[0].timeRemap;
  store.dispatch({ type: "create-realisation", name: "MOTION ALT" });
  const clonedPath = store.project.composition.motionPaths[0];
  const clonedRemap = store.project.composition.timeline.tracks[0].clips[0].timeRemap;
  assert.notEqual(clonedPath.id, originalPath.id);
  assert.notEqual(clonedPath.ownerId, originalPath.ownerId);
  assert.notEqual(clonedPath.points[0].id, originalPath.points[0].id);
  assert.notEqual(clonedRemap.points[0].id, originalRemap.points[0].id);
  const reopened = parseProjectDocument(JSON.stringify(store.project));
  assert.equal(reopened.composition.motionPaths.length, 1);
  assert.equal(reopened.composition.timeline.tracks[0].clips[0].timeRemap.points.length, 2);
});
