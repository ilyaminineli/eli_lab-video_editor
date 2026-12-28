import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const core = require("../js/core.js");

const root = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(fs.readFileSync(path.join(root, "../interchange/capabilities.json"), "utf8"));
const fixture = JSON.parse(fs.readFileSync(path.join(root, "../interchange/fixtures/temporal-remap-v1.json"), "utf8"));

test("capability manifest and temporal fixture pin compatible source contracts", () => {
  assert.equal(manifest.format, "ELI-LAB-CAPABILITY-MANIFEST");
  assert.equal(manifest.formatVersion, 1);
  assert.equal(fixture.format, "ELI-LAB-CROSS-PROJECT-FIXTURE");
  assert.equal(fixture.source.revision, manifest.source.revision);
  const declared = new Map(manifest.features.map((feature) => [feature.id, feature.version]));
  for (const capability of fixture.capabilities) assert.equal(declared.get(capability.id), capability.version);
});

test("temporal fixture validates with native automation, motion and remap contracts", () => {
  const composition = fixture.payload.project.composition;
  const clip = composition.timeline.tracks[0].clips[0];
  assert.equal(core.validateAutomationLane(composition.automationLanes[0], composition).valid, true);
  assert.equal(core.validateMotionPath(composition.motionPaths[0], composition).valid, true);
  assert.equal(core.validateTimeRemap(clip.timeRemap, clip).valid, true);
  assert.equal(core.evaluateAutomationLane(composition.automationLanes[0], 282282240), 320);
  assert.equal(core.evaluateTimeRemap(clip.timeRemap, 282282240, clip), 282282239);
  const midpoint = core.evaluateMotionPath(composition.motionPaths[0], 282282240);
  assert.equal(midpoint.x, 960);
  assert.equal(midpoint.y, 540);
});

test("non-integer frame rate maps to an exact integer tick boundary", () => {
  const { frameRate, frameDurationTicks, frameCount, durationTicks, ticksPerSecond } = fixture.expected.time;
  assert.equal(core.TICKS_PER_SECOND, ticksPerSecond);
  assert.equal(core.frameDurationTicks(frameRate), frameDurationTicks);
  assert.equal(frameDurationTicks * frameCount, durationTicks);
  assert.equal(core.frameDurationTicks({ numerator: 30000, denominator: 1001 }), 4704704);
});

test("fixture identity and asset references are stable and machine-independent", () => {
  const ids = fixture.entities.map((entity) => entity.sourceId);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of fixture.expected.identityPreserved) assert.ok(ids.includes(id), `missing fixture identity: ${id}`);
  assert.equal(fixture.assets[0].locator.kind, "symbolic-fixture-reference");
  assert.equal(fixture.assets[0].locator.value, "fixture://video/source-001");
  const [main, alternate] = fixture.payload.project.realisations;
  assert.notEqual(main.composition.id, alternate.composition.id);
  assert.notEqual(main.composition.timeline.tracks[0].clips[0].id, alternate.composition.timeline.tracks[0].clips[0].id);
  assert.equal(main.composition.timeline.tracks[0].clips[0].assetId, alternate.composition.timeline.tracks[0].clips[0].assetId);
  assert.equal(main.composition.automationLanes[0].points[0].id === alternate.composition.automationLanes[0].points[0].id, false);
  for (const key of ["preserved", "lossy", "rejected"]) assert.ok(Array.isArray(fixture.unsupported[key]));
});
