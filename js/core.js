(function (root) {
  "use strict";

  const PROJECT_SCHEMA_VERSION = 2;
  const TICKS_PER_SECOND = 141120000;

  function createId(prefix) {
    const uuid =
      root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : null;
    return uuid
      ? prefix + "_" + uuid
      : prefix +
          "_" +
          Date.now().toString(36) +
          "_" +
          Math.random().toString(36).slice(2, 10);
  }

  function secondsToTicks(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0)
      throw new RangeError(
        "Time must be a finite, non-negative number of seconds.",
      );
    return Math.round(seconds * TICKS_PER_SECOND);
  }

  function ticksToSeconds(ticks) {
    if (!Number.isSafeInteger(ticks) || ticks < 0)
      throw new RangeError("Ticks must be a non-negative safe integer.");
    return ticks / TICKS_PER_SECOND;
  }

  function frameDurationTicks(frameRate) {
    const numerator = frameRate.numerator;
    const denominator = frameRate.denominator;
    if (
      !Number.isInteger(numerator) ||
      numerator <= 0 ||
      !Number.isInteger(denominator) ||
      denominator <= 0
    ) {
      throw new RangeError("Frame rate must be a positive rational number.");
    }
    const duration = (TICKS_PER_SECOND * denominator) / numerator;
    if (!Number.isSafeInteger(duration))
      throw new RangeError(
        "The selected frame rate cannot be represented exactly in the project timebase.",
      );
    return duration;
  }

  function formatTimecode(ticks, frameRate) {
    const frameTicks = frameDurationTicks(frameRate);
    const totalFrames = Math.floor(ticks / frameTicks);
    const fps = Math.round(frameRate.numerator / frameRate.denominator);
    const frames = totalFrames % fps;
    const totalSeconds = Math.floor(totalFrames / fps);
    const seconds = totalSeconds % 60;
    const minutes = Math.floor(totalSeconds / 60) % 60;
    const hours = Math.floor(totalSeconds / 3600);
    return [hours, minutes, seconds, frames]
      .map((part) => String(part).padStart(2, "0"))
      .join(":");
  }

  function createProject(name) {
    const now = new Date().toISOString();
    const outputNodeId = createId("node");
    const composition = {
      id: createId("composition"),
      name: "Composition 01",
      automationLanes: [],
      motionPaths: [],
      graph: {
        nodes: [
          {
            id: outputNodeId,
            type: "output",
            version: 1,
            position: { x: 590, y: 180 },
          },
        ],
        connections: [],
        outputNodeId,
      },
      timeline: {
        tracks: [
          { id: createId("track"), name: "Video 01", kind: "video", clips: [] },
          { id: createId("track"), name: "Audio 01", kind: "audio", clips: [] },
        ],
      },
    };
    const realisationId = createId("realisation");
    return {
      id: createId("project"),
      schemaVersion: PROJECT_SCHEMA_VERSION,
      name: name || "Untitled composition",
      createdAt: now,
      updatedAt: now,
      settings: {
        canvas: { width: 1920, height: 1080 },
        frameRate: { numerator: 30, denominator: 1 },
        timebase: TICKS_PER_SECOND,
      },
      assets: [],
      composition,
      realisations: [
        {
          id: realisationId,
          name: "REALISATION 01",
          composition,
          createdAt: now,
        },
      ],
      activeRealisationId: realisationId,
      provenance: [],
      editorState: { playheadTicks: 0 },
    };
  }

  function migrateProjectDocument(project) {
    if (!project || typeof project !== "object")
      throw new Error("Project file is not a JSON object.");
    if (project.schemaVersion === 1) {
      const realisationId = createId("realisation");
      const migrated = {
        ...project,
        schemaVersion: PROJECT_SCHEMA_VERSION,
        realisations: [
          {
            id: realisationId,
            name: "REALISATION 01",
            composition: project.composition,
            createdAt: project.createdAt || new Date().toISOString(),
          },
        ],
        activeRealisationId: realisationId,
      };
      return migrated;
    }
    if (project.schemaVersion !== PROJECT_SCHEMA_VERSION) {
      throw new Error(
        "Unsupported project schema version: " +
          String(project.schemaVersion) +
          ".",
      );
    }
    if (
      !Array.isArray(project.realisations) ||
      !project.activeRealisationId ||
      !project.realisations.some(
        (item) => item.id === project.activeRealisationId,
      )
    ) {
      throw new Error("Project file has an invalid realisation registry.");
    }
    return project;
  }

  function normalizeProjectForReopen(input) {
    const project = migrateProjectDocument(input);
    return {
      ...project,
      assets: project.assets.map((asset) => ({
        ...asset,
        availability: "missing",
      })),
      editorState: { ...project.editorState, selectedAssetId: undefined },
    };
  }

  function parseProjectDocument(raw) {
    const parsed = JSON.parse(raw);
    const project = migrateProjectDocument(parsed);
    if (
      !project.id ||
      !project.name ||
      !project.composition ||
      !Array.isArray(project.assets) ||
      !Array.isArray(project.provenance)
    ) {
      throw new Error("Project file is missing required project data.");
    }
    return normalizeProjectForReopen(project);
  }

  function validateGraph(graph, timeline) {
    const errors = [];
    const nodeById = new Map();
    const portTypes = (node, direction) => {
      if (node.type === "source")
        return direction === "output"
          ? { media: node.mediaType === "audio" ? "audio" : "video" }
          : {};
      if (node.type === "color-adjust")
        return direction === "input" ? { video: "video" } : { video: "video" };
      if (node.type === "output")
        return direction === "input" ? { video: "video", audio: "audio" } : {};
      return {};
    };
    for (const node of graph.nodes) {
      if (nodeById.has(node.id)) errors.push("Duplicate node id: " + node.id);
      nodeById.set(node.id, node);
      if (node.type === "color-adjust") {
        const p = node.parameters || {};
        for (const key of ["brightness", "contrast", "saturation", "hue"]) {
          if (!Number.isFinite(p[key]))
            errors.push(
              "Color node has an invalid " + key + " parameter: " + node.id,
            );
        }
      }
    }
    const output = nodeById.get(graph.outputNodeId);
    if (!output || output.type !== "output")
      errors.push("Graph output node is missing or invalid.");
    const seenEdges = new Set();
    const seenEdgeIds = new Set();
    const incomingCounts = new Map();
    const outgoingCounts = new Map();
    const sourceClipBranches = new Map();
    const adjacency = new Map();
    const clips =
      timeline && Array.isArray(timeline.tracks)
        ? timeline.tracks.flatMap((track) => track.clips || [])
        : null;
    for (const edge of graph.connections) {
      if (!edge.id || seenEdgeIds.has(edge.id))
        errors.push("Duplicate or missing connection id: " + String(edge.id));
      seenEdgeIds.add(edge.id);
      const source = nodeById.get(edge.from.nodeId);
      const target = nodeById.get(edge.to.nodeId);
      const edgeKey =
        edge.from.nodeId +
        ":" +
        edge.from.portId +
        "->" +
        edge.to.nodeId +
        ":" +
        edge.to.portId;
      if (seenEdges.has(edgeKey))
        errors.push("Duplicate connection: " + edgeKey);
      seenEdges.add(edgeKey);
      if (!source || !target) {
        errors.push("Connection references a missing node: " + edge.id);
        continue;
      }
      const sourceType = portTypes(source, "output")[edge.from.portId];
      const targetType = portTypes(target, "input")[edge.to.portId];
      if (!sourceType || !targetType || sourceType !== targetType) {
        errors.push("Connection port type mismatch: " + edge.id);
        continue;
      }
      if (
        target.type === "output" &&
        source.type !== "source" &&
        source.type !== "color-adjust"
      ) {
        errors.push("Unsupported output connection: " + edge.id);
        continue;
      }
      if (
        source.type === "color-adjust" &&
        target.type !== "color-adjust" &&
        target.type !== "output"
      ) {
        errors.push("Unsupported processing connection: " + edge.id);
        continue;
      }
      if (
        source.type === "source" &&
        target.type !== "color-adjust" &&
        target.type !== "output"
      ) {
        errors.push("Unsupported source connection: " + edge.id);
        continue;
      }
      if (
        source.type === "color-adjust" &&
        target.type === "color-adjust" &&
        source.clipId !== target.clipId
      ) {
        errors.push(
          "Clip-local processing nodes cannot connect across clips: " + edge.id,
        );
      }
      if (
        clips &&
        target.type === "color-adjust" &&
        !clips.some(
          (clip) =>
            clip.id === target.clipId && clip.sourceNodeId === source.id,
        ) &&
        source.type === "source"
      ) {
        errors.push(
          "Source connection does not belong to the processing node's clip: " +
            edge.id,
        );
      }
      const inputKey = target.id + ":" + edge.to.portId;
      incomingCounts.set(inputKey, (incomingCounts.get(inputKey) || 0) + 1);
      if (target.type === "color-adjust" && incomingCounts.get(inputKey) > 1) {
        errors.push("Processing node input is already occupied: " + inputKey);
      }
      const outputKey = source.id + ":" + edge.from.portId;
      outgoingCounts.set(outputKey, (outgoingCounts.get(outputKey) || 0) + 1);
      if (source.type === "color-adjust" && outgoingCounts.get(outputKey) > 1) {
        errors.push(
          "Processing node output can feed only one downstream node: " +
            outputKey,
        );
      }
      if (source.type === "source" && target.type === "color-adjust") {
        const branchKey = source.id + ":" + target.clipId;
        sourceClipBranches.set(
          branchKey,
          (sourceClipBranches.get(branchKey) || 0) + 1,
        );
        if (sourceClipBranches.get(branchKey) > 1) {
          errors.push(
            "A source can feed only one first processing node per clip: " +
              branchKey,
          );
        }
      }
      const outgoing = adjacency.get(source.id) || [];
      outgoing.push(target.id);
      adjacency.set(source.id, outgoing);
    }
    const visiting = new Set();
    const visited = new Set();
    function walk(nodeId) {
      if (visiting.has(nodeId)) {
        errors.push("Graph contains a cycle at node: " + nodeId);
        return;
      }
      if (visited.has(nodeId)) return;
      visiting.add(nodeId);
      for (const next of adjacency.get(nodeId) || []) walk(next);
      visiting.delete(nodeId);
      visited.add(nodeId);
    }
    for (const node of graph.nodes) walk(node.id);
    return { valid: errors.length === 0, errors };
  }

  function createSourceConnection(source, outputNodeId) {
    return {
      id: "edge_" + source.id,
      from: { nodeId: source.id, portId: "media" },
      to: {
        nodeId: outputNodeId,
        portId: source.mediaType === "audio" ? "audio" : "video",
      },
    };
  }

  function makeProvenanceRecord(
    project,
    operationType,
    inputEntityIds,
    outputEntityIds,
    parametersSnapshot,
  ) {
    const parentRecordIds = project.provenance
      .filter((record) =>
        record.outputEntityIds.some((id) => inputEntityIds.includes(id)),
      )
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

  function touch(project, patch) {
    const next = { ...project, ...patch, updatedAt: new Date().toISOString() };
    if (
      Array.isArray(next.realisations) &&
      next.activeRealisationId &&
      next.composition
    ) {
      next.realisations = next.realisations.map((item) =>
        item.id === next.activeRealisationId
          ? { ...item, composition: next.composition }
          : item,
      );
    }
    return next;
  }

  function cloneCompositionForRealisation(composition) {
    const nodeIds = new Map(
      composition.graph.nodes.map((node) => [node.id, createId("node")]),
    );
    const trackIds = new Map(
      composition.timeline.tracks.map((track) => [track.id, createId("track")]),
    );
    const clipIds = new Map(
      composition.timeline.tracks.flatMap((track) =>
        track.clips.map((clip) => [clip.id, createId("clip")]),
      ),
    );
    return {
      ...composition,
      id: createId("composition"),
      motionPaths: (composition.motionPaths || []).map(path => ({ ...path, id: createId("motion"), ownerId: clipIds.get(path.ownerId) || path.ownerId, points: path.points.map(point => ({ ...point, id: createId("motion-point") })) })),
      automationLanes: (composition.automationLanes || []).map(lane => ({
        ...lane, id: createId("automation"),
        ownerId: clipIds.get(lane.ownerId) || lane.ownerId,
        points: lane.points.map(point => ({ ...point, id: createId("point") }))
      })),
      name: composition.name + " / variation",
      graph: {
        ...composition.graph,
        outputNodeId: nodeIds.get(composition.graph.outputNodeId),
        nodes: composition.graph.nodes.map((node) => ({
          ...node,
          id: nodeIds.get(node.id),
          clipId: node.clipId
            ? clipIds.get(node.clipId) || node.clipId
            : undefined,
          position: { ...node.position },
        })),
        connections: composition.graph.connections.map((edge) => ({
          ...edge,
          id: createId("edge"),
          from: { ...edge.from, nodeId: nodeIds.get(edge.from.nodeId) },
          to: { ...edge.to, nodeId: nodeIds.get(edge.to.nodeId) },
        })),
      },
      timeline: {
        tracks: composition.timeline.tracks.map((track) => ({
          ...track,
          id: trackIds.get(track.id),
          clips: track.clips.map((clip) => ({
            ...clip,
            id: clipIds.get(clip.id),
            sourceNodeId: nodeIds.get(clip.sourceNodeId),
            playbackRate: { ...clip.playbackRate },
            timeRemap: clip.timeRemap ? { ...clip.timeRemap, points: clip.timeRemap.points.map(point => ({ ...point, id: createId("remap-point") })) } : null,
          })),
        })),
      },
    };
  }

  function updateClip(
    project,
    clipId,
    update,
    operationType,
    parametersSnapshot,
  ) {
    let found = false;
    const tracks = project.composition.timeline.tracks.map((track) => ({
      ...track,
      clips: track.clips
        .map((clip) => {
          if (clip.id !== clipId) return clip;
          found = true;
          return update(clip);
        })
        .sort((a, b) => a.startTicks - b.startTicks),
    }));
    if (!found) throw new Error("Timeline clip does not exist.");
    const record = makeProvenanceRecord(
      project,
      operationType,
      [clipId],
      [clipId],
      parametersSnapshot,
    );
    return touch(project, {
      composition: { ...project.composition, timeline: { tracks } },
      provenance: [...project.provenance, record],
    });
  }

  const MONTAGE_STYLES = Object.freeze({
    steady: Object.freeze({ minSeconds: 3, maxSeconds: 6, label: "STEADY" }),
    balanced: Object.freeze({
      minSeconds: 1.5,
      maxSeconds: 4,
      label: "BALANCED",
    }),
    rapid: Object.freeze({ minSeconds: 0.75, maxSeconds: 2, label: "RAPID" }),
    long: Object.freeze({ minSeconds: 6, maxSeconds: 10, label: "LONG" }),
  });

  function seededRandom(seed) {
    let state = seed >>> 0;
    return function nextRandom() {
      state = (state + 0x6d2b79f5) >>> 0;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function deriveMontageCandidateSeed(seed, candidateIndex) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) {
      throw new RangeError("Montage seed must be an unsigned 32-bit integer.");
    }
    if (
      !Number.isInteger(candidateIndex) ||
      candidateIndex < 0 ||
      candidateIndex > 3
    ) {
      throw new RangeError("Montage candidate index must be between 0 and 3.");
    }
    if (candidateIndex === 0) return seed;
    const token = "eli_lab:auto-montage:v1:candidate:" + candidateIndex;
    let hash = (seed ^ 0x811c9dc5) >>> 0;
    for (let index = 0; index < token.length; index += 1) {
      hash ^= token.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  const AUTO_COLOR_STYLES = Object.freeze({
    "warm-memory": Object.freeze({
      brightness: [0.98, 1.05],
      contrast: [1.02, 1.16],
      saturation: [0.88, 1.08],
      hue: [5, 18],
    }),
    "cool-signal": Object.freeze({
      brightness: [0.96, 1.04],
      contrast: [1.06, 1.22],
      saturation: [0.84, 1.06],
      hue: [-22, -6],
    }),
    "mono-study": Object.freeze({
      brightness: [0.94, 1.06],
      contrast: [0.92, 1.24],
      saturation: [0, 0],
      hue: [0, 0],
    }),
    "high-energy": Object.freeze({
      brightness: [0.98, 1.08],
      contrast: [1.12, 1.38],
      saturation: [1.12, 1.55],
      hue: [-12, 12],
    }),
    "soft-document": Object.freeze({
      brightness: [1.01, 1.08],
      contrast: [0.88, 1.02],
      saturation: [0.78, 0.96],
      hue: [-4, 6],
    }),
  });

  function generateAutoColorParameters(style, seed) {
    const recipe = AUTO_COLOR_STYLES[style];
    if (!recipe) throw new Error("Unsupported auto color recipe: " + style);
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) {
      throw new RangeError(
        "Auto color seed must be an unsigned 32-bit integer.",
      );
    }
    const random = seededRandom(seed);
    const sample = ([min, max]) => min + random() * (max - min);
    const rounded = (value) => Number(value.toFixed(3));
    return {
      brightness: rounded(sample(recipe.brightness)),
      contrast: rounded(sample(recipe.contrast)),
      saturation: rounded(sample(recipe.saturation)),
      hue: rounded(sample(recipe.hue)),
    };
  }

  function generateMontagePlan(assets, options) {
    const settings = options || {};
    const style = settings.style || "balanced";
    const range = MONTAGE_STYLES[style];
    if (!range) throw new Error("Unsupported montage style: " + style);
    const frameTicks = settings.frameTicks;
    const targetDurationTicks = settings.targetDurationTicks;
    const seed = settings.seed;
    if (!Number.isSafeInteger(frameTicks) || frameTicks <= 0)
      throw new RangeError(
        "Montage frame duration must be a positive integer.",
      );
    if (
      !Number.isSafeInteger(targetDurationTicks) ||
      targetDurationTicks < frameTicks ||
      targetDurationTicks > secondsToTicks(600)
    ) {
      throw new RangeError(
        "Montage target duration must be between one frame and 600 seconds.",
      );
    }
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295)
      throw new RangeError("Montage seed must be an unsigned 32-bit integer.");
    const eligible = (assets || []).filter(
      (asset) => asset && (asset.kind === "video" || asset.kind === "image"),
    );
    if (!eligible.length)
      throw new Error(
        "Auto montage requires at least one video or still-image source.",
      );
    const random = seededRandom(seed);
    const targetFrames = Math.floor(targetDurationTicks / frameTicks);
    const minFrames = Math.max(
      1,
      Math.ceil(secondsToTicks(range.minSeconds) / frameTicks),
    );
    const maxFrames = Math.max(
      minFrames,
      Math.floor(secondsToTicks(range.maxSeconds) / frameTicks),
    );
    const placements = [];
    let cursorFrames = 0;
    let previousAssetId = null;
    while (cursorFrames < targetFrames && placements.length < 256) {
      const candidates =
        eligible.length > 1
          ? eligible.filter((asset) => asset.id !== previousAssetId)
          : eligible;
      const asset = candidates[Math.floor(random() * candidates.length)];
      const remainingFrames = targetFrames - cursorFrames;
      const desiredFrames =
        minFrames + Math.floor(random() * (maxFrames - minFrames + 1));
      let availableFrames = Infinity;
      if (asset.kind === "video") {
        const sourceDuration =
          Number.isSafeInteger(
            asset.metadata && asset.metadata.durationTicks,
          ) && asset.metadata.durationTicks > 0
            ? asset.metadata.durationTicks
            : secondsToTicks(5);
        availableFrames = Math.floor(sourceDuration / frameTicks);
      }
      const clipFrames = Math.min(
        remainingFrames,
        desiredFrames,
        availableFrames,
      );
      if (!Number.isFinite(clipFrames) || clipFrames < 1) {
        throw new Error(
          "A selected video source is shorter than one project frame.",
        );
      }
      const durationTicks = clipFrames * frameTicks;
      const sourceInFrames =
        asset.kind === "video" && availableFrames > clipFrames
          ? Math.floor(random() * (availableFrames - clipFrames + 1))
          : 0;
      const sourceInTicks = sourceInFrames * frameTicks;
      placements.push({
        assetId: asset.id,
        startTicks: cursorFrames * frameTicks,
        durationTicks,
        sourceInTicks,
        sourceOutTicks: sourceInTicks + durationTicks,
      });
      cursorFrames += clipFrames;
      previousAssetId = asset.id;
    }
    if (cursorFrames < targetFrames)
      throw new Error(
        "Auto montage exceeded the safe 256-clip generation limit.",
      );
    return placements;
  }

  function reduceProject(project, command) {
    switch (command.type) {
      case "add-asset": {
        if (project.assets.some((asset) => asset.id === command.asset.id))
          throw new Error("Asset already exists.");
        if (command.sourceNode.assetId !== command.asset.id)
          throw new Error("Source node does not reference the imported asset.");
        const graph = {
          ...project.composition.graph,
          nodes: [...project.composition.graph.nodes, command.sourceNode],
          connections: [
            ...project.composition.graph.connections,
            createSourceConnection(
              command.sourceNode,
              project.composition.graph.outputNodeId,
            ),
          ],
        };
        const validation = validateGraph(graph, project.composition.timeline);
        if (!validation.valid) throw new Error(validation.errors.join(" "));
        const record = makeProvenanceRecord(
          project,
          "import-source",
          [],
          [command.asset.id],
          { kind: command.asset.kind, fileName: command.asset.displayName },
        );
        return touch(project, {
          assets: [...project.assets, command.asset],
          composition: { ...project.composition, graph },
          provenance: [...project.provenance, record],
          editorState: {
            ...project.editorState,
            selectedAssetId: command.asset.id,
            selectedClipId: undefined,
          },
        });
      }
      case "relink-asset": {
        let found = false;
        const assets = project.assets.map((asset) => {
          if (asset.id !== command.assetId) return asset;
          found = true;
          return {
            ...asset,
            sourceReference: command.sourceReference,
            metadata: command.metadata,
            availability: "available",
          };
        });
        if (!found) throw new Error("Asset to relink does not exist.");
        const record = makeProvenanceRecord(
          project,
          "relink-source",
          [command.assetId],
          [command.assetId],
          { fileName: command.sourceReference.fileName },
        );
        return touch(project, {
          assets,
          provenance: [...project.provenance, record],
        });
      }
      case "add-clip": {
        const track = project.composition.timeline.tracks.find(
          (item) => item.id === command.trackId,
        );
        if (!track) throw new Error("Timeline track does not exist.");
        const asset = project.assets.find(
          (item) => item.id === command.clip.assetId,
        );
        if (!asset) throw new Error("Clip asset does not exist.");
        const node = project.composition.graph.nodes.find(
          (item) => item.id === command.clip.sourceNodeId,
        );
        if (!node || node.type !== "source" || node.assetId !== asset.id)
          throw new Error("Clip source node is invalid.");
        if ((asset.kind === "audio") !== (track.kind === "audio"))
          throw new Error("Asset kind does not match the selected track.");
        if (command.clip.durationTicks <= 0 || command.clip.startTicks < 0)
          throw new Error("Clip timing must be positive.");
        const tracks = project.composition.timeline.tracks.map((item) =>
          item.id === track.id
            ? {
                ...item,
                clips: [...item.clips, command.clip].sort(
                  (a, b) => a.startTicks - b.startTicks,
                ),
              }
            : item,
        );
        const record = makeProvenanceRecord(
          project,
          "place-clip",
          [asset.id, node.id],
          [command.clip.id],
          {
            trackId: track.id,
            startTicks: command.clip.startTicks,
            durationTicks: command.clip.durationTicks,
          },
        );
        return touch(project, {
          composition: { ...project.composition, timeline: { tracks } },
          provenance: [...project.provenance, record],
          editorState: {
            ...project.editorState,
            selectedAssetId: asset.id,
            selectedClipId: command.clip.id,
          },
        });
      }
      case "generate-auto-montage": {
        const createRealisation = command.createRealisation !== false;
        const candidateCount =
          command.candidateCount === undefined ? 1 : command.candidateCount;
        if (
          !Number.isInteger(candidateCount) ||
          candidateCount < 1 ||
          candidateCount > 4
        ) {
          throw new Error(
            "Auto montage candidate count must be between 1 and 4.",
          );
        }
        if (candidateCount > 1 && !createRealisation) {
          throw new Error(
            "Multiple montage candidates require separate realisations so each cut remains independently editable.",
          );
        }

        const ids = Array.isArray(command.assetIds)
          ? [...new Set(command.assetIds)]
          : [];
        if (!ids.length || ids.length > 128)
          throw new Error(
            "Choose between 1 and 128 visual source assets for auto montage.",
          );
        const selectedAssets = ids.map((id) =>
          project.assets.find((asset) => asset.id === id),
        );
        if (selectedAssets.some((asset) => !asset))
          throw new Error("An auto montage source asset no longer exists.");
        if (
          selectedAssets.some(
            (asset) => asset.kind !== "video" && asset.kind !== "image",
          )
        ) {
          throw new Error(
            "Auto montage currently accepts video and still-image sources only.",
          );
        }
        if (
          selectedAssets.some((asset) => asset.availability !== "available")
        ) {
          throw new Error(
            "Auto montage cannot use missing or offline source assets. Relink them first.",
          );
        }
        const frameTicks = frameDurationTicks(project.settings.frameRate);
        const runId = command.runId || createId("generation");
        const batchSeed = command.seed;
        const provenance = [...project.provenance];
        let realisations = [...project.realisations];
        let activeRealisationId = project.activeRealisationId;
        let activeComposition = project.composition;
        let firstGeneratedClip = null;
        let totalGeneratedClipCount = 0;

        for (
          let candidateIndex = 0;
          candidateIndex < candidateCount;
          candidateIndex += 1
        ) {
          const candidateSeed = deriveMontageCandidateSeed(
            batchSeed,
            candidateIndex,
          );
          const plan = generateMontagePlan(selectedAssets, {
            frameTicks,
            targetDurationTicks: command.targetDurationTicks,
            seed: candidateSeed,
            style: command.style,
          });

          let composition = project.composition;
          let track;
          let realisationId = project.activeRealisationId;
          let name;

          if (createRealisation) {
            const cloned = cloneCompositionForRealisation(project.composition);
            const sourceAndOutputNodes = cloned.graph.nodes.filter(
              (node) => node.type === "source" || node.type === "output",
            );
            composition = {
              ...cloned,
              graph: {
                ...cloned.graph,
                nodes: sourceAndOutputNodes,
                connections: sourceAndOutputNodes
                  .filter((node) => node.type === "source")
                  .map((node) =>
                    createSourceConnection(node, cloned.graph.outputNodeId),
                  ),
              },
              timeline: {
                tracks: cloned.timeline.tracks.map((item) => ({
                  ...item,
                  clips: [],
                })),
              },
            };

            let sequence = project.realisations.length + candidateIndex + 1;
            const candidateLabel =
              candidateCount > 1
                ? " · CANDIDATE " + String(candidateIndex + 1).padStart(2, "0")
                : "";
            name =
              "AUTO MONTAGE " +
              String(sequence).padStart(2, "0") +
              candidateLabel;
            while (
              realisations.some(
                (item) => item.name.toLowerCase() === name.toLowerCase(),
              )
            ) {
              sequence += 1;
              name =
                "AUTO MONTAGE " +
                String(sequence).padStart(2, "0") +
                candidateLabel;
            }
            composition = { ...composition, name };
            realisationId = createId("realisation");
            provenance.push(
              makeProvenanceRecord(
                project,
                "create-realisation",
                [project.composition.id],
                [realisationId],
                {
                  sourceRealisationId: project.activeRealisationId,
                  name,
                  generatorId: "auto-montage",
                  runId,
                  candidateIndex,
                  candidateCount,
                  batchSeed,
                  candidateSeed,
                },
              ),
            );
            const videoTracks = composition.timeline.tracks.filter(
              (item) => item.kind === "video",
            );
            const index = Number.isInteger(command.videoTrackIndex)
              ? command.videoTrackIndex
              : 0;
            track = videoTracks[index];
          } else {
            track = composition.timeline.tracks.find(
              (item) => item.id === command.trackId,
            );
          }
          if (!track || track.kind !== "video")
            throw new Error("Auto montage requires a video track.");

          const baseStartTicks = createRealisation
            ? 0
            : appendStartTicks(track);
          const sourceNodes = new Map(
            composition.graph.nodes
              .filter((node) => node.type === "source")
              .map((node) => [node.assetId, node]),
          );
          const clips = plan.map((placement, index) => {
            const asset = selectedAssets.find(
              (item) => item.id === placement.assetId,
            );
            const source = sourceNodes.get(asset.id);
            if (!source)
              throw new Error(
                "Auto montage source node is missing for " +
                  asset.displayName +
                  ".",
              );
            return {
              ...createClip(
                asset.id,
                source.id,
                baseStartTicks + placement.startTicks,
                placement.durationTicks,
              ),
              sourceInTicks: placement.sourceInTicks,
              sourceOutTicks: placement.sourceOutTicks,
              generation: {
                generatorId: "auto-montage",
                generatorVersion: 1,
                runId,
                seed: candidateSeed,
                batchSeed,
                candidateIndex,
                candidateCount,
                style: command.style || "balanced",
                sequenceIndex: index,
                targetDurationTicks: command.targetDurationTicks,
              },
            };
          });
          const tracks = composition.timeline.tracks.map((item) =>
            item.id === track.id
              ? {
                  ...item,
                  clips: [...item.clips, ...clips].sort(
                    (left, right) => left.startTicks - right.startTicks,
                  ),
                }
              : item,
          );
          const nextComposition = { ...composition, timeline: { tracks } };
          const record = makeProvenanceRecord(
            project,
            "generate-auto-montage",
            selectedAssets.map((asset) => asset.id),
            clips.map((clip) => clip.id),
            {
              runId,
              seed: candidateSeed,
              batchSeed,
              candidateSeed,
              candidateIndex,
              candidateCount,
              style: command.style || "balanced",
              targetDurationTicks: command.targetDurationTicks,
              frameTicks,
              generatedClipCount: clips.length,
              trackId: track.id,
              createRealisation,
              realisationId: createRealisation ? realisationId : undefined,
            },
          );
          provenance.push(record);
          totalGeneratedClipCount += clips.length;
          if (!firstGeneratedClip) firstGeneratedClip = clips[0] || null;

          if (createRealisation) {
            realisations.push({
              id: realisationId,
              name,
              composition: nextComposition,
              createdAt: new Date().toISOString(),
            });
            if (candidateIndex === 0) {
              activeRealisationId = realisationId;
              activeComposition = nextComposition;
              firstGeneratedClip = clips[0] || null;
            }
          } else {
            activeComposition = nextComposition;
          }
        }

        return touch(project, {
          composition: activeComposition,
          realisations: createRealisation ? realisations : project.realisations,
          activeRealisationId,
          provenance,
          editorState: {
            ...project.editorState,
            selectedAssetId: firstGeneratedClip
              ? firstGeneratedClip.assetId
              : undefined,
            selectedClipId: firstGeneratedClip
              ? firstGeneratedClip.id
              : undefined,
          },
        });
      }
      case "add-video-track": {
        const videoTracks = project.composition.timeline.tracks.filter(
          (track) => track.kind === "video",
        );
        const track = {
          id: createId("track"),
          name: "Video " + String(videoTracks.length + 1).padStart(2, "0"),
          kind: "video",
          clips: [],
        };
        const tracks = [...project.composition.timeline.tracks];
        const firstAudioIndex = tracks.findIndex(
          (item) => item.kind === "audio",
        );
        if (firstAudioIndex < 0) tracks.push(track);
        else tracks.splice(firstAudioIndex, 0, track);
        const record = makeProvenanceRecord(
          project,
          "add-video-layer",
          [],
          [track.id],
          {
            trackId: track.id,
            name: track.name,
            layerOrder: videoTracks.length,
          },
        );
        return touch(project, {
          composition: {
            ...project.composition,
            timeline: { ...project.composition.timeline, tracks },
          },
          provenance: [...project.provenance, record],
        });
      }
      case "create-automation-lane": {
        const target = getAutomationTarget(command.targetId);
        if (!target) throw new Error("Automation target is not registered: " + String(command.targetId));
        const lane = { id: command.laneId || createId("automation"), schemaVersion: AUTOMATION_LANE_VERSION, ownerType: target.ownerType, ownerId: command.ownerId, targetId: target.targetId, targetVersion: target.version, timeDomain: command.timeDomain || "project", points: [] };
        const ownerClip = project.composition.timeline.tracks.flatMap(track => track.clips || []).find(clip => clip.id === lane.ownerId);
        const ownerAsset = ownerClip && project.assets.find(asset => asset.id === ownerClip.assetId);
        if (!ownerAsset || ownerAsset.kind === "audio") throw new Error("Clip visual automation requires a visual clip owner.");
        const validation = validateAutomationLane(lane, project.composition);
        if (!validation.valid) throw new Error(validation.errors.join(" "));
        if ((project.composition.automationLanes || []).some(item => item.ownerId === lane.ownerId && item.targetId === lane.targetId && item.timeDomain === lane.timeDomain)) throw new Error("An automation lane already exists for this owner, target and time domain.");
        const record = makeProvenanceRecord(project, "create-automation-lane", [lane.ownerId], [lane.id], { targetId: lane.targetId, timeDomain: lane.timeDomain, targetVersion: target.version });
        return touch(project, { composition: { ...project.composition, automationLanes: [...(project.composition.automationLanes || []), lane] }, provenance: [...project.provenance, record] });
      }
      case "set-clip-time-remap": {
        const clip = project.composition.timeline.tracks.flatMap(track => track.clips || []).find(item => item.id === command.clipId);
        if (!clip) throw new Error("Timeline clip does not exist.");
        const remap = command.timeRemap === null ? null : {
          schemaVersion: TIME_REMAP_VERSION,
          points: (command.timeRemap.points || []).map(point => ({ id: point.id || createId("remap-point"), localTicks: point.localTicks, sourceTicks: point.sourceTicks, interpolation: point.interpolation || "linear" })).sort((a,b) => a.localTicks-b.localTicks)
        };
        if (remap) {
          const validation = validateTimeRemap(remap, clip);
          if (!validation.valid) throw new Error(validation.errors.join(" "));
        }
        return updateClip(project, clip.id, item => ({ ...item, timeRemap: remap }), "set-clip-time-remap", { timeRemap: remap });
      }
      case "create-motion-path": {
        const clip = project.composition.timeline.tracks.flatMap(track => track.clips || []).find(item => item.id === command.clipId);
        if (!clip) throw new Error("Timeline clip does not exist.");
        const asset = project.assets.find(item => item.id === clip.assetId);
        if (!asset || asset.kind === "audio") throw new Error("Motion paths require a visual clip.");
        if ((project.composition.motionPaths || []).some(path => path.ownerId === clip.id)) throw new Error("This clip already has a motion path.");
        const timeDomain = command.timeDomain || "clip";
        if (!["clip", "project"].includes(timeDomain)) throw new Error("Motion path time domain must be clip or project.");
        const start = timeDomain === "clip" ? 0 : clip.startTicks;
        const end = timeDomain === "clip" ? clip.durationTicks : clip.startTicks + clip.durationTicks;
        const visual = normalizeClipVisual(clip.visual);
        const path = { id: createId("motion"), schemaVersion: MOTION_PATH_VERSION, ownerType: "clip", ownerId: clip.id, timeDomain, points: [
          { id: createId("motion-point"), time: start, x: visual.x, y: visual.y, interpolation: "cubic" },
          { id: createId("motion-point"), time: end, x: visual.x, y: visual.y, interpolation: "cubic" }
        ] };
        const record = makeProvenanceRecord(project, "create-motion-path", [clip.id], [path.id], { timeDomain });
        return touch(project, { composition: { ...project.composition, motionPaths: [...(project.composition.motionPaths || []), path] }, provenance: [...project.provenance, record] });
      }
      case "set-motion-path-point": {
        const paths = project.composition.motionPaths || [];
        const path = paths.find(item => item.id === command.pathId);
        if (!path) throw new Error("Motion path does not exist.");
        const point = { ...command.point, id: command.point.id || createId("motion-point") };
        const points = [...path.points.filter(item => item.id !== point.id), point].sort((a,b) => a.time-b.time);
        const nextPath = { ...path, points };
        const validation = validateMotionPath(nextPath, project.composition);
        if (!validation.valid) throw new Error(validation.errors.join(" "));
        const record = makeProvenanceRecord(project, "set-motion-path-point", [path.ownerId, path.id], [point.id], { point });
        return touch(project, { composition: { ...project.composition, motionPaths: paths.map(item => item.id === path.id ? nextPath : item) }, provenance: [...project.provenance, record] });
      }
      case "remove-motion-path-point": {
        const paths = project.composition.motionPaths || [];
        const path = paths.find(item => item.id === command.pathId);
        if (!path || !path.points.some(point => point.id === command.pointId)) throw new Error("Motion path point does not exist.");
        if (path.points.length <= 2) throw new Error("A motion path must retain at least two anchor points.");
        const nextPath = { ...path, points: path.points.filter(point => point.id !== command.pointId) };
        const record = makeProvenanceRecord(project, "remove-motion-path-point", [path.ownerId, command.pointId], [path.id], {});
        return touch(project, { composition: { ...project.composition, motionPaths: paths.map(item => item.id === path.id ? nextPath : item) }, provenance: [...project.provenance, record] });
      }
      case "remove-motion-path": {
        const paths = project.composition.motionPaths || [];
        const path = paths.find(item => item.id === command.pathId);
        if (!path) throw new Error("Motion path does not exist.");
        const record = makeProvenanceRecord(project, "remove-motion-path", [path.ownerId, path.id], [], {});
        return touch(project, { composition: { ...project.composition, motionPaths: paths.filter(item => item.id !== path.id) }, provenance: [...project.provenance, record] });
      }
      case "set-automation-point": {
        const lanes = project.composition.automationLanes || [];
        const lane = lanes.find(item => item.id === command.laneId);
        if (!lane) throw new Error("Automation lane does not exist.");
        const point = { id: command.point.id || createId("point"), time: command.point.time, value: command.point.value, interpolation: command.point.interpolation || "linear" };
        const points = [...lane.points.filter(item => item.id !== point.id), point].sort((a,b) => a.time-b.time);
        const nextLane = { ...lane, points };
        const validation = validateAutomationLane(nextLane, project.composition);
        if (!validation.valid) throw new Error(validation.errors.join(" "));
        const record = makeProvenanceRecord(project, "set-automation-point", [lane.ownerId, lane.id], [point.id], { targetId: lane.targetId, timeDomain: lane.timeDomain, point });
        return touch(project, { composition: { ...project.composition, automationLanes: lanes.map(item => item.id === lane.id ? nextLane : item) }, provenance: [...project.provenance, record] });
      }
      case "remove-automation-point": {
        const lanes = project.composition.automationLanes || [];
        const lane = lanes.find(item => item.id === command.laneId);
        if (!lane || !lane.points.some(point => point.id === command.pointId)) throw new Error("Automation point does not exist.");
        const record = makeProvenanceRecord(project, "remove-automation-point", [lane.ownerId, command.pointId], [lane.id], { laneId: lane.id });
        return touch(project, { composition: { ...project.composition, automationLanes: lanes.map(item => item.id === lane.id ? { ...lane, points: lane.points.filter(point => point.id !== command.pointId) } : item) }, provenance: [...project.provenance, record] });
      }
      case "remove-automation-lane": {
        const lanes = project.composition.automationLanes || [];
        const lane = lanes.find(item => item.id === command.laneId);
        if (!lane) throw new Error("Automation lane does not exist.");
        const record = makeProvenanceRecord(project, "remove-automation-lane", [lane.ownerId, lane.id], [], { targetId: lane.targetId });
        return touch(project, { composition: { ...project.composition, automationLanes: lanes.filter(item => item.id !== lane.id) }, provenance: [...project.provenance, record] });
      }
      case "set-clip-visual": {
        const patch = command.patch || {};
        const allowed = new Set([
          "x",
          "y",
          "scaleX",
          "scaleY",
          "rotation",
          "opacity",
          "cropLeft",
          "cropTop",
          "cropRight",
          "cropBottom",
          "fitMode",
          "blendMode",
        ]);
        const visual = normalizeClipVisual(
          project.composition.timeline.tracks
            .flatMap((track) => track.clips)
            .find((clip) => clip.id === command.clipId)?.visual,
        );
        for (const [key, value] of Object.entries(patch)) {
          if (!allowed.has(key))
            throw new Error("Unsupported visual parameter: " + key);
          if (["fitMode", "blendMode"].includes(key)) {
            if (typeof value !== "string")
              throw new Error("Visual mode must be a string.");
            if (key === "fitMode" && !CLIP_FIT_MODES.includes(value))
              throw new Error("Unsupported fit mode: " + value);
            if (key === "blendMode" && !CLIP_BLEND_MODES.includes(value))
              throw new Error("Unsupported blend mode: " + value);
          } else {
            if (!Number.isFinite(value))
              throw new Error("Visual parameters must be finite numbers.");
            if (
              (key === "scaleX" || key === "scaleY") &&
              (value < 0.001 || value > 100)
            )
              throw new Error("Scale must be between 0.1% and 10000%.");
            if (key === "opacity" && (value < 0 || value > 1))
              throw new Error("Opacity must be between 0 and 1.");
            if (key.startsWith("crop") && (value < 0 || value > 0.95))
              throw new Error("Crop values must be between 0 and 0.95.");
            if (
              (key === "x" || key === "y") &&
              (value < -100000 || value > 100000)
            )
              throw new Error(
                "Position is outside the supported canvas range.",
              );
            if (key === "rotation" && Math.abs(value) > 36000)
              throw new Error("Rotation is outside the supported range.");
          }
          visual[key] = value;
        }
        if (
          visual.cropLeft + visual.cropRight >= 0.99 ||
          visual.cropTop + visual.cropBottom >= 0.99
        ) {
          throw new Error(
            "Opposing crop edges must leave at least 1% of the source visible.",
          );
        }
        return updateClip(
          project,
          command.clipId,
          (clip) => ({ ...clip, visual }),
          "set-clip-visual",
          patch,
        );
      }
      case "add-color-operation": {
        const clip = project.composition.timeline.tracks
          .flatMap((track) => track.clips)
          .find((item) => item.id === command.clipId);
        if (!clip) throw new Error("Timeline clip does not exist.");
        const asset = project.assets.find((item) => item.id === clip.assetId);
        if (!asset || asset.kind === "audio")
          throw new Error("Color operations require a visual clip.");
        const source = project.composition.graph.nodes.find(
          (node) => node.id === clip.sourceNodeId,
        );
        if (!source || source.type !== "source")
          throw new Error("Clip source node is invalid.");
        const existing = project.composition.graph.nodes.filter(
          (node) => node.type === "color-adjust" && node.clipId === clip.id,
        );
        const existingPath =
          resolveClipProcessingPath(
            project.composition,
            source.id,
            clip.id,
            "video",
          ) || [];
        const previous = existingPath.at(-1) || source;
        const previousPosition = previous.position ||
          source.position || { x: 40, y: 90 };
        const node = {
          id: createId("node"),
          type: "color-adjust",
          version: 1,
          clipId: clip.id,
          name: "COLOR / " + String(existing.length + 1).padStart(2, "0"),
          parameters: { brightness: 1, contrast: 1, saturation: 1, hue: 0 },
          position: {
            x: Math.min(9800, Math.max(280, previousPosition.x + 240)),
            y: previousPosition.y,
          },
        };
        const outputNode = project.composition.graph.nodes.find(
          (item) => item.id === project.composition.graph.outputNodeId,
        );
        let connections = project.composition.graph.connections;
        if (previous.type === "color-adjust") {
          connections = connections.filter(
            (edge) =>
              !(
                edge.from.nodeId === previous.id &&
                edge.to.nodeId === outputNode.id &&
                edge.to.portId === "video"
              ),
          );
        }
        connections = [
          ...connections,
          {
            id: createId("edge"),
            from: {
              nodeId: previous.id,
              portId: previous.type === "source" ? "media" : "video",
            },
            to: { nodeId: node.id, portId: "video" },
          },
          {
            id: createId("edge"),
            from: { nodeId: node.id, portId: "video" },
            to: { nodeId: outputNode.id, portId: "video" },
          },
        ];
        const minimumOutputX = Math.min(10000, node.position.x + 240);
        const graph = {
          ...project.composition.graph,
          nodes: [...project.composition.graph.nodes, node].map((item) =>
            item.id === outputNode.id &&
            (!item.position ||
              !Number.isFinite(item.position.x) ||
              item.position.x < minimumOutputX)
              ? {
                  ...item,
                  position: {
                    ...(item.position || { y: 180 }),
                    x: minimumOutputX,
                  },
                }
              : item,
          ),
          connections,
        };
        const validation = validateGraph(graph, project.composition.timeline);
        if (!validation.valid) throw new Error(validation.errors.join(" "));
        const record = makeProvenanceRecord(
          project,
          "add-color-operation",
          [clip.id, source.id],
          [node.id],
          { clipId: clip.id, nodeType: node.type },
        );
        return touch(project, {
          composition: { ...project.composition, graph },
          provenance: [...project.provenance, record],
        });
      }
      case "generate-auto-color-effect": {
        const clip = project.composition.timeline.tracks
          .flatMap((track) => track.clips)
          .find((item) => item.id === command.clipId);
        if (!clip) throw new Error("Timeline clip does not exist.");
        const asset = project.assets.find((item) => item.id === clip.assetId);
        if (!asset || asset.kind === "audio")
          throw new Error("Auto color effects require a visual clip.");
        const source = project.composition.graph.nodes.find(
          (node) => node.id === clip.sourceNodeId,
        );
        if (!source || source.type !== "source")
          throw new Error("Clip source node is invalid.");
        const style = command.style || "warm-memory";
        const seed = command.seed;
        const parameters = generateAutoColorParameters(style, seed);
        const existing = project.composition.graph.nodes.filter(
          (node) => node.type === "color-adjust" && node.clipId === clip.id,
        );
        const existingPath =
          resolveClipProcessingPath(
            project.composition,
            source.id,
            clip.id,
            "video",
          ) || [];
        const previous = existingPath.at(-1) || source;
        const previousPosition = previous.position ||
          source.position || { x: 40, y: 90 };
        const node = {
          id: command.nodeId || createId("node"),
          type: "color-adjust",
          version: 1,
          clipId: clip.id,
          name: "AUTO / " + style.toUpperCase().replace(/-/g, " "),
          parameters,
          generation: {
            generatorId: "auto-color",
            generatorVersion: 1,
            seed,
            style,
          },
          position: {
            x: Math.min(9800, Math.max(280, previousPosition.x + 240)),
            y: previousPosition.y,
          },
        };
        const outputNode = project.composition.graph.nodes.find(
          (item) => item.id === project.composition.graph.outputNodeId,
        );
        let connections = project.composition.graph.connections;
        if (previous.type === "color-adjust") {
          connections = connections.filter(
            (edge) =>
              !(
                edge.from.nodeId === previous.id &&
                edge.to.nodeId === outputNode.id &&
                edge.to.portId === "video"
              ),
          );
        }
        connections = [
          ...connections,
          {
            id: createId("edge"),
            from: {
              nodeId: previous.id,
              portId: previous.type === "source" ? "media" : "video",
            },
            to: { nodeId: node.id, portId: "video" },
          },
          {
            id: createId("edge"),
            from: { nodeId: node.id, portId: "video" },
            to: { nodeId: outputNode.id, portId: "video" },
          },
        ];
        const minimumOutputX = Math.min(10000, node.position.x + 240);
        const graph = {
          ...project.composition.graph,
          nodes: [...project.composition.graph.nodes, node].map((item) =>
            item.id === outputNode.id &&
            (!item.position ||
              !Number.isFinite(item.position.x) ||
              item.position.x < minimumOutputX)
              ? {
                  ...item,
                  position: {
                    ...(item.position || { y: 180 }),
                    x: minimumOutputX,
                  },
                }
              : item,
          ),
          connections,
        };
        const validation = validateGraph(graph, project.composition.timeline);
        if (!validation.valid) throw new Error(validation.errors.join(" "));
        const record = makeProvenanceRecord(
          project,
          "generate-auto-color-effect",
          [clip.id, source.id],
          [node.id],
          {
            generatorId: "auto-color",
            generatorVersion: 1,
            style,
            seed,
            parameters,
          },
        );
        return touch(project, {
          composition: { ...project.composition, graph },
          provenance: [...project.provenance, record],
        });
      }
      case "connect-graph-ports": {
        const from = command.from || {};
        const to = command.to || {};
        const edge = {
          id: command.edgeId || createId("edge"),
          from: { nodeId: from.nodeId, portId: from.portId },
          to: { nodeId: to.nodeId, portId: to.portId },
        };
        const graph = {
          ...project.composition.graph,
          connections: [...project.composition.graph.connections, edge],
        };
        const validation = validateGraph(graph, project.composition.timeline);
        if (!validation.valid) throw new Error(validation.errors.join(" "));
        const record = makeProvenanceRecord(
          project,
          "connect-graph-ports",
          [edge.from.nodeId, edge.to.nodeId],
          [edge.id],
          edge,
        );
        return touch(project, {
          composition: { ...project.composition, graph },
          provenance: [...project.provenance, record],
        });
      }
      case "reconnect-graph-connection": {
        const existing = project.composition.graph.connections.find(
          (edge) => edge.id === command.edgeId,
        );
        if (!existing) throw new Error("Graph connection does not exist.");
        const from = command.from || existing.from;
        const to = command.to || existing.to;
        const replacement = {
          ...existing,
          from: { nodeId: from.nodeId, portId: from.portId },
          to: { nodeId: to.nodeId, portId: to.portId },
        };
        const graph = {
          ...project.composition.graph,
          connections: project.composition.graph.connections.map((edge) =>
            edge.id === existing.id ? replacement : edge,
          ),
        };
        const validation = validateGraph(graph, project.composition.timeline);
        if (!validation.valid) throw new Error(validation.errors.join(" "));
        const record = makeProvenanceRecord(
          project,
          "reconnect-graph-connection",
          [existing.id, replacement.from.nodeId, replacement.to.nodeId],
          [existing.id],
          replacement,
        );
        return touch(project, {
          composition: { ...project.composition, graph },
          provenance: [...project.provenance, record],
        });
      }
      case "remove-graph-connection": {
        const existing = project.composition.graph.connections.find(
          (edge) => edge.id === command.edgeId,
        );
        if (!existing) throw new Error("Graph connection does not exist.");
        const graph = {
          ...project.composition.graph,
          connections: project.composition.graph.connections.filter(
            (edge) => edge.id !== existing.id,
          ),
        };
        const record = makeProvenanceRecord(
          project,
          "remove-graph-connection",
          [existing.id, existing.from.nodeId, existing.to.nodeId],
          [existing.id],
          existing,
        );
        return touch(project, {
          composition: { ...project.composition, graph },
          provenance: [...project.provenance, record],
        });
      }
      case "move-graph-node": {
        const node = project.composition.graph.nodes.find(
          (item) => item.id === command.nodeId,
        );
        if (
          !node ||
          !["source", "color-adjust", "output"].includes(node.type)
        ) {
          throw new Error("Movable graph node does not exist.");
        }
        const next = command.position || {};
        if (
          !Number.isFinite(next.x) ||
          !Number.isFinite(next.y) ||
          next.x < 0 ||
          next.y < 0 ||
          next.x > 10000 ||
          next.y > 10000
        ) {
          throw new Error(
            "Graph node position must use finite coordinates between 0 and 10000.",
          );
        }
        const position = { x: Math.round(next.x), y: Math.round(next.y) };
        const graph = {
          ...project.composition.graph,
          nodes: project.composition.graph.nodes.map((item) =>
            item.id === node.id ? { ...item, position } : item,
          ),
        };
        const record = makeProvenanceRecord(
          project,
          "move-graph-node",
          [node.id],
          [node.id],
          position,
        );
        return touch(project, {
          composition: { ...project.composition, graph },
          provenance: [...project.provenance, record],
        });
      }
      case "set-node-parameters": {
        const node = project.composition.graph.nodes.find(
          (item) => item.id === command.nodeId,
        );
        if (!node || node.type !== "color-adjust")
          throw new Error("Editable color node does not exist.");
        const patch = command.patch || {};
        const allowed = new Set([
          "brightness",
          "contrast",
          "saturation",
          "hue",
        ]);
        const parameters = { ...(node.parameters || {}) };
        for (const [key, value] of Object.entries(patch)) {
          if (!allowed.has(key))
            throw new Error("Unsupported color parameter: " + key);
          if (!Number.isFinite(value))
            throw new Error("Color parameters must be finite numbers.");
          if (
            key === "hue" ? value < -360 || value > 360 : value < 0 || value > 4
          ) {
            throw new Error(
              "Color parameter is outside its supported range: " + key,
            );
          }
          parameters[key] = value;
        }
        const graph = {
          ...project.composition.graph,
          nodes: project.composition.graph.nodes.map((item) =>
            item.id === node.id ? { ...item, parameters } : item,
          ),
        };
        const record = makeProvenanceRecord(
          project,
          "set-node-parameters",
          [node.id],
          [node.id],
          patch,
        );
        return touch(project, {
          composition: { ...project.composition, graph },
          provenance: [...project.provenance, record],
        });
      }
      case "remove-graph-node": {
        const node = project.composition.graph.nodes.find(
          (item) => item.id === command.nodeId,
        );
        if (!node || node.type !== "color-adjust")
          throw new Error("Removable processing node does not exist.");
        const incoming = project.composition.graph.connections.filter(
          (edge) => edge.to.nodeId === node.id,
        );
        const outgoing = project.composition.graph.connections.filter(
          (edge) => edge.from.nodeId === node.id,
        );
        let connections = project.composition.graph.connections.filter(
          (edge) => edge.from.nodeId !== node.id && edge.to.nodeId !== node.id,
        );
        if (incoming.length === 1 && outgoing.length === 1) {
          const from = incoming[0].from;
          const to = outgoing[0].to;
          const duplicate = connections.some(
            (edge) =>
              edge.from.nodeId === from.nodeId &&
              edge.from.portId === from.portId &&
              edge.to.nodeId === to.nodeId &&
              edge.to.portId === to.portId,
          );
          if (!duplicate) {
            connections = [
              ...connections,
              {
                id: outgoing[0].id,
                from: { ...from },
                to: { ...to },
              },
            ];
          }
        }
        const graph = {
          ...project.composition.graph,
          nodes: project.composition.graph.nodes.filter(
            (item) => item.id !== node.id,
          ),
          connections,
        };
        const validation = validateGraph(graph, project.composition.timeline);
        if (!validation.valid) throw new Error(validation.errors.join(" "));
        const record = makeProvenanceRecord(
          project,
          "remove-graph-node",
          [node.id, node.clipId],
          [node.id],
          {
            nodeType: node.type,
            reconnectedIncoming: incoming.length === 1 && outgoing.length === 1,
          },
        );
        return touch(project, {
          composition: { ...project.composition, graph },
          provenance: [...project.provenance, record],
        });
      }
      case "move-clip": {
        if (!Number.isSafeInteger(command.startTicks) || command.startTicks < 0)
          throw new Error(
            "Clip start must be a non-negative integer tick value.",
          );
        const sourceTrack = project.composition.timeline.tracks.find((track) =>
          track.clips.some((clip) => clip.id === command.clipId),
        );
        if (!sourceTrack) throw new Error("Timeline clip does not exist.");
        const targetTrack = project.composition.timeline.tracks.find(
          (track) => track.id === (command.trackId || sourceTrack.id),
        );
        if (!targetTrack)
          throw new Error("Target timeline track does not exist.");
        if (targetTrack.kind !== sourceTrack.kind)
          throw new Error(
            "Clips cannot move between video and audio track types.",
          );
        const clip = sourceTrack.clips.find(
          (item) => item.id === command.clipId,
        );
        const movedClip = { ...clip, startTicks: command.startTicks };
        const tracks = project.composition.timeline.tracks.map((track) => {
          if (track.id === sourceTrack.id && track.id === targetTrack.id) {
            return {
              ...track,
              clips: track.clips
                .map((item) => (item.id === clip.id ? movedClip : item))
                .sort((a, b) => a.startTicks - b.startTicks),
            };
          }
          if (track.id === sourceTrack.id)
            return {
              ...track,
              clips: track.clips.filter((item) => item.id !== clip.id),
            };
          if (track.id === targetTrack.id)
            return {
              ...track,
              clips: [...track.clips, movedClip].sort(
                (a, b) => a.startTicks - b.startTicks,
              ),
            };
          return track;
        });
        const record = makeProvenanceRecord(
          project,
          "move-clip",
          [clip.id],
          [clip.id],
          {
            fromTrackId: sourceTrack.id,
            toTrackId: targetTrack.id,
            startTicks: command.startTicks,
          },
        );
        return touch(project, {
          composition: { ...project.composition, timeline: { tracks } },
          provenance: [...project.provenance, record],
        });
      }
      case "trim-clip": {
        if (
          !Number.isSafeInteger(command.durationTicks) ||
          command.durationTicks <= 0
        )
          throw new Error(
            "Clip duration must be a positive integer tick value.",
          );
        const clip = project.composition.timeline.tracks
          .flatMap((track) => track.clips)
          .find((item) => item.id === command.clipId);
        if (!clip) throw new Error("Timeline clip does not exist.");
        const asset = project.assets.find((item) => item.id === clip.assetId);
        if (
          asset &&
          asset.kind === "video" &&
          Number.isSafeInteger(asset.metadata.durationTicks) &&
          clip.sourceInTicks + command.durationTicks >
            asset.metadata.durationTicks
        ) {
          throw new Error(
            "Trim would extend beyond the source video duration.",
          );
        }
        return updateClip(
          project,
          command.clipId,
          (item) => ({
            ...item,
            durationTicks: command.durationTicks,
            sourceOutTicks: item.sourceInTicks + command.durationTicks,
          }),
          "trim-clip",
          { durationTicks: command.durationTicks },
        );
      }
      case "create-realisation": {
        const id = createId("realisation");
        const number = project.realisations.length + 1;
        const name =
          command.name && command.name.trim()
            ? command.name.trim()
            : "REALISATION " + String(number).padStart(2, "0");
        if (
          project.realisations.some(
            (item) => item.name.toLowerCase() === name.toLowerCase(),
          )
        ) {
          throw new Error("A realisation with that name already exists.");
        }
        const composition = cloneCompositionForRealisation(project.composition);
        const record = makeProvenanceRecord(
          project,
          "create-realisation",
          [project.composition.id],
          [id],
          {
            sourceRealisationId: project.activeRealisationId,
            name,
          },
        );
        return touch(project, {
          composition,
          realisations: [
            ...project.realisations,
            { id, name, composition, createdAt: new Date().toISOString() },
          ],
          activeRealisationId: id,
          provenance: [...project.provenance, record],
          editorState: { ...project.editorState, selectedClipId: undefined },
        });
      }
      case "switch-realisation": {
        const target = project.realisations.find(
          (item) => item.id === command.realisationId,
        );
        if (!target) throw new Error("Realisation does not exist.");
        if (target.id === project.activeRealisationId) return project;
        const record = makeProvenanceRecord(
          project,
          "switch-realisation",
          [project.activeRealisationId],
          [target.id],
          {
            fromRealisationId: project.activeRealisationId,
            toRealisationId: target.id,
          },
        );
        return touch(project, {
          composition: target.composition,
          activeRealisationId: target.id,
          provenance: [...project.provenance, record],
          editorState: { ...project.editorState, selectedClipId: undefined },
        });
      }
      case "rename-realisation": {
        const name = command.name.trim();
        if (!name) throw new Error("Realisation name cannot be empty.");
        if (
          project.realisations.some(
            (item) =>
              item.id !== command.realisationId &&
              item.name.toLowerCase() === name.toLowerCase(),
          )
        ) {
          throw new Error("A realisation with that name already exists.");
        }
        if (
          !project.realisations.some(
            (item) => item.id === command.realisationId,
          )
        )
          throw new Error("Realisation does not exist.");
        const realisations = project.realisations.map((item) =>
          item.id === command.realisationId ? { ...item, name } : item,
        );
        const record = makeProvenanceRecord(
          project,
          "rename-realisation",
          [command.realisationId],
          [command.realisationId],
          { name },
        );
        return touch(project, {
          realisations,
          provenance: [...project.provenance, record],
        });
      }
      case "rename-project": {
        const name = command.name.trim();
        if (!name) throw new Error("Project name cannot be empty.");
        return touch(project, { name });
      }
      default:
        throw new Error("Unsupported project command: " + command.type);
    }
  }

  class ProjectStore {
    constructor(project) {
      this.current = project;
      this.past = [];
      this.future = [];
      this.listeners = new Set();
    }
    get project() {
      return this.current;
    }
    get canUndo() {
      return this.past.length > 0;
    }
    get canRedo() {
      return this.future.length > 0;
    }
    subscribe(listener) {
      this.listeners.add(listener);
      return () => this.listeners.delete(listener);
    }
    dispatch(command) {
      const next = reduceProject(this.current, command);
      this.past.push(this.current);
      this.future = [];
      this.current = next;
      this.emit();
      return next;
    }
    undo() {
      const previous = this.past.pop();
      if (!previous) return this.current;
      this.future.push(this.current);
      this.current = previous;
      this.emit();
      return this.current;
    }
    redo() {
      const next = this.future.pop();
      if (!next) return this.current;
      this.past.push(this.current);
      this.current = next;
      this.emit();
      return this.current;
    }
    replace(project) {
      this.current = project;
      this.past = [];
      this.future = [];
      this.emit();
    }
    emit() {
      for (const listener of this.listeners) listener(this.current);
    }
  }

  const DEFAULT_CLIP_VISUAL = Object.freeze({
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

  const CLIP_BLEND_MODES = Object.freeze([
    "source-over",
    "multiply",
    "screen",
    "overlay",
    "darken",
    "lighten",
    "color-dodge",
    "color-burn",
    "hard-light",
    "soft-light",
    "difference",
    "exclusion",
    "hue",
    "saturation",
    "color",
    "luminosity",
  ]);

  const CLIP_FIT_MODES = Object.freeze([
    "contain",
    "cover",
    "stretch",
    "native",
  ]);

  function normalizeClipVisual(visual) {
    const value = { ...DEFAULT_CLIP_VISUAL, ...(visual || {}) };
    if (value.blendMode && !CLIP_BLEND_MODES.includes(value.blendMode))
      value.blendMode = "source-over";
    if (value.fitMode && !CLIP_FIT_MODES.includes(value.fitMode))
      value.fitMode = "contain";
    return value;
  }

  function calculateClipDrawSize(canvasWidth, canvasHeight, sourceWidth, sourceHeight, visual) {
    for (const [label, value] of Object.entries({ canvasWidth, canvasHeight, sourceWidth, sourceHeight })) {
      if (!Number.isFinite(value) || value <= 0) throw new RangeError(label + " must be a positive finite number.");
    }
    const value = normalizeClipVisual(visual);
    const croppedWidth = sourceWidth * (1 - value.cropLeft - value.cropRight);
    const croppedHeight = sourceHeight * (1 - value.cropTop - value.cropBottom);
    if (croppedWidth <= 0 || croppedHeight <= 0) throw new RangeError("Crop bounds must leave visible source dimensions.");
    let drawWidth = canvasWidth, drawHeight = canvasHeight;
    if (value.fitMode === "native") { drawWidth = croppedWidth; drawHeight = croppedHeight; }
    else if (value.fitMode !== "stretch") {
      const fitScale = value.fitMode === "cover"
        ? Math.max(canvasWidth / croppedWidth, canvasHeight / croppedHeight)
        : Math.min(canvasWidth / croppedWidth, canvasHeight / croppedHeight);
      drawWidth = croppedWidth * fitScale; drawHeight = croppedHeight * fitScale;
    }
    return { croppedWidth, croppedHeight, drawWidth, drawHeight };
  }

  function transformVisualPoint(visual, point) {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y))
      throw new TypeError("Transform point coordinates must be finite numbers.");
    const value = normalizeClipVisual(visual);
    const radians = (value.rotation * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const scaledX = point.x * value.scaleX;
    const scaledY = point.y * value.scaleY;
    return {
      x: value.x + scaledX * cos - scaledY * sin,
      y: value.y + scaledX * sin + scaledY * cos,
    };
  }

  function inverseTransformVisualPoint(visual, point) {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y))
      throw new TypeError("Transform point coordinates must be finite numbers.");
    const value = normalizeClipVisual(visual);
    if (
      !Number.isFinite(value.scaleX) ||
      !Number.isFinite(value.scaleY) ||
      value.scaleX === 0 ||
      value.scaleY === 0
    )
      throw new RangeError("Transform scale must be finite and non-zero.");
    const radians = (value.rotation * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const x = point.x - value.x;
    const y = point.y - value.y;
    return {
      x: (x * cos + y * sin) / value.scaleX,
      y: (-x * sin + y * cos) / value.scaleY,
    };
  }

  function createClip(assetId, sourceNodeId, startTicks, durationTicks) {
    return {
      id: createId("clip"),
      assetId,
      sourceNodeId,
      startTicks,
      durationTicks,
      sourceInTicks: 0,
      sourceOutTicks: durationTicks,
      playbackRate: { numerator: 1, denominator: 1 },
      timeRemap: null,
      visual: { ...DEFAULT_CLIP_VISUAL },
    };
  }

  function appendStartTicks(track) {
    return track.clips.reduce(
      (end, clip) => Math.max(end, clip.startTicks + clip.durationTicks),
      0,
    );
  }

  function resolveClipProcessingPath(
    composition,
    sourceNodeId,
    clipId,
    trackKind,
  ) {
    const outputNodeId = composition.graph.outputNodeId;
    const edges = composition.graph.connections;
    const nodes = new Map(
      composition.graph.nodes.map((node) => [node.id, node]),
    );
    const outgoing = new Map();
    for (const edge of edges) {
      const group = outgoing.get(edge.from.nodeId) || [];
      group.push(edge);
      outgoing.set(edge.from.nodeId, group);
    }
    const walk = (nodeId, operations, visited) => {
      if (visited.has(nodeId)) return null;
      const nextVisited = new Set(visited);
      nextVisited.add(nodeId);
      const candidates = [];
      for (const edge of outgoing.get(nodeId) || []) {
        const target = nodes.get(edge.to.nodeId);
        if (!target) continue;
        if (target.type === "output") {
          if (target.id === outputNodeId && edge.to.portId === trackKind) {
            candidates.push(operations);
          }
          continue;
        }
        if (
          target.type !== "color-adjust" ||
          target.clipId !== clipId ||
          edge.from.portId !== (nodeId === sourceNodeId ? "media" : "video") ||
          edge.to.portId !== "video"
        )
          continue;
        const nextOperations = [...operations, target];
        const result = walk(target.id, nextOperations, nextVisited);
        if (result) candidates.push(result);
      }
      if (!candidates.length) return null;
      candidates.sort((left, right) => right.length - left.length);
      return candidates[0];
    };
    const route = walk(sourceNodeId, [], new Set());
    return route
      ? route.map((node) => ({
          ...node,
          parameters: { ...(node.parameters || {}) },
        }))
      : null;
  }

  const AUTOMATION_REGISTRY_VERSION = 1;
  const AUTOMATION_LANE_VERSION = 1;
  const AUTOMATION_TARGETS = Object.freeze({
    "clip.visual.x": Object.freeze({ targetId: "clip.visual.x", ownerType: "clip", valueType: "number", unit: "px", minimum: -100000, maximum: 100000, timeDomains: ["project", "clip"], interpolationModes: ["hold", "linear"], version: 1, path: ["visual", "x"] }),
    "clip.visual.y": Object.freeze({ targetId: "clip.visual.y", ownerType: "clip", valueType: "number", unit: "px", minimum: -100000, maximum: 100000, timeDomains: ["project", "clip"], interpolationModes: ["hold", "linear"], version: 1, path: ["visual", "y"] }),
    "clip.visual.scaleX": Object.freeze({ targetId: "clip.visual.scaleX", ownerType: "clip", valueType: "number", unit: "ratio", minimum: 0.001, maximum: 100, timeDomains: ["project", "clip"], interpolationModes: ["hold", "linear"], version: 1, path: ["visual", "scaleX"] }),
    "clip.visual.scaleY": Object.freeze({ targetId: "clip.visual.scaleY", ownerType: "clip", valueType: "number", unit: "ratio", minimum: 0.001, maximum: 100, timeDomains: ["project", "clip"], interpolationModes: ["hold", "linear"], version: 1, path: ["visual", "scaleY"] }),
    "clip.visual.rotation": Object.freeze({ targetId: "clip.visual.rotation", ownerType: "clip", valueType: "number", unit: "degrees", minimum: -36000, maximum: 36000, timeDomains: ["project", "clip"], interpolationModes: ["hold", "linear"], version: 1, path: ["visual", "rotation"] }),
    "clip.visual.opacity": Object.freeze({ targetId: "clip.visual.opacity", ownerType: "clip", valueType: "number", unit: "normalized", minimum: 0, maximum: 1, timeDomains: ["project", "clip"], interpolationModes: ["hold", "linear"], version: 1, path: ["visual", "opacity"] })
  });
  function getAutomationTarget(targetId) { return AUTOMATION_TARGETS[targetId] || null; }
  function validateAutomationLane(lane, composition) {
    const errors = [];
    if (!lane || lane.schemaVersion !== AUTOMATION_LANE_VERSION) errors.push("Unsupported automation lane schema version.");
    const target = lane && getAutomationTarget(lane.targetId);
    if (!target) errors.push("Automation target is not registered: " + String(lane && lane.targetId));
    if (target && lane.ownerType !== target.ownerType) errors.push("Automation owner type does not match its target.");
    if (target && lane.targetVersion !== target.version) errors.push("Automation target version does not match the registered parameter contract.");
    if (target && !target.timeDomains.includes(lane.timeDomain)) errors.push("Automation time domain is not supported by the target.");
    const clip = composition.timeline.tracks.flatMap(track => track.clips || []).find(item => item.id === (lane && lane.ownerId));
    if (lane && lane.ownerType === "clip" && !clip) errors.push("Automation clip owner does not exist.");
    if (lane && !Array.isArray(lane.points)) errors.push("Automation lane points must be an array.");
    const ids = new Set(); let previous = -1;
    for (const point of lane && Array.isArray(lane.points) ? lane.points : []) {
      if (!point.id || ids.has(point.id)) errors.push("Automation point IDs must be present and unique.");
      ids.add(point.id);
      if (!Number.isSafeInteger(point.time) || point.time < 0 || point.time <= previous) errors.push("Automation point times must be strictly increasing non-negative safe integer ticks.");
      previous = point.time;
      if (!target) continue;
      if (typeof point.value !== "number" || !Number.isFinite(point.value) || point.value < target.minimum || point.value > target.maximum) errors.push("Automation point value is outside the registered target range.");
      if (!target.interpolationModes.includes(point.interpolation || "linear")) errors.push("Automation interpolation mode is not supported.");
    }
    return { valid: errors.length === 0, errors };
  }
  function evaluateAutomationLane(lane, time) {
    if (!lane || !Array.isArray(lane.points) || !lane.points.length) return null;
    if (!Number.isSafeInteger(time) || time < 0) throw new RangeError("Automation evaluation time must be non-negative integer ticks.");
    const points = lane.points;
    if (time <= points[0].time) return points[0].value;
    const last = points[points.length - 1];
    if (time >= last.time) return last.value;
    let index = 0;
    while (index < points.length - 1 && time >= points[index + 1].time) index += 1;
    const left = points[index], right = points[index + 1];
    if ((left.interpolation || "linear") === "hold") return left.value;
    const amount = (time - left.time) / (right.time - left.time);
    return left.value + (right.value - left.value) * amount;
  }
  const MOTION_PATH_VERSION = 1;
  const TIME_REMAP_VERSION = 1;

  function validateMotionPath(path, composition) {
    const errors = [];
    if (!path || path.schemaVersion !== MOTION_PATH_VERSION) errors.push("Unsupported motion path schema version.");
    if (!["clip", "project"].includes(path && path.timeDomain)) errors.push("Motion path time domain must be clip or project.");
    const clip = composition.timeline.tracks.flatMap(track => track.clips || []).find(item => item.id === (path && path.ownerId));
    if (!clip) errors.push("Motion path clip owner does not exist.");
    if (!Array.isArray(path && path.points) || path.points.length < 2) errors.push("Motion path requires at least two anchor points.");
    const ids = new Set(); let previous = -1;
    for (const point of path && Array.isArray(path.points) ? path.points : []) {
      if (!point.id || ids.has(point.id)) errors.push("Motion path point IDs must be present and unique.");
      ids.add(point.id);
      if (!Number.isSafeInteger(point.time) || point.time < 0 || point.time <= previous) errors.push("Motion path point times must be strictly increasing non-negative integer ticks.");
      previous = point.time;
      const minimum = path.timeDomain === "clip" ? 0 : clip ? clip.startTicks : 0;
      const maximum = path.timeDomain === "clip" ? (clip ? clip.durationTicks : Number.MAX_SAFE_INTEGER) : clip ? clip.startTicks + clip.durationTicks : Number.MAX_SAFE_INTEGER;
      if (point.time < minimum || point.time > maximum) errors.push("Motion path point time is outside its clip time range.");
      for (const key of ["x", "y"]) if (!Number.isFinite(point[key]) || point[key] < -100000 || point[key] > 100000) errors.push("Motion path anchor coordinates must be finite and within the supported canvas range.");
      for (const handle of ["controlIn", "controlOut"]) {
        if (point[handle] !== undefined && (!point[handle] || !Number.isFinite(point[handle].x) || !Number.isFinite(point[handle].y) || Math.abs(point[handle].x) > 100000 || Math.abs(point[handle].y) > 100000)) errors.push("Motion path control offsets must be finite and within the supported canvas range.");
      }
      if (!["linear", "cubic"].includes(point.interpolation || "cubic")) errors.push("Motion path interpolation must be linear or cubic.");
    }
    return { valid: errors.length === 0, errors };
  }

  function evaluateMotionPath(path, time) {
    if (!path || !Array.isArray(path.points) || path.points.length < 2) return null;
    if (!Number.isSafeInteger(time) || time < 0) throw new RangeError("Motion path evaluation time must be non-negative integer ticks.");
    const points = path.points;
    if (time <= points[0].time) return { x: points[0].x, y: points[0].y };
    if (time >= points[points.length - 1].time) {
      const last = points[points.length - 1];
      return { x: last.x, y: last.y };
    }
    let index = 0;
    while (index < points.length - 1 && time >= points[index + 1].time) index += 1;
    const left = points[index], right = points[index + 1];
    const t = (time - left.time) / (right.time - left.time);
    if ((left.interpolation || "cubic") === "linear") return { x: left.x + (right.x - left.x) * t, y: left.y + (right.y - left.y) * t };
    const dx = right.x - left.x, dy = right.y - left.y;
    const out = left.controlOut || { x: dx / 3, y: dy / 3 };
    const incoming = right.controlIn || { x: -dx / 3, y: -dy / 3 };
    const p0 = { x: left.x, y: left.y };
    const p1 = { x: left.x + out.x, y: left.y + out.y };
    const p2 = { x: right.x + incoming.x, y: right.y + incoming.y };
    const p3 = { x: right.x, y: right.y };
    const inverse = 1 - t;
    return {
      x: inverse ** 3 * p0.x + 3 * inverse ** 2 * t * p1.x + 3 * inverse * t ** 2 * p2.x + t ** 3 * p3.x,
      y: inverse ** 3 * p0.y + 3 * inverse ** 2 * t * p1.y + 3 * inverse * t ** 2 * p2.y + t ** 3 * p3.y
    };
  }

  function validateTimeRemap(remap, clip) {
    const errors = [];
    if (!remap || remap.schemaVersion !== TIME_REMAP_VERSION) errors.push("Unsupported time-remap schema version.");
    if (!Array.isArray(remap && remap.points) || remap.points.length < 2) errors.push("Time remapping requires at least two mapping points.");
    const ids = new Set(); let previous = -1;
    for (const point of remap && Array.isArray(remap.points) ? remap.points : []) {
      if (!point.id || ids.has(point.id)) errors.push("Time-remap point IDs must be present and unique.");
      ids.add(point.id);
      if (!Number.isSafeInteger(point.localTicks) || point.localTicks < 0 || point.localTicks > clip.durationTicks || point.localTicks <= previous) errors.push("Time-remap clip times must be strictly increasing within the clip duration.");
      previous = point.localTicks;
      if (!Number.isSafeInteger(point.sourceTicks) || point.sourceTicks < clip.sourceInTicks || point.sourceTicks >= clip.sourceOutTicks) errors.push("Time-remap source times must remain within the clip source range.");
      if (!["hold", "linear"].includes(point.interpolation || "linear")) errors.push("Time-remap interpolation must be hold or linear.");
    }
    return { valid: errors.length === 0, errors };
  }

  function evaluateTimeRemap(remap, localTicks, clip) {
    if (!remap || !Array.isArray(remap.points) || remap.points.length < 2) return null;
    if (!Number.isSafeInteger(localTicks) || localTicks < 0) throw new RangeError("Time-remap evaluation time must be non-negative integer ticks.");
    const points = remap.points;
    if (localTicks <= points[0].localTicks) return points[0].sourceTicks;
    const last = points[points.length - 1];
    if (localTicks >= last.localTicks) return last.sourceTicks;
    let index = 0;
    while (index < points.length - 1 && localTicks >= points[index + 1].localTicks) index += 1;
    const left = points[index], right = points[index + 1];
    if ((left.interpolation || "linear") === "hold") return left.sourceTicks;
    const amount = (localTicks - left.localTicks) / (right.localTicks - left.localTicks);
    return Math.round(left.sourceTicks + (right.sourceTicks - left.sourceTicks) * amount);
  }

  function evaluateClipMotionPath(composition, clip, projectTicks, visual) {
    for (const path of Array.isArray(composition.motionPaths) ? composition.motionPaths : []) {
      if (path.ownerId !== clip.id || !Array.isArray(path.points) || path.points.length < 2) continue;
      const time = path.timeDomain === "clip" ? projectTicks - clip.startTicks : projectTicks;
      const position = evaluateMotionPath(path, time);
      if (position) { visual.x = position.x; visual.y = position.y; }
    }
    return visual;
  }

  function evaluateClipAutomation(composition, clip, projectTicks, visual) {
    for (const lane of Array.isArray(composition.automationLanes) ? composition.automationLanes : []) {
      if (lane.ownerType !== "clip" || lane.ownerId !== clip.id || !Array.isArray(lane.points) || !lane.points.length) continue;
      const target = getAutomationTarget(lane.targetId);
      if (!target) continue;
      const time = lane.timeDomain === "clip" ? projectTicks - clip.startTicks : projectTicks;
      const value = evaluateAutomationLane(lane, time);
      if (value !== null) visual[target.path[1]] = value;
    }
    return evaluateClipMotionPath(composition, clip, projectTicks, visual);
  }

  function evaluateCompositionAtTime(
    project,
    playheadTicks,
    compositionOverride,
  ) {
    if (!Number.isSafeInteger(playheadTicks) || playheadTicks < 0)
      throw new RangeError(
        "Playhead must be a non-negative safe integer tick value.",
      );
    const composition = compositionOverride || project.composition;
    const assets = new Map(project.assets.map((asset) => [asset.id, asset]));
    const sourceNodes = new Map(
      composition.graph.nodes
        .filter((node) => node.type === "source")
        .map((node) => [node.id, node]),
    );
    const videoLayerOrder = new Map(
      composition.timeline.tracks
        .filter((track) => track.kind === "video")
        .map((track, index) => [track.id, index]),
    );
    const resolveTrack = (trackKind) => {
      const evaluated = [];
      for (const track of composition.timeline.tracks) {
        if (track.kind !== trackKind) continue;
        const active = track.clips
          .filter(
            (clip) =>
              playheadTicks >= clip.startTicks &&
              playheadTicks < clip.startTicks + clip.durationTicks,
          )
          .sort((left, right) => right.startTicks - left.startTicks)[0];
        if (!active) continue;
        const asset = assets.get(active.assetId);
        const sourceNode = sourceNodes.get(active.sourceNodeId);
        if (!asset || !sourceNode || sourceNode.assetId !== asset.id) continue;
        if (sourceNode.mediaType !== trackKind) continue;
        if (asset.availability !== "available") continue;
        if (trackKind === "audio" && asset.kind !== "audio") continue;
        if (trackKind === "video" && asset.kind === "audio") continue;
        const operations = resolveClipProcessingPath(
          composition,
          sourceNode.id,
          active.id,
          trackKind,
        );
        if (!operations) continue;
        const elapsed = playheadTicks - active.startTicks;
        const rate = active.playbackRate;
        const mappedSourceTicks = active.timeRemap ? evaluateTimeRemap(active.timeRemap, elapsed, active) : null;
        const sourceTimeTicks = mappedSourceTicks === null
          ? active.sourceInTicks + Math.round((elapsed * rate.numerator) / rate.denominator)
          : mappedSourceTicks;
        if (sourceTimeTicks < active.sourceOutTicks)
          evaluated.push({
            clip: active,
            asset,
            sourceTimeTicks,
            trackId: track.id,
            trackName: track.name,
            layerIndex:
              trackKind === "video" ? videoLayerOrder.get(track.id) : undefined,
            visual: evaluateClipAutomation(composition, active, playheadTicks, normalizeClipVisual(active.visual)),
            operations,
          });
      }
      return evaluated;
    };
    return {
      playheadTicks,
      video: resolveTrack("video"),
      audio: resolveTrack("audio"),
    };
  }

  function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(request.error || new Error("IndexedDB request failed."));
    });
  }

  class ProjectRepository {
    constructor() {
      this.databasePromise = null;
    }
    openDatabase() {
      if (!("indexedDB" in root))
        return Promise.reject(
          new Error("This browser does not provide IndexedDB project storage."),
        );
      if (!this.databasePromise) {
        this.databasePromise = new Promise((resolve, reject) => {
          const request = root.indexedDB.open("eli-lab-video-editor", 1);
          request.onupgradeneeded = () => {
            const database = request.result;
            if (!database.objectStoreNames.contains("projects"))
              database.createObjectStore("projects", { keyPath: "id" });
          };
          request.onsuccess = () => resolve(request.result);
          request.onerror = () =>
            reject(
              request.error ||
                new Error("Could not open local project storage."),
            );
          request.onblocked = () =>
            reject(
              new Error(
                "Project storage is blocked by another open editor tab.",
              ),
            );
        }).catch((error) => {
          this.databasePromise = null;
          throw error;
        });
      }
      return this.databasePromise;
    }
    readLocalProjects() {
      try {
        const raw = root.localStorage.getItem("eli-lab-video-editor:projects");
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch (_) {
        throw new Error(
          "Local browser storage is unavailable. Use EXPORT JSON to keep a portable project copy.",
        );
      }
    }
    writeLocalProjects(projects) {
      try {
        root.localStorage.setItem(
          "eli-lab-video-editor:projects",
          JSON.stringify(projects),
        );
      } catch (_) {
        throw new Error(
          "Browser storage is unavailable or full. Use EXPORT JSON to keep a portable project copy.",
        );
      }
    }
    async save(project) {
      try {
        const database = await this.openDatabase();
        const transaction = database.transaction("projects", "readwrite");
        transaction.objectStore("projects").put(project);
        await new Promise((resolve, reject) => {
          transaction.oncomplete = resolve;
          transaction.onerror = () =>
            reject(
              transaction.error || new Error("Could not save the project."),
            );
          transaction.onabort = () =>
            reject(
              transaction.error || new Error("Project save was cancelled."),
            );
        });
      } catch (_) {
        const projects = this.readLocalProjects();
        const index = projects.findIndex((item) => item.id === project.id);
        if (index < 0) projects.push(project);
        else projects[index] = project;
        this.writeLocalProjects(projects);
      }
    }
    async get(id) {
      try {
        const database = await this.openDatabase();
        const transaction = database.transaction("projects", "readonly");
        const result = await requestResult(
          transaction.objectStore("projects").get(id),
        );
        if (result) return result;
      } catch (_) {}
      return this.readLocalProjects().find((item) => item.id === id);
    }
    async list() {
      try {
        const database = await this.openDatabase();
        const transaction = database.transaction("projects", "readonly");
        const projects = await requestResult(
          transaction.objectStore("projects").getAll(),
        );
        if (projects.length) {
          return projects
            .map(({ id, name, updatedAt }) => ({ id, name, updatedAt }))
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        }
      } catch (_) {}
      return this.readLocalProjects()
        .map(({ id, name, updatedAt }) => ({ id, name, updatedAt }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
  }

  const api = {
    PROJECT_SCHEMA_VERSION,
    TICKS_PER_SECOND,
    createId,
    secondsToTicks,
    ticksToSeconds,
    frameDurationTicks,
    formatTimecode,
    createProject,
    normalizeProjectForReopen,
    parseProjectDocument,
    validateGraph,
    createSourceConnection,
    reduceProject,
    ProjectStore,
    createClip,
    appendStartTicks,
    evaluateCompositionAtTime,
    ProjectRepository,
    generateMontagePlan,
    deriveMontageCandidateSeed,
    MONTAGE_STYLES,
    generateAutoColorParameters,
    AUTO_COLOR_STYLES,
    DEFAULT_CLIP_VISUAL,
    CLIP_BLEND_MODES,
    CLIP_FIT_MODES,
    normalizeClipVisual,
    calculateClipDrawSize,
    transformVisualPoint,
    inverseTransformVisualPoint,
    AUTOMATION_REGISTRY_VERSION,
    AUTOMATION_LANE_VERSION,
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
  };
  root.ELIEditorCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
