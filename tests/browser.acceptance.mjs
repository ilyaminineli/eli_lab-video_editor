import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function aligned(page) {
  const boxes = await page.evaluate(() => {
    const overlay = document.querySelector(".viewer-transform-overlay");
    const canvas = document.querySelector("#editor-compositor");
    if (!overlay || !canvas || overlay.hidden) return null;
    const a = overlay.getBoundingClientRect(), b = canvas.getBoundingClientRect();
    return [Math.abs(a.left-b.left), Math.abs(a.top-b.top), Math.abs(a.width-b.width), Math.abs(a.height-b.height)];
  });
  assert.ok(boxes, "viewer transform overlay must be active");
  assert.ok(boxes.every((value) => value <= 1.5), "overlay must track the displayed canvas: " + boxes.join(", "));
}

async function drag(page, selector, dx, dy, shift = false) {
  const box = await page.locator(selector).boundingBox();
  assert.ok(box, selector + " must be visible");
  const x = box.x + box.width/2, y = box.y + box.height/2;
  await page.mouse.move(x,y); await page.mouse.down();
  if (shift) await page.keyboard.down("Shift");
  await page.mouse.move(x+dx,y+dy,{steps:8});
  if (shift) await page.keyboard.up("Shift");
  await page.mouse.up();
}

async function makeVideo(page) {
  return page.evaluate(async () => {
    if (!HTMLCanvasElement.prototype.captureStream || !window.MediaRecorder) throw new Error("Canvas MediaRecorder unavailable");
    const canvas=document.createElement("canvas"); canvas.width=320; canvas.height=180;
    const ctx=canvas.getContext("2d"), stream=canvas.captureStream(12);
    const type=["video/webm;codecs=vp8","video/webm"].find((t)=>MediaRecorder.isTypeSupported(t));
    const recorder=new MediaRecorder(stream,type?{mimeType:type}:{}), chunks=[];
    recorder.addEventListener("dataavailable",(e)=>{if(e.data.size)chunks.push(e.data);});
    const stopped=new Promise((resolve)=>recorder.addEventListener("stop",resolve,{once:true}));
    recorder.start(); const start=performance.now();
    await new Promise((resolve)=>{const draw=(now)=>{
      const phase=(now-start)/1100;ctx.fillStyle="#172019";ctx.fillRect(0,0,320,180);
      ctx.fillStyle=phase<.5?"#ef694f":"#d4ef73";ctx.fillRect(30+phase*100,35,130,110);
      if(phase<1)requestAnimationFrame(draw);else resolve();
    };requestAnimationFrame(draw);});
    recorder.stop();await stopped;stream.getTracks().forEach((track)=>track.stop());
    return Array.from(new Uint8Array(await new Blob(chunks,{type:recorder.mimeType||"video/webm"}).arrayBuffer()));
  });
}

test("M2.5 browser acceptance: still/video transforms, touch, responsive geometry and project round-trip", {timeout:120000}, async()=>{
  const browser=await chromium.launch({headless:true});
  const temp=await mkdtemp(path.join(tmpdir(),"eli-editor-"));
  const errors=[];
  try {
    const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true,hasTouch:true});
    const page=await context.newPage();page.on("pageerror",(error)=>errors.push(error.message));
    await page.goto(pathToFileURL(path.join(root,"index.html")).href);
    await page.locator("#root .shell").waitFor();
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#172019"/><circle cx="640" cy="360" r="230" fill="#ef694f"/><path d="M0 0L1280 720M1280 0L0 720" stroke="#d4ef73" stroke-width="24"/></svg>';
    await page.locator("#import-files").setInputFiles({name:"acceptance-still.svg",mimeType:"image/svg+xml",buffer:Buffer.from(svg)});
    await page.waitForFunction(()=>document.querySelector("#status-message")?.textContent.includes("IMPORTED 1 LOCAL SOURCE"));
    await page.locator(".asset").filter({hasText:"acceptance-still.svg"}).locator('[data-action="add-asset"]').click();
    await page.locator(".viewer-transform-overlay:not([hidden])").waitFor();
    await page.waitForFunction(()=>{const c=document.querySelector("#editor-compositor");if(!c)return false;const p=c.getContext("2d").getImageData(c.width/2,c.height*200/720,1,1).data;return p[0]>150&&p[1]<150;});
    await aligned(page);

    await drag(page,".transform-bounds",48,24);
    await page.waitForFunction(()=>Number(document.querySelector('[data-visual-field="x"]')?.value)>30);
    const x=page.locator('[data-visual-field="x"]');
    const moved=Number(await x.inputValue());assert.ok(moved>30&&moved<150,"drag delta must map from CSS pixels to project pixels");
    await page.locator('[data-action="undo"]').click();
    await page.waitForFunction(()=>Math.abs(Number(document.querySelector('[data-visual-field="x"]')?.value))<1);
    await page.locator('[data-action="redo"]').click();
    await page.waitForFunction(()=>Number(document.querySelector('[data-visual-field="x"]')?.value)>30);
    const beforeNudge=Number(await x.inputValue());
    await page.locator(".transform-bounds").focus();await page.keyboard.press("ArrowRight");
    await page.waitForFunction((v)=>Number(document.querySelector('[data-visual-field="x"]')?.value)>v,beforeNudge);

    await drag(page,".transform-handle-nw",-44,-32);
    await page.waitForFunction(()=>Number(document.querySelector('[data-visual-field="scaleX"]')?.value)>100);
    await drag(page,".transform-handle-rotate",120,0,true);
    await page.waitForFunction(()=>{const v=Number(document.querySelector('[data-visual-field="rotation"]')?.value);return v!==0&&Math.abs(v%15)<.01;});
    const fit=page.locator('[data-visual-field="fitMode"]');
    for(const mode of ["contain","cover","stretch","native"]){await fit.selectOption(mode);await aligned(page);}
    const crop=page.locator("details.crop-editor");
    if(!(await crop.evaluate((e)=>e.open)))await crop.locator("summary").click();
    await page.locator('[data-visual-field="cropLeft"]').fill("10");
    await page.locator('[data-visual-field="cropLeft"]').press("Enter");
    await aligned(page);

    await page.setViewportSize({width:900,height:800});await page.locator('[data-panel="viewer"]').evaluate(element=>element.click());await page.waitForTimeout(150);await aligned(page);
    await page.setViewportSize({width:390,height:844});await page.waitForTimeout(150);await aligned(page);
    const bounds=await page.locator(".transform-bounds").boundingBox();assert.ok(bounds);
    const touch=await context.newCDPSession(page),tx=bounds.x+bounds.width/2,ty=bounds.y+bounds.height/2;
    const touchBefore=Number(await x.inputValue());
    await touch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:tx,y:ty,id:1,radiusX:2,radiusY:2,force:1}]});
    await touch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:tx+24,y:ty+12,id:1,radiusX:2,radiusY:2,force:1}]});
    await touch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await page.waitForFunction((v)=>Number(document.querySelector('[data-visual-field="x"]')?.value)>v+10,touchBefore);
    await aligned(page);

    const video=await makeVideo(page);
    await page.locator("#import-files").setInputFiles({name:"acceptance-video.webm",mimeType:"video/webm",buffer:Buffer.from(video)});
    await page.waitForFunction(()=>document.querySelector("#status-message")?.textContent.includes("IMPORTED 1 LOCAL SOURCE"));
    await page.locator('[data-panel="media"]').click();
    await page.locator(".asset").filter({hasText:"acceptance-video.webm"}).locator('[data-action="add-asset"]').click();
    await page.locator(".clip").last().click();
    await page.locator('[data-panel="viewer"]').evaluate(element=>element.click());
    await page.locator(".viewer-transform-overlay:not([hidden])").waitFor();
    await page.waitForFunction(()=>{const c=document.querySelector("#editor-compositor");if(!c)return false;const p=c.getContext("2d").getImageData(Math.round(c.width*150/320),Math.round(c.height/2),1,1).data;return p[0]>150||p[1]>150;});
    await aligned(page);
    await drag(page,".transform-bounds",20,14);
    await page.waitForFunction(()=>document.querySelector("#status-message")?.textContent.includes("VIEWER TRANSFORM COMMITTED"));

    const downloadPromise=page.waitForEvent("download");await page.locator('[data-action="export"]').click();
    const download=await downloadPromise,jsonPath=path.join(temp,"viewer-roundtrip.json");await download.saveAs(jsonPath);
    const saved=JSON.parse(await readFile(jsonPath,"utf8"));
    const clips=saved.composition.timeline.tracks.flatMap((track)=>track.clips);
    assert.ok(clips.some((clip)=>Math.abs(clip.visual.x)>.01));
    assert.ok(clips.some((clip)=>clip.visual.rotation!==0&&clip.visual.rotation%15===0));
    await page.locator("#open-project").setInputFiles(jsonPath);
    await page.waitForFunction(()=>document.querySelector("#status-message")?.textContent.includes("PROJECT OPENED"));
    assert.ok(await page.locator(".clip").count()>=2);
    await page.locator('[data-action="create-realisation"]').click();
    await page.locator('[data-panel="timeline"]').click();await page.locator(".clip").first().click();
    await page.locator('[data-panel="viewer"]').evaluate(element=>element.click());
    assert.equal(await page.locator(".viewer-transform-overlay").count(),0,"A/B mode must remain non-editable with a selected clip");
    assert.deepEqual(errors,[],"no uncaught browser runtime errors");
    await context.close();
  } finally {await browser.close();await rm(temp,{recursive:true,force:true});}
});


test("M3.1 browser acceptance: direct Bézier control-handle editing is atomic and undoable", {timeout:90000}, async()=>{
  const browser=await chromium.launch({headless:true});
  try {
    const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
    const page=await context.newPage(), errors=[];
    page.on("pageerror",(error)=>errors.push(error.message));
    await page.goto(pathToFileURL(path.join(root,"index.html")).href);
    await page.locator("#root .shell").waitFor();
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#172019"/><circle cx="640" cy="360" r="230" fill="#ef694f"/></svg>';
    await page.locator("#import-files").setInputFiles({name:"bezier-acceptance.svg",mimeType:"image/svg+xml",buffer:Buffer.from(svg)});
    await page.waitForFunction(()=>document.querySelector("#status-message")?.textContent.includes("IMPORTED 1 LOCAL SOURCE"));
    await page.locator(".asset").filter({hasText:"bezier-acceptance.svg"}).locator('[data-action="add-asset"]').click();
    await page.locator('[data-panel="inspector"]').evaluate(element=>element.click());
    await page.locator(".motion-path-controls > summary").click();
    await page.locator('[data-action="motion-path-create"]').click();
    await page.waitForFunction(()=>document.querySelector("#status-message")?.textContent.includes("MOTION PATH CREATED"));
    const anchors=page.locator(".motion-path-controls .automation-point-row");
    await anchors.nth(1).click();
    const secondX=page.locator('[data-motion-path-field="x"]');
    await secondX.fill("180");await secondX.press("Tab");
    await page.waitForFunction(()=>Number(document.querySelector('[data-motion-path-field="x"]')?.value)===180);
    await anchors.nth(0).click();
    await page.locator('[data-panel="viewer"]').evaluate(element=>element.click());
    const handle=page.locator('.motion-path-overlay [data-motion-path-handle="controlOut"]');
    await handle.waitFor();
    const before=await handle.boundingBox();assert.ok(before,"outgoing Bézier handle should be visible for the first cubic anchor");
    await drag(page,'.motion-path-overlay [data-motion-path-handle="controlOut"]',26,34);
    await page.waitForFunction(()=>document.querySelector("#status-message")?.textContent.includes("BÉZIER CONTROL HANDLE UPDATED"));
    const editedHandle=await handle.boundingBox();assert.ok(editedHandle);
    assert.ok(Math.abs(editedHandle.x-before.x)>5||Math.abs(editedHandle.y-before.y)>5,"drag must move the visible Bézier handle");
    const downloadPromise=page.waitForEvent("download");
    await page.locator('[data-action="export"]').click();
    const download=await downloadPromise;
    const temp=await mkdtemp(path.join(tmpdir(),"eli-bezier-"));
    try {
      const jsonPath=path.join(temp,"bezier.json");await download.saveAs(jsonPath);
      const saved=JSON.parse(await readFile(jsonPath,"utf8"));
      const edited=saved.composition.motionPaths[0].points[0].controlOut;
      assert.ok(edited&&Math.abs(edited.x-60)>1&&Math.abs(edited.y-26)>1,"drag must persist the changed control offset");
    } finally {await rm(temp,{recursive:true,force:true});}
    await page.locator('[data-action="undo"]').click();
    const undoneHandle=await handle.boundingBox();assert.ok(undoneHandle);
    assert.ok(Math.abs(undoneHandle.x-before.x)<1.5&&Math.abs(undoneHandle.y-before.y)<1.5,"undo must restore the default tangent geometry");
    await page.locator('[data-action="redo"]').click();
    const redoneHandle=await handle.boundingBox();assert.ok(redoneHandle);
    assert.ok(Math.abs(redoneHandle.x-editedHandle.x)<1.5&&Math.abs(redoneHandle.y-editedHandle.y)<1.5,"redo must restore the edited tangent geometry");
    assert.deepEqual(errors,[],"Bézier editing must not produce uncaught browser errors");
    await context.close();
  } finally {await browser.close();}
});
