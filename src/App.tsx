import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { ProjectStore, appendStartTicks, createClip } from "./core/commands.js";
import { createId } from "./core/id.js";
import { validateGraph } from "./core/graph.js";
import { ProjectRepository } from "./core/persistence.js";
import { createProject, normalizeProjectForReopen, parseProjectDocument } from "./core/project.js";
import { frameDurationTicks, formatTimecode, secondsToTicks, ticksToSeconds } from "./core/time.js";
import { evaluateCompositionAtTime } from "./core/evaluator.js";
import type { Asset, GraphNode, MediaFileRuntime, ProjectDocument, TimelineClip, TimelineTrack } from "./core/types.js";
import { probeMediaFile } from "./media/probe.js";

const repository = new ProjectRepository();

export default function App() {
  const store = useRef(new ProjectStore(createProject()));
  const files = useRef(new Map<string, MediaFileRuntime>());
  const [project, setProject] = useState(store.current.project);
  const [activeAssetId, setActiveAssetId] = useState<string | null>(null);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [playheadTicks, setPlayheadTicks] = useState(0);
  const [saved, setSaved] = useState<{ id: string; name: string; updatedAt: string }[]>([]);
  const [message, setMessage] = useState("LOCAL SESSION · NOT SAVED");
  const [busy, setBusy] = useState(false);
  const [mediaQuery, setMediaQuery] = useState("");
  const importRef = useRef<HTMLInputElement>(null);
  const openRef = useRef<HTMLInputElement>(null);
  const relinkRef = useRef<HTMLInputElement>(null);
  const relinkId = useRef<string | null>(null);

  useEffect(() => {
    const unsubscribe = store.current.subscribe(setProject);
    const keys = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
      event.preventDefault();
      event.shiftKey ? store.current.redo() : store.current.undo();
    };
    window.addEventListener("keydown", keys);
    void refreshSaved();
    return () => {
      unsubscribe();
      window.removeEventListener("keydown", keys);
      for (const entry of files.current.values()) URL.revokeObjectURL(entry.objectUrl);
    };
  }, []);

  const activeAsset = project.assets.find((item) => item.id === activeAssetId) ?? null;
  const filteredAssets = project.assets.filter((asset) => asset.displayName.toLowerCase().includes(mediaQuery.trim().toLowerCase()));
  const activeClip = project.composition.timeline.tracks.flatMap((track) => track.clips).find((clip) => clip.id === activeClipId) ?? null;
  const totalClips = project.composition.timeline.tracks.reduce((count, track) => count + track.clips.length, 0);
  const evaluation = useMemo(() => evaluateCompositionAtTime(project, playheadTicks), [project, playheadTicks]);
  const timelineClipAtPlayhead = project.composition.timeline.tracks.flatMap((track) => track.clips).find((clip) => playheadTicks >= clip.startTicks && playheadTicks < clip.startTicks + clip.durationTicks) ?? null;
  const compositionClip = evaluation.video.at(-1) ?? evaluation.audio.at(-1) ?? null;
  const previewAsset = compositionClip?.asset ?? (totalClips === 0 ? activeAsset : timelineClipAtPlayhead ? project.assets.find((asset) => asset.id === timelineClipAtPlayhead.assetId) ?? null : null);
  const previewClip = compositionClip?.clip ?? timelineClipAtPlayhead;
  const previewSourceTime = compositionClip ? ticksToSeconds(compositionClip.sourceTimeTicks) : 0;
  const timelineEndTicks = Math.max(secondsToTicks(15), ...project.composition.timeline.tracks.flatMap((track) => track.clips.map((clip) => clip.startTicks + clip.durationTicks)));
  const sources = project.composition.graph.nodes.filter((node): node is Extract<GraphNode, { type: "source" }> => node.type === "source");
  const validation = useMemo(() => validateGraph(project.composition.graph), [project.composition.graph]);

  async function refreshSaved() {
    try { setSaved(await repository.list()); } catch { setSaved([]); }
  }

  function clearRuntime() {
    for (const entry of files.current.values()) URL.revokeObjectURL(entry.objectUrl);
    files.current.clear();
  }

  function sourceNode(asset: Asset): Extract<GraphNode, { type: "source" }> {
    return {
      id: createId("node"), type: "source", version: 1, assetId: asset.id,
      mediaType: asset.kind === "audio" ? "audio" : "video",
      position: { x: 40, y: 90 + sources.length * 116 },
    };
  }

  async function importFiles(list: FileList | File[]) {
    setBusy(true);
    let count = 0;
    for (const file of Array.from(list)) {
      try {
        const result = await probeMediaFile(file);
        store.current.dispatch({ type: "add-asset", asset: result.asset, sourceNode: sourceNode(result.asset) });
        files.current.set(result.asset.id, { file: result.file, objectUrl: result.objectUrl });
        setActiveAssetId(result.asset.id);
        setActiveClipId(null);
        count++;
      } catch (error) {
        setMessage(file.name + " · " + (error instanceof Error ? error.message : "IMPORT FAILED"));
      }
    }
    setBusy(false);
    if (count) setMessage("IMPORTED " + count + " LOCAL SOURCE" + (count === 1 ? "" : "S"));
  }

  function addToTimeline(asset: Asset) {
    const track = project.composition.timeline.tracks.find((item) => item.kind === (asset.kind === "audio" ? "audio" : "video"));
    const node = sources.find((item) => item.assetId === asset.id);
    if (!track || !node) { setMessage("NO COMPATIBLE TRACK OR SOURCE NODE"); return; }
    const duration = Math.max(asset.metadata.durationTicks ?? secondsToTicks(5), 1);
    const clip = createClip(asset.id, node.id, appendStartTicks(track), duration);
    store.current.dispatch({ type: "add-clip", clip, trackId: track.id });
    setActiveAssetId(asset.id);
    setActiveClipId(clip.id);
    setMessage("SOURCE PLACED ON " + track.name.toUpperCase());
  }


  async function loadDemoSession() {
    if (project.assets.length || busy) return;
    setBusy(true);
    const samples = [
      { name: "01 — FORM / INTERRUPTION.svg", background: "#c9d7bb", ink: "#172019", accent: "#ef694f", title: "FORM", subtitle: "A STUDY IN INTERRUPTION", motif: "circle" },
      { name: "02 — BODY / SIGNAL.svg", background: "#d9c8ae", ink: "#25211d", accent: "#7c8f6c", title: "BODY", subtitle: "SIGNAL WITHOUT A FIXED SHAPE", motif: "bars" },
      { name: "03 — TRACE / MEMORY.svg", background: "#b9c9d0", ink: "#17232a", accent: "#d4ef73", title: "TRACE", subtitle: "NOTHING IS REALLY ERASED", motif: "rings" },
    ];
    try {
      let startTicks = 0;
      let firstAssetId: string | null = null;
      let firstClipId: string | null = null;
      for (let index = 0; index < samples.length; index++) {
        const sample = samples[index];
        const motif = sample.motif === "circle"
          ? '<circle cx="760" cy="390" r="220" fill="none" stroke="' + sample.accent + '" stroke-width="72"/><path d="M160 720 L1180 180" stroke="' + sample.ink + '" stroke-width="3"/>'
          : sample.motif === "bars"
            ? '<path d="M180 170 H1160 M180 260 H980 M180 350 H1100 M180 440 H840 M180 530 H1120 M180 620 H940" stroke="' + sample.accent + '" stroke-width="42"/><rect x="820" y="160" width="260" height="470" fill="none" stroke="' + sample.ink + '" stroke-width="3"/>'
            : '<circle cx="820" cy="390" r="250" fill="none" stroke="' + sample.accent + '" stroke-width="2"/><circle cx="820" cy="390" r="170" fill="none" stroke="' + sample.ink + '" stroke-width="2"/><circle cx="820" cy="390" r="90" fill="' + sample.accent + '"/>';
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="' + sample.background + '"/>' + motif + '<text x="92" y="120" fill="' + sample.ink + '" font-family="Arial,sans-serif" font-size="18" letter-spacing="7">ELI LAB / MATERIAL STUDIES — 2026</text><text x="92" y="600" fill="' + sample.ink + '" font-family="Arial,sans-serif" font-size="112" font-weight="700" letter-spacing="-5">' + sample.title + '</text><text x="98" y="646" fill="' + sample.ink + '" font-family="Arial,sans-serif" font-size="16" letter-spacing="5">' + sample.subtitle + '</text><text x="1188" y="665" text-anchor="end" fill="' + sample.ink + '" font-family="Arial,sans-serif" font-size="13" letter-spacing="3">0' + (index + 1) + ' / 03</text></svg>';
        const file = new File([svg], sample.name, { type: "image/svg+xml", lastModified: Date.now() });
        const result = await probeMediaFile(file);
        const node: Extract<GraphNode, { type: "source" }> = {
          id: createId("node"), type: "source", version: 1, assetId: result.asset.id,
          mediaType: "video", position: { x: 40, y: 90 + index * 116 },
        };
        store.current.dispatch({ type: "add-asset", asset: result.asset, sourceNode: node });
        files.current.set(result.asset.id, { file: result.file, objectUrl: result.objectUrl });
        const videoTrack = store.current.project.composition.timeline.tracks.find((track) => track.kind === "video");
        if (!videoTrack) throw new Error("Demo video track is unavailable.");
        const clip = createClip(result.asset.id, node.id, startTicks, result.asset.metadata.durationTicks ?? secondsToTicks(5));
        store.current.dispatch({ type: "add-clip", clip, trackId: videoTrack.id });
        startTicks += clip.durationTicks;
        if (index === 0) { firstAssetId = result.asset.id; firstClipId = clip.id; }
      }
      store.current.dispatch({ type: "rename-project", name: "UNFIXED — Material Study 01" });
      setActiveAssetId(firstAssetId);
      setActiveClipId(firstClipId);
      setPlayheadTicks(0);
      setMessage("SAMPLE SESSION LOADED · REPLACE OR EXTEND WITH YOUR OWN MATERIAL");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "COULD NOT LOAD SAMPLE SESSION");
    } finally {
      setBusy(false);
    }
  }

  function dropOnTimeline(kind: "asset" | "clip", id: string, trackId: string, startTicks: number) {
    try {
      if (kind === "clip") {
        const sourceTrack = project.composition.timeline.tracks.find((track) => track.clips.some((clip) => clip.id === id));
        if (!sourceTrack || sourceTrack.id !== trackId) throw new Error("Cross-track moves are not available yet; move clips within their current track.");
        store.current.dispatch({ type: "move-clip", clipId: id, startTicks });
        setActiveClipId(id);
        setMessage("CLIP MOVED · CHANGE RECORDED IN PROJECT HISTORY");
        return;
      }
      const asset = project.assets.find((item) => item.id === id);
      const track = project.composition.timeline.tracks.find((item) => item.id === trackId);
      const node = sources.find((item) => item.assetId === id);
      if (!asset || !track || !node) throw new Error("Dropped source is no longer available.");
      if ((asset.kind === "audio") !== (track.kind === "audio")) throw new Error("This source cannot be placed on that track.");
      const duration = Math.max(asset.metadata.durationTicks ?? secondsToTicks(5), 1);
      const clip = createClip(asset.id, node.id, startTicks, duration);
      store.current.dispatch({ type: "add-clip", clip, trackId });
      setActiveAssetId(asset.id);
      setActiveClipId(clip.id);
      setPlayheadTicks(startTicks);
      setMessage("SOURCE PLACED AT " + ticksToSeconds(startTicks).toFixed(2) + " S");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "TIMELINE DROP FAILED");
    }
  }

  async function save() {
    setBusy(true);
    try {
      await repository.save(project);
      await refreshSaved();
      setMessage("SAVED TO THIS BROWSER · " + new Date().toLocaleTimeString());
    } catch (error) { setMessage(error instanceof Error ? error.message : "SAVE FAILED"); }
    finally { setBusy(false); }
  }

  async function openSaved(id: string) {
    if (!id) return;
    setBusy(true);
    try {
      const stored = await repository.get(id);
      if (!stored) throw new Error("Saved project not found.");
      clearRuntime();
      store.current.replace(normalizeProjectForReopen(stored));
      setActiveAssetId(null);
      setActiveClipId(null);
      setMessage("OPENED · RELINK LOCAL MEDIA TO PREVIEW");
    } catch (error) { setMessage(error instanceof Error ? error.message : "OPEN FAILED"); }
    finally { setBusy(false); }
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = project.name.trim().replace(/[^a-z0-9-_]+/gi, "-") + ".eliproject.json";
    anchor.click();
    URL.revokeObjectURL(url);
    setMessage("PROJECT JSON EXPORTED · SOURCE MEDIA STAYS LOCAL");
  }

  async function openJson(file?: File) {
    if (!file) return;
    try {
      const parsed = parseProjectDocument(await file.text());
      clearRuntime();
      store.current.replace(parsed);
      setActiveAssetId(null);
      setActiveClipId(null);
      await repository.save(parsed);
      await refreshSaved();
      setMessage("PROJECT OPENED · RELINK SOURCES TO PREVIEW");
    } catch (error) { setMessage(error instanceof Error ? error.message : "INVALID PROJECT FILE"); }
  }

  async function relink(file?: File) {
    const id = relinkId.current;
    const existing = project.assets.find((asset) => asset.id === id);
    if (!file || !id || !existing) return;
    try {
      const result = await probeMediaFile(file);
      if (result.asset.kind !== existing.kind) {
        URL.revokeObjectURL(result.objectUrl);
        throw new Error("Selected media type does not match the missing source.");
      }
      const previous = files.current.get(id);
      if (previous) URL.revokeObjectURL(previous.objectUrl);
      files.current.set(id, { file: result.file, objectUrl: result.objectUrl });
      store.current.dispatch({
        type: "relink-asset", assetId: id,
        sourceReference: result.asset.sourceReference, metadata: result.asset.metadata,
      });
      setActiveAssetId(id);
      setMessage("SOURCE RELINKED · " + file.name);
    } catch (error) { setMessage(error instanceof Error ? error.message : "RELINK FAILED"); }
    finally { relinkId.current = null; }
  }

  function trim(clip: TimelineClip, delta: number) {
    const next = Math.max(1, clip.durationTicks + secondsToTicks(delta));
    try { store.current.dispatch({ type: "trim-clip", clipId: clip.id, durationTicks: next }); }
    catch (error) { setMessage(error instanceof Error ? error.message : "TRIM FAILED"); }
  }

  function move(clip: TimelineClip, delta: number) {
    const next = Math.max(0, clip.startTicks + secondsToTicks(delta));
    try { store.current.dispatch({ type: "move-clip", clipId: clip.id, startTicks: next }); }
    catch (error) { setMessage(error instanceof Error ? error.message : "MOVE FAILED"); }
  }

  function updatePlayheadFromSource(clip: TimelineClip, sourceSeconds: number) {
    const sourceTicks = secondsToTicks(sourceSeconds);
    const elapsedSourceTicks = Math.max(0, sourceTicks - clip.sourceInTicks);
    const elapsedProjectTicks = elapsedSourceTicks * clip.playbackRate.denominator / clip.playbackRate.numerator;
    setPlayheadTicks(Math.max(clip.startTicks, Math.min(clip.startTicks + clip.durationTicks, Math.round(clip.startTicks + elapsedProjectTicks))));
  }

  return <main className="shell">
    <header className="topbar">
      <div className="brand"><b>ELI</b><span>LAB / VIDEO EDITOR</span></div>
      <div className="actions">
        <input aria-label="Project name" className="project-name" value={project.name} onChange={(event) => store.current.dispatch({ type: "rename-project", name: event.target.value || "Untitled composition" })} />
        <button onClick={() => store.current.undo()} disabled={!store.current.canUndo}>UNDO</button>
        <button onClick={() => store.current.redo()} disabled={!store.current.canRedo}>REDO</button>
        <select value="" aria-label="Open local project" onChange={(event) => void openSaved(event.target.value)}>
          <option value="">OPEN LOCAL</option>{saved.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <button className="primary" onClick={() => void save()} disabled={busy}>SAVE</button>
        <button onClick={exportJson}>EXPORT JSON</button>
        <button onClick={() => openRef.current?.click()}>OPEN JSON</button>
      </div>
      <div className="local"><i /> LOCAL ONLY</div>
    </header>

    <section className="workspace">
      <aside className="panel media">
        <Heading index="01" title="SOURCE BIN" info={project.assets.length + " ITEMS"} />
        <button className="import" onClick={() => importRef.current?.click()} disabled={busy}><span>＋</span> IMPORT MEDIA <kbd>⌘ I</kbd></button>
        <label className="media-search-wrap"><span>⌕</span><input className="media-search" value={mediaQuery} onChange={(event) => setMediaQuery(event.target.value)} placeholder="Find source…" aria-label="Filter media sources" /></label>
        <div className="asset-list">
          {!project.assets.length && <div className="empty">Your source bin is empty.<small>Bring in video, audio or still images to begin a composition.</small></div>}
          {project.assets.length > 0 && filteredAssets.length === 0 && <div className="empty">No matching sources.<small>Try another filename.</small></div>}
          {filteredAssets.map((asset) => <article className={"asset " + (asset.id === activeAssetId ? "selected" : "")} key={asset.id}>
            <button className="asset-main" draggable onDragStart={(event) => { event.dataTransfer.setData("application/x-eli-asset", asset.id); event.dataTransfer.effectAllowed = "copy"; }} onClick={() => { setActiveAssetId(asset.id); setActiveClipId(null); }}>
              <span className={"kind " + asset.kind}>{asset.kind === "video" ? "V" : asset.kind === "audio" ? "A" : "I"}</span>
              <span className="asset-label"><b title={asset.displayName}>{asset.displayName}</b><small>{asset.kind.toUpperCase()} · {bytes(asset.sourceReference.size)}</small></span>
              <i className={asset.availability === "available" ? "online" : "offline"} />
            </button>
            <div className="asset-links">
              {asset.availability === "missing"
                ? <button onClick={() => { relinkId.current = asset.id; relinkRef.current?.click(); }}>RELINK SOURCE</button>
                : <button onClick={() => addToTimeline(asset)}>＋ TIMELINE</button>}
            </div>
          </article>)}
        </div>
        <div className="foot">SOURCE FILES ARE NEVER UPLOADED.</div>
      </aside>

      <section className="center">
        <section className="panel viewer">
          <Heading index="02" title="PROGRAM VIEWER" info={compositionClip ? "TIMELINE COMPOSITION" : totalClips ? "NO ACTIVE CLIP" : "SOURCE MONITOR"} />
          <div className="stage">
            {previewAsset && files.current.has(previewAsset.id) ? <Preview key={previewAsset.id + (previewClip?.id ?? "source")} asset={previewAsset} runtime={files.current.get(previewAsset.id)!} currentTimeSeconds={previewSourceTime} onTimeUpdate={previewClip ? (seconds) => updatePlayheadFromSource(previewClip, seconds) : undefined} />
              : <ViewerEmpty title={previewAsset ? "SOURCE OFFLINE" : totalClips ? "NO ACTIVE CLIP" : "READY FOR MATERIAL"} detail={previewAsset ? "Relink this source to preview the composition." : totalClips ? "Move the playhead over a clip to preview it." : "Import a local file to begin building your composition."} canImport={!previewAsset && totalClips === 0} onImport={() => importRef.current?.click()} onDemo={() => void loadDemoSession()} />}
          </div>
          <div className="viewer-meta"><span>{previewAsset?.displayName ?? "—"}</span><span>{previewAsset?.metadata.width ? previewAsset.metadata.width + " × " + previewAsset.metadata.height : previewAsset?.metadata.mimeType ?? "1920 × 1080"}</span><span>{compositionClip ? "COMPOSITION OUTPUT" : "SOURCE PREVIEW"}</span></div>
        </section>

        <section className="panel graph">
          <Heading index="03" title="NODE OVERVIEW" info={validation.valid ? "GRAPH VALID" : "GRAPH ERROR"} />
          <div className="graph-view">
            <div className="sources">
              {sources.length === 0 && <small className="muted">SOURCE NODES APPEAR AFTER IMPORT.</small>}
              {sources.map((node, index) => {
                const asset = project.assets.find((item) => item.id === node.assetId);
                return <button key={node.id} className={"node source-node " + (asset?.id === activeAssetId ? "node-active" : "")} onClick={() => asset && setActiveAssetId(asset.id)}>
                  <small>SRC / {String(index + 1).padStart(2, "0")}</small><b>{asset?.displayName ?? "Missing source"}</b><em>{node.mediaType.toUpperCase()} · CONNECTED</em>
                </button>;
              })}
            </div>
            <div className="edge"><span>{project.composition.graph.connections.length} CONNECTIONS</span><i /></div>
            <div className="node output"><small>OUT / 01</small><b>COMPOSITION OUTPUT</b><em>VIDEO + AUDIO</em></div>
          </div>
          <div className="graph-foot">SHARED PROJECT MODEL · {validation.errors.length} VALIDATION ERRORS</div>
        </section>
      </section>

      <aside className="panel inspector">
        <Heading index="04" title="INSPECTOR" info={activeClip ? "CLIP" : activeAsset ? "SOURCE" : "—"} />
        {activeClip ? <div className="inspect">
          <small>TIMELINE CLIP / EDITABLE</small><h2>{project.assets.find((asset) => asset.id === activeClip.assetId)?.displayName ?? "Unknown source"}</h2>
          <Prop label="START" value={ticksToSeconds(activeClip.startTicks).toFixed(2) + " s"} />
          <Prop label="DURATION" value={ticksToSeconds(activeClip.durationTicks).toFixed(2) + " s"} />
          <Prop label="SOURCE IN" value={ticksToSeconds(activeClip.sourceInTicks).toFixed(2) + " s"} />
          <div className="edit-row"><span>MOVE</span><button onClick={() => move(activeClip, -1)}>−1s</button><button onClick={() => move(activeClip, 1)}>＋1s</button></div>
          <div className="edit-row"><span>TRIM END</span><button onClick={() => trim(activeClip, -1)}>−1s</button><button onClick={() => trim(activeClip, 1)}>＋1s</button></div>
        </div> : activeAsset ? <div className="inspect">
          <small>SOURCE ASSET / {activeAsset.kind.toUpperCase()}</small><h2>{activeAsset.displayName}</h2>
          <Prop label="FORMAT" value={activeAsset.metadata.mimeType || "UNKNOWN"} />
          <Prop label="SIZE" value={bytes(activeAsset.sourceReference.size)} />
          <Prop label="DIMENSIONS" value={activeAsset.metadata.width ? activeAsset.metadata.width + " × " + activeAsset.metadata.height : "—"} />
          <Prop label="DURATION" value={activeAsset.metadata.durationTicks ? ticksToSeconds(activeAsset.metadata.durationTicks).toFixed(2) + " s" : "—"} />
          <Prop label="STATUS" value={activeAsset.availability.toUpperCase()} />
          {activeAsset.availability === "available" && <button className="primary wide" onClick={() => addToTimeline(activeAsset)}>ADD TO TIMELINE</button>}
        </div> : <div className="empty">Select a source or timeline clip to inspect its properties.</div>}
        <div className="unfixed"><small>UNFIXED / PRINCIPLE 01</small><b>IDENTITY ≠ REALISATION</b><p>Source material remains intact. Every edit is an interpretation, not an overwrite.</p></div>
      </aside>
    </section>

    <section className="panel timeline">
      <Heading index="05" title="TIMELINE" info={project.settings.frameRate.numerator + "/" + project.settings.frameRate.denominator + " FPS · " + project.settings.canvas.width + " × " + project.settings.canvas.height} />
      <div className="timeline-transport">
        <button onClick={() => setPlayheadTicks(0)}>⟲ START</button>
        <output>{formatTimecode(playheadTicks, project.settings.frameRate)}</output>
        <input aria-label="Timeline playhead" type="range" min={0} max={timelineEndTicks} step={frameDurationTicks(project.settings.frameRate)} value={Math.min(playheadTicks, timelineEndTicks)} onChange={(event) => setPlayheadTicks(Number(event.target.value))} />
        <span>{ticksToSeconds(timelineEndTicks).toFixed(2)} s</span>
      </div>
      <div className="tracks">
        {project.composition.timeline.tracks.map((track) => <Track key={track.id} track={track} assets={project.assets} activeClipId={activeClipId} playheadTicks={playheadTicks} frameRate={project.settings.frameRate} onSelect={(clip) => { setActiveClipId(clip.id); setActiveAssetId(clip.assetId); setPlayheadTicks(clip.startTicks); }} onDropItem={dropOnTimeline} />)}
      </div>
    </section>
    <footer className="status"><span>{message}</span><span>{project.assets.length} SOURCES · {totalClips} CLIPS</span><span>SCHEMA {project.schemaVersion}.0</span></footer>
    <input ref={importRef} hidden type="file" multiple accept="video/*,audio/*,image/*" onChange={(event) => { if (event.target.files) void importFiles(event.target.files); event.currentTarget.value = ""; }} />
    <input ref={openRef} hidden type="file" accept=".json,application/json" onChange={(event) => { void openJson(event.target.files?.[0]); event.currentTarget.value = ""; }} />
    <input ref={relinkRef} hidden type="file" accept="video/*,audio/*,image/*" onChange={(event) => { void relink(event.target.files?.[0]); event.currentTarget.value = ""; }} />
  </main>;
}

function Heading({ index, title, info }: { index: string; title: string; info?: string }) {
  return <div className="heading"><div><span>{index}</span><b>{title}</b></div>{info && <small>{info}</small>}</div>;
}
function ViewerEmpty({ title, detail, canImport, onImport, onDemo }: { title: string; detail: string; canImport: boolean; onImport: () => void; onDemo: () => void }) {
  return canImport
    ? <div className="viewer-empty-wrap"><button className="viewer-empty-action" onClick={onImport}><span className="viewer-empty-mark">＋</span><b>{title}</b><small>{detail}</small><em>SELECT LOCAL MEDIA</em></button><button className="demo-load" onClick={onDemo}>LOAD SAMPLE SESSION <span>↗</span></button></div>
    : <div className="placeholder"><span>／</span><b>{title}</b><small>{detail}</small></div>;
}
function Preview({ asset, runtime, currentTimeSeconds, onTimeUpdate }: { asset: Asset; runtime: MediaFileRuntime; currentTimeSeconds: number; onTimeUpdate?: (seconds: number) => void }) {
  const mediaRef = useRef<HTMLMediaElement>(null);
  useEffect(() => {
    const media = mediaRef.current;
    if (!media || asset.kind === "image" || !Number.isFinite(currentTimeSeconds)) return;
    if (Math.abs(media.currentTime - currentTimeSeconds) > 0.3) media.currentTime = currentTimeSeconds;
  }, [asset.kind, runtime.objectUrl, currentTimeSeconds]);
  if (asset.kind === "video") return <video ref={(element) => { mediaRef.current = element; }} src={runtime.objectUrl} controls playsInline preload="metadata" onTimeUpdate={(event) => onTimeUpdate?.(event.currentTarget.currentTime)} />;
  if (asset.kind === "audio") return <div className="audio-preview"><b>AUDIO<br />SOURCE</b><audio ref={(element) => { mediaRef.current = element; }} src={runtime.objectUrl} controls preload="metadata" onTimeUpdate={(event) => onTimeUpdate?.(event.currentTarget.currentTime)} /></div>;
  return <img src={runtime.objectUrl} alt={asset.displayName} />;
}
function Prop({ label, value }: { label: string; value: string }) {
  return <div className="prop"><span>{label}</span><b>{value}</b></div>;
}
function Track({ track, assets, activeClipId, playheadTicks, frameRate, onSelect, onDropItem }: { track: TimelineTrack; assets: Asset[]; activeClipId: string | null; playheadTicks: number; frameRate: { numerator: number; denominator: number }; onSelect: (clip: TimelineClip) => void; onDropItem: (kind: "asset" | "clip", id: string, trackId: string, startTicks: number) => void }) {
  const end = track.clips.reduce((value, clip) => Math.max(value, clip.startTicks + clip.durationTicks), secondsToTicks(15));
  const width = Math.max(900, ticksToSeconds(end) * 60 + 240);
  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const assetId = event.dataTransfer.getData("application/x-eli-asset");
    const clipId = event.dataTransfer.getData("application/x-eli-clip");
    const rect = event.currentTarget.getBoundingClientRect();
    const rawTicks = secondsToTicks(Math.max(0, (event.clientX - rect.left) / 60));
    const frameTicks = frameDurationTicks(frameRate);
    const startTicks = Math.round(rawTicks / frameTicks) * frameTicks;
    if (assetId) onDropItem("asset", assetId, track.id, startTicks);
    else if (clipId) onDropItem("clip", clipId, track.id, startTicks);
  }
  return <div className="track-row">
    <div className="track-name"><i className={track.kind} />{track.name}</div>
    <div className="lane" style={{ minWidth: width }} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.types.includes("application/x-eli-asset") ? "copy" : "move"; }} onDrop={handleDrop}>
      {Array.from({ length: Math.ceil(width / 300) }, (_, i) => <span className="tick" key={i} style={{ left: i * 300 }}>{String(i * 5).padStart(2, "0")}s</span>)}
      <span className="timeline-playhead" style={{ left: ticksToSeconds(playheadTicks) * 60 }} />
      {track.clips.map((clip) => {
        const asset = assets.find((item) => item.id === clip.assetId);
        return <button key={clip.id} draggable className={"clip " + (activeClipId === clip.id ? "clip-active" : "")} style={{ left: ticksToSeconds(clip.startTicks) * 60, width: Math.max(70, ticksToSeconds(clip.durationTicks) * 60) }} onDragStart={(event) => { event.dataTransfer.setData("application/x-eli-clip", clip.id); event.dataTransfer.effectAllowed = "move"; }} onClick={() => onSelect(clip)}>
          <b>{asset?.displayName ?? "Missing source"}</b><small>{ticksToSeconds(clip.durationTicks).toFixed(1)}s</small>
        </button>;
      })}
      {!track.clips.length && <span className="lane-empty">DROP A SOURCE HERE OR USE THE MEDIA BIN</span>}
    </div>
  </div>;
}
function bytes(size: number): string {
  if (size < 1024) return size + " B";
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + " KB";
  return (size / (1024 * 1024)).toFixed(1) + " MB";
}
