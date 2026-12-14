import { useEffect, useRef } from "react";

/**
 * Attaches an IntersectionObserver to the ref element.
 * When it enters the viewport, adds `msap-revealed` class.
 * Works with `.msap-reveal` and `.msap-reveal-stagger` CSS classes.
 *
 * Content must never stay hidden: elements already on screen are revealed
 * at once, and a short fallback timer reveals the element even if the
 * observer never fires (background tabs, old browsers, print, crawlers).
 */
export function useScrollReveal<T extends HTMLElement = HTMLDivElement>(
  threshold = 0.1
) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const reveal = () => el.classList.add("msap-revealed");

    // Respect prefers-reduced-motion, and degrade gracefully without IO.
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      typeof IntersectionObserver === "undefined"
    ) {
      reveal();
      return;
    }

    // Above-the-fold content shows immediately instead of waiting a frame.
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) {
      requestAnimationFrame(reveal);
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          reveal();
          observer.unobserve(el);
        }
      },
      { threshold }
    );
    observer.observe(el);

    const fallback = window.setTimeout(reveal, 1200);
    return () => {
      observer.disconnect();
      window.clearTimeout(fallback);
    };
  }, [threshold]);

  return ref;
}
