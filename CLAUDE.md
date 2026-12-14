# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Vercel Deployment Notes

- Deployed on Vercel; treat Functions as stateless + ephemeral
- Store secrets in Vercel Env Variables, not in git or `NEXT_PUBLIC_*`
- Sync env locally with `vercel env pull` / `vercel pull`

## Project Overview

**Annabelle Voyages** is a bilingual (FR/EN) portfolio site and CMS for a travel content creator. It consists of:
- A one-page public vitrine (homepage) with real-time Firestore data
- A protected admin dashboard (`/admin/*`) for managing all site content

## Commands

```bash
npm run dev      # Start dev server (http://localhost:3000)
npm run build    # Production build
npm run lint     # ESLint check
npm run seed     # Populate Firestore with initial data (requires Firebase Admin SDK credentials)
```

No test suite is configured.

## Architecture

**Stack:** Next.js 14 (App Router) · TypeScript · Firebase (Firestore + Auth) · Vercel Blob (médias) · Tailwind CSS · Framer Motion · Embla Carousel · dnd-kit

**Node:** `package.json` engines = 24.x (Vercel a abandonné Node 20).

**Key path alias:** `@/*` → `./src/*`

**Rendering:** `src/app/page.tsx` is a server component (ISR, `revalidate = 300`). It loads Firestore data through the REST API (`src/lib/server-data.ts`) so the initial HTML contains the real content (SEO), then passes it to `src/components/site/HomeClient.tsx`, whose hooks (`useFirestore.ts`, optional `initial` argument) take over with real-time listeners. Avoid anything that renders differently on server and client (e.g. `toLocaleString()` without an explicit locale) — it causes hydration errors.

**Video playback (`src/hooks/useVideoPlayback.ts`):** card previews (`CardPreview.tsx`) only play for the most visible card(s) (1 on mobile, 2 on desktop) and are unloaded otherwise; Hero/NextTrip background videos pause off-screen; any overlay (`VideoPlayer.tsx` in `ExpandedVideo` / `ItemModal`) calls `useOverlayOpen()` which pauses everything behind it. No autoplay with Save-Data or prefers-reduced-motion. Mobile carousel vs desktop grid is chosen in CSS (`lg:hidden` / `hidden lg:block`).

**Component organization:** `src/components/site/` = public-facing sections, `src/components/admin/` = dashboard UI. Types live in `src/types/index.ts`.

**Images:** `next/image` est en `unoptimized: true` (photos déjà redimensionnées avant envoi, évite le quota d'optimisation Vercel gratuit). Domaines distants autorisés dans `next.config.js`.

### Data Layer (Firebase, no ORM)

All Firestore operations go through `src/lib/firestore.ts`. Custom hooks in `src/hooks/useFirestore.ts` expose real-time `onSnapshot` listeners used throughout the app.

**Firestore collections:**
| Collection | Notes |
|---|---|
| `content/main` | Single document: all site text, stats, contact info |
| `socials/main` | Single document: social media links |
| `hero/main` | Single document: hero background media |
| `next_trip/main` | Single document: upcoming trip info |
| `portfolio` | Collection: ordered portfolio items |
| `partnerships` | Collection: ordered brand partnerships |
| `testimonials` | Collection: ordered testimonials |
| `messages` | Collection: contact form submissions |
| `storage_tracking` | Collection: file upload audit log |

**Media model:** All portfolio and partnership items use a unified `gallery: MediaItem[]` where `gallery[0]` is the cover. Legacy Firestore documents had separate `imageUrl`/`videoUrl`/`mp4VideoUrl` fields — the hooks in `useFirestore.ts` normalize these to `gallery[]` on read. The `/admin/migrate` page handles bulk migration.

**`MediaItem` type:**
```typescript
{ type: "image" | "video", url: string, platform?: "youtube" | "youtube-short" | "mp4" | "instagram" | "tiktok",
  thumbnailUrl?: string, format?: "vertical" | "horizontal" }
```

### Bilingual Content

All user-facing text uses `LocalizedText = { fr: string; en: string }`. The `t()` helper in `src/lib/i18n.ts` selects the correct string based on the active language. Language preference is stored in localStorage under `av_lang`.

### Admin Dashboard

Protected by Firebase Auth (email/password). All `/admin/*` routes check `useAuth()` and redirect to `/login` if unauthenticated.

Admin forms use `useAutosave()` (debounced writes) and `SmartBilingualField` (FR/EN inputs with optional Claude AI suggestions via `/api/suggest`).

### AI Integration

Two server-side API routes call the Anthropic API via direct `fetch` (no SDK dependency):
- `/api/translate` — FR ↔ EN translation
- `/api/suggest` — bilingual content suggestions for portfolio/partnership fields

Model: `claude-sonnet-4-20250514`. Requires `ANTHROPIC_API_KEY` in environment (not in `.env.local.example` — must be added manually).

### Media Uploads (Vercel Blob)

Les médias sont sur **Vercel Blob** (store `annabelle-media`, plan gratuit : 1 Go). Firebase Storage n'est plus utilisé (le projet Firebase n'a plus de facturation).

- `MediaUploader` / `GalleryEditor` → compression côté navigateur (`browser-image-compression`) → `src/lib/storage.ts` (`putBlob`) → upload direct vers Blob avec un jeton délivré par `/api/blob-upload`. Cette route vérifie le jeton Firebase Auth de l'admin (`src/lib/server-auth.ts`, API Identity Toolkit, sans clé secrète).
- Suppression : `/api/blob-delete` (même vérification, limitée à notre store).
- Vidéos : 100 Mo max, privilégier YouTube pour les longues vidéos. Limites gratuites : 1 Go stocké, **10 Go de transfert/mois** (au-delà, Vercel coupe le store jusqu'au mois suivant).
- Versions légères déjà en ligne pour les médias existants : vidéo complète 1080p ~4,5 Mbit/s, aperçu `…-preview.mp4` (6 s, muet, 720p), fonds accueil/prochain voyage 1080p ~5-6 Mbit/s utilisé par les cartes, poster `…-poster.jpg` pour les vidéos de fond (`previewUrl` / `posterUrl` dans `src/lib/media.ts`). Après un nouvel encodage, incrémenter `MIGRATED_VIDEO_VERSION` (cache navigateur de 30 jours). Une vidéo envoyée depuis l'admin n'a pas d'aperçu : la carte affiche alors la miniature seule (repli automatique).
- **Anciennes URLs** : Firestore contient encore des URLs `firebasestorage.googleapis.com`. `src/lib/media.ts` les réécrit à la lecture (`resolveMediaDeep`, appelé dans `fromTimestamp`) vers `NEXT_PUBLIC_MEDIA_BASE_URL` (défaut : le store Blob) et remplace `.mov` par `.mp4`.
- Sauvegarde des originaux Firebase : `~/Autres/annabelle-voyages-backup/` (hors dépôt).

## Environment Variables

Copy `.env.local.example` to `.env.local` and fill in:
```
NEXT_PUBLIC_FIREBASE_API_KEY
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
NEXT_PUBLIC_FIREBASE_PROJECT_ID
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
NEXT_PUBLIC_FIREBASE_APP_ID
ANTHROPIC_API_KEY          # For /api/translate and /api/suggest (not in example file)
BLOB_READ_WRITE_TOKEN      # Ajouté automatiquement par Vercel (store Blob connecté au projet)
FIREBASE_ADMIN_PROJECT_ID  # Only needed for seed script
```

## Firestore Security Rules

`firestore.rules` enforces:
- Public read: `content`, `portfolio`, `partnerships`, `testimonials`, `next_trip`, `socials`, `hero`
- Public create only: `messages` (contact form)
- Authenticated write: everything else (admin operations)

After editing rules, deploy with `firebase deploy --only firestore:rules,storage`.

## Design System

**Fonts:** `font-serif` = Cormorant Garamond (headings), `font-sans` = DM Sans (body), `font-script` = Great Vibes (decorative)

**Color palette (Tailwind):** `cream-*` (backgrounds), `blush-*` (soft accents), `brown-*` (text), `terracotta-*` (primary accent), `gold-*` (secondary accent), `sunset-*` (orange/pink gradients). CSS variables also defined in `globals.css` (`--cream`, `--blush`, `--brown`, `--terracotta`, `--gold`, `--sunset-orange`, `--sunset-pink`).
