import { NextResponse } from "next/server";
import { del } from "@vercel/blob";
import { isFirebaseUser } from "@/lib/server-auth";
import { MEDIA_BASE_URL } from "@/lib/media";

// Supprime un fichier de notre stockage Vercel Blob (admin connecté uniquement).
export async function POST(request: Request) {
  const idToken = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!(await isFirebaseUser(idToken))) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const { url } = (await request.json().catch(() => ({}))) as { url?: string };
  if (!url || !url.startsWith(`${MEDIA_BASE_URL}/`)) {
    return NextResponse.json({ error: "URL invalide" }, { status: 400 });
  }
  try {
    await del(url);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
