"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Seasonal (New Year): the welcome page's "Happy New Year" pill with a small spark burst
 * around it. It bursts once when the page opens and again on hover or tap. Built with the Web
 * Animations API (no library). With prefers-reduced-motion: reduce, no sparks are rendered at
 * all. Remove after the season, together with the glow in app/page.tsx.
 */

// Champagne, blush ink, blush wash and a soft gold.
const SPARK_COLORS = ["#d6be96", "#a24951", "#fdf6f7", "#e3c98f"];
const SPARK_COUNT = 16;
const BURST_MS = 1500;

export function NewYearPill() {
  const [motionOk, setMotionOk] = useState(false);
  const layer = useRef<HTMLSpanElement>(null);
  const running = useRef(false);

  // Sparks stay off until the browser confirms the student hasn't asked for reduced motion.
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setMotionOk(!query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const burst = useCallback(() => {
    const sparks = layer.current ? (Array.from(layer.current.children) as HTMLElement[]) : [];
    if (sparks.length === 0 || running.current) return;
    running.current = true;
    const animations = sparks.map((spark, i) => {
      const angle = (i / sparks.length) * 2 * Math.PI + (Math.random() - 0.5) * 0.4;
      const distance = 34 + Math.random() * 24;
      // Wider than tall, to follow the pill's shape.
      const x = Math.cos(angle) * distance * 1.7;
      const y = Math.sin(angle) * distance;
      return spark.animate(
        [
          { transform: "translate(-50%, -50%) scale(0.3)", opacity: 0 },
          { transform: `translate(calc(-50% + ${x * 0.45}px), calc(-50% + ${y * 0.45}px)) scale(1)`, opacity: 1, offset: 0.3 },
          { transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(0.2)`, opacity: 0 },
        ],
        {
          duration: BURST_MS * (0.8 + Math.random() * 0.2),
          delay: Math.random() * 150,
          easing: "cubic-bezier(0.2, 0.7, 0.3, 1)",
          fill: "backwards",
        },
      );
    });
    void Promise.allSettled(animations.map((a) => a.finished)).then(() => {
      running.current = false;
    });
  }, []);

  // One burst when the page opens (only once motion is confirmed OK).
  useEffect(() => {
    if (motionOk) burst();
  }, [motionOk, burst]);

  return (
    <div className="relative mt-10" onPointerEnter={motionOk ? burst : undefined} onClick={motionOk ? burst : undefined}>
      {motionOk && (
        <span ref={layer} aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2">
          {Array.from({ length: SPARK_COUNT }, (_, i) => (
            <span
              key={i}
              className="absolute left-0 top-0 rounded-full opacity-0"
              style={{
                width: i % 3 === 0 ? 6 : 4,
                height: i % 3 === 0 ? 6 : 4,
                backgroundColor: SPARK_COLORS[i % SPARK_COLORS.length],
                // A faint champagne ring keeps the near-white blush-wash sparks visible on ivory.
                boxShadow: "0 0 0 1px rgba(214, 190, 150, 0.35), 0 0 6px rgba(227, 201, 143, 0.55)",
              }}
            />
          ))}
        </span>
      )}
      {/* relative: the pill sits above the sparks, so they burst out from behind it. */}
      <p className="relative rounded-full border border-champagne/60 bg-surface-container-lowest/70 px-4 py-1.5 text-[10px] font-medium uppercase tracking-[0.15em] text-on-surface-variant md:text-[11px]">
        Happy New Year
      </p>
    </div>
  );
}
