import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { isFirebaseUser } from "@/lib/server-auth";

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 Mo

// Délivre un jeton d'envoi vers Vercel Blob, uniquement pour un utilisateur connecté à l'admin.
export async function POST(request: Request) {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (_pathname, clientPayload) => {
        if (!(await isFirebaseUser(clientPayload))) {
          throw new Error("Non autorisé");
        }
        return {
          allowedContentTypes: ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime"],
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: true, // URL unique à chaque envoi : pas de cache périmé après remplacement
        };
      },
      onUploadCompleted: async () => {},
    });
    return NextResponse.json(json);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
