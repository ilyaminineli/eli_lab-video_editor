(function () {
  "use strict";

  const Core = window.ELIEditorCore;
  const root = document.getElementById("root");
  if (!Core || !root) {
    document.body.innerHTML =
      '<main style="padding:24px;color:#dedfda;background:#101111;font:14px Arial">ELI LAB could not initialise. Check that js/core.js and js/app.js are beside index.html.</main>';
    return;
  }

  const {
    ProjectStore,
    ProjectRepository,
    createProject,
    createId,
    createClip,
    appendStartTicks,
    secondsToTicks,
    ticksToSeconds,
    frameDurationTicks,
    formatTimecode,
    evaluateCompositionAtTime,
    validateGraph,
    normalizeProjectForReopen,
    parseProjectDocument,
    normalizeClipVisual,
    calculateClipDrawSize,
    transformVisualPoint,
    inverseTransformVisualPoint,
    DEFAULT_CLIP_VISUAL,
    CLIP_BLEND_MODES,
    CLIP_FIT_MODES,
  } = Core;

  const repository = new ProjectRepository();
  const store = new ProjectStore(createProject());
  const files = new Map();
  const visualElements = new Map();
  let project = store.project;
  let activeAssetId = null;
  let activeClipId = null;
  let activeAutomationLaneId = null;
  let activeAutomationPointId = null;
  let automationPointer = null;
  let activeMotionPathId = null;
  let activeMotionPathPointId = null;
  let playheadTicks = 0;
  let saved = [];
  let message = "LOCAL SESSION · NOT SAVED";
  let busy = false;
  let mediaQuery = "";
  let relinkId = null;
  let lastPreviewKey = "uninitialised";
  let isPlaying = false;
  let playbackFrameId = null;
  let playbackStartTicks = 0;
  let playbackStartTime = 0;
  let compareEnabled = false;
  let compareRealisationId = null;
  let compactPanel = "viewer";
  let timelineZoom = 60;
  let timelinePlacementTrackId = null;
  let timelineScrollLeft = 0;
  let timelineScrollTop = 0;
  let nextTimelineScroll = null;
  let activeGraphNodeId = null;
  let activeGraphEdgeId = null;
  let graphViewport = { x: 14, y: 12, zoom: 0.82 };
  let graphPointer = null;
  let graphFitPending = true;
  let graphSuppressedNodeId = null;
  let graphSuppressClickUntil = 0;
  let montageAssetIds = new Set();
  let montageToolsOpen = false;
  let montageSettings = {
    style: "balanced",
    durationSeconds: 30,
    seed: 42,
    videoTrackIndex: 0,
    candidateCount: 1,
    createRealisation: true,
  };
  let autoColorSettings = { style: "warm-memory", seed: 42 };
  let timelinePointer = null;
  let timelineSuppressClickUntil = 0;
  let viewerTransformPointer = null;
  let motionPathPointer = null;
  const viewerResizeObserver = typeof ResizeObserver === "function"
    ? new ResizeObserver(() => syncViewerTransformOverlay())
    : null;
  window.addEventListener("resize", () => requestAnimationFrame(syncViewerTransformOverlay));

  const importInput = document.createElement("input");
  importInput.type = "file";
  importInput.accept = "video/*,audio/*,image/*";
  importInput.multiple = true;
  importInput.hidden = true;
  importInput.id = "import-files";
  const openInput = document.createElement("input");
  openInput.type = "file";
  openInput.accept = ".json,application/json";
  openInput.hidden = true;
  openInput.id = "open-project";
  const relinkInput = document.createElement("input");
  relinkInput.type = "file";
  relinkInput.accept = "video/*,audio/*,image/*";
  relinkInput.hidden = true;
  relinkInput.id = "relink-file";
  root.append(importInput, openInput, relinkInput);

  store.subscribe((next) => {
    project = next;
    render();
  });

  function esc(value) {
    return String(value == null ? "" : value).replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[char],
    );
  }

  function bytes(size) {
    if (size < 1024) return size + " B";
    if (size < 1024 * 1024) return (size / 1024).toFixed(1) + " KB";
    return (size / (1024 * 1024)).toFixed(1) + " MB";
  }

  function heading(index, title, info) {
    return (
      '<div class="heading"><div><span>' +
      index +
      "</span><b>" +
      title +
      "</b></div>" +
      (info ? "<small>" + esc(info) + "</small>" : "") +
      "</div>"
    );
  }

  function prop(label, value) {
    return (
      '<div class="prop"><span>' +
      esc(label) +
      '</span><b title="' +
      esc(value) +
      '">' +
      esc(value) +
      "</b></div>"
    );
  }

  function allClips() {
    return project.composition.timeline.tracks.flatMap((track) => track.clips);
  }

  function placementTracksFor(asset) {
    if (!asset) return [];
    const kind = asset.kind === "audio" ? "audio" : "video";
    return project.composition.timeline.tracks.filter(
      (track) => track.kind === kind,
    );
  }

  function preferredPlacementTrack(asset) {
    const tracks = placementTracksFor(asset);
    return (
      tracks.find((track) => track.id === timelinePlacementTrackId) ||
      (asset && asset.kind === "audio" ? tracks[0] : tracks.at(-1)) ||
      null
    );
  }

  function previewForEvaluation(evaluation, fallbackAsset) {
    const clip = evaluation.video.at(-1) || evaluation.audio.at(-1) || null;
    const asset = clip ? clip.asset : fallbackAsset;
    return {
      clip: clip ? clip.clip : null,
      asset,
      sourceTime: clip ? ticksToSeconds(clip.sourceTimeTicks) : 0,
    };
  }

  function derive() {
    const activeAsset =
      project.assets.find((item) => item.id === activeAssetId) || null;
    const activeClip =
      allClips().find((clip) => clip.id === activeClipId) || null;
    const totalClips = allClips().length;
    const evaluation = evaluateCompositionAtTime(project, playheadTicks);
    const timelineClipAtPlayhead =
      allClips().find(
        (clip) =>
          playheadTicks >= clip.startTicks &&
          playheadTicks < clip.startTicks + clip.durationTicks,
      ) || null;
    const activePreview = previewForEvaluation(
      evaluation,
      totalClips === 0
        ? activeAsset
        : timelineClipAtPlayhead
          ? project.assets.find(
              (asset) => asset.id === timelineClipAtPlayhead.assetId,
            ) || null
          : null,
    );
    const timelineEndTicks = Math.max(
      secondsToTicks(15),
      ...allClips().map((clip) => clip.startTicks + clip.durationTicks),
    );
    const sources = project.composition.graph.nodes.filter(
      (node) => node.type === "source",
    );
    const validation = validateGraph(
      project.composition.graph,
      project.composition.timeline,
    );
    const activeRealisation =
      project.realisations.find(
        (item) => item.id === project.activeRealisationId,
      ) ||
      project.realisations[0] ||
      null;
    const compareRealisation =
      project.realisations.find(
        (item) =>
          item.id !== project.activeRealisationId &&
          item.id === compareRealisationId,
      ) ||
      project.realisations.find(
        (item) => item.id !== project.activeRealisationId,
      ) ||
      null;
    const compareEvaluation = compareRealisation
      ? evaluateCompositionAtTime(
          project,
          playheadTicks,
          compareRealisation.composition,
        )
      : null;
    const comparisonPreview = compareEvaluation
      ? previewForEvaluation(compareEvaluation, null)
      : null;
    return {
      activeAsset,
      activeClip,
      totalClips,
      evaluation,
      timelineClipAtPlayhead,
      activeGraphNode:
        project.composition.graph.nodes.find(
          (node) => node.id === activeGraphNodeId,
        ) || null,
      activeGraphEdge:
        project.composition.graph.connections.find(
          (edge) => edge.id === activeGraphEdgeId,
        ) || null,
      compositionClip: activePreview.clip,
      previewAsset: activePreview.asset,
      previewClip: activePreview.clip,
      previewSourceTime: activePreview.sourceTime,
      timelineEndTicks,
      sources,
      validation,
      activeRealisation,
      compareRealisation,
      compareEvaluation,
      comparePreviewAsset: comparisonPreview ? comparisonPreview.asset : null,
      comparePreviewClip: comparisonPreview ? comparisonPreview.clip : null,
      comparePreviewSourceTime: comparisonPreview
        ? comparisonPreview.sourceTime
        : 0,
      hasVisualTimeline: project.composition.timeline.tracks.some(
        (track) => track.kind === "video" && track.clips.length > 0,
      ),
      compareHasVisualTimeline: Boolean(
        compareRealisation &&
        compareRealisation.composition.timeline.tracks.some(
          (track) => track.kind === "video" && track.clips.length > 0,
        ),
      ),
    };
  }

  function renderMediaBin(view) {
    const filteredAssets = project.assets.filter((asset) =>
      asset.displayName.toLowerCase().includes(mediaQuery.trim().toLowerCase()),
    );
    let body = "";
    if (!project.assets.length) {
      body =
        '<div class="empty">Your source bin is empty.<small>Bring in video, audio or still images to begin a composition.</small></div>';
    } else if (!filteredAssets.length) {
      body =
        '<div class="empty">No matching sources.<small>Try another filename.</small></div>';
    } else {
      body = filteredAssets
        .map((asset) => {
          const kind =
            asset.kind === "video" ? "V" : asset.kind === "audio" ? "A" : "I";
          const canMontage = asset.kind === "video" || asset.kind === "image";
          const montageSelected = montageAssetIds.has(asset.id);
          return (
            '<article class="asset ' +
            (asset.id === activeAssetId ? "selected" : "") +
            '">' +
            '<button class="asset-main" draggable="true" data-drag-asset="' +
            esc(asset.id) +
            '" data-action="select-asset" data-id="' +
            esc(asset.id) +
            '">' +
            '<span class="kind ' +
            esc(asset.kind) +
            '">' +
            kind +
            "</span>" +
            '<span class="asset-label"><b title="' +
            esc(asset.displayName) +
            '">' +
            esc(asset.displayName) +
            "</b>" +
            "<small>" +
            asset.kind.toUpperCase() +
            " · " +
            bytes(asset.sourceReference.size) +
            "</small></span>" +
            '<i class="' +
            (asset.availability === "available" ? "online" : "offline") +
            '"></i></button>' +
            '<div class="asset-links">' +
            (canMontage
              ? '<button class="montage-pick ' +
                (montageSelected ? "picked" : "") +
                '" data-action="toggle-montage-asset" data-id="' +
                esc(asset.id) +
                '" aria-pressed="' +
                montageSelected +
                '">' +
                (montageSelected ? "MONTAGE ✓" : "MONTAGE +") +
                "</button>"
              : "") +
            (asset.availability === "missing"
              ? '<button data-action="relink" data-id="' +
                esc(asset.id) +
                '">RELINK SOURCE</button>'
              : '<button data-action="add-asset" data-id="' +
                esc(asset.id) +
                '">＋ TIMELINE</button>') +
            "</div></article>"
          );
        })
        .join("");
    }
    return (
      '<aside class="panel media">' +
      heading("01", "SOURCE BIN", project.assets.length + " ITEMS") +
      '<button class="import" data-action="import"><span>＋</span> IMPORT MEDIA <kbd>⌘ I</kbd></button>' +
      '<label class="media-search-wrap"><span>⌕</span><input class="media-search" id="media-search" value="' +
      esc(mediaQuery) +
      '" placeholder="Find source…" aria-label="Filter media sources"></label>' +
      '<div class="asset-list">' +
      body +
      '</div><div class="foot">' +
      (montageAssetIds.size
        ? "MONTAGE SET · " + montageAssetIds.size + " SOURCES"
        : "MONTAGE DEFAULT · ALL VISUAL SOURCES") +
      "<br>SOURCE FILES ARE NEVER UPLOADED.</div></aside>"
    );
  }

  function isViewerPanelActive() {
    // On desktop/tablet the viewer remains visible beside the other panels;
    // compactPanel only controls the single-panel mobile workspace.
    return window.innerWidth > 900 || compactPanel === "viewer";
  }

  function motionPathControlOffset(points, index, kind) {
    const point = points[index];
    if (!point) return { x: 0, y: 0 };
    if (point[kind] && Number.isFinite(point[kind].x) && Number.isFinite(point[kind].y))
      return point[kind];
    if (kind === "controlIn" && index > 0) {
      const previous = points[index - 1];
      return { x: (previous.x - point.x) / 3, y: (previous.y - point.y) / 3 };
    }
    if (kind === "controlOut" && index < points.length - 1) {
      const next = points[index + 1];
      return { x: (next.x - point.x) / 3, y: (next.y - point.y) / 3 };
    }
    return { x: 0, y: 0 };
  }

  function renderMotionPathOverlay(clip) {
    const path = (project.composition.motionPaths || []).find(item => item.ownerId === clip.id);
    if (!path || !path.points.length) return "";
    const width = project.settings.canvas.width, height = project.settings.canvas.height;
    const px = point => Number((point.x + width / 2).toFixed(3));
    const py = point => Number((point.y + height / 2).toFixed(3));
    const points = [...path.points].sort((a, b) => a.time - b.time);
    let d = "M " + px(points[0]) + " " + py(points[0]);
    for (let i = 0; i < points.length - 1; i++) {
      const from = points[i], to = points[i + 1];
      if ((from.interpolation || "cubic") === "linear") d += " L " + px(to) + " " + py(to);
      else {
        const out = motionPathControlOffset(points, i, "controlOut"), input = motionPathControlOffset(points, i + 1, "controlIn");
        d += " C " + (px(from) + out.x) + " " + (py(from) + out.y) + ", " +
          (px(to) + input.x) + " " + (py(to) + input.y) + ", " + px(to) + " " + py(to);
      }
    }
    const selectedIndex = points.findIndex(point => point.id === activeMotionPathPointId);
    const selected = selectedIndex >= 0 ? points[selectedIndex] : null;
    const handles = selected ? ["controlIn", "controlOut"].filter(kind => {
      if (kind === "controlIn") return selectedIndex > 0 &&
        (points[selectedIndex - 1].interpolation || "cubic") === "cubic";
      return selectedIndex < points.length - 1 && (selected.interpolation || "cubic") === "cubic";
    }).map(kind => {
      const offset = motionPathControlOffset(points, selectedIndex, kind);
      const x = px(selected) + offset.x, y = py(selected) + offset.y;
      return '<line class="motion-path-handle-line" data-motion-path-handle-line="' + kind +
        '" x1="' + px(selected) + '" y1="' + py(selected) + '" x2="' + x + '" y2="' + y + '"></line>' +
        '<circle class="motion-path-handle ' + kind + '" data-motion-path-handle="' + kind +
        '" data-point-id="' + esc(selected.id) + '" cx="' + x + '" cy="' + y +
        '" r="5" tabindex="0" role="slider" aria-label="' + (kind === "controlIn" ? "Incoming" : "Outgoing") +
        ' Bézier control handle"></circle>';
    }).join("") : "";
    const anchors = points.map(point => '<circle class="motion-path-anchor' +
      (point.id === activeMotionPathPointId ? ' selected' : '') + '" data-motion-path-anchor="' +
      esc(point.id) + '" cx="' + px(point) + '" cy="' + py(point) +
      '" r="7" tabindex="0" role="button" aria-label="Move motion path anchor"></circle>').join("");
    return '<svg class="motion-path-overlay" data-motion-path-id="' + esc(path.id) +
      '" viewBox="0 0 ' + width + ' ' + height + '" preserveAspectRatio="none" aria-label="Editable motion path">' +
      '<path class="motion-path-line" d="' + d + '"></path>' + handles + anchors + '</svg>';
  }

  function renderPreviewContent(
    asset,
    clip,
    sourceTime,
    mediaId,
    controls,
    allowEmptyDemo,
    evaluation,
    canvasId,
    hasVisualTimeline,
    editableClip,
  ) {
    const canDirectManipulate = Boolean(
      editableClip &&
      clip &&
      evaluation &&
      evaluation.video &&
      evaluation.video.some((layer) => layer.clip.id === editableClip.id) &&
      activeClipId === editableClip.id &&
      !compareEnabled &&
      isViewerPanelActive()
    );
    if (
      evaluation &&
      evaluation.video &&
      (evaluation.video.length || hasVisualTimeline)
    ) {
      return (
        '<div class="viewer-canvas-wrap' +
        (canDirectManipulate ? " is-editable" : "") +
        '" data-viewer-clip="' +
        (canDirectManipulate ? esc(editableClip.id) : "") +
        '">' +
        '<canvas id="' +
        canvasId +
        '" class="composition-canvas" width="' +
        project.settings.canvas.width +
        '" height="' +
        project.settings.canvas.height +
        '" aria-label="Composited visual output from ' +
        evaluation.video.length +
        ' active video layers"></canvas>' +
        (canDirectManipulate
          ? renderMotionPathOverlay(editableClip) +
            '<div class="viewer-transform-overlay" data-transform-clip="' +
            esc(editableClip.id) +
            '" role="group" aria-label="Direct clip transform controls">' +
            '<div class="transform-guide transform-guide-horizontal"></div>' +
            '<div class="transform-guide transform-guide-vertical"></div>' +
            '<div class="transform-guide transform-guide-safe"></div>' +
            '<div class="transform-bounds" data-transform-handle="move" tabindex="0" role="button" aria-label="Move selected clip">' +
            '<span class="transform-handle transform-handle-nw" data-transform-handle="scale" data-transform-axis="both" tabindex="0" role="button" aria-label="Scale selected clip"></span>' +
            '<span class="transform-handle transform-handle-ne" data-transform-handle="scale" data-transform-axis="both" tabindex="0" role="button" aria-label="Scale selected clip"></span>' +
            '<span class="transform-handle transform-handle-sw" data-transform-handle="scale" data-transform-axis="both" tabindex="0" role="button" aria-label="Scale selected clip"></span>' +
            '<span class="transform-handle transform-handle-se" data-transform-handle="scale" data-transform-axis="both" tabindex="0" role="button" aria-label="Scale selected clip"></span>' +
            '<span class="transform-rotate-stem"></span>' +
            '<span class="transform-handle transform-handle-rotate" data-transform-handle="rotate" tabindex="0" role="button" aria-label="Rotate selected clip"></span>' +
            '</div>' +
            '<output class="transform-readout" data-transform-readout aria-live="polite"></output>' +
            '</div>'
          : "") +
        "</div>"
      );
    }
    const runtime = asset ? files.get(asset.id) : null;
    if (asset && runtime && asset.availability === "available") {
      if (asset.kind === "video") {
        return (
          '<video id="' +
          mediaId +
          '" data-source-time="' +
          sourceTime +
          '" src="' +
          esc(runtime.objectUrl) +
          '"' +
          (controls ? " controls" : " muted") +
          ' playsinline preload="metadata"></video>'
        );
      }
      if (asset.kind === "audio") {
        return (
          '<div class="audio-preview"><b>AUDIO<br>SOURCE</b><audio id="' +
          mediaId +
          '" data-source-time="' +
          sourceTime +
          '" src="' +
          esc(runtime.objectUrl) +
          '"' +
          (controls ? " controls" : "") +
          ' preload="metadata"></audio></div>'
        );
      }
      return (
        '<img src="' +
        esc(runtime.objectUrl) +
        '" alt="' +
        esc(asset.displayName) +
        '">'
      );
    }
    const title = asset
      ? "SOURCE OFFLINE"
      : clip
        ? "NO ACTIVE CLIP"
        : "NO MATERIAL AT THIS TIME";
    const detail = asset
      ? "Relink this source to preview the composition."
      : "Move the playhead to a clip to preview this realisation.";
    if (allowEmptyDemo && !asset && !clip) {
      return '<div class="viewer-empty-wrap"><button class="viewer-empty-action" data-action="import"><span class="viewer-empty-mark">＋</span><b>READY FOR MATERIAL</b><small>Import a local file to begin building your composition.</small><em>SELECT LOCAL MEDIA</em></button><button class="demo-load" data-action="demo">LOAD SAMPLE SESSION <span>↗</span></button></div>';
    }
    return (
      '<div class="placeholder"><span>／</span><b>' +
      title +
      "</b><small>" +
      detail +
      "</small></div>"
    );
  }

  function renderViewer(view) {
    const asset = view.previewAsset;
    const info = view.compositionClip
      ? "TIMELINE COMPOSITION"
      : view.totalClips
        ? "NO ACTIVE CLIP"
        : "SOURCE MONITOR";
    const dimensions =
      asset && asset.metadata.width
        ? asset.metadata.width + " × " + asset.metadata.height
        : asset
          ? asset.metadata.mimeType
          : "1920 × 1080";
    let stages;
    let metadata;
    if (compareEnabled && view.compareRealisation) {
      const compareOptions = project.realisations
        .filter((item) => item.id !== project.activeRealisationId)
        .map(
          (item) =>
            '<option value="' +
            esc(item.id) +
            '" ' +
            (item.id === view.compareRealisation.id ? "selected" : "") +
            ">" +
            esc(item.name) +
            "</option>",
        )
        .join("");
      stages =
        '<div class="realisation-compare">' +
        '<section class="compare-pane"><div class="compare-pane-label"><span>A / ACTIVE</span><b>' +
        esc(view.activeRealisation ? view.activeRealisation.name : "ACTIVE") +
        "</b></div>" +
        '<div class="stage">' +
        renderPreviewContent(
          view.previewAsset,
          view.previewClip,
          view.previewSourceTime,
          "editor-preview-video",
          true,
          true,
          view.evaluation,
          "editor-compositor",
          view.hasVisualTimeline,
        ) +
        "</div></section>" +
        '<section class="compare-pane"><div class="compare-pane-label"><span>B / COMPARISON</span><select id="compare-realisation-select">' +
        compareOptions +
        "</select></div>" +
        '<div class="stage">' +
        renderPreviewContent(
          view.comparePreviewAsset,
          view.comparePreviewClip,
          view.comparePreviewSourceTime,
          "editor-compare-video",
          false,
          false,
          view.compareEvaluation,
          "editor-compare-compositor",
          view.compareHasVisualTimeline,
          null,
        ) +
        "</div></section></div>";
      metadata =
        "<span>" +
        esc(asset ? asset.displayName : "—") +
        "</span><span>A/B · SAME PROJECT TIME</span><span>" +
        esc(dimensions) +
        "</span>";
    } else {
      stages =
        '<div class="stage">' +
        renderPreviewContent(
          view.previewAsset,
          view.previewClip,
          view.previewSourceTime,
          "editor-preview-video",
          true,
          view.totalClips === 0,
          view.evaluation,
          "editor-compositor",
          view.hasVisualTimeline,
          view.compositionClip,
        ) +
        "</div>";
      metadata =
        "<span>" +
        esc(asset ? asset.displayName : "—") +
        "</span><span>" +
        esc(dimensions) +
        "</span><span>" +
        (view.compositionClip ? "COMPOSITION OUTPUT" : "SOURCE PREVIEW") +
        "</span>";
    }
    const compareButton =
      '<button class="viewer-compare-toggle" data-action="toggle-compare" ' +
      (project.realisations.length < 2 ? "disabled" : "") +
      ">" +
      (compareEnabled ? "EXIT A/B" : "A/B COMPARE") +
      "</button>";
    return (
      '<section class="panel viewer">' +
      heading(
        "02",
        "PROGRAM VIEWER",
        compareEnabled && view.compareRealisation ? "A/B COMPARISON" : info,
      ) +
      '<div class="viewer-tools">' +
      compareButton +
      "</div>" +
      stages +
      '<div class="viewer-meta">' +
      metadata +
      "</div></section>"
    );
  }

  function graphNodePosition(node, index) {
    const fallback =
      node.type === "output"
        ? { x: 590, y: 180 }
        : node.type === "source"
          ? { x: 40, y: 90 + index * 116 }
          : { x: 300, y: 180 + index * 80 };
    const position = node.position || fallback;
    return {
      x: Number.isFinite(position.x) ? position.x : fallback.x,
      y: Number.isFinite(position.y) ? position.y : fallback.y,
    };
  }

  function renderGraphNode(node, index, nodes) {
    const position = graphNodePosition(node, index);
    const selected = node.id === activeGraphNodeId ? " is-selected" : "";
    const nodeIndex =
      nodes.filter((item) => item.type === node.type).indexOf(node) + 1;
    let label = "";
    let title = "";
    let detail = "";
    let ports = "";
    if (node.type === "source") {
      const asset = project.assets.find((item) => item.id === node.assetId);
      const mediaType = node.mediaType === "audio" ? "audio" : "video";
      label = "SOURCE / " + String(nodeIndex).padStart(2, "0");
      title = asset ? asset.displayName : "Missing source";
      detail = mediaType.toUpperCase() + " SOURCE";
      ports =
        '<button type="button" class="graph-port graph-port-out" data-node-id="' +
        esc(node.id) +
        '" data-port-id="media" data-port-direction="output" aria-label="' +
        mediaType.toUpperCase() +
        ' output"></button>';
    } else if (node.type === "color-adjust") {
      const clip = allClips().find((item) => item.id === node.clipId);
      const asset =
        clip && project.assets.find((item) => item.id === clip.assetId);
      label = "PROCESS / COLOR";
      title = node.name || "COLOR ADJUST";
      detail = asset ? "CLIP · " + asset.displayName : "CLIP OWNER UNAVAILABLE";
      ports =
        '<button type="button" class="graph-port graph-port-in" data-node-id="' +
        esc(node.id) +
        '" data-port-id="video" data-port-direction="input" aria-label="Video input"></button>' +
        '<button type="button" class="graph-port graph-port-out" data-node-id="' +
        esc(node.id) +
        '" data-port-id="video" data-port-direction="output" aria-label="Video output"></button>';
    } else {
      label = "OUTPUT / 01";
      title = "COMPOSITION OUTPUT";
      detail = "VIDEO + AUDIO";
      ports =
        '<button type="button" class="graph-port graph-port-in graph-port-in-video" data-node-id="' +
        esc(node.id) +
        '" data-port-id="video" data-port-direction="input" aria-label="Video input"></button>' +
        '<button type="button" class="graph-port graph-port-in graph-port-in-audio" data-node-id="' +
        esc(node.id) +
        '" data-port-id="audio" data-port-direction="input" aria-label="Audio input"></button>';
    }
    return (
      '<div class="graph-node graph-node-' +
      esc(node.type) +
      selected +
      '" data-graph-node="true" ' +
      'data-id="' +
      esc(node.id) +
      '" data-node-type="' +
      esc(node.type) +
      '" ' +
      'data-x="' +
      position.x +
      '" data-y="' +
      position.y +
      '" data-width="190" ' +
      'style="left:' +
      position.x +
      "px;top:" +
      position.y +
      'px">' +
      '<button type="button" class="graph-node-select" data-action="select-graph-node" data-id="' +
      esc(node.id) +
      '">' +
      '<span class="graph-node-label">' +
      esc(label) +
      "</span><strong>" +
      esc(title) +
      "</strong>" +
      '<small class="graph-node-detail">' +
      esc(detail) +
      "</small></button>" +
      ports +
      "</div>"
    );
  }

  function graphPortY(node, direction, portId) {
    if (direction === "from") return 48;
    if (node.type === "output") return portId === "audio" ? 68 : 36;
    return 48;
  }

  function renderGraph(view) {
    const graph = project.composition.graph;
    const nodes = graph.nodes;
    const nodeIndex = new Map(nodes.map((node, index) => [node.id, index]));
    const positions = nodes.map((node, index) =>
      graphNodePosition(node, index),
    );
    const worldWidth = Math.max(
      900,
      ...positions.map((position) => position.x + 250),
    );
    const worldHeight = Math.max(
      440,
      ...positions.map((position) => position.y + 145),
    );
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const wires = graph.connections
      .map((edge) => {
        const fromNode = byId.get(edge.from.nodeId);
        const toNode = byId.get(edge.to.nodeId);
        if (!fromNode || !toNode) return "";
        const fromPosition = graphNodePosition(
          fromNode,
          nodeIndex.get(fromNode.id),
        );
        const toPosition = graphNodePosition(toNode, nodeIndex.get(toNode.id));
        const x1 = fromPosition.x + 190;
        const y1 =
          fromPosition.y + graphPortY(fromNode, "from", edge.from.portId);
        const x2 = toPosition.x;
        const y2 = toPosition.y + graphPortY(toNode, "to", edge.to.portId);
        const bend = Math.max(42, Math.abs(x2 - x1) * 0.42);
        const audio = edge.to.portId === "audio" ? " graph-wire-audio" : "";
        const selected =
          edge.id === activeGraphEdgeId ? " graph-wire-selected" : "";
        const path =
          "M " +
          x1 +
          " " +
          y1 +
          " C " +
          (x1 + bend) +
          " " +
          y1 +
          ", " +
          (x2 - bend) +
          " " +
          y2 +
          ", " +
          x2 +
          " " +
          y2;
        return (
          '<path class="graph-wire' +
          audio +
          selected +
          '" data-from-node="' +
          esc(edge.from.nodeId) +
          '" data-from-port="' +
          esc(edge.from.portId) +
          '" data-to-node="' +
          esc(edge.to.nodeId) +
          '" data-to-port="' +
          esc(edge.to.portId) +
          '" d="' +
          path +
          '">' +
          "<title>" +
          esc(
            fromNode.type +
              " / " +
              edge.from.portId +
              " → " +
              toNode.type +
              " / " +
              edge.to.portId,
          ) +
          "</title></path>" +
          '<path class="graph-wire-hit" data-edge-id="' +
          esc(edge.id) +
          '" data-from-node="' +
          esc(edge.from.nodeId) +
          '" data-from-port="' +
          esc(edge.from.portId) +
          '" data-to-node="' +
          esc(edge.to.nodeId) +
          '" data-to-port="' +
          esc(edge.to.portId) +
          '" role="button" tabindex="0" aria-label="Select connection" d="' +
          path +
          '"></path>'
        );
      })
      .join("");
    const cards = nodes
      .map((node, index) => renderGraphNode(node, index, nodes))
      .join("");
    const zoomPercent = Math.round(graphViewport.zoom * 100);
    return (
      '<section class="panel graph">' +
      heading(
        "03",
        "NODE EDITOR",
        view.validation.valid ? "GRAPH VALID" : "GRAPH ERROR",
      ) +
      '<div class="graph-view">' +
      '<div class="graph-toolbar"><span>' +
      nodes.length +
      " NODES · " +
      graph.connections.length +
      " WIRES</span>" +
      '<div class="graph-zoom-controls">' +
      '<button type="button" data-action="graph-zoom-out" aria-label="Zoom graph out">−</button>' +
      "<output data-graph-zoom-label>" +
      zoomPercent +
      "%</output>" +
      '<button type="button" data-action="graph-zoom-in" aria-label="Zoom graph in">＋</button>' +
      '<button type="button" data-action="graph-fit">FIT</button></div></div>' +
      '<div class="graph-viewport" tabindex="0" role="group" aria-label="Node graph. Drag an output port to an input port to connect; select a wire to inspect or remove it. Drag nodes to reposition; drag empty space to pan.">' +
      '<div class="graph-world" style="width:' +
      worldWidth +
      "px;height:" +
      worldHeight +
      "px;transform:translate(" +
      graphViewport.x +
      "px," +
      graphViewport.y +
      "px) scale(" +
      graphViewport.zoom +
      ')">' +
      '<svg class="graph-wires" width="' +
      worldWidth +
      '" height="' +
      worldHeight +
      '" viewBox="0 0 ' +
      worldWidth +
      " " +
      worldHeight +
      '" aria-label="Graph connections">' +
      wires +
      "</svg>" +
      cards +
      "</div></div></div>" +
      '<div class="graph-foot">DRAG OUTPUT PORT → INPUT PORT TO CONNECT · SELECT WIRE TO RECONNECT / REMOVE · ' +
      view.validation.errors.length +
      " VALIDATION ERRORS</div></section>"
    );
  }

  function visualNumber(
    label,
    field,
    value,
    step,
    min,
    max,
    displayMultiplier,
  ) {
    const shown = displayMultiplier ? value * displayMultiplier : value;
    return (
      '<label class="visual-control"><span>' +
      label +
      '</span><input type="number" data-visual-field="' +
      field +
      '" data-display-multiplier="' +
      (displayMultiplier || 1) +
      '" step="' +
      step +
      '" min="' +
      min +
      '" max="' +
      max +
      '" value="' +
      Number(shown.toFixed(3)) +
      '"></label>'
    );
  }

  function visualSelect(label, field, value, options) {
    return (
      '<label class="visual-control visual-select"><span>' +
      label +
      '</span><select data-visual-field="' +
      field +
      '">' +
      options
        .map(
          (option) =>
            '<option value="' +
            esc(option.value) +
            '" ' +
            (option.value === value ? "selected" : "") +
            ">" +
            esc(option.label) +
            "</option>",
        )
        .join("") +
      "</select></label>"
    );
  }

  function renderVisualInspector(clip) {
    const visual = normalizeClipVisual(clip.visual);
    const fitOptions = CLIP_FIT_MODES.map((value) => ({
      value,
      label: value.toUpperCase(),
    }));
    const blendOptions = CLIP_BLEND_MODES.map((value) => ({
      value,
      label: value.replace(/-/g, " ").toUpperCase(),
    }));
    return (
      '<details class="visual-editor" open><summary>VISUAL PARAMETERS</summary>' +
      '<div class="visual-grid">' +
      visualNumber("X / PX", "x", visual.x, 1, -100000, 100000) +
      visualNumber("Y / PX", "y", visual.y, 1, -100000, 100000) +
      visualNumber("SCALE X / %", "scaleX", visual.scaleX, 1, 0.1, 10000, 100) +
      visualNumber("SCALE Y / %", "scaleY", visual.scaleY, 1, 0.1, 10000, 100) +
      visualNumber(
        "ROTATION / °",
        "rotation",
        visual.rotation,
        1,
        -36000,
        36000,
      ) +
      visualNumber("OPACITY / %", "opacity", visual.opacity, 1, 0, 100, 100) +
      '</div><div class="visual-grid visual-modes">' +
      visualSelect("FIT", "fitMode", visual.fitMode, fitOptions) +
      visualSelect("BLEND", "blendMode", visual.blendMode, blendOptions) +
      '</div><details class="crop-editor"><summary>CROP BOUNDS</summary><div class="visual-grid">' +
      visualNumber("LEFT / %", "cropLeft", visual.cropLeft, 1, 0, 95, 100) +
      visualNumber("TOP / %", "cropTop", visual.cropTop, 1, 0, 95, 100) +
      visualNumber("RIGHT / %", "cropRight", visual.cropRight, 1, 0, 95, 100) +
      visualNumber(
        "BOTTOM / %",
        "cropBottom",
        visual.cropBottom,
        1,
        0,
        95,
        100,
      ) +
      '</div><small class="visual-hint">Crop values are relative to the source bounds. Leave at least 1% visible on each axis.</small></details>' +
      '<button class="reset-visual" data-action="reset-visual">RESET VISUAL PARAMETERS</button></details>'
    );
  }

  function renderAutomationControls(clip) {
    const lanes = (project.composition.automationLanes || []).filter(lane => lane.ownerId === clip.id);
    const targetOptions = Object.values(Core.AUTOMATION_TARGETS).map(target =>
      '<option value="' + esc(target.targetId) + '">' + esc(target.targetId.replace("clip.visual.", "").toUpperCase() + " · " + target.unit) + '</option>'
    ).join("");
    const laneMarkup = lanes.map(lane => {
      const selected = lane.id === activeAutomationLaneId;
      const target = Core.getAutomationTarget(lane.targetId);
      const pointMarkup = lane.points.map(point =>
        '<button class="automation-point-row ' + (point.id === activeAutomationPointId ? "selected" : "") + '" data-action="select-automation-point" data-id="' + esc(point.id) + '" data-lane-id="' + esc(lane.id) + '"><span>' + ticksToSeconds(point.time).toFixed(3) + 's</span><b>' + Number(point.value.toFixed(4)) + '</b><small>' + esc((point.interpolation || "linear").toUpperCase()) + '</small></button>'
      ).join("");
      const selectedPoint = selected && lane.points.find(point => point.id === activeAutomationPointId);
      const editor = selectedPoint ? '<div class="automation-point-editor"><b>KEYFRAME / ' + esc(selectedPoint.id.slice(-8).toUpperCase()) + '</b>' +
        '<label class="visual-control"><span>TIME / S</span><input type="number" min="0" step="0.001" data-automation-field="time" data-lane-id="' + esc(lane.id) + '" data-point-id="' + esc(selectedPoint.id) + '" value="' + ticksToSeconds(selectedPoint.time).toFixed(3) + '"></label>' +
        '<label class="visual-control"><span>VALUE / ' + esc(target.unit.toUpperCase()) + '</span><input type="number" min="' + target.minimum + '" max="' + target.maximum + '" step="0.001" data-automation-field="value" data-lane-id="' + esc(lane.id) + '" data-point-id="' + esc(selectedPoint.id) + '" value="' + selectedPoint.value + '"></label>' +
        '<label class="visual-control"><span>OUTGOING SEGMENT</span><select data-automation-field="interpolation" data-lane-id="' + esc(lane.id) + '" data-point-id="' + esc(selectedPoint.id) + '"><option value="linear" ' + ((selectedPoint.interpolation || "linear") === "linear" ? "selected" : "") + '>LINEAR</option><option value="hold" ' + (selectedPoint.interpolation === "hold" ? "selected" : "") + '>HOLD</option></select></label>' +
        '<button class="reset-visual" data-action="automation-point-remove" data-id="' + esc(selectedPoint.id) + '" data-lane-id="' + esc(lane.id) + '">REMOVE KEYFRAME</button></div>' : "";
      return '<div class="automation-lane ' + (selected ? "selected" : "") + '"><div class="automation-lane-head"><b>' + esc(lane.targetId.replace("clip.visual.", "").toUpperCase()) + '</b><span>' + esc(lane.timeDomain.toUpperCase()) + ' · ' + lane.points.length + ' KEYS</span></div>' +
        '<div class="automation-points">' + (pointMarkup || '<small>NO KEYFRAMES</small>') + '</div>' + editor +
        '<div class="automation-actions"><button data-action="automation-keyframe" data-id="' + esc(lane.id) + '">＋ KEYFRAME AT PLAYHEAD</button><button data-action="automation-remove" data-id="' + esc(lane.id) + '">REMOVE LANE</button></div></div>';
    }).join("");
    return '<details class="visual-editor automation-controls" open><summary>AUTOMATION · ' + lanes.length + ' LANES</summary>' +
      '<div class="automation-create"><label class="visual-control"><span>TARGET</span><select id="automation-target">' + targetOptions + '</select></label>' +
      '<label class="visual-control"><span>TIME DOMAIN</span><select id="automation-domain"><option value="clip">CLIP LOCAL</option><option value="project">PROJECT</option></select></label>' +
      '<button class="reset-visual" data-action="automation-create" data-id="' + esc(clip.id) + '">＋ CREATE LANE</button></div>' +
      (laneMarkup || '<small class="visual-hint">No automation lanes. Create a lane, move the playhead and add keyframes to animate this clip.</small>') +
      '<small class="visual-hint">Select a keyframe to edit time, value and outgoing interpolation. Drag markers in the timeline to retime them.</small></details>';
  }

  function renderMotionPathControls(clip) {
    const path = (project.composition.motionPaths || []).find(item => item.ownerId === clip.id);
    if (!path) return '<details class="visual-editor motion-path-controls"><summary>MOTION PATH · OFF</summary><button class="reset-visual" data-action="motion-path-create" data-id="' + esc(clip.id) + '">＋ CREATE MOTION PATH</button></details>';
    const points = path.points.map(point =>
      '<button class="automation-point-row ' + (point.id === activeMotionPathPointId ? "selected" : "") + '" data-action="motion-path-select-point" data-id="' + esc(point.id) + '" data-path-id="' + esc(path.id) + '"><span>' + ticksToSeconds(point.time).toFixed(3) + 's</span><b>' + Number(point.x.toFixed(2)) + ', ' + Number(point.y.toFixed(2)) + '</b><small>' + esc((point.interpolation || "cubic").toUpperCase()) + '</small></button>'
    ).join("");
    const selectedIndex = path.points.findIndex(point => point.id === activeMotionPathPointId);
    const selected = selectedIndex >= 0 ? path.points[selectedIndex] : null;
    const selectedIn = selected ? motionPathControlOffset(path.points, selectedIndex, "controlIn") : { x: 0, y: 0 };
    const selectedOut = selected ? motionPathControlOffset(path.points, selectedIndex, "controlOut") : { x: 0, y: 0 };
    const editor = selected ? '<div class="automation-point-editor"><b>PATH ANCHOR</b>' +
      '<label class="visual-control"><span>TIME / S</span><input type="number" min="0" step="0.001" data-motion-path-field="time" data-path-id="' + esc(path.id) + '" data-point-id="' + esc(selected.id) + '" value="' + ticksToSeconds(selected.time).toFixed(3) + '"></label>' +
      '<label class="visual-control"><span>X / PX</span><input type="number" step="0.1" data-motion-path-field="x" data-path-id="' + esc(path.id) + '" data-point-id="' + esc(selected.id) + '" value="' + selected.x + '"></label>' +
      '<label class="visual-control"><span>Y / PX</span><input type="number" step="0.1" data-motion-path-field="y" data-path-id="' + esc(path.id) + '" data-point-id="' + esc(selected.id) + '" value="' + selected.y + '"></label>' +
      '<label class="visual-control"><span>IN HANDLE X / OFFSET</span><input type="number" step="0.1" data-motion-path-field="controlIn.x" data-path-id="' + esc(path.id) + '" data-point-id="' + esc(selected.id) + '" value="' + selectedIn.x + '"></label>' +
      '<label class="visual-control"><span>IN HANDLE Y / OFFSET</span><input type="number" step="0.1" data-motion-path-field="controlIn.y" data-path-id="' + esc(path.id) + '" data-point-id="' + esc(selected.id) + '" value="' + selectedIn.y + '"></label>' +
      '<label class="visual-control"><span>OUT HANDLE X / OFFSET</span><input type="number" step="0.1" data-motion-path-field="controlOut.x" data-path-id="' + esc(path.id) + '" data-point-id="' + esc(selected.id) + '" value="' + selectedOut.x + '"></label>' +
      '<label class="visual-control"><span>OUT HANDLE Y / OFFSET</span><input type="number" step="0.1" data-motion-path-field="controlOut.y" data-path-id="' + esc(path.id) + '" data-point-id="' + esc(selected.id) + '" value="' + selectedOut.y + '"></label>' +
      '<label class="visual-control"><span>SEGMENT</span><select data-motion-path-field="interpolation" data-path-id="' + esc(path.id) + '" data-point-id="' + esc(selected.id) + '"><option value="cubic" ' + ((selected.interpolation || "cubic") === "cubic" ? "selected" : "") + '>CUBIC</option><option value="linear" ' + (selected.interpolation === "linear" ? "selected" : "") + '>LINEAR</option></select></label>' +
      (path.points.length > 2 ? '<button class="reset-visual" data-action="motion-path-point-remove" data-id="' + esc(selected.id) + '" data-path-id="' + esc(path.id) + '">REMOVE ANCHOR</button>' : '') + '</div>' : "";
    return '<details class="visual-editor motion-path-controls" open><summary>MOTION PATH · ' + path.points.length + ' ANCHORS</summary><div class="automation-points">' + points + '</div>' + editor +
      '<div class="automation-actions"><button data-action="motion-path-add-point" data-id="' + esc(path.id) + '">＋ ANCHOR AT PLAYHEAD</button><button data-action="motion-path-remove" data-id="' + esc(path.id) + '">REMOVE PATH</button></div>' +
      '<small class="visual-hint">Anchor coordinates are canvas pixels. Control handles are offsets from their anchor; cubic segments use Bézier interpolation.</small></details>';
  }

  function renderTimeRemapControls(clip) {
    const remap = clip.timeRemap;
    if (!remap) return '<details class="visual-editor time-remap-controls"><summary>TIME REMAP · NORMAL SPEED</summary><button class="reset-visual" data-action="time-remap-enable" data-id="' + esc(clip.id) + '">＋ ENABLE TIME REMAP</button></details>';
    const points = remap.points.map(point =>
      '<div class="time-remap-point"><label class="visual-control"><span>CLIP / S</span><input type="number" min="0" step="0.001" data-time-remap-field="localTicks" data-clip-id="' + esc(clip.id) + '" data-point-id="' + esc(point.id) + '" value="' + ticksToSeconds(point.localTicks).toFixed(3) + '"></label>' +
      '<label class="visual-control"><span>SOURCE / S</span><input type="number" min="0" step="0.001" data-time-remap-field="sourceTicks" data-clip-id="' + esc(clip.id) + '" data-point-id="' + esc(point.id) + '" value="' + ticksToSeconds(point.sourceTicks).toFixed(3) + '"></label>' +
      '<label class="visual-control"><span>SEGMENT</span><select data-time-remap-field="interpolation" data-clip-id="' + esc(clip.id) + '" data-point-id="' + esc(point.id) + '"><option value="linear" ' + ((point.interpolation || "linear") === "linear" ? "selected" : "") + '>LINEAR</option><option value="hold" ' + (point.interpolation === "hold" ? "selected" : "") + '>HOLD</option></select></label>' +
      (remap.points.length > 2 ? '<button data-action="time-remap-remove-point" data-id="' + esc(point.id) + '" data-clip-id="' + esc(clip.id) + '">REMOVE</button>' : '') + '</div>'
    ).join("");
    return '<details class="visual-editor time-remap-controls" open><summary>TIME REMAP · ' + remap.points.length + ' POINTS</summary>' + points +
      '<div class="automation-actions"><button data-action="time-remap-add-point" data-id="' + esc(clip.id) + '">＋ MAP AT PLAYHEAD</button><button data-action="time-remap-reset" data-id="' + esc(clip.id) + '">RESET TO SOURCE SPEED</button></div>' +
      '<small class="visual-hint">Clip time maps to source-media time. Reverse and variable-rate playback are supported; source positions stay inside the selected in/out range.</small></details>';
  }

  function renderColorOperations(clip) {
    const nodes = project.composition.graph.nodes.filter(
      (node) => node.type === "color-adjust" && node.clipId === clip.id,
    );
    const fields = [
      ["BRIGHTNESS", "brightness", 0, 4, 0.01],
      ["CONTRAST", "contrast", 0, 4, 0.01],
      ["SATURATION", "saturation", 0, 4, 0.01],
      ["HUE / °", "hue", -360, 360, 1],
    ];
    const cards = nodes
      .map(
        (node, index) =>
          '<div class="color-node-control"><div class="color-node-head"><b>' +
          esc(node.name || "COLOR / " + (index + 1)) +
          '</b><button data-action="remove-graph-node" data-id="' +
          esc(node.id) +
          '">REMOVE</button></div>' +
          '<div class="visual-grid">' +
          fields
            .map(
              ([label, key, min, max, step]) =>
                '<label class="visual-control"><span>' +
                label +
                '</span><input type="number" data-node-param="' +
                key +
                '" data-node-id="' +
                esc(node.id) +
                '" min="' +
                min +
                '" max="' +
                max +
                '" step="' +
                step +
                '" value="' +
                Number(node.parameters[key] ?? (key === "hue" ? 0 : 1)) +
                '"></label>',
            )
            .join("") +
          "</div></div>",
      )
      .join("");
    const autoColor =
      '<div class="auto-effect-controls"><b>AUTO COLOR RECIPE</b>' +
      '<label class="visual-control"><span>STYLE</span><select id="auto-color-style">' +
      '<option value="warm-memory" ' +
      (autoColorSettings.style === "warm-memory" ? "selected" : "") +
      ">WARM MEMORY</option>" +
      '<option value="cool-signal" ' +
      (autoColorSettings.style === "cool-signal" ? "selected" : "") +
      ">COOL SIGNAL</option>" +
      '<option value="mono-study" ' +
      (autoColorSettings.style === "mono-study" ? "selected" : "") +
      ">MONO STUDY</option>" +
      '<option value="high-energy" ' +
      (autoColorSettings.style === "high-energy" ? "selected" : "") +
      ">HIGH ENERGY</option>" +
      '<option value="soft-document" ' +
      (autoColorSettings.style === "soft-document" ? "selected" : "") +
      ">SOFT DOCUMENT</option></select></label>" +
      '<label class="visual-control"><span>SEED</span><input id="auto-color-seed" type="number" min="0" max="4294967295" step="1" value="' +
      autoColorSettings.seed +
      '"></label>' +
      '<button class="reset-visual" data-action="generate-auto-color-effect" data-id="' +
      esc(clip.id) +
      '">GENERATE EDITABLE COLOR NODE</button>' +
      "<small>Deterministic recipe. The resulting parameters remain editable in GRAPH and Inspector.</small></div>";
    return (
      '<details class="visual-editor color-operations" open><summary>GRAPH OPERATIONS · ' +
      nodes.length +
      "</summary>" +
      (cards ||
        '<small class="visual-hint">No processing nodes on this clip yet. Add one to create an editable source → operation → output path.</small>') +
      '<button class="reset-visual" data-action="add-color-operation" data-id="' +
      esc(clip.id) +
      '">＋ ADD COLOR NODE</button>' +
      autoColor +
      "</details>"
    );
  }

  function renderGraphNodeInspector(node) {
    const position = node.position || { x: 0, y: 0 };
    const positionEditor =
      '<details class="visual-editor graph-position-editor" open><summary>NODE POSITION</summary>' +
      '<div class="visual-grid"><label class="visual-control"><span>X / WORLD</span><input type="number" min="0" max="10000" step="1" data-node-position="x" data-node-id="' +
      esc(node.id) +
      '" value="' +
      Number(position.x) +
      '"></label>' +
      '<label class="visual-control"><span>Y / WORLD</span><input type="number" min="0" max="10000" step="1" data-node-position="y" data-node-id="' +
      esc(node.id) +
      '" value="' +
      Number(position.y) +
      '"></label></div></details>';
    if (node.type === "source") {
      const asset = project.assets.find((item) => item.id === node.assetId);
      return (
        '<div class="inspect graph-inspect"><small>GRAPH NODE / SOURCE</small><h2>' +
        esc(asset ? asset.displayName : "Missing source") +
        "</h2>" +
        prop("MEDIA", (node.mediaType || "video").toUpperCase()) +
        prop(
          "ASSET STATUS",
          asset ? asset.availability.toUpperCase() : "UNRESOLVED",
        ) +
        prop("NODE ID", node.id) +
        positionEditor +
        (asset
          ? '<button class="reset-visual" data-action="select-asset" data-id="' +
            esc(asset.id) +
            '">OPEN SOURCE INSPECTOR</button>'
          : "") +
        "</div>"
      );
    }
    if (node.type === "color-adjust") {
      const clip = allClips().find((item) => item.id === node.clipId);
      const asset =
        clip && project.assets.find((item) => item.id === clip.assetId);
      const fields = [
        ["BRIGHTNESS", "brightness", 0, 4, 0.01],
        ["CONTRAST", "contrast", 0, 4, 0.01],
        ["SATURATION", "saturation", 0, 4, 0.01],
        ["HUE / °", "hue", -360, 360, 1],
      ];
      const parameters = fields
        .map(
          ([label, key, min, max, step]) =>
            '<label class="visual-control"><span>' +
            label +
            '</span><input type="number" data-node-param="' +
            key +
            '" data-node-id="' +
            esc(node.id) +
            '" min="' +
            min +
            '" max="' +
            max +
            '" step="' +
            step +
            '" value="' +
            Number(node.parameters[key] ?? (key === "hue" ? 0 : 1)) +
            '"></label>',
        )
        .join("");
      return (
        '<div class="inspect graph-inspect"><small>GRAPH NODE / COLOR ADJUST</small><h2>' +
        esc(node.name || "COLOR ADJUST") +
        "</h2>" +
        prop("OWNER", asset ? asset.displayName : "Detached clip") +
        prop("PROCESS", "CLIP-LOCAL · VIDEO") +
        (node.generation
          ? prop("GENERATED RECIPE", node.generation.style || "AUTO") +
            prop("REPRODUCIBLE SEED", String(node.generation.seed))
          : "") +
        '<details class="visual-editor" open><summary>COLOR PARAMETERS</summary><div class="visual-grid">' +
        parameters +
        "</div></details>" +
        positionEditor +
        (clip
          ? '<button class="reset-visual" data-action="select-clip" data-id="' +
            esc(clip.id) +
            '">OPEN CLIP INSPECTOR</button>'
          : "") +
        '<button class="reset-visual" data-action="remove-graph-node" data-id="' +
        esc(node.id) +
        '">REMOVE NODE</button></div>'
      );
    }
    return (
      '<div class="inspect graph-inspect"><small>GRAPH NODE / OUTPUT</small><h2>COMPOSITION OUTPUT</h2>' +
      prop("OUTPUT PORTS", "VIDEO · AUDIO") +
      prop(
        "GRAPH STATUS",
        validateGraph(project.composition.graph, project.composition.timeline)
          .valid
          ? "VALID"
          : "INVALID",
      ) +
      positionEditor +
      "</div>"
    );
  }

  function renderGraphEdgeInspector(edge) {
    const nodes = new Map(
      project.composition.graph.nodes.map((node) => [node.id, node]),
    );
    const from = nodes.get(edge.from.nodeId);
    const to = nodes.get(edge.to.nodeId);
    const nodeName = (node) => {
      if (!node) return "Missing node";
      if (node.type === "source") {
        const asset = project.assets.find((item) => item.id === node.assetId);
        return asset ? asset.displayName : "Missing source";
      }
      return (
        node.name ||
        (node.type === "output"
          ? "COMPOSITION OUTPUT"
          : node.type.toUpperCase())
      );
    };
    return (
      '<div class="inspect graph-inspect"><small>GRAPH CONNECTION / TYPED ROUTE</small><h2>' +
      esc(nodeName(from) + " → " + nodeName(to)) +
      "</h2>" +
      prop(
        "OUTPUT",
        (from ? from.type : "unknown").toUpperCase() +
          " / " +
          edge.from.portId.toUpperCase(),
      ) +
      prop(
        "INPUT",
        (to ? to.type : "unknown").toUpperCase() +
          " / " +
          edge.to.portId.toUpperCase(),
      ) +
      prop("CONNECTION ID", edge.id) +
      '<p class="visual-hint">To reconnect, drag any output port to a new input port. This selected connection will be replaced atomically. Invalid type, occupied-input and cycle attempts leave the existing route unchanged.</p>' +
      '<button class="reset-visual" data-action="remove-graph-connection" data-id="' +
      esc(edge.id) +
      '">REMOVE CONNECTION</button>' +
      '<button class="reset-visual" data-action="deselect-graph-edge">DONE / DESELECT</button></div>'
    );
  }

  function renderInspector(view) {
    if (view.activeGraphEdge)
      return renderGraphEdgeInspector(view.activeGraphEdge);
    if (view.activeGraphNode)
      return renderGraphNodeInspector(view.activeGraphNode);
    if (view.activeClip) {
      const clip = view.activeClip;
      const asset = project.assets.find((item) => item.id === clip.assetId);
      const visualEditor =
        asset && asset.kind !== "audio"
          ? renderVisualInspector(clip) + renderAutomationControls(clip) + renderMotionPathControls(clip) + renderColorOperations(clip)
          : "";
      return (
        '<div class="inspect"><small>TIMELINE CLIP / EDITABLE</small><h2>' +
        esc(asset ? asset.displayName : "Unknown source") +
        "</h2>" +
        prop("START", ticksToSeconds(clip.startTicks).toFixed(2) + " s") +
        prop("DURATION", ticksToSeconds(clip.durationTicks).toFixed(2) + " s") +
        prop(
          "SOURCE IN",
          ticksToSeconds(clip.sourceInTicks).toFixed(2) + " s",
        ) +
        '<div class="edit-row"><span>MOVE</span><button data-action="move" data-delta="-1">−1s</button><button data-action="move" data-delta="1">＋1s</button></div>' +
        '<div class="edit-row"><span>TRIM END</span><button data-action="trim" data-delta="-1">−1s</button><button data-action="trim" data-delta="1">＋1s</button></div>' +
        visualEditor +
        renderTimeRemapControls(clip) +
        "</div>"
      );
    }
    if (view.activeAsset) {
      const asset = view.activeAsset;
      return (
        '<div class="inspect"><small>SOURCE ASSET / ' +
        asset.kind.toUpperCase() +
        "</small><h2>" +
        esc(asset.displayName) +
        "</h2>" +
        prop("FORMAT", asset.metadata.mimeType || "UNKNOWN") +
        prop("SIZE", bytes(asset.sourceReference.size)) +
        prop(
          "DIMENSIONS",
          asset.metadata.width
            ? asset.metadata.width + " × " + asset.metadata.height
            : "—",
        ) +
        prop(
          "DURATION",
          asset.metadata.durationTicks
            ? ticksToSeconds(asset.metadata.durationTicks).toFixed(2) + " s"
            : "—",
        ) +
        prop("STATUS", asset.availability.toUpperCase()) +
        (asset.availability === "available"
          ? '<button class="primary wide" data-action="add-asset" data-id="' +
            esc(asset.id) +
            '">ADD TO TIMELINE</button>'
          : "") +
        "</div>"
      );
    }
    return '<div class="empty">Select a graph node, source or timeline clip to inspect its properties.</div>';
  }

  function renderTimeline(view) {
    const rate = project.settings.frameRate;
    const storedTracks = project.composition.timeline.tracks;
    const visualSources = project.assets.filter(
      (asset) => asset.kind === "video" || asset.kind === "image",
    );
    const selectedMontageCount = visualSources.filter((asset) =>
      montageAssetIds.has(asset.id),
    ).length;
    const montageScope = selectedMontageCount
      ? selectedMontageCount + " SELECTED"
      : visualSources.length + " AVAILABLE";
    const videoTracks = storedTracks.filter((track) => track.kind === "video");
    const montageTrackIndex = Math.max(
      0,
      Math.min(videoTracks.length - 1, montageSettings.videoTrackIndex),
    );
    const montageTrackOptions = videoTracks
      .map(
        (track, index) =>
          '<option value="' +
          index +
          '" ' +
          (index === montageTrackIndex ? "selected" : "") +
          ">" +
          esc(track.name.toUpperCase()) +
          "</option>",
      )
      .join("");
    const placeTracks = placementTracksFor(view.activeAsset);
    const placementTrack = preferredPlacementTrack(view.activeAsset);
    if (placementTrack) timelinePlacementTrackId = placementTrack.id;
    const placementOptions = placeTracks
      .map(
        (track) =>
          '<option value="' +
          esc(track.id) +
          '" ' +
          (placementTrack && track.id === placementTrack.id ? "selected" : "") +
          ">" +
          esc(track.name.toUpperCase()) +
          "</option>",
      )
      .join("");
    const placeAsset = view.activeAsset
      ? '<div class="timeline-place-controls">' +
        (placeTracks.length > 1
          ? '<label class="timeline-place-track"><span>PLACE ON</span><select id="timeline-place-track">' +
            placementOptions +
            "</select></label>"
          : "") +
        '<button class="place-active-source" data-action="place-active-asset">＋ PLACE AT PLAYHEAD</button></div>'
      : "";
    // Video tracks are stored bottom-to-top for compositing; show the top layer first.
    const displayTracks = videoTracks
      .slice()
      .reverse()
      .concat(storedTracks.filter((track) => track.kind === "audio"));
    const sharedLaneWidth = Math.max(
      300,
      ticksToSeconds(view.timelineEndTicks) * timelineZoom + 160,
    );
    const tickStep = timelineZoom * 5;
    const tracks = displayTracks
      .map((track) => {
        const width = sharedLaneWidth;
        const ticks = Array.from(
          { length: Math.ceil(width / tickStep) },
          (_, index) =>
            '<span class="tick" style="left:' +
            index * tickStep +
            'px">' +
            String(index * 5).padStart(2, "0") +
            "s</span>",
        ).join("");
        const clips = track.clips
          .map((clip) => {
            const asset = project.assets.find(
              (item) => item.id === clip.assetId,
            );
            const generated =
              clip.generation && clip.generation.generatorId === "auto-montage";
            const automationRails = (project.composition.automationLanes || [])
              .filter((lane) => lane.ownerId === clip.id && Array.isArray(lane.points))
              .map((lane, laneIndex) => {
                const markers = lane.points.map((point) => {
                  const projectTicks = lane.timeDomain === "clip" ? clip.startTicks + point.time : point.time;
                  if (projectTicks < clip.startTicks || projectTicks > clip.startTicks + clip.durationTicks) return "";
                  return '<span class="automation-keyframe-marker ' + (point.id === activeAutomationPointId ? "selected" : "") + '" data-automation-point="' + esc(point.id) + '" data-id="' + esc(point.id) + '" data-lane-id="' + esc(lane.id) + '" data-clip-id="' + esc(clip.id) + '" data-action="select-automation-point" role="button" tabindex="0" aria-label="Automation keyframe at ' + ticksToSeconds(projectTicks).toFixed(3) + ' seconds" style="left:' + (ticksToSeconds(projectTicks) * timelineZoom) + 'px"></span>';
                }).join("");
                return '<div class="automation-timeline-rail" data-automation-lane="' + esc(lane.id) + '" title="' + esc(lane.targetId + " · " + lane.timeDomain) + '" style="top:' + (48 + laneIndex * 13) + 'px">' + markers + '</div>';
              }).join("");
            const clipMotionPath = (project.composition.motionPaths || []).find(path => path.ownerId === clip.id);
            const motionPathRails = clipMotionPath ? '<div class="motion-path-timeline-rail" title="MOTION PATH" style="top:' + (48 + (project.composition.automationLanes || []).filter(lane => lane.ownerId === clip.id).length * 13) + 'px">' + clipMotionPath.points.map(point => {
              const projectTicks = clipMotionPath.timeDomain === "clip" ? clip.startTicks + point.time : point.time;
              return '<span class="motion-path-keyframe-marker ' + (point.id === activeMotionPathPointId ? "selected" : "") + '" data-action="motion-path-select-point" data-id="' + esc(point.id) + '" data-path-id="' + esc(clipMotionPath.id) + '" role="button" tabindex="0" aria-label="Motion path anchor at ' + ticksToSeconds(projectTicks).toFixed(3) + ' seconds" style="left:' + (ticksToSeconds(projectTicks) * timelineZoom) + 'px"></span>';
            }).join("") + '</div>' : "";
            const candidate =
              generated && Number.isInteger(clip.generation.candidateIndex)
                ? " · CANDIDATE " +
                  String(clip.generation.candidateIndex + 1).padStart(2, "0")
                : "";
            return (
              '<button draggable="true" data-drag-clip="' +
              esc(clip.id) +
              '" data-action="select-clip" data-id="' +
              esc(clip.id) +
              '" data-clip-start="' +
              clip.startTicks +
              '" class="clip ' +
              (activeClipId === clip.id ? "clip-active " : "") +
              (generated ? "clip-generated" : "") +
              '" title="' +
              esc(
                (asset ? asset.displayName : "Missing source") +
                  (generated
                    ? " · AUTO MONTAGE · SEED " +
                      clip.generation.seed +
                      candidate
                    : ""),
              ) +
              '" style="left:' +
              ticksToSeconds(clip.startTicks) * timelineZoom +
              "px;width:" +
              Math.max(70, ticksToSeconds(clip.durationTicks) * timelineZoom) +
              'px">' +
              '<span class="clip-move-handle" data-clip-handle="move" aria-label="Move clip"></span>' +
              '<span class="clip-content"><b>' +
              esc(asset ? asset.displayName : "Missing source") +
              "</b><small>" +
              ticksToSeconds(clip.durationTicks).toFixed(1) +
              "s" +
              (generated ? " · AUTO" : "") +
              "</small></span>" +
              '<span class="clip-trim-handle" data-clip-handle="trim-end" aria-label="Trim clip end"></span></button>' + automationRails + motionPathRails
            );
          })
          .join("");
        const layerIndex =
          track.kind === "video"
            ? videoTracks.findIndex((item) => item.id === track.id) + 1
            : 0;
        return (
          '<div class="track-row ' +
          (track.kind === "video" ? "video-layer-row" : "audio-track-row") +
          '" data-track-kind="' +
          track.kind +
          '">' +
          '<div class="track-name"><i class="' +
          track.kind +
          '"></i><span>' +
          esc(track.name) +
          (track.kind === "video"
            ? "<small>LAYER " + String(layerIndex).padStart(2, "0") + "</small>"
            : "") +
          "</span></div>" +
          '<div class="lane" data-track-id="' +
          esc(track.id) +
          '" data-track-kind="' +
          track.kind +
          '" style="min-width:' +
          width +
          "px;background-size:" +
          tickStep +
          'px 100%;min-height:' +
          (48 + Math.max(0, ...track.clips.map(clip => ((project.composition.automationLanes || []).filter(lane => lane.ownerId === clip.id).length + ((project.composition.motionPaths || []).some(path => path.ownerId === clip.id) ? 1 : 0)))) * 13) +
          'px">' +
          ticks +
          '<span class="timeline-playhead" style="left:' +
          ticksToSeconds(playheadTicks) * timelineZoom +
          'px"></span>' +
          clips +
          (track.clips.length
            ? ""
            : '<span class="lane-empty">PLACE A SOURCE HERE OR USE THE MEDIA PANEL</span>') +
          "</div></div>"
        );
      })
      .join("");
    const candidateCount = Math.max(
      1,
      Math.min(4, montageSettings.candidateCount || 1),
    );
    const candidateOptions = [1, 2, 3, 4]
      .map(
        (count) =>
          '<option value="' +
          count +
          '" ' +
          (candidateCount === count ? "selected" : "") +
          ">" +
          count +
          (count === 1 ? " CANDIDATE" : " CANDIDATES") +
          "</option>",
      )
      .join("");
    const candidateBranching = candidateCount > 1;
    return (
      '<section class="panel timeline" data-focused="' +
      (compactPanel === "timeline") +
      '">' +
      '<div class="timeline-titlebar"><div class="timeline-heading-group">' +
      heading(
        "05",
        "TIMELINE",
        rate.numerator +
          "/" +
          rate.denominator +
          " FPS · " +
          project.settings.canvas.width +
          " × " +
          project.settings.canvas.height,
      ) +
      placeAsset +
      '<button class="add-video-layer" data-action="add-video-track">＋ VIDEO LAYER</button></div>' +
      '<details class="timeline-auto-tools" ' +
      (montageToolsOpen ? "open" : "") +
      "><summary>AUTO MONTAGE · " +
      esc(montageScope) +
      "</summary>" +
      '<div class="timeline-auto-controls">' +
      '<label><span>RHYTHM</span><select id="montage-style">' +
      '<option value="steady" ' +
      (montageSettings.style === "steady" ? "selected" : "") +
      ">STEADY</option>" +
      '<option value="balanced" ' +
      (montageSettings.style === "balanced" ? "selected" : "") +
      ">BALANCED</option>" +
      '<option value="rapid" ' +
      (montageSettings.style === "rapid" ? "selected" : "") +
      ">RAPID</option>" +
      '<option value="long" ' +
      (montageSettings.style === "long" ? "selected" : "") +
      ">LONG</option></select></label>" +
      '<label><span>DURATION / S</span><input id="montage-duration" type="number" min="5" max="120" step="1" value="' +
      montageSettings.durationSeconds +
      '"></label>' +
      '<label><span>BATCH SEED</span><input id="montage-seed" type="number" min="0" max="4294967295" step="1" value="' +
      montageSettings.seed +
      '"></label>' +
      '<label><span>VIDEO LAYER</span><select id="montage-track">' +
      montageTrackOptions +
      "</select></label>" +
      '<label><span>CANDIDATES</span><select id="montage-candidates">' +
      candidateOptions +
      "</select></label>" +
      '<label class="montage-new-realisation"><input id="montage-new-realisation" type="checkbox" ' +
      (candidateBranching
        ? "checked disabled"
        : montageSettings.createRealisation
          ? "checked"
          : "") +
      "><span>" +
      (candidateBranching
        ? "EACH CANDIDATE BECOMES A SEPARATE REALISATION"
        : "CREATE A SEPARATE REALISATION") +
      "</span></label>" +
      '<button data-action="generate-auto-montage" ' +
      (visualSources.length ? "" : "disabled") +
      ">GENERATE " +
      (candidateCount > 1
        ? candidateCount + " EDITABLE CANDIDATES"
        : "EDITABLE CUTS") +
      "</button>" +
      "<small>Marked MEDIA sources are used; otherwise all visual sources are included. Every candidate uses a reproducible derived seed and remains an independent, editable realisation. Source assets are shared, not duplicated or flattened.</small>" +
      "</div></details></div>" +
      '<div class="timeline-transport"><button data-action="start">⟲ START</button>' +
      '<button data-action="toggle-playback" ' +
      (view.totalClips ? "" : "disabled") +
      ">" +
      (isPlaying ? "PAUSE" : "PLAY") +
      "</button>" +
      '<output id="timecode">' +
      formatTimecode(playheadTicks, rate) +
      "</output>" +
      '<input id="playhead" aria-label="Timeline playhead" type="range" min="0" max="' +
      view.timelineEndTicks +
      '" step="' +
      frameDurationTicks(rate) +
      '" value="' +
      Math.min(playheadTicks, view.timelineEndTicks) +
      '">' +
      '<span id="timeline-duration">' +
      ticksToSeconds(view.timelineEndTicks).toFixed(2) +
      " s</span>" +
      '<div class="timeline-zoom"><button data-action="timeline-fit" aria-label="Fit all timeline content">FIT</button>' +
      '<button data-action="timeline-center" aria-label="Center timeline on playhead">CENTER</button>' +
      '<button data-action="zoom-out" aria-label="Zoom timeline out">−</button><output>' +
      timelineZoom +
      " px/s</output>" +
      '<button data-action="zoom-in" aria-label="Zoom timeline in">＋</button></div></div>' +
      '<div class="tracks">' +
      tracks +
      "</div></section>"
    );
  }

  function render(resumePlayback) {
    const view = derive();
    lastPreviewKey =
      (view.previewAsset ? view.previewAsset.id : "none") +
      "|" +
      (view.previewClip ? view.previewClip.id : "source");
    const previousTimeline = root.querySelector(".timeline");
    if (previousTimeline && !nextTimelineScroll) {
      timelineScrollLeft = previousTimeline.scrollLeft;
      timelineScrollTop = previousTimeline.scrollTop;
    }
    const previousMontageTools =
      previousTimeline &&
      previousTimeline.querySelector(".timeline-auto-tools");
    if (previousMontageTools) montageToolsOpen = previousMontageTools.open;
    root.querySelector(".shell")?.remove();
    const savedOptions = saved
      .map(
        (item) =>
          '<option value="' +
          esc(item.id) +
          '">' +
          esc(item.name) +
          "</option>",
      )
      .join("");
    const realisationOptions = project.realisations
      .map(
        (item) =>
          '<option value="' +
          esc(item.id) +
          '" ' +
          (item.id === project.activeRealisationId ? "selected" : "") +
          ">" +
          esc(item.name) +
          "</option>",
      )
      .join("");
    const shell = document.createElement("main");
    shell.className = "shell";
    shell.innerHTML =
      '<header class="topbar"><div class="brand"><b>ELI</b><span>LAB / VIDEO EDITOR</span></div>' +
      '<div class="actions"><input aria-label="Project name" class="project-name" id="project-name" value="' +
      esc(project.name) +
      '">' +
      '<select id="realisation-select" aria-label="Active realisation">' +
      realisationOptions +
      "</select>" +
      '<button class="primary" data-action="create-realisation" ' +
      (busy ? "disabled" : "") +
      ">＋ VARIATION</button>" +
      '<button data-action="toggle-compare" ' +
      (project.realisations.length < 2 ? "disabled" : "") +
      ">" +
      (compareEnabled ? "EXIT A/B" : "A/B COMPARE") +
      "</button>" +
      '<button data-action="undo" ' +
      (!store.canUndo ? "disabled" : "") +
      ">UNDO</button>" +
      '<button data-action="redo" ' +
      (!store.canRedo ? "disabled" : "") +
      ">REDO</button>" +
      '<select id="open-saved" aria-label="Open local project"><option value="">OPEN LOCAL</option>' +
      savedOptions +
      "</select>" +
      '<button class="primary" data-action="save" ' +
      (busy ? "disabled" : "") +
      ">SAVE</button>" +
      '<button data-action="export">EXPORT JSON</button><button data-action="open-json">OPEN JSON</button></div>' +
      '<div class="local"><i></i> LOCAL ONLY</div></header>' +
      '<nav class="workspace-tabs" aria-label="Workspace panels">' +
      [
        ["media", "MEDIA"],
        ["viewer", "VIEWER"],
        ["graph", "GRAPH"],
        ["inspector", "INSPECTOR"],
        ["timeline", "TIMELINE"],
      ]
        .map(
          ([panel, label]) =>
            '<button data-action="set-workspace-panel" data-panel="' +
            panel +
            '" aria-pressed="' +
            (compactPanel === panel) +
            '" class="' +
            (compactPanel === panel ? "active" : "") +
            '">' +
            label +
            "</button>",
        )
        .join("") +
      "</nav>" +
      '<section class="workspace" data-active-panel="' +
      compactPanel +
      '">' +
      renderMediaBin(view) +
      '<section class="center">' +
      renderViewer(view) +
      renderGraph(view) +
      "</section>" +
      '<aside class="panel inspector">' +
      heading(
        "04",
        "INSPECTOR",
        view.activeGraphEdge
          ? "CONNECTION"
          : view.activeGraphNode
            ? "GRAPH NODE"
            : view.activeClip
              ? "CLIP"
              : view.activeAsset
                ? "SOURCE"
                : "—",
      ) +
      renderInspector(view) +
      '<div class="unfixed"><small>UNFIXED / PRINCIPLE 01</small><b>IDENTITY ≠ REALISATION</b><p>Source material remains intact. Every edit is an interpretation, not an overwrite.</p></div></aside>' +
      "</section>" +
      renderTimeline(view) +
      '<footer class="status"><span id="status-message">' +
      esc(message) +
      "</span><span>" +
      project.assets.length +
      " SOURCES · " +
      view.totalClips +
      " CLIPS</span><span>SCHEMA " +
      project.schemaVersion +
      ".0</span></footer>";
    root.insertBefore(shell, importInput);
    if (viewerResizeObserver) {
      viewerResizeObserver.disconnect();
      const stage = root.querySelector(".viewer .stage");
      if (stage) {
        viewerResizeObserver.observe(stage);
        const canvas = stage.querySelector("canvas.composition-canvas");
        if (canvas) viewerResizeObserver.observe(canvas);
      }
    }
    syncViewer(view, Boolean(resumePlayback));
    requestAnimationFrame(() => {
      const timeline = root.querySelector(".timeline");
      if (timeline) {
        if (nextTimelineScroll) {
          timelineScrollLeft = nextTimelineScroll.left;
          timelineScrollTop = nextTimelineScroll.top;
          nextTimelineScroll = null;
        }
        timeline.scrollLeft = timelineScrollLeft;
        timeline.scrollTop = timelineScrollTop;
      }
      if (graphFitPending) {
        graphFitPending = false;
        fitGraphViewport();
      }
    });
  }

  function seekMedia(media, target, resumePlayback) {
    if (!media || !Number.isFinite(target)) return;
    const seek = () => {
      if (Math.abs(media.currentTime - target) > 0.2) {
        try {
          media.currentTime = target;
        } catch (_) {}
      }
      if (resumePlayback && typeof media.play === "function")
        void media.play().catch(() => {});
    };
    if (media.readyState >= 1) seek();
    else media.addEventListener("loadedmetadata", seek, { once: true });
  }

  function visualElementFor(layer, canvasId) {
    const runtime = files.get(layer.asset.id);
    if (!runtime) return null;
    const key = canvasId + ":" + layer.clip.id;
    const current = visualElements.get(key);
    if (current && current.objectUrl === runtime.objectUrl) return current;
    if (current && current.kind === "video") {
      current.element.pause();
      current.element.removeAttribute("src");
      current.element.load();
    }
    let element;
    if (layer.asset.kind === "image") {
      element = new Image();
      element.onload = () => drawCurrentCompositions();
      element.src = runtime.objectUrl;
      visualElements.set(key, {
        element,
        kind: "image",
        objectUrl: runtime.objectUrl,
        assetId: layer.asset.id,
      });
    } else if (layer.asset.kind === "video") {
      element = document.createElement("video");
      element.muted = true;
      element.playsInline = true;
      element.preload = "auto";
      element.onloadeddata = () => drawCurrentCompositions();
      element.onseeked = () => {
        if (!isPlaying) drawCurrentCompositions();
      };
      element.src = runtime.objectUrl;
      element.load();
      visualElements.set(key, {
        element,
        kind: "video",
        objectUrl: runtime.objectUrl,
        assetId: layer.asset.id,
      });
    } else {
      return null;
    }
    return visualElements.get(key);
  }

  function drawCompositionCanvas(canvasId, layers, playbackActive, usedKeys) {
    const canvas = root.querySelector("#" + canvasId);
    if (!canvas) return;
    const width = project.settings.canvas.width;
    const height = project.settings.canvas.height;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return;
    context.fillStyle = "#0b0d0d";
    context.fillRect(0, 0, width, height);

    for (const layer of layers) {
      const entry = visualElementFor(layer, canvasId);
      if (!entry) continue;
      usedKeys.add(canvasId + ":" + layer.clip.id);
      const element = entry.element;
      let sourceWidth = 0;
      let sourceHeight = 0;
      if (entry.kind === "video") {
        const targetTime = ticksToSeconds(layer.sourceTimeTicks);
        const rate = layer.clip.playbackRate || {
          numerator: 1,
          denominator: 1,
        };
        const playbackRate = rate.numerator / rate.denominator;
        if (
          Number.isFinite(playbackRate) &&
          playbackRate > 0 &&
          element.playbackRate !== playbackRate
        ) {
          try {
            element.playbackRate = playbackRate;
          } catch (_) {}
        }
        if (element.readyState >= 1 && !element.seeking) {
          const tolerance = playbackActive ? 0.65 : 0.015;
          if (Math.abs(element.currentTime - targetTime) > tolerance) {
            try {
              element.currentTime = targetTime;
            } catch (_) {}
          }
        }
        if (playbackActive) {
          if (element.paused && element.readyState >= 2)
            void element.play().catch(() => {});
        } else if (!element.paused) {
          element.pause();
        }
        sourceWidth = element.videoWidth;
        sourceHeight = element.videoHeight;
      } else {
        sourceWidth = element.naturalWidth;
        sourceHeight = element.naturalHeight;
      }
      if (sourceWidth <= 0 || sourceHeight <= 0) continue;
      const visual = layer.visual || normalizeClipVisual(layer.clip.visual);
      const sourceX = sourceWidth * visual.cropLeft;
      const sourceY = sourceHeight * visual.cropTop;
      const geometry = calculateClipDrawSize(width, height, sourceWidth, sourceHeight, visual);
      const { croppedWidth, croppedHeight, drawWidth, drawHeight } = geometry;

      context.save();
      context.globalAlpha = visual.opacity;
      const filters = (layer.operations || []).map((operation) => {
        const p = operation.parameters || {};
        return (
          "brightness(" +
          (p.brightness ?? 1) +
          ") contrast(" +
          (p.contrast ?? 1) +
          ") saturate(" +
          (p.saturation ?? 1) +
          ") hue-rotate(" +
          (p.hue ?? 0) +
          "deg)"
        );
      });
      if ("filter" in context)
        context.filter = filters.length ? filters.join(" ") : "none";
      try {
        context.globalCompositeOperation = visual.blendMode;
      } catch (_) {
        context.globalCompositeOperation = "source-over";
      }
      context.translate(width / 2 + visual.x, height / 2 + visual.y);
      context.rotate((visual.rotation * Math.PI) / 180);
      context.scale(visual.scaleX, visual.scaleY);
      context.drawImage(
        element,
        sourceX,
        sourceY,
        croppedWidth,
        croppedHeight,
        -drawWidth / 2,
        -drawHeight / 2,
        drawWidth,
        drawHeight,
      );
      context.restore();
    }
  }

  function drawCompositions(view, playbackActive) {
    const usedKeys = new Set();
    drawCompositionCanvas(
      "editor-compositor",
      view.evaluation.video,
      playbackActive,
      usedKeys,
    );
    if (view.compareEvaluation) {
      drawCompositionCanvas(
        "editor-compare-compositor",
        view.compareEvaluation.video,
        playbackActive,
        usedKeys,
      );
    }
    for (const [key, entry] of visualElements) {
      if (entry.kind === "video" && !usedKeys.has(key) && !entry.element.paused)
        entry.element.pause();
    }
  }

  function drawCurrentCompositions() {
    if (
      !root.querySelector("#editor-compositor") &&
      !root.querySelector("#editor-compare-compositor")
    )
      return;
    drawCompositions(derive(), isPlaying);
  }

  function syncViewer(view, resumePlayback) {
    drawCompositions(view, Boolean(resumePlayback) || isPlaying);
    syncViewerTransformOverlay();
    const primary = root.querySelector(
      "#editor-preview-video, #editor-preview-audio",
    );
    const compare = root.querySelector(
      "#editor-compare-video, #editor-compare-audio",
    );
    seekMedia(primary, view.previewSourceTime, resumePlayback);
    seekMedia(compare, view.comparePreviewSourceTime, resumePlayback);
    if (primary && view.previewClip) {
      primary.addEventListener("timeupdate", () =>
        updatePlayheadFromSource(view.previewClip, primary.currentTime),
      );
    }
  }

  function stopPlayback() {
    isPlaying = false;
    if (playbackFrameId !== null) cancelAnimationFrame(playbackFrameId);
    playbackFrameId = null;
    for (const entry of visualElements.values()) {
      if (entry.kind === "video") entry.element.pause();
    }
    refreshTransport();
    drawCurrentCompositions();
  }

  function playbackFrame(now) {
    if (!isPlaying) return;
    playheadTicks =
      playbackStartTicks +
      secondsToTicks(Math.max(0, (now - playbackStartTime) / 1000));
    const view = derive();
    if (playheadTicks >= view.timelineEndTicks) {
      playheadTicks = view.timelineEndTicks;
      stopPlayback();
      return;
    }
    drawCompositions(view, true);
    refreshTransport();
    playbackFrameId = requestAnimationFrame(playbackFrame);
  }

  function togglePlayback() {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    const view = derive();
    if (playheadTicks >= view.timelineEndTicks) playheadTicks = 0;
    isPlaying = true;
    playbackStartTicks = playheadTicks;
    playbackStartTime = performance.now();
    drawCompositions(view, true);
    refreshTransport();
    playbackFrameId = requestAnimationFrame(playbackFrame);
  }

  function setMessage(text) {
    message = text;
    const node = root.querySelector("#status-message");
    if (node) node.textContent = text;
  }

  function refreshTransport() {
    const timecode = root.querySelector("#timecode");
    const slider = root.querySelector("#playhead");
    const playButton = root.querySelector('[data-action="toggle-playback"]');
    if (timecode)
      timecode.textContent = formatTimecode(
        playheadTicks,
        project.settings.frameRate,
      );
    if (slider)
      slider.value = String(Math.min(playheadTicks, Number(slider.max)));
    if (playButton) playButton.textContent = isPlaying ? "PAUSE" : "PLAY";
    root.querySelectorAll(".timeline-playhead").forEach((marker) => {
      marker.style.left = ticksToSeconds(playheadTicks) * timelineZoom + "px";
    });
  }

  function updatePlayheadFromSource(clip, sourceSeconds) {
    const sourceTicks = secondsToTicks(sourceSeconds);
    const elapsedSourceTicks = Math.max(0, sourceTicks - clip.sourceInTicks);
    const elapsedProjectTicks =
      (elapsedSourceTicks * clip.playbackRate.denominator) /
      clip.playbackRate.numerator;
    playheadTicks = Math.max(
      clip.startTicks,
      Math.min(
        clip.startTicks + clip.durationTicks,
        Math.round(clip.startTicks + elapsedProjectTicks),
      ),
    );
    const view = derive();
    const previewKey =
      (view.previewAsset ? view.previewAsset.id : "none") +
      "|" +
      (view.previewClip ? view.previewClip.id : "source");
    if (previewKey !== lastPreviewKey) render(true);
    else refreshTransport();
  }

  async function refreshSaved() {
    try {
      saved = await repository.list();
    } catch (_) {
      saved = [];
    }
  }

  function clearRuntime() {
    stopPlayback();
    for (const entry of files.values()) URL.revokeObjectURL(entry.objectUrl);
    files.clear();
    for (const entry of visualElements.values()) {
      if (entry.kind === "video") {
        entry.element.pause();
        entry.element.removeAttribute("src");
        entry.element.load();
      } else {
        entry.element.src = "";
      }
    }
    visualElements.clear();
  }

  function sourceNode(asset) {
    const sources = project.composition.graph.nodes.filter(
      (node) => node.type === "source",
    );
    return {
      id: createId("node"),
      type: "source",
      version: 1,
      assetId: asset.id,
      mediaType: asset.kind === "audio" ? "audio" : "video",
      position: { x: 40, y: 90 + sources.length * 116 },
    };
  }

  function mediaKind(file) {
    if (file.type.startsWith("video/")) return "video";
    if (file.type.startsWith("audio/")) return "audio";
    if (file.type.startsWith("image/")) return "image";
    return undefined;
  }

  function probeImage(url, mimeType) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () =>
        resolve({
          mimeType,
          width: image.naturalWidth,
          height: image.naturalHeight,
          durationTicks: secondsToTicks(5),
        });
      image.onerror = () =>
        reject(new Error("Could not read this image file."));
      image.src = url;
    });
  }

  function probeAV(url, kind, mimeType) {
    return new Promise((resolve, reject) => {
      const media =
        kind === "video" ? document.createElement("video") : new Audio();
      media.preload = "metadata";
      media.onloadedmetadata = () => {
        const durationTicks =
          Number.isFinite(media.duration) && media.duration >= 0
            ? Math.max(secondsToTicks(media.duration), 1)
            : undefined;
        const video = media instanceof HTMLVideoElement ? media : null;
        resolve({
          mimeType,
          ...(durationTicks === undefined ? {} : { durationTicks }),
          ...(video
            ? { width: video.videoWidth, height: video.videoHeight }
            : {}),
        });
        media.removeAttribute("src");
        media.load();
      };
      media.onerror = () =>
        reject(new Error("Could not read metadata from " + kind + " file."));
      media.src = url;
    });
  }

  async function probeMediaFile(file) {
    const kind = mediaKind(file);
    if (!kind)
      throw new Error("Unsupported media type: " + (file.type || file.name));
    const objectUrl = URL.createObjectURL(file);
    try {
      const metadata =
        kind === "image"
          ? await probeImage(objectUrl, file.type)
          : await probeAV(objectUrl, kind, file.type);
      return {
        file,
        objectUrl,
        asset: {
          id: createId("asset"),
          kind,
          displayName: file.name,
          sourceReference: {
            kind: "local-file",
            fileName: file.name,
            size: file.size,
            lastModified: file.lastModified,
          },
          availability: "available",
          metadata,
          createdAt: new Date().toISOString(),
        },
      };
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      throw error;
    }
  }

  async function importFiles(list) {
    busy = true;
    render();
    let count = 0;
    for (const file of Array.from(list)) {
      try {
        const result = await probeMediaFile(file);
        graphFitPending = true;
        store.dispatch({
          type: "add-asset",
          asset: result.asset,
          sourceNode: sourceNode(result.asset),
        });
        files.set(result.asset.id, {
          file: result.file,
          objectUrl: result.objectUrl,
        });
        activeAssetId = result.asset.id;
        activeClipId = null;
        count++;
      } catch (error) {
        setMessage(
          file.name +
            " · " +
            (error instanceof Error ? error.message : "IMPORT FAILED"),
        );
      }
    }
    busy = false;
    if (count)
      setMessage(
        "IMPORTED " + count + " LOCAL SOURCE" + (count === 1 ? "" : "S"),
      );
    render();
  }

  function addToTimeline(asset) {
    const track = preferredPlacementTrack(asset);
    const node = project.composition.graph.nodes.find(
      (item) => item.type === "source" && item.assetId === asset.id,
    );
    if (!track || !node) {
      setMessage("NO COMPATIBLE TRACK OR SOURCE NODE");
      return;
    }
    const duration = Math.max(
      asset.metadata.durationTicks || secondsToTicks(5),
      1,
    );
    const clip = createClip(
      asset.id,
      node.id,
      appendStartTicks(track),
      duration,
    );
    store.dispatch({ type: "add-clip", clip, trackId: track.id });
    activeAssetId = asset.id;
    activeClipId = clip.id;
    timelinePlacementTrackId = track.id;
    compactPanel = "timeline";
    setMessage("SOURCE PLACED ON " + track.name.toUpperCase());
    render();
  }

  async function loadDemoSession() {
    if (project.assets.length || busy) return;
    busy = true;
    render();
    const samples = [
      {
        name: "01 — FORM / INTERRUPTION.svg",
        background: "#c9d7bb",
        ink: "#172019",
        accent: "#ef694f",
        title: "FORM",
        subtitle: "A STUDY IN INTERRUPTION",
        motif: "circle",
      },
      {
        name: "02 — BODY / SIGNAL.svg",
        background: "#d9c8ae",
        ink: "#25211d",
        accent: "#7c8f6c",
        title: "BODY",
        subtitle: "SIGNAL WITHOUT A FIXED SHAPE",
        motif: "bars",
      },
      {
        name: "03 — TRACE / MEMORY.svg",
        background: "#b9c9d0",
        ink: "#17232a",
        accent: "#d4ef73",
        title: "TRACE",
        subtitle: "NOTHING IS REALLY ERASED",
        motif: "rings",
      },
    ];
    try {
      let startTicks = 0;
      graphFitPending = true;
      let firstAssetId = null;
      let firstClipId = null;
      for (let index = 0; index < samples.length; index++) {
        const sample = samples[index];
        const motif =
          sample.motif === "circle"
            ? '<circle cx="760" cy="390" r="220" fill="none" stroke="' +
              sample.accent +
              '" stroke-width="72"/><path d="M160 720 L1180 180" stroke="' +
              sample.ink +
              '" stroke-width="3"/>'
            : sample.motif === "bars"
              ? '<path d="M180 170 H1160 M180 260 H980 M180 350 H1100 M180 440 H840 M180 530 H1120 M180 620 H940" stroke="' +
                sample.accent +
                '" stroke-width="42"/><rect x="820" y="160" width="260" height="470" fill="none" stroke="' +
                sample.ink +
                '" stroke-width="3"/>'
              : '<circle cx="820" cy="390" r="250" fill="none" stroke="' +
                sample.accent +
                '" stroke-width="2"/><circle cx="820" cy="390" r="170" fill="none" stroke="' +
                sample.ink +
                '" stroke-width="2"/><circle cx="820" cy="390" r="90" fill="' +
                sample.accent +
                '"/>';
        const svg =
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="' +
          sample.background +
          '"/>' +
          motif +
          '<text x="92" y="120" fill="' +
          sample.ink +
          '" font-family="Arial,sans-serif" font-size="18" letter-spacing="7">ELI LAB / MATERIAL STUDIES — 2026</text>' +
          '<text x="92" y="600" fill="' +
          sample.ink +
          '" font-family="Arial,sans-serif" font-size="112" font-weight="700" letter-spacing="-5">' +
          sample.title +
          "</text>" +
          '<text x="98" y="646" fill="' +
          sample.ink +
          '" font-family="Arial,sans-serif" font-size="16" letter-spacing="5">' +
          sample.subtitle +
          "</text>" +
          '<text x="1188" y="665" text-anchor="end" fill="' +
          sample.ink +
          '" font-family="Arial,sans-serif" font-size="13" letter-spacing="3">0' +
          (index + 1) +
          " / 03</text></svg>";
        const file = new File([svg], sample.name, {
          type: "image/svg+xml",
          lastModified: Date.now(),
        });
        const result = await probeMediaFile(file);
        const node = {
          id: createId("node"),
          type: "source",
          version: 1,
          assetId: result.asset.id,
          mediaType: "video",
          position: { x: 40, y: 90 + index * 116 },
        };
        store.dispatch({
          type: "add-asset",
          asset: result.asset,
          sourceNode: node,
        });
        files.set(result.asset.id, {
          file: result.file,
          objectUrl: result.objectUrl,
        });
        const videoTrack = project.composition.timeline.tracks.find(
          (track) => track.kind === "video",
        );
        if (!videoTrack) throw new Error("Demo video track is unavailable.");
        const clip = createClip(
          result.asset.id,
          node.id,
          startTicks,
          result.asset.metadata.durationTicks || secondsToTicks(5),
        );
        store.dispatch({ type: "add-clip", clip, trackId: videoTrack.id });
        startTicks += clip.durationTicks;
        if (index === 0) {
          firstAssetId = result.asset.id;
          firstClipId = clip.id;
        }
      }
      store.dispatch({
        type: "rename-project",
        name: "UNFIXED — Material Study 01",
      });
      activeAssetId = firstAssetId;
      activeClipId = firstClipId;
      playheadTicks = 0;
      setMessage(
        "SAMPLE SESSION LOADED · REPLACE OR EXTEND WITH YOUR OWN MATERIAL",
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "COULD NOT LOAD SAMPLE SESSION",
      );
    } finally {
      busy = false;
      render();
    }
  }

  function dropOnTimeline(kind, id, trackId, startTicks) {
    try {
      if (kind === "clip") {
        const sourceTrack = project.composition.timeline.tracks.find((track) =>
          track.clips.some((clip) => clip.id === id),
        );
        const targetTrack = project.composition.timeline.tracks.find(
          (track) => track.id === trackId,
        );
        if (!sourceTrack || !targetTrack)
          throw new Error("Source or target timeline track no longer exists.");
        if (sourceTrack.kind !== targetTrack.kind)
          throw new Error(
            "A clip cannot move between audio and video track types.",
          );
        store.dispatch({ type: "move-clip", clipId: id, trackId, startTicks });
        activeGraphNodeId = null;
        activeGraphEdgeId = null;
        activeClipId = id;
        const clip = allClips().find((item) => item.id === id);
        activeAssetId = clip ? clip.assetId : activeAssetId;
        playheadTicks = startTicks;
        compactPanel = "timeline";
        setMessage(
          "CLIP MOVED TO " +
            targetTrack.name.toUpperCase() +
            " · EDIT REMAINS NON-DESTRUCTIVE",
        );
        render();
        return;
      }
      const asset = project.assets.find((item) => item.id === id);
      const track = project.composition.timeline.tracks.find(
        (item) => item.id === trackId,
      );
      const node = project.composition.graph.nodes.find(
        (item) => item.type === "source" && item.assetId === id,
      );
      if (!asset || !track || !node)
        throw new Error("Dropped source is no longer available.");
      if ((asset.kind === "audio") !== (track.kind === "audio"))
        throw new Error("This source cannot be placed on that track.");
      const duration = Math.max(
        asset.metadata.durationTicks || secondsToTicks(5),
        1,
      );
      const clip = createClip(asset.id, node.id, startTicks, duration);
      store.dispatch({ type: "add-clip", clip, trackId });
      activeGraphNodeId = null;
      activeGraphEdgeId = null;
      activeAssetId = asset.id;
      activeClipId = clip.id;
      timelinePlacementTrackId = track.id;
      compactPanel = "timeline";
      playheadTicks = startTicks;
      setMessage(
        "SOURCE PLACED AT " +
          ticksToSeconds(startTicks).toFixed(2) +
          " S · ORIGINAL SOURCE RETAINED",
      );
      render();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "TIMELINE DROP FAILED",
      );
    }
  }

  async function save() {
    busy = true;
    render();
    try {
      await repository.save(project);
      await refreshSaved();
      setMessage("SAVED TO THIS BROWSER · " + new Date().toLocaleTimeString());
    } catch (error) {
      setMessage(
        (error instanceof Error ? error.message : "SAVE FAILED") +
          " · USE EXPORT JSON AS A PORTABLE COPY",
      );
    } finally {
      busy = false;
      render();
    }
  }

  async function openSaved(id) {
    if (!id) return;
    busy = true;
    render();
    try {
      const stored = await repository.get(id);
      if (!stored) throw new Error("Saved project not found.");
      clearRuntime();
      store.replace(normalizeProjectForReopen(stored));
      activeAssetId = null;
      activeClipId = null;
      setMessage("OPENED · RELINK LOCAL MEDIA TO PREVIEW");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "OPEN FAILED");
    } finally {
      busy = false;
      render();
    }
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(project, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download =
      project.name.trim().replace(/[^a-z0-9-_]+/gi, "-") + ".eliproject.json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage("PROJECT JSON EXPORTED · SOURCE MEDIA STAYS LOCAL");
  }

  async function openJson(file) {
    if (!file) return;
    try {
      const parsed = parseProjectDocument(await file.text());
      clearRuntime();
      store.replace(parsed);
      activeAssetId = null;
      activeClipId = null;
      await repository.save(parsed);
      await refreshSaved();
      setMessage("PROJECT OPENED · RELINK SOURCES TO PREVIEW");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "INVALID PROJECT FILE",
      );
    } finally {
      render();
    }
  }

  async function relink(file) {
    const id = relinkId;
    const existing = project.assets.find((asset) => asset.id === id);
    if (!file || !id || !existing) return;
    try {
      const result = await probeMediaFile(file);
      if (result.asset.kind !== existing.kind) {
        URL.revokeObjectURL(result.objectUrl);
        throw new Error(
          "Selected media type does not match the missing source.",
        );
      }
      const previous = files.get(id);
      if (previous) URL.revokeObjectURL(previous.objectUrl);
      files.set(id, { file: result.file, objectUrl: result.objectUrl });
      store.dispatch({
        type: "relink-asset",
        assetId: id,
        sourceReference: result.asset.sourceReference,
        metadata: result.asset.metadata,
      });
      activeAssetId = id;
      setMessage("SOURCE RELINKED · " + file.name);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "RELINK FAILED");
    } finally {
      relinkId = null;
      render();
    }
  }

  function trim(clip, delta) {
    const next = Math.max(1, clip.durationTicks + secondsToTicks(delta));
    try {
      store.dispatch({
        type: "trim-clip",
        clipId: clip.id,
        durationTicks: next,
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "TRIM FAILED");
    }
  }

  function move(clip, delta) {
    const next = Math.max(0, clip.startTicks + secondsToTicks(delta));
    try {
      store.dispatch({ type: "move-clip", clipId: clip.id, startTicks: next });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "MOVE FAILED");
    }
  }

  function applyGraphViewport() {
    const world = root.querySelector(".graph-world");
    if (!world) return;
    world.style.transform =
      "translate(" +
      graphViewport.x +
      "px," +
      graphViewport.y +
      "px) scale(" +
      graphViewport.zoom +
      ")";
    const label = root.querySelector("[data-graph-zoom-label]");
    if (label) label.textContent = Math.round(graphViewport.zoom * 100) + "%";
    updateGraphWireGeometry();
  }

  function updateGraphWireGeometry() {
    const nodeElements = new Map(
      Array.from(root.querySelectorAll(".graph-node[data-graph-node]")).map(
        (element) => [element.dataset.id, element],
      ),
    );
    root.querySelectorAll(".graph-wire, .graph-wire-hit").forEach((path) => {
      const fromNode = nodeElements.get(path.dataset.fromNode);
      const toNode = nodeElements.get(path.dataset.toNode);
      if (!fromNode || !toNode) return;
      const fromX =
        Number(fromNode.dataset.x) + Number(fromNode.dataset.width || 190);
      const fromY = Number(fromNode.dataset.y) + 48;
      const toX = Number(toNode.dataset.x);
      const toY =
        Number(toNode.dataset.y) +
        (toNode.dataset.nodeType === "output" && path.dataset.toPort === "audio"
          ? 68
          : toNode.dataset.nodeType === "output"
            ? 36
            : 48);
      const bend = Math.max(42, Math.abs(toX - fromX) * 0.42);
      path.setAttribute(
        "d",
        "M " +
          fromX +
          " " +
          fromY +
          " C " +
          (fromX + bend) +
          " " +
          fromY +
          ", " +
          (toX - bend) +
          " " +
          toY +
          ", " +
          toX +
          " " +
          toY,
      );
    });
  }

  function fitGraphViewport() {
    const viewport = root.querySelector(".graph-viewport");
    const nodes = Array.from(
      root.querySelectorAll(".graph-node[data-graph-node]"),
    );
    if (!viewport || !nodes.length) return;
    if (viewport.clientWidth < 10 || viewport.clientHeight < 10) {
      graphFitPending = true;
      return;
    }
    const bounds = nodes.reduce(
      (result, node) => {
        const x = Number(node.dataset.x);
        const y = Number(node.dataset.y);
        const width = Number(node.dataset.width || 190);
        return {
          left: Math.min(result.left, x),
          top: Math.min(result.top, y),
          right: Math.max(result.right, x + width),
          bottom: Math.max(result.bottom, y + 100),
        };
      },
      { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
    );
    const width = Math.max(1, bounds.right - bounds.left + 48);
    const height = Math.max(1, bounds.bottom - bounds.top + 48);
    const zoom = Math.max(
      0.18,
      Math.min(
        1.3,
        Math.min(
          (viewport.clientWidth - 24) / width,
          (viewport.clientHeight - 24) / height,
        ),
      ),
    );
    graphViewport.zoom = zoom;
    graphViewport.x =
      (viewport.clientWidth - width * zoom) / 2 - (bounds.left - 24) * zoom;
    graphViewport.y =
      (viewport.clientHeight - height * zoom) / 2 - (bounds.top - 24) * zoom;
    applyGraphViewport();
  }

  function zoomGraph(factor, clientX, clientY) {
    const viewport = root.querySelector(".graph-viewport");
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    const anchorX = Number.isFinite(clientX)
      ? clientX - rect.left
      : rect.width / 2;
    const anchorY = Number.isFinite(clientY)
      ? clientY - rect.top
      : rect.height / 2;
    const nextZoom = Math.max(0.18, Math.min(1.8, graphViewport.zoom * factor));
    const ratio = nextZoom / graphViewport.zoom;
    graphViewport.x = anchorX - (anchorX - graphViewport.x) * ratio;
    graphViewport.y = anchorY - (anchorY - graphViewport.y) * ratio;
    graphViewport.zoom = nextZoom;
    applyGraphViewport();
  }

  function graphWorldCoordinates(viewport, clientX, clientY) {
    const rect = viewport.getBoundingClientRect();
    return {
      x: (clientX - rect.left - graphViewport.x) / graphViewport.zoom,
      y: (clientY - rect.top - graphViewport.y) / graphViewport.zoom,
    };
  }

  function updateGraphConnectionPreview(clientX, clientY) {
    if (!graphPointer || graphPointer.kind !== "connect") return;
    const viewport = root.querySelector(".graph-viewport");
    const svg = root.querySelector(".graph-wires");
    const sourceElement = root.querySelector(
      '.graph-node[data-id="' + CSS.escape(graphPointer.from.nodeId) + '"]',
    );
    if (!viewport || !svg || !sourceElement) return;
    if (!graphPointer.preview) {
      graphPointer.preview = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
      graphPointer.preview.setAttribute("class", "graph-wire-preview");
      svg.appendChild(graphPointer.preview);
    }
    const startX =
      Number(sourceElement.dataset.x) +
      Number(sourceElement.dataset.width || 190);
    const startY = Number(sourceElement.dataset.y) + 48;
    const end = graphWorldCoordinates(viewport, clientX, clientY);
    const bend = Math.max(42, Math.abs(end.x - startX) * 0.42);
    graphPointer.preview.setAttribute(
      "d",
      "M " +
        startX +
        " " +
        startY +
        " C " +
        (startX + bend) +
        " " +
        startY +
        ", " +
        (end.x - bend) +
        " " +
        end.y +
        ", " +
        end.x +
        " " +
        end.y,
    );
  }

  function removeGraphConnectionPreview(interaction) {
    if (interaction && interaction.preview && interaction.preview.parentNode) {
      interaction.preview.parentNode.removeChild(interaction.preview);
    }
  }

  function timelineFrameSnap(ticks) {
    const frameTicks = frameDurationTicks(project.settings.frameRate);
    return Math.max(0, Math.round(ticks / frameTicks) * frameTicks);
  }

  function clearTimelinePointerPreview(interaction) {
    if (!interaction) return;
    if (interaction.preview && interaction.preview.parentNode)
      interaction.preview.parentNode.removeChild(interaction.preview);
    if (interaction.element) {
      interaction.element.style.opacity = "";
      if (interaction.kind === "move") {
        interaction.element.style.left = interaction.originalLeft + "px";
      } else if (interaction.kind === "trim-end") {
        interaction.element.style.width = interaction.originalWidth + "px";
      }
    }
  }

  root.addEventListener("pointerdown", (event) => {
    const marker = event.target.closest(".automation-keyframe-marker[data-automation-point]");
    if (!marker || event.button !== 0) return;
    const lane = (project.composition.automationLanes || []).find(item => item.id === marker.dataset.laneId);
    const point = lane && lane.points.find(item => item.id === marker.dataset.automationPoint);
    const clip = allClips().find(item => item.id === marker.dataset.clipId);
    if (!lane || !point || !clip) return;
    event.preventDefault();
    activeClipId = clip.id;
    activeAutomationLaneId = lane.id;
    activeAutomationPointId = point.id;
    automationPointer = { marker, laneId: lane.id, pointId: point.id, clipId: clip.id, startX: event.clientX, originalTime: point.time, nextTime: point.time, moved: false };
    marker.setPointerCapture?.(event.pointerId);
  });
  window.addEventListener("pointermove", (event) => {
    if (!automationPointer) return;
    const interaction = automationPointer;
    const dx = event.clientX - interaction.startX;
    if (Math.abs(dx) > 3) interaction.moved = true;
    if (!interaction.moved) return;
    if (event.cancelable) event.preventDefault();
    const lane = (project.composition.automationLanes || []).find(item => item.id === interaction.laneId);
    const clip = allClips().find(item => item.id === interaction.clipId);
    if (!lane || !clip) return;
    const frameTicks = frameDurationTicks(project.settings.frameRate);
    const deltaTicks = Math.round((dx / timelineZoom) * Core.TICKS_PER_SECOND);
    const minTime = lane.timeDomain === "clip" ? 0 : clip.startTicks;
    const maxTime = lane.timeDomain === "clip" ? clip.durationTicks : clip.startTicks + clip.durationTicks;
    interaction.nextTime = Math.max(minTime, Math.min(maxTime, Math.round((interaction.originalTime + deltaTicks) / frameTicks) * frameTicks));
    const projectTicks = lane.timeDomain === "clip" ? clip.startTicks + interaction.nextTime : interaction.nextTime;
    interaction.marker.style.left = ticksToSeconds(projectTicks) * timelineZoom + "px";
  });
  window.addEventListener("pointerup", () => {
    const interaction = automationPointer;
    automationPointer = null;
    if (!interaction || !interaction.moved) return;
    const lane = (project.composition.automationLanes || []).find(item => item.id === interaction.laneId);
    const point = lane && lane.points.find(item => item.id === interaction.pointId);
    if (!lane || !point) return render();
    try {
      store.dispatch({ type: "set-automation-point", laneId: lane.id, point: { ...point, time: interaction.nextTime } });
      activeAutomationLaneId = lane.id;
      activeAutomationPointId = point.id;
      setMessage("AUTOMATION KEYFRAME RETIMED");
    } catch (error) { setMessage(error instanceof Error ? error.message : "KEYFRAME RETIME FAILED"); render(); }
  });
  window.addEventListener("pointercancel", () => { if (automationPointer) { automationPointer = null; render(); } });

  root.addEventListener("pointerdown", (event) => {
    const timeline = event.target.closest(".timeline");
    const handle = event.target.closest(".clip-move-handle, .clip-trim-handle");
    if (!timeline || !handle || event.button !== 0) return;
    const clipElement = handle.closest(".clip[data-drag-clip]");
    const lane = clipElement && clipElement.closest(".lane[data-track-id]");
    if (!clipElement || !lane) return;
    const clip = allClips().find(
      (item) => item.id === clipElement.dataset.dragClip,
    );
    if (!clip) return;
    const track = project.composition.timeline.tracks.find(
      (item) => item.id === lane.dataset.trackId,
    );
    if (!track) return;
    event.preventDefault();
    timelinePointer = {
      kind: handle.dataset.clipHandle === "trim-end" ? "trim-end" : "move",
      id: clip.id,
      element: clipElement,
      sourceTrackId: track.id,
      sourceTrackKind: track.kind,
      sourceLane: lane,
      clientX: event.clientX,
      startTicks: clip.startTicks,
      durationTicks: clip.durationTicks,
      grabOffsetPx: event.clientX - clipElement.getBoundingClientRect().left,
      originalLeft: Number.parseFloat(clipElement.style.left || "0"),
      originalWidth: Number.parseFloat(clipElement.style.width || "70"),
      moved: false,
      nextStartTicks: clip.startTicks,
      nextDurationTicks: clip.durationTicks,
      targetTrackId: track.id,
    };
  });

  window.addEventListener(
    "pointermove",
    (event) => {
      const interaction = timelinePointer;
      if (!interaction) return;
      const dx = event.clientX - interaction.clientX;
      if (Math.abs(dx) > 3) interaction.moved = true;
      if (!interaction.moved) return;
      if (event.cancelable) event.preventDefault();
      const timelineViewport = root.querySelector(".timeline");
      if (timelineViewport && interaction.kind === "move") {
        const viewportRect = timelineViewport.getBoundingClientRect();
        const edgeSize = 38;
        if (event.clientX < viewportRect.left + edgeSize) {
          timelineViewport.scrollLeft = Math.max(
            0,
            timelineViewport.scrollLeft -
              Math.ceil(
                (edgeSize - (event.clientX - viewportRect.left)) * 0.28,
              ),
          );
        } else if (event.clientX > viewportRect.right - edgeSize) {
          timelineViewport.scrollLeft += Math.ceil(
            (edgeSize - (viewportRect.right - event.clientX)) * 0.28,
          );
        }
        if (event.clientY < viewportRect.top + edgeSize)
          timelineViewport.scrollTop = Math.max(
            0,
            timelineViewport.scrollTop - 6,
          );
        else if (event.clientY > viewportRect.bottom - edgeSize)
          timelineViewport.scrollTop += 6;
      }
      if (interaction.kind === "trim-end") {
        const deltaTicks = Math.round((dx / timelineZoom) * Core.TICKS_PER_SECOND);
        let duration = Math.max(
          frameDurationTicks(project.settings.frameRate),
          timelineFrameSnap(interaction.durationTicks + deltaTicks),
        );
        const clip = allClips().find((item) => item.id === interaction.id);
        const asset =
          clip && project.assets.find((item) => item.id === clip.assetId);
        if (
          asset &&
          asset.kind === "video" &&
          Number.isSafeInteger(asset.metadata.durationTicks)
        ) {
          duration = Math.min(
            duration,
            Math.max(
              frameDurationTicks(project.settings.frameRate),
              timelineFrameSnap(
                asset.metadata.durationTicks - clip.sourceInTicks,
              ),
            ),
          );
        }
        interaction.nextDurationTicks = duration;
        interaction.element.style.width =
          Math.max(70, ticksToSeconds(duration) * timelineZoom) + "px";
        return;
      }
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      const candidateLane = hit && hit.closest(".lane[data-track-id]");
      const candidateTrack = candidateLane
        ? project.composition.timeline.tracks.find(
            (item) => item.id === candidateLane.dataset.trackId,
          )
        : null;
      const lane =
        candidateTrack && candidateTrack.kind === interaction.sourceTrackKind
          ? candidateLane
          : interaction.sourceLane;
      const track =
        lane &&
        project.composition.timeline.tracks.find(
          (item) => item.id === lane.dataset.trackId,
        );
      if (!lane || !track) return;
      interaction.targetTrackId = track.id;
      interaction.targetLane = lane;
      const rect = lane.getBoundingClientRect();
      const left = Math.max(
        0,
        event.clientX - rect.left - interaction.grabOffsetPx,
      );
      const startTicks = timelineFrameSnap(secondsToTicks(left / timelineZoom));
      interaction.nextStartTicks = startTicks;
      if (track.id === interaction.sourceTrackId) {
        interaction.element.style.opacity = "";
        interaction.element.style.left =
          ticksToSeconds(startTicks) * timelineZoom + "px";
        if (interaction.preview && interaction.preview.parentNode)
          interaction.preview.parentNode.removeChild(interaction.preview);
        interaction.preview = null;
      } else {
        interaction.element.style.opacity = "0.35";
        if (!interaction.preview) {
          interaction.preview = document.createElement("div");
          interaction.preview.className = "timeline-drop-preview";
          interaction.preview.textContent = "MOVE CLIP";
          lane.appendChild(interaction.preview);
        } else if (interaction.preview.parentNode !== lane) {
          interaction.preview.parentNode?.removeChild(interaction.preview);
          lane.appendChild(interaction.preview);
        }
        interaction.preview.style.left =
          ticksToSeconds(startTicks) * timelineZoom + "px";
        interaction.preview.style.width = interaction.originalWidth + "px";
      }
    },
    { passive: false },
  );

  window.addEventListener("pointerup", (event) => {
    const interaction = timelinePointer;
    timelinePointer = null;
    if (!interaction) return;
    if (!interaction.moved) {
      clearTimelinePointerPreview(interaction);
      return;
    }
    timelineSuppressClickUntil = performance.now() + 220;
    if (interaction.kind === "trim-end") {
      try {
        store.dispatch({
          type: "trim-clip",
          clipId: interaction.id,
          durationTicks: interaction.nextDurationTicks,
        });
        activeClipId = interaction.id;
        activeGraphNodeId = null;
        activeGraphEdgeId = null;
        setMessage("CLIP END TRIMMED · SOURCE MEDIA RETAINED");
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "TRIM FAILED");
        render();
      }
      return;
    }
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    const candidateLane = hit && hit.closest(".lane[data-track-id]");
    const candidateTrack = candidateLane
      ? project.composition.timeline.tracks.find(
          (item) => item.id === candidateLane.dataset.trackId,
        )
      : null;
    const targetTrackId =
      candidateTrack && candidateTrack.kind === interaction.sourceTrackKind
        ? candidateTrack.id
        : interaction.targetTrackId;
    clearTimelinePointerPreview(interaction);
    dropOnTimeline(
      "clip",
      interaction.id,
      targetTrackId,
      interaction.nextStartTicks,
    );
  });

  window.addEventListener("pointercancel", () => {
    const interaction = timelinePointer;
    timelinePointer = null;
    if (!interaction) return;
    clearTimelinePointerPreview(interaction);
    if (interaction.moved) render();
  });

  root.addEventListener("pointerdown", (event) => {
    const viewport = event.target.closest(".graph-viewport");
    if (!viewport || event.button !== 0) return;
    const port = event.target.closest(".graph-port[data-port-direction]");
    if (port) {
      if (port.dataset.portDirection !== "output") {
        setMessage("START CONNECTIONS FROM AN OUTPUT PORT");
        event.preventDefault();
        return;
      }
      graphPointer = {
        kind: "connect",
        from: { nodeId: port.dataset.nodeId, portId: port.dataset.portId },
        clientX: event.clientX,
        clientY: event.clientY,
        moved: false,
        preview: null,
      };
      event.preventDefault();
      return;
    }
    if (event.target.closest(".graph-wire-hit")) return;
    const node = event.target.closest(".graph-node[data-graph-node]");
    if (node) {
      graphPointer = {
        kind: "node",
        id: node.dataset.id,
        element: node,
        startX: Number(node.dataset.x),
        startY: Number(node.dataset.y),
        clientX: event.clientX,
        clientY: event.clientY,
        moved: false,
      };
    } else {
      graphPointer = {
        kind: "pan",
        clientX: event.clientX,
        clientY: event.clientY,
        panX: graphViewport.x,
        panY: graphViewport.y,
        moved: false,
      };
      event.preventDefault();
    }
  });

  window.addEventListener(
    "pointermove",
    (event) => {
      if (!graphPointer) return;
      const dx = event.clientX - graphPointer.clientX;
      const dy = event.clientY - graphPointer.clientY;
      if (Math.abs(dx) + Math.abs(dy) > 3) graphPointer.moved = true;
      if (!graphPointer.moved) return;
      if (event.cancelable) event.preventDefault();
      if (graphPointer.kind === "connect") {
        updateGraphConnectionPreview(event.clientX, event.clientY);
      } else if (graphPointer.kind === "node") {
        const x = Math.max(
          0,
          Math.min(
            10000,
            Math.round(graphPointer.startX + dx / graphViewport.zoom),
          ),
        );
        const y = Math.max(
          0,
          Math.min(
            10000,
            Math.round(graphPointer.startY + dy / graphViewport.zoom),
          ),
        );
        graphPointer.element.style.left = x + "px";
        graphPointer.element.style.top = y + "px";
        graphPointer.element.dataset.x = String(x);
        graphPointer.element.dataset.y = String(y);
        graphPointer.nextPosition = { x, y };
        updateGraphWireGeometry();
      } else {
        graphViewport.x = graphPointer.panX + dx;
        graphViewport.y = graphPointer.panY + dy;
        applyGraphViewport();
      }
    },
    { passive: false },
  );

  window.addEventListener("pointerup", (event) => {
    const interaction = graphPointer;
    graphPointer = null;
    if (!interaction) return;
    if (interaction.kind === "connect") {
      removeGraphConnectionPreview(interaction);
      if (!interaction.moved) return;
      const target = document.elementFromPoint(event.clientX, event.clientY);
      const port =
        target && target.closest(".graph-port[data-port-direction='input']");
      if (!port) {
        setMessage("CONNECTION CANCELLED · DROP ON A COMPATIBLE INPUT PORT");
        return;
      }
      const from = interaction.from;
      const to = { nodeId: port.dataset.nodeId, portId: port.dataset.portId };
      const selectedEdgeId = activeGraphEdgeId;
      const edgeId = selectedEdgeId || createId("edge");
      try {
        if (selectedEdgeId) {
          store.dispatch({
            type: "reconnect-graph-connection",
            edgeId: selectedEdgeId,
            from,
            to,
          });
          setMessage("CONNECTION REWIRED · ORIGINAL EDGE ID PRESERVED");
        } else {
          store.dispatch({ type: "connect-graph-ports", edgeId, from, to });
          activeGraphEdgeId = edgeId;
          setMessage("TYPED CONNECTION CREATED");
        }
        activeGraphNodeId = null;
        activeAssetId = null;
        activeClipId = null;
        compactPanel = "inspector";
        render();
      } catch (error) {
        setMessage(
          error instanceof Error ? error.message : "CONNECTION REJECTED",
        );
      }
      return;
    }
    if (
      interaction.kind !== "node" ||
      !interaction.moved ||
      !interaction.nextPosition
    )
      return;
    activeGraphNodeId = interaction.id;
    activeGraphEdgeId = null;
    graphSuppressedNodeId = interaction.id;
    graphSuppressClickUntil = performance.now() + 180;
    try {
      store.dispatch({
        type: "move-graph-node",
        nodeId: interaction.id,
        position: interaction.nextPosition,
      });
      setMessage("GRAPH NODE MOVED · POSITION SAVED TO THIS REALISATION");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "GRAPH NODE MOVE FAILED",
      );
      render();
    }
  });

  window.addEventListener("pointercancel", () => {
    removeGraphConnectionPreview(graphPointer);
    if (graphPointer && graphPointer.kind === "node" && graphPointer.moved)
      render();
    graphPointer = null;
  });

  root.addEventListener(
    "wheel",
    (event) => {
      if (
        !event.target.closest(".graph-viewport") ||
        !(event.ctrlKey || event.metaKey)
      )
        return;
      event.preventDefault();
      zoomGraph(Math.exp(-event.deltaY * 0.001), event.clientX, event.clientY);
    },
    { passive: false },
  );

  root.addEventListener("click", (event) => {
    if (
      performance.now() < timelineSuppressClickUntil &&
      event.target.closest(".clip")
    )
      return;
    const wire = event.target.closest(".graph-wire-hit[data-edge-id]");
    if (wire) {
      activeGraphEdgeId = wire.dataset.edgeId;
      activeGraphNodeId = null;
      activeAssetId = null;
      activeClipId = null;
      compactPanel = "inspector";
      render();
      return;
    }
    const lane = event.target.closest(".lane[data-track-id]");
    if (
      lane &&
      !event.target.closest(".clip, .automation-keyframe-marker, .motion-path-keyframe-marker") &&
      performance.now() > timelineSuppressClickUntil
    ) {
      const seconds = Math.max(
        0,
        (event.clientX - lane.getBoundingClientRect().left) / timelineZoom,
      );
      const frameTicks = frameDurationTicks(project.settings.frameRate);
      playheadTicks =
        Math.round(secondsToTicks(seconds) / frameTicks) * frameTicks;
      if (isPlaying) {
        playbackStartTicks = playheadTicks;
        playbackStartTime = performance.now();
      }
      drawCurrentCompositions();
      refreshTransport();
      return;
    }
    const button = event.target.closest("[data-action]");
    if (!button || button.disabled) return;
    const action = button.dataset.action;
    const id = button.dataset.id;
    if (action === "import") importInput.click();
    else if (action === "open-json") openInput.click();
    else if (action === "undo") store.undo();
    else if (action === "redo") store.redo();
    else if (action === "save") void save();
    else if (action === "export") exportJson();
    else if (action === "create-realisation") {
      const previousId = project.activeRealisationId;
      compareRealisationId = previousId;
      compareEnabled = true;
      activeClipId = null;
      activeAssetId = null;
      activeGraphNodeId = null;
      try {
        store.dispatch({ type: "create-realisation" });
        setMessage("NEW REALISATION CREATED · SOURCE ASSETS SHARED");
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "COULD NOT CREATE REALISATION",
        );
      }
    } else if (action === "toggle-compare") {
      compareEnabled = !compareEnabled;
      if (compareEnabled && !compareRealisationId) {
        compareRealisationId =
          project.realisations.find(
            (item) => item.id !== project.activeRealisationId,
          )?.id || null;
      }
      render();
    } else if (action === "demo") void loadDemoSession();
    else if (action === "add-video-track") {
      try {
        const existingIds = new Set(
          project.composition.timeline.tracks.map((track) => track.id),
        );
        store.dispatch({ type: "add-video-track" });
        const addedTrack = project.composition.timeline.tracks.find(
          (track) => track.kind === "video" && !existingIds.has(track.id),
        );
        if (addedTrack) timelinePlacementTrackId = addedTrack.id;
        compactPanel = "timeline";
        setMessage("VIDEO LAYER ADDED · NEW LAYER SELECTED FOR PLACEMENT");
        render();
      } catch (error) {
        setMessage(
          error instanceof Error ? error.message : "COULD NOT ADD VIDEO LAYER",
        );
      }
    } else if (action === "toggle-playback") togglePlayback();
    else if (action === "set-workspace-panel") {
      const nextPanel = button.dataset.panel;
      if (
        ["media", "viewer", "graph", "inspector", "timeline"].includes(
          nextPanel,
        )
      ) {
        compactPanel = nextPanel;
        render();
      }
    } else if (action === "zoom-in" || action === "zoom-out") {
      const timeline = root.querySelector(".timeline");
      const oldZoom = timelineZoom;
      const scrollLeft = timeline ? timeline.scrollLeft : timelineScrollLeft;
      const viewportWidth = timeline ? timeline.clientWidth : 0;
      const nextZoom = Math.max(
        10,
        Math.min(160, timelineZoom + (action === "zoom-in" ? 10 : -10)),
      );
      const trackLabelWidth =
        timeline?.querySelector(".track-name")?.getBoundingClientRect().width ||
        112;
      const anchorSeconds = viewportWidth
        ? Math.max(
            0,
            (scrollLeft + viewportWidth * 0.5 - trackLabelWidth) / oldZoom,
          )
        : ticksToSeconds(playheadTicks);
      timelineZoom = nextZoom;
      nextTimelineScroll = {
        left: Math.max(
          0,
          trackLabelWidth + anchorSeconds * nextZoom - viewportWidth * 0.5,
        ),
        top: timeline ? timeline.scrollTop : timelineScrollTop,
      };
      render();
    } else if (action === "timeline-fit") {
      const timeline = root.querySelector(".timeline");
      const view = derive();
      const width = timeline ? timeline.clientWidth : 420;
      const trackLabelWidth =
        timeline?.querySelector(".track-name")?.getBoundingClientRect().width ||
        112;
      const duration = Math.max(1, ticksToSeconds(view.timelineEndTicks));
      timelineZoom = Math.round(
        Math.max(10, Math.min(160, (width - trackLabelWidth - 160) / duration)),
      );
      nextTimelineScroll = {
        left: 0,
        top: timeline ? timeline.scrollTop : timelineScrollTop,
      };
      render();
    } else if (action === "timeline-center") {
      const timeline = root.querySelector(".timeline");
      if (timeline) {
        const labelWidth =
          timeline.querySelector(".track-name")?.getBoundingClientRect()
            .width || 112;
        timelineScrollLeft = Math.max(
          0,
          labelWidth +
            ticksToSeconds(playheadTicks) * timelineZoom -
            timeline.clientWidth / 2,
        );
        timeline.scrollLeft = timelineScrollLeft;
      }
    } else if (action === "graph-zoom-in") zoomGraph(1.15);
    else if (action === "graph-zoom-out") zoomGraph(1 / 1.15);
    else if (action === "graph-fit") fitGraphViewport();
    else if (action === "toggle-montage-asset") {
      if (montageAssetIds.has(id)) montageAssetIds.delete(id);
      else montageAssetIds.add(id);
      render();
    } else if (action === "place-active-asset") {
      const asset = project.assets.find((item) => item.id === activeAssetId);
      const track = preferredPlacementTrack(asset);
      if (asset && track) {
        const frameTicks = frameDurationTicks(project.settings.frameRate);
        const startTicks = Math.max(
          0,
          Math.round(playheadTicks / frameTicks) * frameTicks,
        );
        dropOnTimeline("asset", asset.id, track.id, startTicks);
        timelinePlacementTrackId = track.id;
        compactPanel = "timeline";
        render();
      } else setMessage("SELECT A SOURCE FROM THE MEDIA PANEL FIRST");
    } else if (action === "generate-auto-montage") {
      try {
        const style =
          root.querySelector("#montage-style")?.value || montageSettings.style;
        const durationSeconds = Number(
          root.querySelector("#montage-duration")?.value ||
            montageSettings.durationSeconds,
        );
        const seed = Number(
          root.querySelector("#montage-seed")?.value ?? montageSettings.seed,
        );
        const videoTrackIndex = Number(
          root.querySelector("#montage-track")?.value ??
            montageSettings.videoTrackIndex,
        );
        const candidateCount = Number(
          root.querySelector("#montage-candidates")?.value ??
            montageSettings.candidateCount,
        );
        const createRealisation =
          candidateCount > 1 ||
          root.querySelector("#montage-new-realisation")?.checked !== false;
        montageSettings = {
          style,
          durationSeconds,
          seed,
          videoTrackIndex,
          candidateCount,
          createRealisation,
        };
        const selectedVideoTrack = project.composition.timeline.tracks.filter(
          (item) => item.kind === "video",
        )[videoTrackIndex];
        const trackId = createRealisation
          ? undefined
          : selectedVideoTrack && selectedVideoTrack.id;
        const assetIds = montageAssetIds.size
          ? Array.from(montageAssetIds)
          : project.assets
              .filter(
                (asset) => asset.kind === "video" || asset.kind === "image",
              )
              .map((asset) => asset.id);
        if (
          !Number.isFinite(durationSeconds) ||
          durationSeconds < 5 ||
          durationSeconds > 120
        ) {
          throw new Error(
            "Montage duration must be between 5 and 120 seconds.",
          );
        }
        if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) {
          throw new Error(
            "Montage seed must be an integer between 0 and 4294967295.",
          );
        }
        if (
          !Number.isInteger(candidateCount) ||
          candidateCount < 1 ||
          candidateCount > 4
        ) {
          throw new Error("Choose between 1 and 4 montage candidates.");
        }
        const runId = createId("generation");
        const previousRealisationId = project.activeRealisationId;
        store.dispatch({
          type: "generate-auto-montage",
          runId,
          trackId,
          videoTrackIndex,
          createRealisation,
          candidateCount,
          assetIds,
          style,
          seed,
          targetDurationTicks: secondsToTicks(durationSeconds),
        });
        if (createRealisation) compareRealisationId = previousRealisationId;
        const generated = allClips().filter(
          (clip) => clip.generation && clip.generation.runId === runId,
        );
        if (generated.length) {
          activeClipId = generated[0].id;
          activeAssetId = generated[0].assetId;
          activeGraphNodeId = null;
          activeGraphEdgeId = null;
          playheadTicks = generated[0].startTicks;
        }
        compactPanel = "timeline";
        render();
        setMessage(
          (candidateCount > 1
            ? candidateCount + " EDITABLE CANDIDATE REALISATIONS CREATED · "
            : createRealisation
              ? "NEW REALISATION CREATED · "
              : "AUTO MONTAGE APPENDED · ") +
            generated.length +
            " EDITABLE CLIPS IN ACTIVE CANDIDATE · BATCH SEED " +
            seed,
        );
      } catch (error) {
        setMessage(
          error instanceof Error ? error.message : "AUTO MONTAGE FAILED",
        );
      }
    } else if (action === "generate-auto-color-effect") {
      try {
        const style =
          root.querySelector("#auto-color-style")?.value ||
          autoColorSettings.style;
        const seed = Number(
          root.querySelector("#auto-color-seed")?.value ??
            autoColorSettings.seed,
        );
        autoColorSettings = { style, seed };
        if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) {
          throw new Error(
            "Auto color seed must be an integer between 0 and 4294967295.",
          );
        }
        const nodeId = createId("node");
        store.dispatch({
          type: "generate-auto-color-effect",
          clipId: id,
          nodeId,
          style,
          seed,
        });
        activeGraphNodeId = nodeId;
        activeGraphEdgeId = null;
        activeClipId = id;
        activeAssetId =
          allClips().find((clip) => clip.id === id)?.assetId || activeAssetId;
        compactPanel = "inspector";
        render();
        setMessage(
          "AUTO COLOR NODE GENERATED · " +
            style.toUpperCase() +
            " · SEED " +
            seed,
        );
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "AUTO COLOR GENERATION FAILED",
        );
      }
    } else if (action === "add-color-operation") {
      try {
        graphFitPending = true;
        activeGraphEdgeId = null;
        store.dispatch({ type: "add-color-operation", clipId: id });
        const added = project.composition.graph.nodes
          .filter((node) => node.type === "color-adjust" && node.clipId === id)
          .at(-1);
        if (added) {
          activeGraphNodeId = added.id;
          render();
        }
        setMessage("COLOR NODE ADDED · PROCESSING PATH UPDATED");
      } catch (error) {
        setMessage(
          error instanceof Error ? error.message : "COULD NOT ADD COLOR NODE",
        );
      }
    } else if (action === "remove-graph-node") {
      try {
        if (activeGraphNodeId === id) activeGraphNodeId = null;
        store.dispatch({ type: "remove-graph-node", nodeId: id });
        setMessage("PROCESSING NODE REMOVED · SOURCE PATH PRESERVED");
      } catch (error) {
        setMessage(
          error instanceof Error ? error.message : "COULD NOT REMOVE NODE",
        );
      }
    } else if (action === "remove-graph-connection") {
      try {
        store.dispatch({ type: "remove-graph-connection", edgeId: id });
        if (activeGraphEdgeId === id) activeGraphEdgeId = null;
        setMessage("GRAPH CONNECTION REMOVED");
      } catch (error) {
        setMessage(
          error instanceof Error ? error.message : "CONNECTION REMOVAL FAILED",
        );
      }
    } else if (action === "deselect-graph-edge") {
      activeGraphEdgeId = null;
      render();
    } else if (action === "motion-path-create") {
      try { store.dispatch({ type: "create-motion-path", clipId: id, timeDomain: "clip" }); setMessage("MOTION PATH CREATED"); }
      catch (error) { setMessage(error instanceof Error ? error.message : "MOTION PATH CREATE FAILED"); }
    } else if (action === "motion-path-select-point") {
      activeMotionPathId = button.dataset.pathId;
      activeMotionPathPointId = id;
      const path = (project.composition.motionPaths || []).find(item => item.id === activeMotionPathId);
      if (path) activeClipId = path.ownerId;
      activeGraphNodeId = null; activeGraphEdgeId = null; compactPanel = "inspector"; render();
    } else if (action === "motion-path-add-point") {
      const path = (project.composition.motionPaths || []).find(item => item.id === id);
      const clip = path && allClips().find(item => item.id === path.ownerId);
      if (!path || !clip) return;
      const time = path.timeDomain === "clip" ? Math.max(0, Math.min(clip.durationTicks, playheadTicks - clip.startTicks)) : Math.max(clip.startTicks, Math.min(clip.startTicks + clip.durationTicks, playheadTicks));
      const position = Core.evaluateMotionPath(path, time) || normalizeClipVisual(clip.visual);
      const point = { id: createId("motion-point"), time, x: position.x, y: position.y, interpolation: "cubic" };
      try { store.dispatch({ type: "set-motion-path-point", pathId: path.id, point }); activeMotionPathId = path.id; activeMotionPathPointId = point.id; setMessage("MOTION PATH ANCHOR ADDED"); }
      catch (error) { setMessage(error instanceof Error ? error.message : "MOTION PATH ANCHOR FAILED"); }
    } else if (action === "motion-path-point-remove") {
      try { store.dispatch({ type: "remove-motion-path-point", pathId: button.dataset.pathId, pointId: id }); activeMotionPathPointId = null; setMessage("MOTION PATH ANCHOR REMOVED"); }
      catch (error) { setMessage(error instanceof Error ? error.message : "MOTION PATH ANCHOR REMOVE FAILED"); }
    } else if (action === "motion-path-remove") {
      try { store.dispatch({ type: "remove-motion-path", pathId: id }); activeMotionPathId = null; activeMotionPathPointId = null; setMessage("MOTION PATH REMOVED"); }
      catch (error) { setMessage(error instanceof Error ? error.message : "MOTION PATH REMOVE FAILED"); }
    } else if (action === "time-remap-enable") {
      const clip = allClips().find(item => item.id === id);
      if (!clip) return;
      try { store.dispatch({ type: "set-clip-time-remap", clipId: id, timeRemap: { points: [
        { id: createId("remap-point"), localTicks: 0, sourceTicks: clip.sourceInTicks, interpolation: "linear" },
        { id: createId("remap-point"), localTicks: clip.durationTicks, sourceTicks: Math.max(clip.sourceInTicks, clip.sourceOutTicks - 1), interpolation: "linear" }
      ] } }); setMessage("TIME REMAP ENABLED"); }
      catch (error) { setMessage(error instanceof Error ? error.message : "TIME REMAP ENABLE FAILED"); }
    } else if (action === "time-remap-add-point") {
      const clip = allClips().find(item => item.id === id);
      if (!clip || !clip.timeRemap) return;
      const localTicks = Math.max(0, Math.min(clip.durationTicks, playheadTicks - clip.startTicks));
      const sourceTicks = Core.evaluateTimeRemap(clip.timeRemap, localTicks, clip);
      const point = { id: createId("remap-point"), localTicks, sourceTicks, interpolation: "linear" };
      try { store.dispatch({ type: "set-clip-time-remap", clipId: id, timeRemap: { points: [...clip.timeRemap.points.filter(item => item.localTicks !== localTicks), point] } }); setMessage("TIME REMAP POINT ADDED"); }
      catch (error) { setMessage(error instanceof Error ? error.message : "TIME REMAP POINT FAILED"); }
    } else if (action === "time-remap-remove-point") {
      const clip = allClips().find(item => item.id === button.dataset.clipId);
      if (!clip || !clip.timeRemap || clip.timeRemap.points.length <= 2) return;
      try { store.dispatch({ type: "set-clip-time-remap", clipId: clip.id, timeRemap: { points: clip.timeRemap.points.filter(point => point.id !== id) } }); setMessage("TIME REMAP POINT REMOVED"); }
      catch (error) { setMessage(error instanceof Error ? error.message : "TIME REMAP POINT REMOVE FAILED"); }
    } else if (action === "time-remap-reset") {
      try { store.dispatch({ type: "set-clip-time-remap", clipId: id, timeRemap: null }); setMessage("TIME REMAP RESET"); }
      catch (error) { setMessage(error instanceof Error ? error.message : "TIME REMAP RESET FAILED"); }
    } else if (action === "select-automation-point") {
      activeAutomationLaneId = button.dataset.laneId;
      activeAutomationPointId = id;
      const lane = (project.composition.automationLanes || []).find(item => item.id === activeAutomationLaneId);
      if (lane) activeClipId = lane.ownerId;
      activeGraphNodeId = null; activeGraphEdgeId = null; compactPanel = "inspector"; render();
    } else if (action === "automation-point-remove") {
      try { store.dispatch({ type: "remove-automation-point", laneId: button.dataset.laneId, pointId: id }); activeAutomationPointId = null; setMessage("AUTOMATION KEYFRAME REMOVED"); }
      catch (error) { setMessage(error instanceof Error ? error.message : "COULD NOT REMOVE KEYFRAME"); }
    } else if (action === "automation-create") {
      const targetId = root.querySelector("#automation-target")?.value;
      const timeDomain = root.querySelector("#automation-domain")?.value || "clip";
      try {
        store.dispatch({ type: "create-automation-lane", ownerId: id, targetId, timeDomain });
        setMessage("AUTOMATION LANE CREATED · " + targetId.toUpperCase());
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "COULD NOT CREATE AUTOMATION LANE");
      }
    } else if (action === "automation-keyframe") {
      const lane = (project.composition.automationLanes || []).find(item => item.id === id);
      const clip = lane && allClips().find(item => item.id === lane.ownerId);
      const target = lane && Core.getAutomationTarget(lane.targetId);
      if (!lane || !clip || !target) return;
      const time = lane.timeDomain === "clip" ? Math.max(0, playheadTicks - clip.startTicks) : playheadTicks;
      const existing = lane.points.find(point => point.time === time);
      const value = normalizeClipVisual(clip.visual)[target.path[1]];
      try {
        store.dispatch({ type: "set-automation-point", laneId: lane.id, point: { id: existing?.id, time, value, interpolation: "linear" } });
        setMessage("AUTOMATION KEYFRAME ADDED · " + ticksToSeconds(time).toFixed(2) + "s");
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "COULD NOT ADD KEYFRAME");
      }
    } else if (action === "automation-remove") {
      try {
        store.dispatch({ type: "remove-automation-lane", laneId: id });
        setMessage("AUTOMATION LANE REMOVED");
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "COULD NOT REMOVE AUTOMATION LANE");
      }
    } else if (action === "reset-visual") {
      if (activeClipId) {
        try {
          store.dispatch({
            type: "set-clip-visual",
            clipId: activeClipId,
            patch: { ...DEFAULT_CLIP_VISUAL },
          });
          setMessage("VISUAL PARAMETERS RESET");
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "RESET FAILED");
        }
      }
    } else if (action === "start") {
      playheadTicks = 0;
      if (isPlaying) {
        playbackStartTicks = 0;
        playbackStartTime = performance.now();
      }
      drawCurrentCompositions();
      refreshTransport();
    } else if (action === "select-asset") {
      activeGraphNodeId = null;
      activeGraphEdgeId = null;
      activeAssetId = id || null;
      activeClipId = null;
      compactPanel = "inspector";
      render();
    } else if (action === "select-graph-node") {
      if (
        graphSuppressedNodeId === id &&
        performance.now() < graphSuppressClickUntil
      )
        return;
      const node = project.composition.graph.nodes.find(
        (item) => item.id === id,
      );
      if (node) {
        activeGraphEdgeId = null;
        activeGraphNodeId = node.id;
        if (node.type === "color-adjust") {
          const clip = allClips().find((item) => item.id === node.clipId);
          activeClipId = clip ? clip.id : null;
          activeAssetId = clip ? clip.assetId : null;
        } else if (node.type === "source") {
          activeClipId = null;
          activeAssetId = node.assetId || null;
        } else {
          activeClipId = null;
          activeAssetId = null;
        }
        compactPanel = "inspector";
        render();
      }
    } else if (action === "select-clip") {
      const clip = allClips().find((item) => item.id === id);
      if (clip) {
        activeGraphNodeId = null;
        activeGraphEdgeId = null;
        activeClipId = clip.id;
        activeAssetId = clip.assetId;
        playheadTicks = clip.startTicks;
        compactPanel = "inspector";
        render();
      }
    } else if (action === "add-asset") {
      const asset = project.assets.find((item) => item.id === id);
      if (asset) addToTimeline(asset);
    } else if (action === "relink") {
      relinkId = id;
      relinkInput.click();
    } else if (action === "move" || action === "trim") {
      const clip = allClips().find((item) => item.id === activeClipId);
      if (clip)
        action === "move"
          ? move(clip, Number(button.dataset.delta))
          : trim(clip, Number(button.dataset.delta));
    }
  });

  root.addEventListener("change", (event) => {
    const target = event.target;
    if (target.id === "project-name") {
      const name = target.value.trim() || "Untitled composition";
      try {
        store.dispatch({ type: "rename-project", name });
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "RENAME FAILED");
      }
    } else if (target.id === "open-saved") {
      void openSaved(target.value);
    } else if (target.id === "realisation-select") {
      activeAssetId = null;
      activeClipId = null;
      activeGraphNodeId = null;
      activeGraphEdgeId = null;
      try {
        store.dispatch({
          type: "switch-realisation",
          realisationId: target.value,
        });
        setMessage(
          "ACTIVE REALISATION · " +
            (project.realisations.find((item) => item.id === target.value)
              ?.name || ""),
        );
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "SWITCH FAILED");
      }
    } else if (target.id === "compare-realisation-select") {
      compareRealisationId = target.value;
      render();
    } else if (target.id === "montage-style") {
      montageSettings.style = target.value;
    } else if (target.id === "montage-duration") {
      montageSettings.durationSeconds = Number(target.value);
    } else if (target.id === "montage-seed") {
      montageSettings.seed = Number(target.value);
    } else if (target.id === "montage-track") {
      montageSettings.videoTrackIndex = Number(target.value);
    } else if (target.id === "montage-new-realisation") {
      montageSettings.createRealisation = target.checked;
    } else if (target.id === "montage-candidates") {
      montageSettings.candidateCount = Number(target.value);
      if (montageSettings.candidateCount > 1)
        montageSettings.createRealisation = true;
      render();
    } else if (target.id === "timeline-place-track") {
      const asset = project.assets.find((item) => item.id === activeAssetId);
      if (placementTracksFor(asset).some((track) => track.id === target.value))
        timelinePlacementTrackId = target.value;
    } else if (target.id === "auto-color-style") {
      autoColorSettings.style = target.value;
    } else if (target.id === "auto-color-seed") {
      autoColorSettings.seed = Number(target.value);
    } else if (target.dataset.nodePosition && target.dataset.nodeId) {
      const node = project.composition.graph.nodes.find(
        (item) => item.id === target.dataset.nodeId,
      );
      if (!node) return;
      const position = {
        ...(node.position || { x: 0, y: 0 }),
        [target.dataset.nodePosition]: Number(target.value),
      };
      try {
        store.dispatch({ type: "move-graph-node", nodeId: node.id, position });
        activeGraphNodeId = node.id;
        setMessage("GRAPH NODE POSITION UPDATED");
      } catch (error) {
        setMessage(
          error instanceof Error ? error.message : "GRAPH NODE POSITION FAILED",
        );
        render();
      }
    } else if (target.dataset.nodeParam && target.dataset.nodeId) {
      const key = target.dataset.nodeParam;
      const value = Number(target.value);
      try {
        store.dispatch({
          type: "set-node-parameters",
          nodeId: target.dataset.nodeId,
          patch: { [key]: value },
        });
        setMessage("GRAPH PARAMETER UPDATED · " + key.toUpperCase());
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "GRAPH PARAMETER UPDATE FAILED",
        );
        render();
      }
    } else if (target.dataset.automationField && target.dataset.laneId && target.dataset.pointId) {
      const lane = (project.composition.automationLanes || []).find(item => item.id === target.dataset.laneId);
      const point = lane && lane.points.find(item => item.id === target.dataset.pointId);
      const clip = lane && allClips().find(item => item.id === lane.ownerId);
      if (!lane || !point || !clip) return;
      const patch = { ...point };
      if (target.dataset.automationField === "time") {
        const entered = Number(target.value);
        if (!Number.isFinite(entered) || entered < 0) return;
        const ticks = secondsToTicks(entered);
        patch.time = lane.timeDomain === "clip" ? Math.min(clip.durationTicks, ticks) : Math.max(clip.startTicks, Math.min(clip.startTicks + clip.durationTicks, ticks));
      } else if (target.dataset.automationField === "value") {
        patch.value = Number(target.value);
      } else patch.interpolation = target.value;
      try { store.dispatch({ type: "set-automation-point", laneId: lane.id, point: patch }); activeAutomationLaneId = lane.id; activeAutomationPointId = point.id; setMessage("AUTOMATION KEYFRAME UPDATED"); }
      catch (error) { setMessage(error instanceof Error ? error.message : "KEYFRAME UPDATE FAILED"); render(); }
    } else if (target.dataset.motionPathField && target.dataset.pathId && target.dataset.pointId) {
      const path = (project.composition.motionPaths || []).find(item => item.id === target.dataset.pathId);
      const point = path && path.points.find(item => item.id === target.dataset.pointId);
      const clip = path && allClips().find(item => item.id === path.ownerId);
      if (!path || !point || !clip) return;
      const pointIndex = path.points.findIndex(item => item.id === point.id);
      const next = { ...point,
        controlIn: { ...motionPathControlOffset(path.points, pointIndex, "controlIn") },
        controlOut: { ...motionPathControlOffset(path.points, pointIndex, "controlOut") } };
      const field = target.dataset.motionPathField;
      const value = Number(target.value);
      if (field !== "interpolation" && !Number.isFinite(value)) return;
      if (field === "time") {
        const ticks = secondsToTicks(Math.max(0, value));
        next.time = path.timeDomain === "clip" ? Math.min(clip.durationTicks, ticks) : Math.max(clip.startTicks, Math.min(clip.startTicks + clip.durationTicks, ticks));
      } else if (field.startsWith("controlIn.") || field.startsWith("controlOut.")) {
        const [handle, axis] = field.split(".");
        next[handle][axis] = value;
      } else next[field] = field === "interpolation" ? target.value : value;
      try { store.dispatch({ type: "set-motion-path-point", pathId: path.id, point: next }); activeMotionPathId = path.id; activeMotionPathPointId = point.id; setMessage("MOTION PATH ANCHOR UPDATED"); }
      catch (error) { setMessage(error instanceof Error ? error.message : "MOTION PATH UPDATE FAILED"); render(); }
    } else if (target.dataset.timeRemapField && target.dataset.clipId && target.dataset.pointId) {
      const clip = allClips().find(item => item.id === target.dataset.clipId);
      if (!clip || !clip.timeRemap) return;
      const entered = Number(target.value);
      if (target.dataset.timeRemapField !== "interpolation" && (!Number.isFinite(entered) || entered < 0)) return;
      const points = clip.timeRemap.points.map(point => {
        if (point.id !== target.dataset.pointId) return point;
        const next = { ...point };
        const field = target.dataset.timeRemapField;
        if (field === "localTicks") next.localTicks = secondsToTicks(entered);
        else if (field === "sourceTicks") next.sourceTicks = secondsToTicks(entered);
        else next.interpolation = target.value;
        return next;
      });
      try { store.dispatch({ type: "set-clip-time-remap", clipId: clip.id, timeRemap: { points } }); setMessage("TIME REMAP POINT UPDATED"); }
      catch (error) { setMessage(error instanceof Error ? error.message : "TIME REMAP UPDATE FAILED"); render(); }
    } else if (target.dataset.automationField && target.dataset.laneId && target.dataset.pointId) {
      const lane = (project.composition.automationLanes || []).find(item => item.id === target.dataset.laneId);
      const point = lane && lane.points.find(item => item.id === target.dataset.pointId);
      const clip = lane && allClips().find(item => item.id === lane.ownerId);
      if (!lane || !point || !clip) return;
      const patch = { ...point };
      if (target.dataset.automationField === "time") {
        const entered = Number(target.value);
        if (!Number.isFinite(entered) || entered < 0) return;
        const ticks = secondsToTicks(entered);
        patch.time = lane.timeDomain === "clip" ? Math.min(clip.durationTicks, ticks) : Math.max(clip.startTicks, Math.min(clip.startTicks + clip.durationTicks, ticks));
      } else if (target.dataset.automationField === "value") {
        patch.value = Number(target.value);
      } else patch.interpolation = target.value;
      try { store.dispatch({ type: "set-automation-point", laneId: lane.id, point: patch }); activeAutomationLaneId = lane.id; activeAutomationPointId = point.id; setMessage("AUTOMATION KEYFRAME UPDATED"); }
      catch (error) { setMessage(error instanceof Error ? error.message : "KEYFRAME UPDATE FAILED"); render(); }
    } else if (target.dataset.visualField && activeClipId) {
      const field = target.dataset.visualField;
      const multiplier = Number(target.dataset.displayMultiplier || 1);
      const value =
        target instanceof HTMLSelectElement
          ? target.value
          : Number(target.value) / multiplier;
      try {
        store.dispatch({
          type: "set-clip-visual",
          clipId: activeClipId,
          patch: { [field]: value },
        });
        setMessage("VISUAL PARAMETER UPDATED · " + field.toUpperCase());
      } catch (error) {
        setMessage(
          error instanceof Error ? error.message : "VISUAL UPDATE FAILED",
        );
        render();
      }
    } else if (target.id === "playhead") {
      playheadTicks = Number(target.value);
      if (isPlaying) {
        playbackStartTicks = playheadTicks;
        playbackStartTime = performance.now();
      }
      render();
    }
  });

  root.addEventListener("input", (event) => {
    const target = event.target;
    if (target.id === "media-search") {
      const start = target.selectionStart;
      mediaQuery = target.value;
      const list = root.querySelector(".asset-list");
      if (list)
        list.innerHTML = renderMediaBin(derive()).match(
          /<div class="asset-list">([\s\S]*?)<\/div><div class="foot">/,
        )[1];
      const refreshed = root.querySelector("#media-search");
      if (refreshed) {
        refreshed.focus();
        refreshed.setSelectionRange(start, start);
      }
    } else if (target.id === "playhead") {
      playheadTicks = Number(target.value);
      if (isPlaying) {
        playbackStartTicks = playheadTicks;
        playbackStartTime = performance.now();
      }
      drawCurrentCompositions();
      refreshTransport();
    }
  });

  root.addEventListener("dragstart", (event) => {
    const source = event.target.closest("[data-drag-asset]");
    const clip = event.target.closest("[data-drag-clip]");
    if (source) {
      event.dataTransfer.setData(
        "application/x-eli-asset",
        source.dataset.dragAsset,
      );
      event.dataTransfer.effectAllowed = "copy";
    } else if (clip) {
      event.dataTransfer.setData(
        "application/x-eli-clip",
        clip.dataset.dragClip,
      );
      event.dataTransfer.effectAllowed = "move";
    }
  });

  root.addEventListener("dragover", (event) => {
    const lane = event.target.closest(".lane");
    if (!lane) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = event.dataTransfer.types.includes(
      "application/x-eli-asset",
    )
      ? "copy"
      : "move";
  });

  root.addEventListener("drop", (event) => {
    const lane = event.target.closest(".lane");
    if (!lane) return;
    event.preventDefault();
    const assetId = event.dataTransfer.getData("application/x-eli-asset");
    const clipId = event.dataTransfer.getData("application/x-eli-clip");
    const rect = lane.getBoundingClientRect();
    const rawTicks = secondsToTicks(
      Math.max(0, (event.clientX - rect.left) / timelineZoom),
    );
    const frameTicks = frameDurationTicks(project.settings.frameRate);
    const startTicks = Math.round(rawTicks / frameTicks) * frameTicks;
    if (assetId)
      dropOnTimeline("asset", assetId, lane.dataset.trackId, startTicks);
    else if (clipId)
      dropOnTimeline("clip", clipId, lane.dataset.trackId, startTicks);
  });

  importInput.addEventListener("change", () => {
    if (importInput.files && importInput.files.length)
      void importFiles(importInput.files);
    importInput.value = "";
  });
  openInput.addEventListener("change", () => {
    if (openInput.files && openInput.files[0])
      void openJson(openInput.files[0]);
    openInput.value = "";
  });
  relinkInput.addEventListener("change", () => {
    if (relinkInput.files && relinkInput.files[0])
      void relink(relinkInput.files[0]);
    relinkInput.value = "";
  });

  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    const isEditable =
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement;
    if ((event.ctrlKey || event.metaKey) && key === "z" && !isEditable) {
      event.preventDefault();
      event.shiftKey ? store.redo() : store.undo();
    } else if ((event.ctrlKey || event.metaKey) && key === "y" && !isEditable) {
      event.preventDefault();
      store.redo();
    } else if ((event.ctrlKey || event.metaKey) && key === "i") {
      event.preventDefault();
      importInput.click();
    }
  });

  void refreshSaved().then(render);
  render();

  function selectedTransformLayer() {
    if (!activeClipId || compareEnabled || !isViewerPanelActive()) return null;
    const clip = allClips().find((item) => item.id === activeClipId);
    if (!clip) return null;
    const evaluated = evaluateCompositionAtTime(project, playheadTicks);
    const layer = evaluated.video.find((item) => item.clip.id === clip.id);
    if (!layer || !files.has(layer.asset.id)) return null;
    return layer;
  }

  function transformScaleForElement(element) {
    const rect = element.getBoundingClientRect();
    const width = project.settings.canvas.width;
    const height = project.settings.canvas.height;
    return { x: rect.width / width, y: rect.height / height };
  }

  function transformClientToCanvas(event, element) {
    const rect = element.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * project.settings.canvas.width - project.settings.canvas.width / 2,
      y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * project.settings.canvas.height - project.settings.canvas.height / 2,
    };
  }

  function transformPreviewGeometry(layer) {
    const visual = normalizeClipVisual(layer.visual);
    const width = project.settings.canvas.width;
    const height = project.settings.canvas.height;
    const sourceWidth = Number(layer.asset.metadata.width) || width;
    const sourceHeight = Number(layer.asset.metadata.height) || height;
    const { drawWidth, drawHeight } = calculateClipDrawSize(
      width, height, sourceWidth, sourceHeight, visual,
    );
    return {
      visual,
      corners: [
        { x: -drawWidth / 2, y: -drawHeight / 2 },
        { x: drawWidth / 2, y: -drawHeight / 2 },
        { x: drawWidth / 2, y: drawHeight / 2 },
        { x: -drawWidth / 2, y: drawHeight / 2 },
      ].map((point) => transformVisualPoint(visual, point)),
      drawWidth,
      drawHeight,
    };
  }

  function syncViewerTransformOverlay() {
    const overlay = root.querySelector(".viewer-transform-overlay");
    if (!overlay) return;
    const layer = selectedTransformLayer();
    const stage = overlay.parentElement;
    const viewerStage = stage?.closest(".stage");
    if (!layer) {
      overlay.hidden = true;
      viewerStage?.classList.remove("has-transform-overlay");
      return;
    }
    const canvas = stage && stage.querySelector("canvas.composition-canvas");
    if (!canvas) {
      overlay.hidden = true;
      viewerStage?.classList.remove("has-transform-overlay");
      return;
    }
    viewerStage?.classList.add("has-transform-overlay");
    const geometry = transformPreviewGeometry(layer);
    const canvasRect = canvas.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const pathOverlay = stage.querySelector(".motion-path-overlay");
    if (pathOverlay) {
      pathOverlay.style.left = (canvasRect.left - stageRect.left) + "px";
      pathOverlay.style.top = (canvasRect.top - stageRect.top) + "px";
      pathOverlay.style.width = canvasRect.width + "px";
      pathOverlay.style.height = canvasRect.height + "px";
    }
    overlay.hidden = false;
    // The overlay must follow the actual letterboxed canvas, not the full stage.
    overlay.style.left = (canvasRect.left - stageRect.left) + "px";
    overlay.style.top = (canvasRect.top - stageRect.top) + "px";
    overlay.style.right = "auto";
    overlay.style.bottom = "auto";
    overlay.style.width = canvasRect.width + "px";
    overlay.style.height = canvasRect.height + "px";
    const scale = transformScaleForElement(canvas);
    const center = transformVisualPoint(geometry.visual, { x: 0, y: 0 });
    const centerX = (project.settings.canvas.width / 2 + center.x) * scale.x;
    const centerY = (project.settings.canvas.height / 2 + center.y) * scale.y;
    // Keep an axis-aligned source rectangle and rotate it once around its centre.
    const width = geometry.drawWidth * geometry.visual.scaleX * scale.x;
    const height = geometry.drawHeight * geometry.visual.scaleY * scale.y;
    overlay.style.setProperty("--transform-left", (centerX - width / 2) + "px");
    overlay.style.setProperty("--transform-top", (centerY - height / 2) + "px");
    overlay.style.setProperty("--transform-width", width + "px");
    overlay.style.setProperty("--transform-height", height + "px");
    overlay.style.setProperty("--transform-center-x", centerX + "px");
    overlay.style.setProperty("--transform-center-y", centerY + "px");
    overlay.style.setProperty("--transform-rotation", geometry.visual.rotation + "deg");
    overlay.dataset.clipId = layer.clip.id;
  }

  function setTransformReadout(visual) {
    const readout = root.querySelector("[data-transform-readout]");
    if (readout) {
      readout.textContent =
        "X " + Math.round(visual.x) + "  Y " + Math.round(visual.y) +
        "  SCALE " + (visual.scaleX * 100).toFixed(1) + "% / " +
        (visual.scaleY * 100).toFixed(1) + "%  ROT " +
        Number(visual.rotation.toFixed(1)) + "°";
    }
  }

  function commitViewerTransform(interaction, patch) {
    if (!interaction || !Object.keys(patch).length) return;
    try {
      store.dispatch({
        type: "set-clip-visual",
        clipId: interaction.clipId,
        patch,
      });
      activeClipId = interaction.clipId;
      setMessage("VIEWER TRANSFORM COMMITTED · " + interaction.kind.toUpperCase());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "VIEWER TRANSFORM FAILED");
    }
  }

  function setTransformPreview(visual) {
    const layer = selectedTransformLayer();
    if (!layer) return;
    const previewLayer = {
      ...layer,
      visual: { ...visual },
      clip: { ...layer.clip, visual: { ...visual } },
    };
    const canvas = root.querySelector("#editor-compositor");
    if (canvas) {
      const evaluated = derive().evaluation;
      const layers = evaluated.video.map((item) =>
        item.clip.id === layer.clip.id ? { ...item, visual: { ...visual } } : item
      );
      drawCompositionCanvas("editor-compositor", layers, false, new Set());
    }
    syncViewerTransformOverlay();
    setTransformReadout(visual);
  }

  root.addEventListener("pointerdown", (event) => {
    const handle = event.target.closest("[data-motion-path-handle]");
    const anchor = event.target.closest("[data-motion-path-anchor]");
    const target = handle || anchor;
    if (!target || event.button !== 0 || event.isPrimary === false) return;
    const svg = target.closest(".motion-path-overlay");
    const canvas = svg && svg.parentElement.querySelector("canvas.composition-canvas");
    const path = svg && (project.composition.motionPaths || []).find(item => item.id === svg.dataset.motionPathId);
    const pointId = handle ? handle.dataset.pointId : anchor.dataset.motionPathAnchor;
    const point = path && path.points.find(item => item.id === pointId);
    const layer = path && selectedTransformLayer();
    if (!svg || !canvas || !path || !point || !layer || layer.clip.id !== path.ownerId) return;
    if (handle && activeMotionPathPointId !== point.id) return;
    motionPathPointer = { pathId: path.id, pointId: point.id, kind: handle ? handle.dataset.motionPathHandle : "anchor",
      pointerId: event.pointerId, start: transformClientToCanvas(event, canvas), original: { ...point },
      next: null, moved: false, svg };
    svg.setPointerCapture?.(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  });

  window.addEventListener("pointermove", (event) => {
    const interaction = motionPathPointer;
    if (!interaction || event.pointerId !== interaction.pointerId) return;
    const canvas = interaction.svg.parentElement.querySelector("canvas.composition-canvas");
    if (!canvas) return;
    const current = transformClientToCanvas(event, canvas);
    const dx = current.x - interaction.start.x, dy = current.y - interaction.start.y;
    if (Math.hypot(dx, dy) > 1.5) interaction.moved = true;
    if (!interaction.moved) return;
    if (event.cancelable) event.preventDefault();
    const next = { ...interaction.original };
    if (interaction.kind === "anchor") {
      next.x = Number((interaction.original.x + dx).toFixed(4));
      next.y = Number((interaction.original.y + dy).toFixed(4));
    } else {
      next[interaction.kind] = {
        x: Number((current.x - interaction.original.x).toFixed(4)),
        y: Number((current.y - interaction.original.y).toFixed(4)),
      };
    }
    interaction.next = next;
    const path = (project.composition.motionPaths || []).find(item => item.id === interaction.pathId);
    const points = (path?.points || []).map(item => item.id === interaction.pointId ? interaction.next : item);
    const width = project.settings.canvas.width, height = project.settings.canvas.height;
    const px = p => p.x + width / 2, py = p => p.y + height / 2;
    let d = points.length ? "M " + px(points[0]) + " " + py(points[0]) : "";
    for (let i = 0; i < points.length - 1; i++) {
      const from = points[i], to = points[i + 1];
      if ((from.interpolation || "cubic") === "linear") d += " L " + px(to) + " " + py(to);
      else {
        const out = motionPathControlOffset(points, i, "controlOut");
        const input = motionPathControlOffset(points, i + 1, "controlIn");
        d += " C " + (px(from) + out.x) + " " + (py(from) + out.y) + ", " +
          (px(to) + input.x) + " " + (py(to) + input.y) + ", " + px(to) + " " + py(to);
      }
    }
    const line = interaction.svg.querySelector(".motion-path-line");
    if (line) line.setAttribute("d", d);
    const circle = interaction.svg.querySelector('[data-motion-path-anchor="' + CSS.escape(interaction.pointId) + '"]');
    if (circle) { circle.setAttribute("cx", px(interaction.next)); circle.setAttribute("cy", py(interaction.next)); }
    ["controlIn", "controlOut"].forEach(kind => {
      const pointIndex = points.findIndex(item => item.id === interaction.pointId);
      const offset = interaction.next[kind] || motionPathControlOffset(points, pointIndex, kind);
      const handle = interaction.svg.querySelector('[data-motion-path-handle="' + kind + '"]');
      const handleLine = interaction.svg.querySelector('[data-motion-path-handle-line="' + kind + '"]');
      if (handle) { handle.setAttribute("cx", px(interaction.next) + offset.x); handle.setAttribute("cy", py(interaction.next) + offset.y); }
      if (handleLine) { handleLine.setAttribute("x1", px(interaction.next)); handleLine.setAttribute("y1", py(interaction.next)); handleLine.setAttribute("x2", px(interaction.next) + offset.x); handleLine.setAttribute("y2", py(interaction.next) + offset.y); }
    });
  });

  function finishMotionPathPointer(event, cancelled) {
    const interaction = motionPathPointer;
    if (!interaction || (event && event.pointerId !== interaction.pointerId)) return;
    motionPathPointer = null;
    if (cancelled || !interaction.moved || !interaction.next) { render(isPlaying); return; }
    try {
      store.dispatch({ type: "set-motion-path-point", pathId: interaction.pathId, point: interaction.next });
      activeMotionPathId = interaction.pathId;
      activeMotionPathPointId = interaction.pointId;
      setMessage(interaction.kind === "anchor" ? "MOTION PATH ANCHOR MOVED" : "BÉZIER CONTROL HANDLE UPDATED");
    } catch (error) { setMessage(error instanceof Error ? error.message : "MOTION PATH EDIT FAILED"); }
    render(isPlaying);
  }
  window.addEventListener("pointerup", event => finishMotionPathPointer(event, false));
  window.addEventListener("pointercancel", event => finishMotionPathPointer(event, true));

  root.addEventListener("pointerdown", (event) => {
    const handle = event.target.closest("[data-transform-handle]");
    if (!handle || event.button !== 0 || event.isPrimary === false) return;
    const overlay = handle.closest(".viewer-transform-overlay");
    const canvas = overlay && overlay.parentElement.querySelector("canvas.composition-canvas");
    const layer = selectedTransformLayer();
    if (!overlay || !canvas || !layer || layer.clip.id !== overlay.dataset.clipId) return;
    const point = transformClientToCanvas(event, canvas);
    const visual = normalizeClipVisual(layer.visual);
    const kind = handle.dataset.transformHandle;
    const local = inverseTransformVisualPoint(visual, point);
    const radius = Math.max(1, Math.hypot(local.x, local.y));
    const center = transformVisualPoint(visual, { x: 0, y: 0 });
    viewerTransformPointer = {
      kind,
      clipId: layer.clip.id,
      pointerId: event.pointerId,
      startPoint: point,
      startVisual: visual,
      nextVisual: visual,
      startAngle: Math.atan2(point.y - center.y, point.x - center.x) * 180 / Math.PI,
      startRadius: radius,
      startLocal: local,
      axis: handle.dataset.transformAxis || "both",
      moved: false,
      overlay,
    };
    handle.setPointerCapture?.(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  });

  window.addEventListener("pointermove", (event) => {
    const interaction = viewerTransformPointer;
    if (!interaction || event.pointerId !== interaction.pointerId) return;
    const overlay = root.querySelector(".viewer-transform-overlay");
    const canvas = overlay && overlay.parentElement.querySelector("canvas.composition-canvas");
    if (!canvas) return;
    const point = transformClientToCanvas(event, canvas);
    if (Math.hypot(point.x - interaction.startPoint.x, point.y - interaction.startPoint.y) > 1.5)
      interaction.moved = true;
    if (!interaction.moved) return;
    if (event.cancelable) event.preventDefault();
    const start = interaction.startVisual;
    const patch = {};
    if (interaction.kind === "move") {
      patch.x = start.x + point.x - interaction.startPoint.x;
      patch.y = start.y + point.y - interaction.startPoint.y;
    } else if (interaction.kind === "scale") {
      const local = inverseTransformVisualPoint(start, point);
      const ratioX = Math.abs(local.x) / Math.max(1, Math.abs(interaction.startLocal.x));
      const ratioY = Math.abs(local.y) / Math.max(1, Math.abs(interaction.startLocal.y));
      if (interaction.axis === "x") patch.scaleX = Math.max(0.001, Math.min(100, start.scaleX * ratioX));
      else if (interaction.axis === "y") patch.scaleY = Math.max(0.001, Math.min(100, start.scaleY * ratioY));
      else {
        const minimumRatio = Math.max(0.001 / start.scaleX, 0.001 / start.scaleY);
        const maximumRatio = Math.min(100 / start.scaleX, 100 / start.scaleY);
        const ratio = Math.max(minimumRatio, Math.min(maximumRatio, Math.max(ratioX, ratioY)));
        patch.scaleX = start.scaleX * ratio;
        patch.scaleY = start.scaleY * ratio;
      }
    } else if (interaction.kind === "rotate") {
      const center = transformVisualPoint(start, { x: 0, y: 0 });
      const angle = Math.atan2(point.y - center.y, point.x - center.x) * 180 / Math.PI;
      let delta = angle - interaction.startAngle;
      if (delta > 180) delta -= 360;
      else if (delta < -180) delta += 360;
      patch.rotation = event.shiftKey
        ? Math.round((start.rotation + delta) / 15) * 15
        : start.rotation + delta;
    }
    interaction.nextVisual = { ...start, ...patch };
    setTransformPreview(interaction.nextVisual);
  });

  function finishViewerTransform(event, cancelled) {
    const interaction = viewerTransformPointer;
    if (!interaction || (event && event.pointerId !== interaction.pointerId)) return;
    viewerTransformPointer = null;
    if (cancelled || !interaction.moved) {
      const evaluated = derive();
      drawCompositions(evaluated, isPlaying);
      syncViewerTransformOverlay();
      return;
    }
    const start = interaction.startVisual;
    const next = interaction.nextVisual;
    const patch = {};
    for (const key of ["x", "y", "scaleX", "scaleY", "rotation"]) {
      if (Math.abs(next[key] - start[key]) > 0.00001) patch[key] = Number(next[key].toFixed(5));
    }
    commitViewerTransform(interaction, patch);
    render(isPlaying);
  }

  window.addEventListener("pointerup", (event) => finishViewerTransform(event, false));
  window.addEventListener("pointercancel", (event) => finishViewerTransform(event, true));

  root.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) return;
    const bounds = target.closest(".transform-bounds");
    if (!bounds) return;
    const layer = selectedTransformLayer();
    if (!layer) return;
    event.preventDefault();
    const amount = event.shiftKey ? 10 : 1;
    const patch = {
      x: layer.visual.x + (event.key === "ArrowRight" ? amount : event.key === "ArrowLeft" ? -amount : 0),
      y: layer.visual.y + (event.key === "ArrowDown" ? amount : event.key === "ArrowUp" ? -amount : 0),
    };
    commitViewerTransform({ clipId: layer.clip.id, kind: "nudge" }, patch);
  });
})();
