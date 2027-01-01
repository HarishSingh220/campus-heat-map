"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef, type ReactNode } from "react";

gsap.registerPlugin(ScrollTrigger);

/** Scroll choreography for the broadsheet front page. */
export function FrontPageMotion({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    let wordObserver: IntersectionObserver | undefined;
    const words = root.querySelectorAll<HTMLElement>("[data-word-reveal]");
    const motionAllowed = window.matchMedia(
      "(prefers-reduced-motion: no-preference)",
    ).matches;

    if (
      motionAllowed &&
      words.length > 0 &&
      typeof IntersectionObserver !== "undefined"
    ) {
      root.classList.add("word-reveal-ready");
      wordObserver = new IntersectionObserver(
        (entries, observer) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-printed");
              observer.unobserve(entry.target);
            }
          }
        },
        { threshold: 0.65, rootMargin: "0px 0px -12% 0px" },
      );
      words.forEach((word) => wordObserver?.observe(word));
    }

    const mm = gsap.matchMedia();

    mm.add(
      "(prefers-reduced-motion: no-preference)",
      () => {
        const ribbonSection = root.querySelector<HTMLElement>(
          "[data-ribbon-band]",
        );
        const leftRow = root.querySelector<HTMLElement>(
          '[data-scroll-row="left"]',
        );
        const rightRow = root.querySelector<HTMLElement>(
          '[data-scroll-row="right"]',
        );

        if (ribbonSection && leftRow) {
          gsap.fromTo(
            leftRow,
            { xPercent: 2 },
            {
              xPercent: -22,
              ease: "none",
              scrollTrigger: {
                trigger: ribbonSection,
                start: "top bottom",
                end: "bottom top",
                scrub: 0.65,
              },
            },
          );
        }

        if (ribbonSection && rightRow) {
          gsap.fromTo(
            rightRow,
            { xPercent: -22 },
            {
              xPercent: 2,
              ease: "none",
              scrollTrigger: {
                trigger: ribbonSection,
                start: "top bottom",
                end: "bottom top",
                scrub: 0.65,
              },
            },
          );
        }
      },
      root,
    );

    mm.add(
      "(min-width: 900px) and (prefers-reduced-motion: no-preference)",
      () => {
        const section =
          root.querySelector<HTMLElement>("[data-edition-scroll]");
        const viewport = root.querySelector<HTMLElement>(
          "[data-edition-viewport]",
        );
        const track =
          root.querySelector<HTMLElement>("[data-edition-track]");
        const progress = root.querySelector<HTMLElement>(
          "[data-edition-progress]",
        );

        if (!section || !viewport || !track) return;

        const getDistance = () =>
          Math.max(0, track.scrollWidth - viewport.clientWidth);
        if (getDistance() === 0) return;

        viewport.classList.add("edition-pinned");
        gsap.to(track, {
          x: () => -getDistance(),
          ease: "none",
          scrollTrigger: {
            trigger: section,
            start: "top 64px",
            end: () => `+=${Math.max(400, getDistance())}`,
            pin: true,
            scrub: 0.75,
            anticipatePin: 1,
            invalidateOnRefresh: true,
            onUpdate: (self) => {
              if (progress) gsap.set(progress, { scaleX: self.progress });
            },
          },
        });

        return () => {
          viewport.classList.remove("edition-pinned");
          gsap.set(track, { x: 0 });
          if (progress) gsap.set(progress, { scaleX: 0 });
        };
      },
      root,
    );

    // Ensure accurate measurements after fonts load.
    const refreshId = window.setTimeout(() => ScrollTrigger.refresh(), 250);
    return () => {
      window.clearTimeout(refreshId);
      wordObserver?.disconnect();
      root.classList.remove("word-reveal-ready");
      words.forEach((word) => word.classList.remove("is-printed"));
      mm.revert();
    };
  }, []);

  return <div ref={rootRef}>{children}</div>;
}
