import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { useEffect, useState } from "react";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const MOTION_SPRING = {
  snappy: { type: "spring" as const, stiffness: 420, damping: 30, mass: 0.8 },
  tactile: { type: "spring" as const, stiffness: 320, damping: 24, mass: 0.9 },
  gentle: { type: "spring" as const, stiffness: 220, damping: 26, mass: 1 },
  character: { type: "spring" as const, stiffness: 280, damping: 20, mass: 0.85 },
};

export const MOTION_EASE = {
  editorial: [0.22, 1, 0.36, 1] as const,
  snappy: [0.16, 1, 0.3, 1] as const,
};

export const MOTION_TOKENS = {
  duration: {
    fast: 0.14,
    normal: 0.22,
    reveal: 0.38,
  },
  hover: {
    lift: -2,
    scale: 1.01,
  },
  press: {
    scale: 0.98,
  },
  menu: {
    enterY: -6,
    enterScale: 0.96,
    duration: 0.16,
  },
  stagger: 0.045,
} as const;

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.dataset.motion === "reduced") return true;
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

export function isCoarsePointer(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(pointer: coarse)").matches ?? false;
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const check = () => setReduced(prefersReducedMotion());
    check();

    const observer = new MutationObserver(check);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });

    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    media?.addEventListener?.("change", check);

    return () => {
      observer.disconnect();
      media?.removeEventListener?.("change", check);
    };
  }, []);

  return reduced;
}

export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    const media = window.matchMedia?.("(pointer: coarse)");
    const update = () => setCoarse(media?.matches ?? false);
    update();
    media?.addEventListener?.("change", update);
    return () => media?.removeEventListener?.("change", update);
  }, []);
  return coarse;
}

/** Ensures cursor effects never interfere with typing, code inspection, or form controls. */
export function isInteractiveTextTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return Boolean(target.closest("input, textarea, select, code, pre, [contenteditable='true'], [data-no-cursor-fx='true']"));
}
