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
