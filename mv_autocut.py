#!/usr/bin/env python3
"""Music-driven automatic music-video rough cutter.

Analyses a music track for beat positions and energy, analyses source footage for
motion and hard cuts, then assembles a beat-aligned rough cut with FFmpeg.

This is an intentionally transparent MVP: it uses rhythm, motion, and shot-change
signals rather than claiming to understand the semantic meaning of footage.
"""
from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
import tempfile
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import cv2
import librosa
import numpy as np

VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v", ".mpg", ".mpeg"}


@dataclass
class VideoAnalysis:
    path: str
    duration: float
    times: list[float]
    motion: list[float]
    cuts: list[float]


@dataclass
class EditSegment:
    timeline_start: float
    timeline_end: float
    source_file: str
    source_start: float
    duration: float
    music_energy: float
    target_motion: float
    measured_motion: float
    cut_penalty: float


def run_checked(command: list[str]) -> None:
    try:
        subprocess.run(command, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    except subprocess.CalledProcessError as exc:
        details = (exc.stderr or exc.stdout or str(exc))[-5000:]
        raise RuntimeError(f"Command failed:\n{' '.join(command)}\n\n{details}") from exc


def require_ffmpeg() -> None:
    if shutil.which("ffmpeg") is None:
        raise RuntimeError("FFmpeg was not found. Install FFmpeg and make sure 'ffmpeg' is on PATH.")


def normalize(values: np.ndarray, low_q: float = 10, high_q: float = 90) -> np.ndarray:
    if values.size == 0:
        return values
    lo, hi = np.percentile(values, [low_q, high_q])
    if not np.isfinite(lo) or not np.isfinite(hi) or hi - lo < 1e-8:
        return np.zeros_like(values, dtype=np.float32)
    return np.clip((values - lo) / (hi - lo), 0.0, 1.0).astype(np.float32)


def analyse_music(path: Path, manual_bpm: float | None) -> tuple[float, np.ndarray, np.ndarray, np.ndarray, float]:
    print(f"[1/4] Analysing music: {path.name}")
    y, sr = librosa.load(str(path), sr=22050, mono=True)
    if y.size == 0:
        raise RuntimeError(f"The audio file appears to be empty: {path}")
    duration = float(len(y) / sr)
    hop = 512

    rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=hop)[0]
    rms_times = librosa.frames_to_time(np.arange(len(rms)), sr=sr, hop_length=hop)
    energy = normalize(rms)

    if manual_bpm is not None:
        if not 30 <= manual_bpm <= 300:
            raise ValueError("--bpm must be between 30 and 300")
        tempo = float(manual_bpm)
        period = 60.0 / tempo
        # Use an explicit tempo grid anchored at zero when the user supplies BPM.
        beats = np.arange(0.0, duration + period, period, dtype=np.float64)
    else:
        tempo_raw, beat_frames = librosa.beat.beat_track(y=y, sr=sr, hop_length=hop, trim=False)
        tempo_arr = np.asarray(tempo_raw).reshape(-1)
        tempo = float(tempo_arr[0]) if tempo_arr.size else 0.0
        beats = librosa.frames_to_time(beat_frames, sr=sr, hop_length=hop).astype(np.float64)
        beats = beats[(beats >= 0.0) & (beats < duration)]
        if len(beats) < 2:
            onset_times = librosa.onset.onset_detect(y=y, sr=sr, hop_length=hop, units="time")
            beats = np.asarray(onset_times, dtype=np.float64)
        if len(beats) >= 2:
            period = float(np.median(np.diff(beats)))
        else:
            period = 0.5
            tempo = 60.0 / period
        if not np.isfinite(period) or period < 0.15 or period > 2.0:
            period = 60.0 / tempo if 30 <= tempo <= 300 else 0.5
        if len(beats) == 0:
            beats = np.arange(0.0, duration + period, period, dtype=np.float64)
        else:
            # Extend the detected beat sequence to cover the beginning and end.
            pre: list[float] = []
            t = float(beats[0]) - period
            while t > 0.05:
                pre.append(t)
                t -= period
            post: list[float] = []
            t = float(beats[-1]) + period
            while t < duration:
                post.append(t)
                t += period
            beats = np.unique(np.concatenate([np.asarray(pre), beats, np.asarray(post)]))

    beats = np.unique(np.clip(beats, 0.0, duration))
    print(f"       Duration {duration:.2f}s | estimated tempo {tempo:.1f} BPM | {len(beats)} beat points")
    return duration, beats, rms_times.astype(np.float64), energy.astype(np.float64), tempo


def analyse_video(path: Path, sample_fps: float = 4.0, width: int = 320, height: int = 180) -> VideoAnalysis:
    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video: {path}")
    fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
    frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    if fps <= 0:
        fps = 25.0
    duration = frame_count / fps if frame_count > 0 else 0.0
    step = max(1, int(round(fps / max(sample_fps, 0.5))))

    times: list[float] = []
    motions: list[float] = []
    cuts: list[float] = []
    previous_gray: np.ndarray | None = None
    frame_idx = 0

    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if frame_idx % step == 0:
            small = cv2.resize(frame, (width, height), interpolation=cv2.INTER_AREA)
            gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
            t = frame_idx / fps
            motion_value = 0.0
            if previous_gray is not None:
                flow = cv2.calcOpticalFlowFarneback(
                    previous_gray, gray, None,
                    pyr_scale=0.5, levels=2, winsize=15, iterations=2,
                    poly_n=5, poly_sigma=1.1, flags=0,
                )
                magnitude = cv2.magnitude(flow[..., 0], flow[..., 1])
                motion_value = float(np.mean(magnitude))
                diff = float(np.mean(cv2.absdiff(previous_gray, gray)) / 255.0)
                # A conservative signal for likely hard scene changes.
                if diff >= 0.42:
                    cuts.append(t)
            times.append(t)
            motions.append(motion_value)
            previous_gray = gray
        frame_idx += 1

    cap.release()
    if not times:
        raise RuntimeError(f"No frames could be analysed in: {path}")
    if duration <= 0:
        duration = max(times[-1], 0.1)
    return VideoAnalysis(
        path=str(path.resolve()), duration=float(duration),
        times=times, motion=motions, cuts=cuts,
    )


def beat_interval(beat_grid: np.ndarray, t: float) -> float:
    pos = int(np.searchsorted(beat_grid, t + 0.05, side="left"))
    if pos >= len(beat_grid):
        return max(0.25, float(beat_grid[-1] - beat_grid[-2]) if len(beat_grid) > 1 else 0.5)
    if pos == 0:
        return float(beat_grid[0]) if beat_grid[0] > 0 else (float(beat_grid[1] - beat_grid[0]) if len(beat_grid) > 1 else 0.5)
    return float(beat_grid[pos] - beat_grid[pos - 1])


def make_cut_points(
    duration: float,
    beats: np.ndarray,
    energy_times: np.ndarray,
    energy: np.ndarray,
    style: str,
    min_shot: float,
    max_shot: float,
) -> list[float]:
    beat_grid = np.unique(np.clip(np.concatenate(([0.0], beats, [duration])), 0.0, duration))
    if len(beat_grid) < 2:
        return [0.0, duration]

    cuts = [0.0]
    t = 0.0
    safety = 0
    while t < duration - 0.03 and safety < 10000:
        safety += 1
        e = float(np.interp(min(t + 0.2, duration), energy_times, energy)) if len(energy_times) else 0.5
        interval = beat_interval(beat_grid, t)
        if style == "cinematic":
            beats_per_shot = 4 if e < 0.58 else 2
        elif style == "rhythmic":
            beats_per_shot = 2 if e < 0.35 else 1
        elif style == "glitch":
            beats_per_shot = 1 if e >= 0.25 else 2
        else:  # balanced
            beats_per_shot = 4 if e < 0.27 else (2 if e < 0.64 else 1)

        # Move forward through detected beat points; snap cut points to the grid.
        next_idx = int(np.searchsorted(beat_grid, t + 0.04, side="right"))
        target_idx = min(next_idx + max(0, beats_per_shot - 1), len(beat_grid) - 1)
        target = float(beat_grid[target_idx])

        # Enforce practical shot lengths without abandoning the musical grid.
        if target - t < min_shot:
            farther = int(np.searchsorted(beat_grid, t + min_shot, side="left"))
            target = float(beat_grid[min(farther, len(beat_grid) - 1)])
        if target - t > max_shot:
            limit = t + max_shot
            later = beat_grid[(beat_grid > t + min_shot) & (beat_grid <= limit + 1e-5)]
            target = float(later[-1]) if later.size else min(limit, duration)
        if target <= t + 0.02:
            target = min(duration, t + max(min_shot, interval))
        target = min(target, duration)
        cuts.append(target)
        t = target

    if cuts[-1] < duration:
        cuts.append(duration)
    cuts[-1] = duration
    # Deduplicate extremely close points, retaining the final endpoint.
    cleaned = [cuts[0]]
    for p in cuts[1:]:
        if p - cleaned[-1] >= 0.18 or abs(p - duration) < 1e-5:
            cleaned.append(p)
    if cleaned[-1] < duration:
        cleaned.append(duration)
    return cleaned


def interval_motion(video: VideoAnalysis, start: float, end: float) -> float:
    times = np.asarray(video.times)
    motion = np.asarray(video.motion)
    left = max(0, int(np.searchsorted(times, start, side="left")) - 1)
    right = min(len(times), int(np.searchsorted(times, end, side="right")) + 1)
    selected = motion[left:right]
    return float(np.mean(selected)) if selected.size else 0.0


def make_edit_plan(
    analyses: list[VideoAnalysis],
    cut_points: list[float],
    music_times: np.ndarray,
    music_energy: np.ndarray,
    style: str,
) -> list[EditSegment]:
    all_motion = np.concatenate([np.asarray(v.motion, dtype=np.float32) for v in analyses if v.motion])
    motion_unit = normalize(all_motion)
    motion_low = float(np.percentile(all_motion, 10)) if all_motion.size else 0.0
    motion_high = float(np.percentile(all_motion, 90)) if all_motion.size else 1.0
    if motion_high <= motion_low:
        motion_high = motion_low + 1.0

    edit: list[EditSegment] = []
    used_ranges: dict[str, list[tuple[float, float]]] = {v.path: [] for v in analyses}
    recent_paths: list[str] = []

    for i in range(len(cut_points) - 1):
        start_t, end_t = cut_points[i], cut_points[i + 1]
        seg_dur = end_t - start_t
        if seg_dur < 0.08:
            continue
        e = float(np.interp(min(start_t + 0.2, music_times[-1]), music_times, music_energy)) if len(music_times) else 0.5
        if style == "cinematic":
            target = 0.08 + 0.72 * e
        elif style == "rhythmic":
            target = 0.25 + 0.75 * e
        elif style == "glitch":
            target = 0.30 + 0.70 * e
        else:
            target = 0.12 + 0.82 * e

        best: tuple[float, VideoAnalysis, float, float, float] | None = None
        for video_index, v in enumerate(analyses):
            # Step at half a second; keep source windows fully within each file.
            max_start = v.duration - seg_dur
            if max_start < 0:
                continue
            candidate_starts = np.arange(0.0, max_start + 1e-5, 0.5)
            if candidate_starts.size == 0:
                candidate_starts = np.asarray([0.0])
            # Add starts immediately after detected cuts, which can produce cleaner shots.
            extras = [c + 0.03 for c in v.cuts if 0 <= c + 0.03 <= max_start]
            if extras:
                candidate_starts = np.unique(np.concatenate([candidate_starts, np.asarray(extras)]))

            for source_start in candidate_starts:
                source_end = source_start + seg_dur
                raw_motion = interval_motion(v, float(source_start), float(source_end))
                motion_score = float(np.clip((raw_motion - motion_low) / (motion_high - motion_low), 0.0, 1.0))
                in_window_cuts = sum(1 for c in v.cuts if source_start + 0.05 < c < source_end - 0.05)
                cut_penalty = 0.12 * in_window_cuts if style != "glitch" else 0.035 * in_window_cuts
                score = abs(motion_score - target) + cut_penalty

                # Encourage source diversity and avoid repeatedly selecting the same footage span.
                if v.path in recent_paths[-2:]:
                    score += 0.12
                for old_start, old_end in used_ranges[v.path]:
                    overlap = max(0.0, min(source_end, old_end) - max(float(source_start), old_start))
                    if overlap > 0:
                        score += 0.20 * (overlap / seg_dur)
                # Tiny deterministic preference for clips that have not appeared recently.
                score += (video_index * 1e-7) + (float(source_start) * 1e-9)
                candidate = (score, v, float(source_start), raw_motion, cut_penalty)
                if best is None or candidate[0] < best[0]:
                    best = candidate

        if best is None:
            # Last-resort fallback for very short source clips: select the longest clip and
            # allow the render step to stretch its available duration slightly if necessary.
            v = max(analyses, key=lambda x: x.duration)
            source_start = 0.0
            raw_motion = interval_motion(v, 0.0, min(seg_dur, v.duration))
            best = (1.0, v, source_start, raw_motion, 0.25)

        _, chosen, source_start, raw_motion, cut_penalty = best
        used_ranges[chosen.path].append((source_start, min(chosen.duration, source_start + seg_dur)))
        recent_paths.append(chosen.path)
        recent_paths = recent_paths[-5:]
        measured = float(np.clip((raw_motion - motion_low) / (motion_high - motion_low), 0.0, 1.0))
        edit.append(EditSegment(
            timeline_start=float(start_t), timeline_end=float(end_t),
            source_file=chosen.path, source_start=source_start, duration=float(seg_dur),
            music_energy=e, target_motion=target, measured_motion=measured,
            cut_penalty=float(cut_penalty),
        ))

    return edit


def render_segment(segment: EditSegment, destination: Path, width: int, height: int, fps: int) -> None:
    source = Path(segment.source_file)
    source_available = max(0.0, segment.duration)
    # All selected candidates normally fit. If a source is too short, slow it down to fill
    # the target duration rather than silently creating a gap in the output.
    probe = cv2.VideoCapture(str(source))
    source_fps = float(probe.get(cv2.CAP_PROP_FPS) or 25.0)
    source_frames = int(probe.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    probe.release()
    source_duration = source_frames / source_fps if source_frames and source_fps > 0 else 0.0
    available = max(0.05, min(segment.duration, source_duration - segment.source_start))
    stretch = segment.duration / available if available > 0 else 1.0
    vf = (
        f"trim=duration={available:.4f},setpts={stretch:.8f}*(PTS-STARTPTS),"
        f"fps={fps},scale={width}:{height}:force_original_aspect_ratio=increase,"
        f"crop={width}:{height},setsar=1,format=yuv420p"
    )
    command = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-ss", f"{segment.source_start:.4f}", "-i", str(source),
        "-an", "-vf", vf,
        "-t", f"{segment.duration:.4f}", "-r", str(fps),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(destination),
    ]
    run_checked(command)


def concat_and_mux(parts: list[Path], music: Path, output: Path, duration: float, fps: int) -> None:
    list_file = output.with_suffix(".concat.txt")
    with list_file.open("w", encoding="utf-8") as f:
        for part in parts:
            p = str(part.resolve()).replace("'", "'\\''")
            f.write(f"file '{p}'\n")
    command = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-f", "concat", "-safe", "0", "-i", str(list_file),
        "-i", str(music), "-map", "0:v:0", "-map", "1:a:0",
        "-t", f"{duration:.4f}", "-r", str(fps),
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "320k",
        "-movflags", "+faststart", "-shortest", str(output),
    ]
    run_checked(command)
    try:
        list_file.unlink()
    except OSError:
        pass


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Generate a beat- and motion-aware music-video rough cut from a song and a folder of clips."
    )
    parser.add_argument("--music", required=True, type=Path, help="Audio track (WAV, MP3, FLAC, etc.)")
    parser.add_argument("--clips", required=True, type=Path, help="Folder containing source video clips")
    parser.add_argument("--output", default=Path("mv_autocut.mp4"), type=Path, help="Output MP4 path")
    parser.add_argument("--style", choices=["balanced", "cinematic", "rhythmic", "glitch"], default="balanced")
    parser.add_argument("--bpm", type=float, default=None, help="Optional manual BPM override; useful for ambient or unusual music")
    parser.add_argument("--size", default="1920x1080", help="Output frame size, e.g. 1920x1080 or 1080x1920")
    parser.add_argument("--fps", type=int, default=24)
    parser.add_argument("--analysis-fps", type=float, default=4.0, help="Frames per second sampled for motion analysis")
    parser.add_argument("--min-shot", type=float, default=0.65, help="Minimum shot duration in seconds")
    parser.add_argument("--max-shot", type=float, default=4.5, help="Maximum shot duration in seconds")
    parser.add_argument("--keep-temp", action="store_true", help="Keep rendered intermediate segments")
    args = parser.parse_args()

    try:
        require_ffmpeg()
        music = args.music.expanduser().resolve()
        clips_dir = args.clips.expanduser().resolve()
        output = args.output.expanduser().resolve()
        if not music.is_file():
            raise FileNotFoundError(f"Music file not found: {music}")
        if not clips_dir.is_dir():
            raise NotADirectoryError(f"Clip folder not found: {clips_dir}")
        clips = sorted(p for p in clips_dir.rglob("*") if p.is_file() and p.suffix.lower() in VIDEO_EXTS)
        if not clips:
            raise RuntimeError(f"No supported video files were found in {clips_dir}")
        try:
            width_s, height_s = args.size.lower().split("x", 1)
            width, height = int(width_s), int(height_s)
        except Exception as exc:
            raise ValueError("--size must look like 1920x1080") from exc
        if width < 2 or height < 2 or args.fps < 1:
            raise ValueError("Output width/height and FPS must be positive")
        if args.min_shot <= 0 or args.max_shot < args.min_shot:
            raise ValueError("Shot duration settings are invalid")

        music_duration, beats, music_times, music_energy, tempo = analyse_music(music, args.bpm)
        analyses: list[VideoAnalysis] = []
        print(f"[2/4] Analysing {len(clips)} source video(s) for motion and scene changes")
        for index, clip in enumerate(clips, start=1):
            print(f"       {index}/{len(clips)} {clip.name}")
            analyses.append(analyse_video(clip, sample_fps=args.analysis_fps))
        print("[3/4] Building a music-synchronised edit plan")
        cut_points = make_cut_points(
            music_duration, beats, music_times, music_energy,
            args.style, args.min_shot, args.max_shot,
        )
        edit = make_edit_plan(analyses, cut_points, music_times, music_energy, args.style)
        if not edit:
            raise RuntimeError("No edit segments could be planned. Check the audio and source footage.")

        output.parent.mkdir(parents=True, exist_ok=True)
        temp_root = Path(tempfile.mkdtemp(prefix="mv_autocut_", dir=str(output.parent)))
        try:
            parts: list[Path] = []
            print(f"[4/4] Rendering {len(edit)} segment(s) and muxing the final video")
            for i, segment in enumerate(edit, start=1):
                part = temp_root / f"part_{i:05d}.mp4"
                render_segment(segment, part, width, height, args.fps)
                parts.append(part)
                if i == 1 or i == len(edit) or i % 10 == 0:
                    print(f"       Rendered {i}/{len(edit)}")
            concat_and_mux(parts, music, output, music_duration, args.fps)
            plan_path = output.with_suffix(".edit.json")
            plan = {
                "music": str(music), "output": str(output), "duration": music_duration,
                "estimated_bpm": tempo, "style": args.style, "size": [width, height], "fps": args.fps,
                "segments": [asdict(s) for s in edit],
            }
            plan_path.write_text(json.dumps(plan, indent=2), encoding="utf-8")
            if args.keep_temp:
                kept = output.parent / (output.stem + "_segments")
                if kept.exists():
                    shutil.rmtree(kept)
                shutil.copytree(temp_root, kept)
                print(f"Intermediate segments saved to: {kept}")
            print(f"Done: {output}")
            print(f"Edit plan: {plan_path}")
        finally:
            if not args.keep_temp:
                shutil.rmtree(temp_root, ignore_errors=True)
        return 0
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
