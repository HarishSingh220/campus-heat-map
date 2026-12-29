"use client";

import { useEffect, useRef, type ReactNode } from "react";

interface PressRevealProps {
  children: ReactNode;
  className?: string;
  /** Optional delay in milliseconds for subtle choreography across sibling columns. */
  delayMs?: number;
}

/**
 * Lightweight, GPU-only scroll reveal styled like ink settling onto newsprint.
 * Mutates classes directly on the DOM node inside an IntersectionObserver so
 * it triggers zero React re-renders, respects reduced motion, and stays
 * visible when JS or IntersectionObserver is unavailable.
 */
export function PressReveal({
  children,
  className = "",
  delayMs = 0,
}: PressRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    if (
      typeof window === "undefined" ||
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const rect = node.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.96) {
      return;
    }

    node.classList.add("translate-y-4", "opacity-0");

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            node.classList.remove("translate-y-4", "opacity-0");
            node.classList.add("translate-y-0", "opacity-100");
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      node.classList.remove("translate-y-4", "opacity-0");
    };
  }, []);

  return (
    <div
      ref={ref}
      style={delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`transition-[opacity,transform] duration-[680ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:translate-y-0 motion-reduce:opacity-100 motion-reduce:transition-none ${className}`}
    >
      {children}
    </div>
  );
}
