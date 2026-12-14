"use client";

import { useEffect } from "react";

/** Bloque le défilement de la page derrière une fenêtre (fonctionne aussi sur iPhone). */
export function useScrollLock(locked = true) {
  useEffect(() => {
    if (!locked) return;
    const y = window.scrollY;
    const body = document.body;
    const prev = { position: body.style.position, top: body.style.top, width: body.style.width, overflow: body.style.overflow };
    body.style.position = "fixed";
    body.style.top = `-${y}px`;
    body.style.width = "100%";
    body.style.overflow = "hidden";
    return () => {
      Object.assign(body.style, prev);
      window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
    };
  }, [locked]);
}
