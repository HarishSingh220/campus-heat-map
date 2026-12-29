"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef, type ReactNode } from "react";

gsap.registerPlugin(ScrollTrigger);

/**
 * Progressive GSAP ScrollTrigger choreography for the broadsheet front page.
 * All markup renders complete without JS and settles immediately when
 * `prefers-reduced-motion: reduce` is enabled.
 */
export function FrontPageMotion({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const mm = gsap.matchMedia();

    mm.add(
      {
        motion: "(prefers-reduced-motion: no-preference)",
        desktop: "(min-width: 900px) and (prefers-reduced-motion: no-preference)",
      },
      (context) => {
        const { motion, desktop } = context.conditions ?? {};
        if (!motion) return;

        // 1. Subtle parallax slide on the archival campus etching plate.
        const plate = root.querySelector<HTMLElement>("[data-parallax-plate]");
        if (plate) {
          gsap.fromTo(
            plate,
            { yPercent: -5, scale: 1.09 },
            {
              yPercent: 5,
              scale: 1.02,
              ease: "none",
              scrollTrigger: {
                trigger: plate.closest("figure") ?? plate,
                start: "top bottom",
                end: "bottom top",
                scrub: 0.5,
              },
            },
          );
        }

        // 2. Opposing broadsheet headline ribbons sliding left/right on scroll.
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

        // 3. Subtle settling tilt on the dark-ink sample dispatch card.
        const specimen = root.querySelector<HTMLElement>("[data-specimen-card]");
        if (specimen) {
          gsap.fromTo(
            specimen,
            { y: 30, rotate: -0.75, opacity: 0.85 },
            {
              y: 0,
              rotate: 0,
              opacity: 1,
              ease: "power2.out",
              scrollTrigger: {
                trigger: specimen,
                start: "top 88%",
                end: "top 45%",
                scrub: 0.5,
              },
            },
          );
        }

        // 4. Desktop pinned horizontal scrolling reel ("Inside the edition").
        if (desktop) {
          const section = root.querySelector<HTMLElement>("[data-hscroll-section]");
          const track = root.querySelector<HTMLElement>("[data-hscroll-track]");
          const bar = root.querySelector<HTMLElement>("[data-hscroll-progress]");

          if (section && track) {
            const getDistance = () =>
              Math.max(0, track.scrollWidth - window.innerWidth + 64);

            const tween = gsap.to(track, {
              x: () => -getDistance(),
              ease: "none",
              scrollTrigger: {
                trigger: section,
                start: "top 66px",
                end: () => `+=${Math.max(400, getDistance())}`,
                pin: true,
                scrub: 0.7,
                invalidateOnRefresh: true,
                anticipatePin: 1,
                onUpdate: (self) => {
                  if (bar) {
                    gsap.set(bar, { scaleX: self.progress });
                  }
                },
              },
            });

            // Keep reference active for automatic matchMedia cleanup.
            void tween;
          }
        }
      },
      root,
    );

    // Ensure accurate measurements after fonts load.
    const refreshId = window.setTimeout(() => ScrollTrigger.refresh(), 250);
    return () => {
      window.clearTimeout(refreshId);
      mm.revert();
    };
  }, []);

  return <div ref={rootRef}>{children}</div>;
}
