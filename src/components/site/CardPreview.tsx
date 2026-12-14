"use client";

import { useEffect, useRef, useState, RefObject } from "react";
import Image from "next/image";
import { MediaItem } from "@/types";
import { getYouTubeId } from "@/lib/storage";
import { previewUrl } from "@/lib/media";
import { usePreviewSlot } from "@/hooks/useVideoPlayback";

/**
 * Couverture d'une carte : image fixe, et aperçu vidéo léger (6 s, muet) joué
 * uniquement quand la carte fait partie des plus visibles (voir usePreviewSlot).
 */
export default function CardPreview({
  containerRef,
  media,
  cover,
  alt,
}: {
  containerRef: RefObject<HTMLElement>;
  media: MediaItem | null;
  cover: string | null;
  alt: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  const isMp4 = media?.platform === "mp4";
  const preview = isMp4 && !failed ? previewUrl(media?.url) : null;
  const youtubeId = media?.type === "video" && !isMp4 ? getYouTubeId(media.url) : null;
  const active = usePreviewSlot(containerRef, !!preview || !!youtubeId);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !preview) return;
    if (active) {
      if (v.getAttribute("src") !== preview) v.src = preview;
      v.muted = true;
      v.play().catch(() => {});
    } else {
      v.pause();
      if (v.getAttribute("src")) {
        v.removeAttribute("src");
        v.load(); // libère le téléchargement et le décodeur
      }
      setPlaying(false);
    }
  }, [active, preview]);

  return (
    <>
      {cover ? (
        <Image src={cover} alt={alt} fill sizes="(min-width: 1024px) 33vw, 80vw" className="object-cover" loading="lazy" />
      ) : (
        <div className="absolute inset-0 bg-brown-900" />
      )}

      {preview && (
        <video
          ref={videoRef}
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
          onPlaying={() => setPlaying(true)}
          onError={() => { setFailed(true); setPlaying(false); }}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 pointer-events-none ${playing ? "opacity-100" : "opacity-0"}`}
        />
      )}

      {youtubeId && active && (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&mute=1&loop=1&playlist=${youtubeId}&controls=0&modestbranding=1&rel=0&playsinline=1`}
          allow="autoplay; encrypted-media"
          title={alt}
          className="absolute inset-0 w-full h-full border-none pointer-events-none"
          loading="lazy"
        />
      )}
    </>
  );
}
