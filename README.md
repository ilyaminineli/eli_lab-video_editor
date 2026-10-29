# MV AutoCut — beat + motion-driven music-video rough cutter

A command-line Python MVP that assembles source footage into a music video by matching the music's beat/energy to motion in the footage.

## What it does

1. Estimates beat positions and loudness/energy from the music.
2. Samples footage and estimates visual motion using optical flow.
3. Detects likely hard cuts from frame-to-frame image differences.
4. Chooses cut durations according to the song's energy and selected style.
5. Chooses source windows whose motion level roughly matches the music section.
6. Renders an MP4 through FFmpeg and writes a JSON edit plan you can inspect or use as a basis for an editor integration.

## Requirements

- Python 3.10 or newer recommended
- FFmpeg installed and available on `PATH`
- Python dependencies in `requirements.txt`

Install dependencies:

```bash
python -m pip install -r requirements.txt
```

## Example

```bash
python mv_autocut.py --music "music.wav" --clips "./footage" --output "mv.mp4" --style balanced
```

Vertical output:

```bash
python mv_autocut.py --music "music.wav" --clips "./footage" --output "mv_vertical.mp4" --size 1080x1920 --fps 24 --style rhythmic
```

Manual tempo override (useful when beat tracking struggles with ambient, rubato, or unusual music):

```bash
python mv_autocut.py --music "music.wav" --clips "./footage" --output "mv.mp4" --bpm 96
```

Styles:

- `balanced`: fewer cuts in quieter sections and quicker edits as the track gets louder.
- `cinematic`: longer shots and softer motion matching.
- `rhythmic`: faster cutting and a stronger preference for higher-motion footage.
- `glitch`: short rhythm-led cuts and more tolerance for detected internal scene changes.

## Output

- `mv.mp4`: rendered music video
- `mv.edit.json`: source in/out points, timeline times, local music energy and motion-match information for each segment

Use `--keep-temp` to keep individual rendered segments for debugging.

## Current MVP limitations

- Motion matching is based on visual movement, not semantic understanding (e.g. it does not know that a shot contains a face, a landscape, or a specific lyric-related object).
- Beat tracking can be inaccurate on free-time, ambient, or highly syncopated tracks; use `--bpm` where appropriate.
- It does not yet perform object tracking, optical-flow warping, lyric alignment, generative effects, camera-motion stabilisation, or an editable NLE timeline export.
- This is a first rough-cut generator, not a replacement for an editor's final artistic decisions. Inspect the generated video and edit plan before publishing.


## DaVinci Resolve workflow (editable timeline)

The recommended workflow is to generate an edit plan, export FCPXML, and import that timeline into DaVinci Resolve. This keeps the original source media on the timeline so you can adjust cuts, grade shots, replace clips, and add Fusion titles/effects in Resolve.

### 1. Generate the rough-cut edit plan

The existing CLI writes a rendered MP4 and a JSON edit plan next to it:

```bash
python mv_autocut.py --music "./media/song.wav" --clips "./media/footage" --output "./output/rough_cut.mp4" --style balanced
```

### 2. Convert the edit plan to FCPXML

```bash
python mv_autocut_fcpxml.py --plan "./output/rough_cut.edit.json" --output "./output/rough_cut.fcpxml" --fps 24 --title "MV Rough Cut"
```

Supported frame-rate inputs include `24`, `25`, `30`, `24000/1001` and `30000/1001`. Use the frame rate you intend to use for the Resolve timeline.

The exporter checks that the source files in the edit plan still exist and uses FFprobe to read their durations. Keep the media paths stable until the timeline is imported. Source paths with spaces and non-ASCII characters are encoded as file URLs.

### 3. Import into DaVinci Resolve

1. Open your Resolve project.
2. Choose **File → Import → Timeline**.
3. Select `rough_cut.fcpxml`.
4. Confirm the import settings; if Resolve reports offline media, relink to the source footage folder.
5. Inspect the music/video alignment and all cut points before continuing the edit.

### Important notes

- The FCPXML exporter is an initial interchange adapter. FCPXML support and mapping details can differ between Resolve versions; validate the result in your own Resolve installation before relying on it for a final deliverable.
- The edit plan has only one video sequence and a music clip. It does not yet export the full Resolve project, Fusion compositions, transitions, grades, or effect plugins.
- The MP4 render workflow remains available and unchanged.
- If only an editable timeline is needed, the current MVP still runs its render step before writing the JSON. A future CLI refactor should separate analysis/planning from rendering so timeline-only runs avoid the MP4 render cost.
- For precise editing, the edit decisions are quantized to the selected project frame rate. Source offsets and cut durations are therefore rounded to frame boundaries.
