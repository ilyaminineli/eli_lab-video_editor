import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("index.html is a standalone classic-script entry point", async () => {
  const html = await readFile(
    new URL("../index.html", import.meta.url),
    "utf8",
  );
  assert.match(html, /href="\.\/styles\.css"/);
  assert.match(html, /src="\.\/js\/core\.js" defer/);
  assert.match(html, /src="\.\/js\/app\.js" defer/);
  assert.doesNotMatch(html, /type="module"|src\/main\.tsx|vite\.svg/i);
});

test("standalone assets exist and the runtime does not import a framework", async () => {
  const [css, core, app] = await Promise.all([
    readFile(new URL("../styles.css", import.meta.url), "utf8"),
    readFile(new URL("../js/core.js", import.meta.url), "utf8"),
    readFile(new URL("../js/app.js", import.meta.url), "utf8"),
  ]);
  assert.ok(css.includes(".shell"));
  assert.ok(core.includes("class ProjectStore"));
  assert.match(app, /function render\(/);
  assert.ok(app.includes('data-action="add-video-track"'));
  assert.ok(app.includes("function drawCompositionCanvas"));
  assert.ok(app.includes("function syncViewerTransformOverlay"));
  assert.ok(app.includes("function isViewerPanelActive()"));
  assert.ok(app.includes("window.innerWidth > 900 || compactPanel === \"viewer\""));
  assert.ok(css.includes(".stage.has-transform-overlay { overflow: visible; }"));
  assert.ok(css.includes(".viewer-transform-overlay {\n  position: absolute;\n  z-index: 3;"));
  assert.ok(app.includes('const viewerStage = stage?.closest(".stage")'));
  assert.ok(app.includes("function transformClientToCanvas"));
  assert.ok(core.includes("function transformVisualPoint"));
  assert.ok(core.includes("function inverseTransformVisualPoint"));
  assert.ok(core.includes("function calculateClipDrawSize"));
  assert.ok(app.includes("calculateClipDrawSize(width, height, sourceWidth, sourceHeight, visual)"));
  assert.ok(app.includes("new ResizeObserver(() => syncViewerTransformOverlay())"));
  assert.ok(app.includes("minimumRatio = Math.max(0.001 / start.scaleX, 0.001 / start.scaleY)"));
  assert.ok(app.includes("inverseTransformVisualPoint(start, point)"));
  assert.ok(app.includes("transformVisualPoint(geometry.visual, { x: 0, y: 0 })"));
  assert.ok(app.includes("function finishViewerTransform"));
  const viewerHandlersStart = app.indexOf("function selectedTransformLayer");
  const applicationClosure = app.lastIndexOf("})();");
  assert.ok(viewerHandlersStart > 0 && viewerHandlersStart < applicationClosure);
  assert.ok(app.trimEnd().endsWith("})();"));
  assert.ok(app.includes("viewerTransformPointer"));
  assert.ok(app.includes("data-transform-handle"));
  assert.ok(app.includes("set-clip-visual"));
  assert.ok(css.includes(".viewer-transform-overlay"));
  assert.ok(css.includes(".transform-guide-safe"));
  assert.ok(app.includes("function renderVisualInspector"));
  assert.ok(app.includes("globalCompositeOperation = visual.blendMode"));
  assert.ok(app.includes("data-visual-field"));
  assert.ok(core.includes('case "set-clip-visual"'));
  assert.ok(app.includes("hasVisualTimeline"));
  assert.ok(app.includes("function togglePlayback"));
  assert.ok(app.includes('data-action="set-workspace-panel"'));
  assert.ok(app.includes('data-action="zoom-in"'));
  assert.ok(app.includes('data-action="timeline-fit"'));
  assert.ok(app.includes('data-action="timeline-center"'));
  assert.ok(app.includes("timelinePlacementTrackId"));
  assert.ok(app.includes("preferredPlacementTrack"));
  assert.ok(app.includes('id="timeline-place-track"'));
  assert.ok(app.includes("nextTimelineScroll"));
  assert.ok(app.includes("timelineViewport.scrollLeft"));
  assert.ok(app.includes("timelineViewport.scrollTop"));
  assert.ok(app.includes("scrollLeft + viewportWidth * 0.5 - trackLabelWidth"));
  assert.ok(app.includes("width - trackLabelWidth - 160"));
  assert.ok(
    app.includes("labelWidth +\n            ticksToSeconds(playheadTicks) * timelineZoom"),
  );
  assert.ok(app.includes('id="montage-candidates"'));
  assert.ok(app.includes("candidateCount"));
  assert.ok(app.includes("timelineZoom"));
  assert.ok(app.includes("function renderGraphNode"));
  assert.ok(app.includes('data-graph-node="true"'));
  assert.ok(app.includes('data-action="graph-zoom-in"'));
  assert.ok(app.includes("function fitGraphViewport"));
  assert.ok(
    app.includes("viewport.clientWidth < 10 || viewport.clientHeight < 10"),
  );
  assert.ok(app.includes("graphFitPending = true"));
  assert.ok(app.includes("function updateGraphWireGeometry"));
  assert.ok(app.includes('window.addEventListener("pointermove"'));
  assert.ok(app.includes("data-node-position"));
  assert.ok(app.includes("data-port-direction"));
  assert.ok(app.includes("graph-wire-preview"));
  assert.ok(app.includes("graph-wire-hit"));
  assert.ok(app.includes("connect-graph-ports"));
  assert.ok(app.includes("reconnect-graph-connection"));
  assert.ok(app.includes("remove-graph-connection"));
  assert.ok(app.includes('["timeline", "TIMELINE"]'));
  assert.ok(app.includes("data-focused"));
  assert.ok(app.includes("clip-move-handle"));
  assert.ok(app.includes("clip-trim-handle"));
  assert.ok(app.includes("generate-auto-montage"));
  assert.ok(app.includes("place-active-asset"));
  assert.ok(app.includes("montage-new-realisation"));
  assert.ok(app.includes("createRealisation"));
  assert.ok(app.includes('"px;background-size:" +'));
  assert.ok(app.includes("generate-auto-color-effect"));
  assert.ok(app.includes("AUTO COLOR RECIPE"));
  assert.ok(core.includes("function generateAutoColorParameters"));
  assert.ok(core.includes('case "generate-auto-color-effect"'));
  assert.ok(css.includes(".auto-effect-controls"));
  assert.ok(css.includes(".timeline-place-controls"));
  assert.ok(css.includes('.timeline[data-focused="true"] .timeline-transport'));
  assert.ok(css.includes("Compact TIMELINE toolbar"));
  assert.match(css, /@media \(max-width: 900px\)[\s\S]*?\.shell\s*\{[\s\S]*?height:\s*100dvh;[\s\S]*?overflow:\s*hidden;/);
  assert.ok(core.includes('case "connect-graph-ports"'));
  assert.ok(core.includes('case "reconnect-graph-connection"'));
  assert.ok(core.includes('case "remove-graph-connection"'));
  assert.ok(core.includes('case "generate-auto-montage"'));
  assert.ok(core.includes("function generateMontagePlan"));
  assert.ok(core.includes("function deriveMontageCandidateSeed"));
  assert.ok(core.includes("candidateCount > 1 && !createRealisation"));
  assert.ok(core.includes("resolveClipProcessingPath"));
  assert.ok(core.includes('case "move-graph-node"'));
  assert.ok(css.includes(".graph-viewport"));
  assert.ok(css.includes(".graph-wires"));
  assert.ok(css.includes(".graph-node.is-selected"));
  assert.ok(css.includes(".graph-wire-hit"));
  assert.ok(css.includes(".timeline-drop-preview"));
  assert.ok(css.includes(".clip-move-handle"));
  assert.ok(css.includes(".clip-trim-handle"));
  assert.ok(css.includes('.timeline[data-focused="true"]'));
  assert.ok(css.includes('[data-active-panel="timeline"]'));
  assert.ok(css.includes("@media (max-width: 900px)"));
  assert.ok(css.includes(".workspace-tabs"));
  assert.ok(css.includes('[data-active-panel="inspector"]'));
  assert.doesNotMatch(
    app,
    /from\s+["']react|createRoot\(|React\.createElement/,
  );
});

test("automation foundation is integrated into the standalone core runtime", async () => {
  const core = await readFile(new URL("../js/core.js", import.meta.url), "utf8");
  assert.ok(core.includes("AUTOMATION_REGISTRY_VERSION"));
  assert.ok(core.includes("function validateAutomationLane"));
  assert.ok(core.includes("function evaluateAutomationLane"));
  assert.ok(core.includes('case "create-automation-lane"'));
  assert.ok(core.includes('case "set-automation-point"'));
  assert.ok(core.includes("evaluateClipAutomation(composition, active, playheadTicks"));
});

test("automation authoring controls are integrated into the existing clip Inspector", async () => {
  const app = await readFile(new URL("../js/app.js", import.meta.url), "utf8");
  const css = await readFile(new URL("../styles.css", import.meta.url), "utf8");
  assert.ok(app.includes("function renderAutomationControls(clip)"));
  assert.ok(app.includes('data-action="automation-create"'));
  assert.ok(app.includes('data-action="automation-keyframe"'));
  assert.ok(app.includes('data-action="automation-remove"'));
  assert.ok(app.includes('action === "automation-create"'));
  assert.ok(app.includes('action === "automation-keyframe"'));
  assert.ok(css.includes(".automation-lane"));
});

test("motion path and time-remap evaluators are integrated into the composition core", async () => {
  const core = await readFile(new URL("../js/core.js", import.meta.url), "utf8");
  assert.ok(core.includes("function validateMotionPath"));
  assert.ok(core.includes("function evaluateMotionPath"));
  assert.ok(core.includes("function validateTimeRemap"));
  assert.ok(core.includes("function evaluateTimeRemap"));
  assert.ok(core.includes('case "create-motion-path"'));
  assert.ok(core.includes('case "set-clip-time-remap"'));
  assert.ok(core.includes("mappedSourceTicks"));
  assert.ok(core.includes("evaluateClipMotionPath(composition, clip, projectTicks, visual)"));
});

test("motion path and time remap authoring are exposed in the existing clip Inspector", async () => {
  const app = await readFile(new URL("../js/app.js", import.meta.url), "utf8");
  const css = await readFile(new URL("../styles.css", import.meta.url), "utf8");
  assert.ok(app.includes("function renderMotionPathControls(clip)"));
  assert.ok(app.includes("function renderMotionPathOverlay(clip)"));
  assert.ok(app.includes("data-motion-path-anchor"));
  assert.ok(app.includes('type: "set-motion-path-point", pathId: interaction.pathId'));
  assert.ok(app.includes("finishMotionPathPointer"));
  assert.ok(app.includes('data-motion-path-handle="'));
  assert.ok(app.includes('motionPathControlOffset(points, index, kind)'));
  assert.ok(app.includes('controlOut: { ...motionPathControlOffset(path.points, pointIndex, "controlOut") }'));
  assert.ok(app.includes('interaction.kind === "anchor"'));
  assert.ok(app.includes("BÉZIER CONTROL HANDLE"));
  assert.ok(css.includes(".motion-path-handle-line"));
  assert.ok(css.includes(".motion-path-handle"));
  assert.ok(app.includes("function renderTimeRemapControls(clip)"));
  assert.ok(app.includes('action === "motion-path-create"'));
  assert.ok(app.includes('action === "motion-path-add-point"'));
  assert.ok(app.includes('action === "time-remap-enable"'));
  assert.ok(app.includes('action === "time-remap-add-point"'));
  assert.ok(app.includes('data-motion-path-field="controlIn.x"'));
  assert.ok(app.includes('data-time-remap-field="sourceTicks"'));
  assert.ok(css.includes(".motion-path-controls"));
  assert.ok(css.includes(".time-remap-point"));
});

test("M3 motion path and time remap authoring is integrated into the Inspector and timeline", async () => {
  const app = await readFile(new URL("../js/app.js", import.meta.url), "utf8");
  const css = await readFile(new URL("../styles.css", import.meta.url), "utf8");
  assert.ok(app.includes("function renderMotionPathControls(clip)"));
  assert.ok(app.includes("function renderTimeRemapControls(clip)"));
  assert.ok(app.includes('data-motion-path-field="controlIn.x"'));
  assert.ok(app.includes('data-time-remap-field="sourceTicks"'));
  assert.ok(app.includes('action === "motion-path-create"'));
  assert.ok(app.includes('action === "time-remap-enable"'));
  assert.ok(app.includes('target.dataset.motionPathField'));
  assert.ok(app.includes('target.dataset.timeRemapField'));
  assert.ok(app.includes("motionPathRails"));
  assert.ok(css.includes(".motion-path-timeline-rail"));
  assert.ok(css.includes(".time-remap-point"));
});

test("automation keyframes support direct Inspector editing and frame-snapped timeline retiming", async () => {
  const app = await readFile(new URL("../js/app.js", import.meta.url), "utf8");
  assert.ok(app.includes('data-action="select-automation-point"'));
  assert.ok(app.includes('data-automation-field="time"'));
  assert.ok(app.includes('data-automation-field="value"'));
  assert.ok(app.includes('data-automation-field="interpolation"'));
  assert.ok(app.includes('action === "automation-point-remove"'));
  assert.ok(app.includes("automationPointer = {"));
  assert.ok(app.includes("Math.round((dx / timelineZoom) * Core.TICKS_PER_SECOND)"));
  assert.ok(app.includes('action === "select-automation-point"'));
  assert.ok(app.includes("let activeAutomationLaneId = null"));
});
