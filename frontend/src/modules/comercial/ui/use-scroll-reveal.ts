"use client";

import { useEffect } from "react";

/**
 * Revela ao rolar os elementos marcados com `data-reveal`. Só esconde o que
 * ainda está abaixo da dobra, então nada fica invisível sem JavaScript ou para
 * quem já está vendo. Com movimento reduzido, não faz nada.
 */
export function useScrollReveal() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-reveal", "in");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.1 },
    );
    for (const item of document.querySelectorAll<HTMLElement>(
      "[data-reveal]",
    )) {
      if (item.getBoundingClientRect().top < window.innerHeight) continue;
      item.setAttribute("data-reveal", "wait");
      observer.observe(item);
    }
    return () => observer.disconnect();
  }, []);
}
