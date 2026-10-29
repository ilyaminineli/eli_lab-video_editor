"""Export an MV AutoCut edit plan to Apple FCPXML for DaVinci Resolve.

This adapter intentionally supports the stable subset needed for rough-cut review:
- progressive project frame rate
- source file assets with file:// URLs
- one video spine (connected sequential clips represented as spine clips)
- original music as a connected audio asset
- no baked-in effects or transition claims

The output is an interchange timeline, not a native .drp project. Resolve's FCPXML
parser behaviour can vary by version; inspect the imported timeline before finishing.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.parse
import xml.etree.ElementTree as ET
from fractions import Fraction
from pathlib import Path
from typing import Any


def fraction_seconds(seconds: float, fps: Fraction) -> str:
    """Quantize seconds to project frames and return FCPXML rational seconds."""
    frames = round(seconds * float(fps))
    value = Fraction(frames, 1) / fps
    return f"{value.numerator}/{value.denominator}s"


def frame_duration(seconds: float, fps: Fraction) -> Fraction:
    frames = round(seconds * float(fps))
    return Fraction(frames, 1) / fps


def file_url(path: str | Path) -> str:
    return Path(path).expanduser().resolve().as_uri()


def media_duration(path: Path) -> float:
    """Read duration using ffprobe; fail clearly if probe is unavailable."""
    import shutil
    import subprocess

    if shutil.which("ffprobe") is None:
        raise RuntimeError("ffprobe was not found. Install FFmpeg (including ffprobe) and add it to PATH.")
    cmd = [
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(path),
    ]
    try:
        result = subprocess.run(cmd, check=True, capture_output=True, text=True)
        return float(result.stdout.strip())
    except (subprocess.CalledProcessError, ValueError) as exc:
        raise RuntimeError(f"Could not read media duration: {path}") from exc


def load_plan(plan_path: Path) -> dict[str, Any]:
    try:
        plan = json.loads(plan_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"Cannot read edit plan JSON: {plan_path}: {exc}") from exc
    if not isinstance(plan.get("segments"), list) or not plan["segments"]:
        raise ValueError("Edit plan must contain a non-empty 'segments' array.")
    if not plan.get("music"):
        raise ValueError("Edit plan does not include a 'music' path.")
    return plan


def make_fcpxml(plan_path: Path, output_path: Path, fps_value: str = "24", title: str | None = None) -> Path:
    plan = load_plan(plan_path)
    try:
        fps = Fraction(fps_value)
    except (ValueError, ZeroDivisionError) as exc:
        raise ValueError("--fps must be a valid rate such as 24, 25, 30, 24000/1001, or 30000/1001") from exc
    if fps <= 0:
        raise ValueError("--fps must be positive")

    music = Path(plan["music"]).expanduser().resolve()
    if not music.is_file():
        raise FileNotFoundError(f"Music file from plan does not exist: {music}")

    # Quantize all edit points to the target project timebase. Keep the output timeline
    # contiguous even if old JSON values contain floating-point drift.
    segments = sorted(plan["segments"], key=lambda item: float(item["timeline_start"]))
    asset_paths: list[Path] = []
    seen: set[str] = set()
    for segment in segments:
        source = Path(segment["source_file"]).expanduser().resolve()
        if not source.is_file():
            raise FileNotFoundError(f"Source video from plan does not exist: {source}")
        if str(source) not in seen:
            seen.add(str(source))
            asset_paths.append(source)
    if str(music) not in seen:
        asset_paths.append(music)

    duration_frames = 0
    for segment in segments:
        duration_frames += max(1, round(float(segment["duration"]) * float(fps)))
    total_duration = Fraction(duration_frames, 1) / fps

    # FCPXML v1.10 is a commonly used modern interchange version. Resolve imports
    # FCPXML, but exact support should be verified on the user's installed version.
    fcpxml = ET.Element("fcpxml", {"version": "1.10"})
    resources = ET.SubElement(fcpxml, "resources")
    ET.SubElement(resources, "format", {
        "id": "r1",
        "name": f"FFVideoFormat{round(float(fps))}p",
        "frameDuration": f"{fps.denominator}/{fps.numerator}s",
        "width": str(plan.get("size", [1920, 1080])[0]),
        "height": str(plan.get("size", [1920, 1080])[1]),
        "colorSpace": "1-1-1 (Rec. 709)",
    })

    asset_id_by_path: dict[str, str] = {}
    id_counter = 2
    for path in asset_paths:
        asset_id = f"r{id_counter}"
        id_counter += 1
        asset_id_by_path[str(path)] = asset_id
        is_audio = path == music
        try:
            duration = media_duration(path)
        except RuntimeError:
            # Video assets can still be described by the maximum used source end if
            # ffprobe is missing, but audio length matters for the full song. We prefer
            # a strict error here to avoid silently generating a broken timeline.
            raise
        asset = ET.SubElement(resources, "asset", {
            "id": asset_id,
            "name": path.name,
            "start": "0s",
            "duration": fraction_seconds(duration, fps),
            "hasVideo": "0" if is_audio else "1",
            "hasAudio": "1" if is_audio else "0",
            "format": "r1",
            "audioSources": "1" if is_audio else "0",
            "audioChannels": "2" if is_audio else "0",
        })
        ET.SubElement(asset, "media-rep", {
            "kind": "original-media",
            "src": file_url(path),
        })

    library = ET.SubElement(fcpxml, "library")
    event = ET.SubElement(library, "event", {"name": "MV AutoCut"})
    project = ET.SubElement(event, "project", {"name": title or plan_path.stem.replace(".edit", "")})
    sequence = ET.SubElement(project, "sequence", {
        "format": "r1",
        "duration": fraction_seconds(float(total_duration), fps),
        "tcStart": "0s",
        "tcFormat": "NDF",
        "audioLayout": "stereo",
        "audioRate": "48k",
    })
    spine = ET.SubElement(sequence, "spine")

    timeline_cursor = Fraction(0, 1)
    for index, segment in enumerate(segments, start=1):
        source_path = str(Path(segment["source_file"]).expanduser().resolve())
        clip_dur = frame_duration(float(segment["duration"]), fps)
        source_start = frame_duration(float(segment["source_start"]), fps)
        clip = ET.SubElement(spine, "asset-clip", {
            "name": f"{index:03d} — {Path(source_path).name}",
            "ref": asset_id_by_path[source_path],
            "offset": f"{timeline_cursor.numerator}/{timeline_cursor.denominator}s",
            "start": f"{source_start.numerator}/{source_start.denominator}s",
            "duration": f"{clip_dur.numerator}/{clip_dur.denominator}s",
            "format": "r1",
            "tcFormat": "NDF",
            "lane": "0",
        })
        # Keep selection rationale available as lightweight metadata for human review.
        ET.SubElement(clip, "note").text = (
            f"music_energy={float(segment.get('music_energy', 0.0)):.3f}; "
            f"target_motion={float(segment.get('target_motion', 0.0)):.3f}; "
            f"measured_motion={float(segment.get('measured_motion', 0.0)):.3f}"
        )
        timeline_cursor += clip_dur

    # Use the song as an audio-only connected clip above the video spine.
    music_id = asset_id_by_path[str(music)]
    audio = ET.SubElement(spine, "asset-clip", {
        "name": f"Music — {music.name}",
        "ref": music_id,
        "offset": "0s",
        "start": "0s",
        "duration": fraction_seconds(min(media_duration(music), float(total_duration)), fps),
        "lane": "-1",
        "role": "dialogue",
    })

    output_path = output_path.expanduser().resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    tree = ET.ElementTree(fcpxml)
    ET.indent(tree, space="  ")
    tree.write(output_path, encoding="UTF-8", xml_declaration=True)
    # Basic read-back validation catches malformed XML before the user imports it.
    ET.parse(output_path)
    return output_path


def main() -> int:
    parser = argparse.ArgumentParser(description="Convert an MV AutoCut .edit.json plan to DaVinci Resolve-friendly FCPXML.")
    parser.add_argument("--plan", required=True, type=Path, help="Existing .edit.json edit plan")
    parser.add_argument("--output", type=Path, default=None, help="Output .fcpxml path (defaults beside the plan)")
    parser.add_argument("--fps", default="24", help="Timeline frame rate: 24, 25, 30, 24000/1001, 30000/1001")
    parser.add_argument("--title", default=None, help="Timeline/project name")
    args = parser.parse_args()
    output = args.output or args.plan.with_suffix(".fcpxml")
    try:
        result = make_fcpxml(args.plan, output, args.fps, args.title)
        print(f"FCPXML written: {result}")
        print("In DaVinci Resolve: File > Import > Timeline, then select the .fcpxml file.")
        print("Inspect the imported timeline and relink media if Resolve cannot find source files.")
        return 0
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
