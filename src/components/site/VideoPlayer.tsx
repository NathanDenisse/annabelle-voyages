"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { Loader2, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";

/**
 * Lecteur vidéo fiable pour les fenêtres :
 * - affiche tout de suite l'image (poster) ;
 * - démarre seul ; si le navigateur refuse le son (Safari/iPhone), démarre en muet avec un bouton « Activer le son » ;
 * - spinner pendant le chargement, sans bloquer les commandes ;
 * - message + « Réessayer » en cas d'erreur réseau ;
 * - libère le téléchargement à la fermeture.
 */
export default function VideoPlayer({
  src,
  poster,
  active = true,
  className = "",
}: {
  src: string;
  poster?: string;
  /** false = mettre en pause (ex. diapositive non affichée d'une galerie) */
  active?: boolean;
  className?: string;
}) {
  const { lang } = useLanguage();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(false);
  const [loading, setLoading] = useState(active);
  const [error, setError] = useState(false);

  const start = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = false;
    v.play()
      .then(() => setMuted(false))
      .catch(() => {
        // Lecture avec son refusée : on relance en muet
        v.muted = true;
        setMuted(true);
        v.play().catch(() => setLoading(false));
      });
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (active) { setLoading(true); start(); }
    else { v.pause(); setLoading(false); }
  }, [active, start, src]);

  // Libère la connexion quand le lecteur disparaît
  useEffect(() => {
    const v = videoRef.current;
    return () => {
      if (!v) return;
      v.pause();
      v.removeAttribute("src");
      v.load();
    };
  }, []);

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
    if (v.paused) v.play().catch(() => {});
  };

  const retry = (e: React.MouseEvent) => {
    e.stopPropagation();
    const v = videoRef.current;
    if (!v) return;
    setError(false);
    setLoading(true);
    v.load();
    start();
  };

  return (
    <div className={`relative bg-black ${className}`}>
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        loop
        playsInline
        controls
        preload={active ? "auto" : "none"}
        onWaiting={() => setLoading(true)}
        onStalled={() => setLoading(true)}
        onCanPlay={() => setLoading(false)}
        onPlaying={() => { setLoading(false); setError(false); }}
        onPause={() => setLoading(false)}
        onError={() => { setError(true); setLoading(false); }}
        className="w-full h-full object-contain"
      />

      {loading && !error && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <Loader2 className="w-10 h-10 text-white/80 animate-spin" />
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70 text-white text-sm font-sans">
          <p>{lang === "fr" ? "La vidéo n'a pas pu se charger." : "The video could not load."}</p>
          <button onClick={retry} className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25">
            <RotateCcw size={16} /> {lang === "fr" ? "Réessayer" : "Retry"}
          </button>
        </div>
      )}

      {!error && (
        <button
          onClick={toggleMute}
          aria-label={muted ? (lang === "fr" ? "Activer le son" : "Unmute") : (lang === "fr" ? "Couper le son" : "Mute")}
          className={`absolute top-3 left-3 z-10 flex items-center gap-2 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors ${muted ? "px-3.5 py-2.5" : "p-2.5"}`}
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          {muted && <span className="text-xs font-sans">{lang === "fr" ? "Activer le son" : "Tap for sound"}</span>}
        </button>
      )}
    </div>
  );
}
