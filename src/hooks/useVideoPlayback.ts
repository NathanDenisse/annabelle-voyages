"use client";

// Coordination de la lecture vidéo sur la page d'accueil.
// - Les aperçus de cartes ne jouent que pour la ou les cartes les plus visibles (1 sur mobile, 2 sur ordinateur).
// - Quand une fenêtre de lecture (vidéo agrandie, galerie) est ouverte, toutes les vidéos de fond se mettent en pause.
// - En mode « économie de données » ou « réduire les animations », aucune lecture automatique.

import { useEffect, useState, RefObject } from "react";

type Slot = { ratio: number; setActive: (active: boolean) => void; active: boolean };

const slots = new Set<Slot>();
let overlayCount = 0;
const overlayListeners = new Set<(open: boolean) => void>();
let recomputeTimer: ReturnType<typeof setTimeout> | null = null;

/** Lecture automatique déconseillée : économie de données ou préférence « réduire les animations ». */
export function autoplayDisallowed(): boolean {
  if (typeof window === "undefined") return true;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function maxActive(): number {
  return window.matchMedia("(min-width: 1024px)").matches ? 2 : 1;
}

function recompute() {
  const allowed = overlayCount === 0 && !autoplayDisallowed();
  const candidates = Array.from(slots).filter((s) => s.ratio >= 0.6).sort((a, b) => b.ratio - a.ratio);
  const winners = new Set(allowed ? candidates.slice(0, maxActive()) : []);
  slots.forEach((s) => {
    const next = winners.has(s);
    if (next !== s.active) {
      s.active = next;
      s.setActive(next);
    }
  });
}

// Petit délai pour éviter de basculer sans cesse pendant le défilement automatique du carrousel
function scheduleRecompute() {
  if (recomputeTimer) clearTimeout(recomputeTimer);
  recomputeTimer = setTimeout(recompute, 250);
}

/** Indique si l'aperçu vidéo rattaché à cet élément a le droit de jouer. */
export function usePreviewSlot(ref: RefObject<HTMLElement>, enabled = true): boolean {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const slot: Slot = { ratio: 0, setActive, active: false };
    slots.add(slot);
    const observer = new IntersectionObserver(
      ([entry]) => {
        slot.ratio = entry.isIntersecting ? entry.intersectionRatio : 0;
        scheduleRecompute();
      },
      { threshold: [0, 0.25, 0.5, 0.6, 0.75, 0.9, 1] }
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      slots.delete(slot);
      scheduleRecompute();
    };
  }, [ref, enabled]);

  return active;
}

/** À appeler par une fenêtre de lecture : met en pause les vidéos de fond tant qu'elle est ouverte. */
export function useOverlayOpen(open = true) {
  useEffect(() => {
    if (!open) return;
    overlayCount += 1;
    overlayListeners.forEach((l) => l(true));
    recompute();
    return () => {
      overlayCount = Math.max(0, overlayCount - 1);
      overlayListeners.forEach((l) => l(overlayCount > 0));
      recompute();
    };
  }, [open]);
}

/** Vrai lorsqu'une fenêtre de lecture est ouverte (pour mettre en pause les vidéos de fond). */
export function useOverlayState(): boolean {
  const [open, setOpen] = useState(overlayCount > 0);
  useEffect(() => {
    overlayListeners.add(setOpen);
    return () => {
      overlayListeners.delete(setOpen);
    };
  }, []);
  return open;
}

/** Visibilité d'un élément dans l'écran (avec marge), pour les vidéos de fond. */
export function useInViewport(ref: RefObject<HTMLElement>, rootMargin = "0px"): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, rootMargin]);
  return inView;
}

/**
 * Vidéo de fond (accueil, prochain voyage) : joue seulement quand sa section est à l'écran
 * et qu'aucune fenêtre n'est ouverte. Renvoie `near` (la section approche : on peut poser le src).
 */
export function useBackgroundVideo(
  sectionRef: RefObject<HTMLElement>,
  videoRef: RefObject<HTMLVideoElement>,
  url: string | null | undefined
): { near: boolean } {
  const visible = useInViewport(sectionRef);
  const nearNow = useInViewport(sectionRef, "600px 0px");
  const [near, setNear] = useState(false);
  const overlay = useOverlayState();

  useEffect(() => {
    if (nearNow) setNear(true);
  }, [nearNow]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !url || !near) return;
    if (visible && !overlay && !autoplayDisallowed()) {
      v.muted = true;
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [visible, overlay, url, near, videoRef]);

  // Mode économie d'énergie iOS : relance au premier toucher dans la section
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const onTouch = () => {
      const v = videoRef.current;
      if (!v || !v.paused || overlayCount > 0 || autoplayDisallowed()) return;
      v.muted = true;
      v.play().catch(() => {});
    };
    section.addEventListener("touchstart", onTouch, { passive: true });
    return () => section.removeEventListener("touchstart", onTouch);
  }, [sectionRef, videoRef]);

  return { near };
}
