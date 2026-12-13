// Les médias (photos / vidéos) sont hébergés sur Vercel Blob.
// Les documents Firestore contiennent encore d'anciennes URLs Firebase Storage :
// on les réécrit à la lecture vers le nouvel hébergement, sans toucher à la base.

export const MEDIA_BASE_URL = (
  process.env.NEXT_PUBLIC_MEDIA_BASE_URL ||
  "https://raicyrfjud84jkqs.public.blob.vercel-storage.com"
).replace(/\/+$/, "");

const FIREBASE_STORAGE_URL = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/([^?#]+)/;

/** Convertit une ancienne URL Firebase Storage en URL Vercel Blob. Les autres URLs sont renvoyées telles quelles. */
export function resolveMediaUrl(url: string): string {
  const match = FIREBASE_STORAGE_URL.exec(url);
  if (!match) return url;
  let path: string;
  try {
    path = decodeURIComponent(match[1]);
  } catch {
    return url;
  }
  // Les vidéos .mov ont été converties en .mp4 lors de la migration
  path = path.replace(/\.mov$/i, ".mp4");
  return `${MEDIA_BASE_URL}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** Réécrit récursivement toutes les URLs de médias d'un document Firestore. */
export function resolveMediaDeep<T>(value: T): T {
  if (typeof value === "string") return resolveMediaUrl(value) as unknown as T;
  if (Array.isArray(value)) return value.map(resolveMediaDeep) as unknown as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = resolveMediaDeep(v);
    return out as T;
  }
  return value;
}
