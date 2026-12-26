import { secondsToTicks } from "../core/time.js";
import type { Asset, MediaKind } from "../core/types.js";
import { createId } from "../core/id.js";

export interface ProbedMedia {
  asset: Asset;
  file: File;
  objectUrl: string;
}

export async function probeMediaFile(file: File): Promise<ProbedMedia> {
  const kind = getMediaKind(file);
  if (!kind) throw new Error(`Unsupported media type: ${file.type || file.name}`);
  const objectUrl = URL.createObjectURL(file);
  try {
    const metadata = kind === "image"
      ? await probeImage(objectUrl, file.type)
      : await probeAV(objectUrl, kind, file.type);
    return {
      file,
      objectUrl,
      asset: {
        id: createId("asset"),
        kind,
        displayName: file.name,
        sourceReference: { kind: "local-file", fileName: file.name, size: file.size, lastModified: file.lastModified },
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

function getMediaKind(file: File): MediaKind | undefined {
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  if (file.type.startsWith("image/")) return "image";
  return undefined;
}

function probeImage(url: string, mimeType: string): Promise<Asset["metadata"]> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ mimeType, width: image.naturalWidth, height: image.naturalHeight, durationTicks: secondsToTicks(5) });
    image.onerror = () => reject(new Error("Could not read this image file."));
    image.src = url;
  });
}

function probeAV(url: string, kind: "video" | "audio", mimeType: string): Promise<Asset["metadata"]> {
  return new Promise((resolve, reject) => {
    const media = kind === "video" ? document.createElement("video") : new Audio();
    media.preload = "metadata";
    media.onloadedmetadata = () => {
      const durationTicks = Number.isFinite(media.duration) && media.duration >= 0
        ? Math.max(secondsToTicks(media.duration), 1)
        : undefined;
      const video = media instanceof HTMLVideoElement ? media : undefined;
      resolve({
        mimeType,
        ...(durationTicks === undefined ? {} : { durationTicks }),
        ...(video ? { width: video.videoWidth, height: video.videoHeight } : {}),
      });
      media.removeAttribute("src");
      media.load();
    };
    media.onerror = () => reject(new Error(`Could not read metadata from ${kind} file.`));
    media.src = url;
  });
}
