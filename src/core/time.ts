import { TICKS_PER_SECOND, type Rational } from "./types.js";

export function secondsToTicks(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 0) {
    throw new RangeError("Time must be a finite, non-negative number of seconds.");
  }
  return Math.round(seconds * TICKS_PER_SECOND);
}

export function ticksToSeconds(ticks: number): number {
  if (!Number.isSafeInteger(ticks) || ticks < 0) {
    throw new RangeError("Ticks must be a non-negative safe integer.");
  }
  return ticks / TICKS_PER_SECOND;
}

export function frameDurationTicks(frameRate: Rational): number {
  const { numerator, denominator } = frameRate;
  if (!Number.isInteger(numerator) || numerator <= 0 || !Number.isInteger(denominator) || denominator <= 0) {
    throw new RangeError("Frame rate must be a positive rational number.");
  }
  const duration = (TICKS_PER_SECOND * denominator) / numerator;
  if (!Number.isSafeInteger(duration)) {
    throw new RangeError("The selected frame rate cannot be represented exactly in the project timebase.");
  }
  return duration;
}

export function formatTimecode(ticks: number, frameRate: Rational): string {
  const frameTicks = frameDurationTicks(frameRate);
  const totalFrames = Math.floor(ticks / frameTicks);
  const fps = Math.round(frameRate.numerator / frameRate.denominator);
  const frames = totalFrames % fps;
  const totalSeconds = Math.floor(totalFrames / fps);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  return [hours, minutes, seconds, frames].map((part) => String(part).padStart(2, "0")).join(":");
}
