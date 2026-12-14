// Chargement côté serveur des données publiques du site (Firestore, lecture publique via l'API REST).
// Objectif SEO : le HTML initial contient le vrai contenu (portfolio, chiffres, partenaires…) au lieu des valeurs
// par défaut. Le résultat est mis en cache et rafraîchi toutes les 5 minutes (ISR) ; côté navigateur, les écoutes
// temps réel Firestore prennent ensuite le relais.
import { resolveMediaDeep } from "@/lib/media";
import type { SiteContent, SocialLinks, PortfolioItem, Partnership, Testimonial, NextTrip } from "@/types";

export const REVALIDATE_SECONDS = 300;

export interface HomeInitialData {
  content: SiteContent | null;
  socials: SocialLinks | null;
  nextTrip: NextTrip | null;
  portfolio: PortfolioItem[] | null;
  partnerships: Partnership[] | null;
  testimonials: Testimonial[] | null;
}

type FsValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  timestampValue?: string;
  mapValue?: { fields?: Record<string, FsValue> };
  arrayValue?: { values?: FsValue[] };
};
type FsDoc = { name: string; fields?: Record<string, FsValue> };

function decode(v: FsValue): unknown {
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return new Date(v.timestampValue as string);
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue?.values ?? []).map(decode);
  if ("mapValue" in v) return decodeFields(v.mapValue?.fields ?? {});
  return null;
}

function decodeFields(fields: Record<string, FsValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = decode(v);
  return out;
}

function decodeDoc<T>(d: FsDoc): T {
  const id = d.name.split("/").pop() as string;
  return resolveMediaDeep({ id, ...decodeFields(d.fields ?? {}) }) as T;
}

const projectId = () => process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "annabellevoyages";

function url(path: string): string {
  const key = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  return (
    `https://firestore.googleapis.com/v1/projects/${projectId()}/databases/(default)/documents/${path}` +
    `?pageSize=300${key ? `&key=${key}` : ""}`
  );
}

async function getJson(path: string): Promise<{ documents?: FsDoc[] } & Partial<FsDoc> | null> {
  try {
    const res = await fetch(url(path), { next: { revalidate: REVALIDATE_SECONDS } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function getDocument<T>(path: string): Promise<T | null> {
  const json = await getJson(path);
  return json && json.name ? decodeDoc<T>(json as FsDoc) : null;
}

async function getCollection<T extends { order?: number }>(path: string, requireOrder = false): Promise<T[] | null> {
  const json = await getJson(path);
  if (!json) return null;
  let items = (json.documents ?? []).map((d) => decodeDoc<T>(d));
  // La requête côté navigateur utilise orderBy("order") pour le portfolio : elle ignore les documents sans ce champ
  if (requireOrder) items = items.filter((i) => i.order !== undefined);
  return items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/** Données de la page d'accueil. Chaque entrée vaut `null` en cas d'échec : le navigateur prend alors le relais. */
export async function getHomeData(): Promise<HomeInitialData> {
  const [content, socials, nextTrip, portfolio, partnerships, testimonials] = await Promise.all([
    getDocument<SiteContent>("content/main"),
    getDocument<SocialLinks>("socials/main"),
    getDocument<NextTrip>("next_trip/main"),
    getCollection<PortfolioItem>("portfolio", true),
    getCollection<Partnership>("partnerships"),
    getCollection<Testimonial>("testimonials"),
  ]);
  return { content, socials, nextTrip, portfolio, partnerships, testimonials };
}
