import { upload } from "@vercel/blob/client";
import { auth } from "./firebase";
import { MEDIA_BASE_URL } from "./media";
import { addStorageEntry, deleteStorageEntryByUrl } from "./firestore";
import imageCompression from "browser-image-compression";

const MAX_IMAGE_SIZE = 50 * 1024 * 1024; // 50 MB
const MAX_VIDEO_SIZE = 100 * 1024 * 1024; // 100 MB (limite du stockage gratuit : privilégier YouTube pour les longues vidéos)

/** Envoie un fichier vers Vercel Blob (jeton délivré par /api/blob-upload, réservé à l'admin connecté). */
async function putBlob(
  path: string,
  body: Blob,
  contentType: string,
  onProgress?: (percent: number) => void
): Promise<string> {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) throw new Error("Session expirée : reconnectez-vous à l'admin");
  const blob = await upload(path, body, {
    access: "public",
    handleUploadUrl: "/api/blob-upload",
    clientPayload: idToken,
    contentType,
    multipart: body.size > 20 * 1024 * 1024,
    onUploadProgress: onProgress ? ({ percentage }) => onProgress(Math.round(percentage)) : undefined,
  });
  return blob.url;
}

export async function compressImage(
  file: File,
  maxWidthOrHeight: number = 1920,
  quality: number = 0.8
): Promise<File> {
  const options = {
    maxSizeMB: 2,
    maxWidthOrHeight,
    useWebWorker: true,
    fileType: "image/jpeg",
    initialQuality: quality,
  };
  return await imageCompression(file, options);
}

export async function uploadImage(
  file: File,
  path: string
): Promise<{ url: string; thumbnailUrl: string }> {
  if (file.size > MAX_IMAGE_SIZE) {
    throw new Error(`Image trop volumineuse (max ${MAX_IMAGE_SIZE / 1024 / 1024} Mo)`);
  }
  const compressed = await compressImage(file, 1920, 0.8);
  const thumbnail = await compressImage(file, 400, 0.75);

  const [url, thumbnailUrl] = await Promise.all([
    putBlob(`${path}/original.jpg`, compressed, "image/jpeg"),
    putBlob(`${path}/thumbnail.jpg`, thumbnail, "image/jpeg"),
  ]);

  // Track both files
  addStorageEntry({ fileName: `${path}/original.jpg`, fileSize: compressed.size, uploadedAt: new Date(), type: "image", url }).catch(() => {});
  addStorageEntry({ fileName: `${path}/thumbnail.jpg`, fileSize: thumbnail.size, uploadedAt: new Date(), type: "image", url: thumbnailUrl }).catch(() => {});

  return { url, thumbnailUrl };
}

export async function uploadSingleImage(
  file: File,
  path: string,
  maxSize: number = 1920
): Promise<string> {
  const compressed = await compressImage(file, maxSize, 0.85);
  const url = await putBlob(path, compressed, "image/jpeg");
  // Track in Firestore
  addStorageEntry({ fileName: path, fileSize: compressed.size, uploadedAt: new Date(), type: "image", url }).catch(() => {});
  return url;
}

/** Supprime un fichier hébergé sur Vercel Blob à partir de son URL. Ignore silencieusement les erreurs et les URLs externes. */
export async function deleteFileByUrl(url: string): Promise<void> {
  if (!url || !url.startsWith(`${MEDIA_BASE_URL}/`)) return;
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return;
    await fetch("/api/blob-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ url }),
    });
    deleteStorageEntryByUrl(url).catch(() => {});
  } catch {
    // ignore — le fichier est peut-être déjà supprimé
  }
}

// --- Video source detection ---

export type VideoSource = "youtube" | "youtube-short" | "instagram" | "tiktok" | "unknown";

export function detectVideoSource(url: string): VideoSource {
  if (!url) return "unknown";
  if (/youtube\.com\/shorts\//.test(url)) return "youtube-short";
  if (/youtube\.com\/watch/.test(url) || /youtu\.be\//.test(url) || /youtube\.com\/embed\//.test(url)) return "youtube";
  if (/instagram\.com\/reel\//.test(url) || /instagram\.com\/p\//.test(url)) return "instagram";
  if (/tiktok\.com/.test(url)) return "tiktok";
  return "unknown";
}

export function getYouTubeId(url: string): string | null {
  const patterns = [
    /youtube\.com\/watch\?v=([^&\s]+)/,
    /youtu\.be\/([^?\s]+)/,
    /youtube\.com\/embed\/([^?\s]+)/,
    /youtube\.com\/shorts\/([^?\s]+)/,
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return null;
}

export function getTikTokId(url: string): string | null {
  const match = url.match(/tiktok\.com\/@[^/]+\/video\/(\d+)/);
  return match ? match[1] : null;
}

export function getInstagramCode(url: string): string | null {
  const match = url.match(/instagram\.com\/(?:reel|p)\/([^/?]+)/);
  return match ? match[1] : null;
}

/** Returns an embed URL for the video, or null if not embeddable. */
export function getVideoEmbedUrl(url: string): string | null {
  const source = detectVideoSource(url);
  if (source === "youtube" || source === "youtube-short") {
    const id = getYouTubeId(url);
    return id ? `https://www.youtube.com/embed/${id}?autoplay=1` : null;
  }
  if (source === "tiktok") {
    const id = getTikTokId(url);
    return id ? `https://www.tiktok.com/embed/v2/${id}` : null;
  }
  // Instagram Reels can't be embedded in a plain iframe — open externally
  return null;
}

/** Returns a thumbnail URL for the video. */
export function getVideoThumbnail(url: string): string {
  const source = detectVideoSource(url);
  if (source === "youtube" || source === "youtube-short") {
    const id = getYouTubeId(url);
    if (id) return `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
  }
  return "/images/placeholders/portfolio.svg";
}

// Keep for backwards compat
export function getYouTubeThumbnail(url: string): string {
  return getVideoThumbnail(url);
}

/**
 * Capture a JPEG thumbnail from a video file at ~1 second.
 * Runs entirely client-side using a hidden <video> + <canvas>.
 */
export async function generateVideoThumbnail(videoFile: File): Promise<Blob | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const objectUrl = URL.createObjectURL(videoFile);
    video.src = objectUrl;
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => URL.revokeObjectURL(objectUrl);

    video.addEventListener("error", (e) => { console.warn("[generateVideoThumbnail] Video load error:", e); cleanup(); resolve(null); });

    video.addEventListener("loadedmetadata", () => {
      video.currentTime = Math.min(1, video.duration * 0.1);
    }, { once: true });

    video.addEventListener("seeked", () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) { cleanup(); resolve(null); return; }
        ctx.drawImage(video, 0, 0);
        canvas.toBlob((blob) => { cleanup(); resolve(blob); }, "image/jpeg", 0.85);
      } catch (err) { console.warn("[generateVideoThumbnail] Canvas error:", err); cleanup(); resolve(null); }
    }, { once: true });

    video.load();
  });
}

/** Envoie la miniature JPEG d'une vidéo. */
export async function uploadVideoThumbnail(blob: Blob, path: string): Promise<string> {
  const url = await putBlob(path, blob, "image/jpeg");
  addStorageEntry({ fileName: path, fileSize: blob.size, uploadedAt: new Date(), type: "image", url }).catch(() => {});
  return url;
}

/** Envoie une vidéo avec suivi de progression. */
export async function uploadVideo(
  file: File,
  path: string,
  onProgress?: (percent: number) => void
): Promise<string> {
  if (file.size > MAX_VIDEO_SIZE) {
    throw new Error(
      `Vidéo trop volumineuse (max ${MAX_VIDEO_SIZE / 1024 / 1024} Mo). Compressez-la ou ajoutez-la via un lien YouTube.`
    );
  }
  const contentType = file.type === "video/quicktime" ? "video/quicktime" : "video/mp4";
  const url = await putBlob(path, file, contentType, onProgress);
  addStorageEntry({ fileName: path, fileSize: file.size, uploadedAt: new Date(), type: "video", url }).catch(() => {});
  return url;
}
