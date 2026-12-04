"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { motion, useMotionTemplate, useMotionValue, useSpring } from "motion/react";
import { cn, isInteractiveTextTarget, MOTION_EASE, MOTION_SPRING, useCoarsePointer, useReducedMotion } from "@/lib/motion";
export { SwarmCursor } from "./SwarmCursor";

/**
 * React Bits-inspired Spotlight + Subtle 3D Tilt Card.
 * Respects reduced motion, coarse touch pointers, and disables tilt over text inputs/code.
 */
export function SpotlightTiltCard({
  children,
  className = "",
  accentColor,
  maxTilt = 3.5,
  ...rest
}: {
  children: ReactNode;
  className?: string;
  accentColor?: string;
  maxTilt?: number;
} & React.HTMLAttributes<HTMLDivElement>) {
  const reduced = useReducedMotion();
  const coarse = useCoarsePointer();
  const disabled = reduced || coarse;

  const ref = useRef<HTMLDivElement>(null);
  const mouseX = useMotionValue(-999);
  const mouseY = useMotionValue(-999);
  const rx = useSpring(0, { stiffness: 260, damping: 24 });
  const ry = useSpring(0, { stiffness: 260, damping: 24 });
  const [hovered, setHovered] = useState(false);

  const spotlight = useMotionTemplate`radial-gradient(340px circle at ${mouseX}px ${mouseY}px, ${
    accentColor ?? "rgba(255, 255, 255, 0.085)"
  }, transparent 72%)`;

  function handleMove(event: MouseEvent<HTMLDivElement>) {
    if (disabled || !ref.current || isInteractiveTextTarget(event.target)) return;
    const rect = ref.current.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    mouseX.set(x);
    mouseY.set(y);
    const px = (x / Math.max(1, rect.width) - 0.5) * 2;
    const py = (y / Math.max(1, rect.height) - 0.5) * 2;
    rx.set(-py * maxTilt);
    ry.set(px * maxTilt);
  }

  function handleLeave() {
    setHovered(false);
    rx.set(0);
    ry.set(0);
    mouseX.set(-999);
    mouseY.set(-999);
  }

  return (
    <motion.div
      ref={ref}
      onMouseMove={handleMove}
      onMouseEnter={() => !disabled && setHovered(true)}
      onMouseLeave={handleLeave}
      style={
        disabled
          ? undefined
          : {
              rotateX: rx,
              rotateY: ry,
              transformPerspective: 900,
              transformStyle: "preserve-3d",
            }
      }
      className={cn("relative overflow-hidden transition-shadow duration-200", className)}
      {...(rest as Record<string, unknown>)}
    >
      {!disabled && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 transition-opacity duration-300"
          style={{
            background: spotlight,
            opacity: hovered ? 1 : 0,
          }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}

/**
 * Diagonal metallic glare sweep on hover inspired by React Bits GlareHover.
 */
export function GlareHover({
  children,
  className = "",
  glareOpacity = 0.08,
}: {
  children: ReactNode;
  className?: string;
  glareOpacity?: number;
}) {
  const reduced = useReducedMotion();
  const coarse = useCoarsePointer();
  const [hovered, setHovered] = useState(false);

  if (reduced || coarse) {
    return <div className={cn("relative overflow-hidden", className)}>{children}</div>;
  }

  return (
    <div
      className={cn("relative overflow-hidden", className)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <motion.div
        aria-hidden="true"
        initial={false}
        animate={hovered ? { x: "145%", opacity: 1 } : { x: "-145%", opacity: 0 }}
        transition={{ duration: 0.62, ease: MOTION_EASE.editorial }}
        className="pointer-events-none absolute inset-y-0 -left-1/3 z-20 w-1/2 -skew-x-12"
        style={{
          background: `linear-gradient(90deg, transparent, rgba(255,255,255,${glareOpacity}), transparent)`,
        }}
      />
      {children}
    </div>
  );
}

/**
 * Tactile letter-spacing response on hover inspired by React Bits TextPressure.
 */
export function TextPressure({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  if (reduced) return <span className={className}>{text}</span>;

  return (
    <motion.span
      className={cn("inline-block", className)}
      whileHover={{ letterSpacing: "0.02em" }}
      transition={{ duration: 0.2, ease: MOTION_EASE.snappy }}
    >
      {text}
    </motion.span>
  );
}

/**
 * Minimal geometric 4-node obsidian lattice loader (replaces generic spinners in hero/workspace transitions).
 */
export function LatticeLoader({ label = "Preparing workspace…" }: { label?: string }) {
  const reduced = useReducedMotion();
  return (
    <div className="inline-flex items-center gap-3 text-sm text-[var(--muted)]" role="status" aria-live="polite">
      <div className="grid grid-cols-2 gap-1" aria-hidden="true">
        {[0, 1, 2, 3].map((idx) => (
          <motion.span
            key={idx}
            className="h-1.5 w-1.5 rounded-[2px] bg-[var(--ink)]"
            animate={
              reduced
                ? undefined
                : {
                    opacity: [0.22, 0.95, 0.22],
                    scale: [0.85, 1.1, 0.85],
                  }
            }
            transition={{
              duration: 1.2,
              repeat: Infinity,
              delay: idx * 0.16,
              ease: "easeInOut",
            }}
          />
        ))}
      </div>
      <span>{label}</span>
    </div>
  );
}

/**
 * Animated save / check status glyph with smooth path length reveal.
 */
export function StatusMark({ active }: { active: boolean }) {
  const reduced = useReducedMotion();
  if (!active) return null;
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <motion.path
        d="M3.5 8.5L6.5 11.5L12.5 4.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reduced ? false : { pathLength: 0, opacity: 0.4 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: reduced ? 0 : 0.28, ease: MOTION_EASE.snappy }}
      />
    </svg>
  );
}

/**
 * React Bits-inspired Magnetic Button wrapper with spring return and tactile press feedback.
 */
export function MagneticWrap({
  children,
  strength = 4,
  className = "",
  disabled = false,
}: {
  children: ReactNode;
  strength?: number;
  className?: string;
  disabled?: boolean;
}) {
  const reduced = useReducedMotion();
  const coarse = useCoarsePointer();
  const off = reduced || coarse || disabled;

  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(0, MOTION_SPRING.snappy);
  const y = useSpring(0, MOTION_SPRING.snappy);

  function onMove(event: MouseEvent<HTMLDivElement>) {
    if (off || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const dx = ((event.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const dy = ((event.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    x.set(dx * strength);
    y.set(dy * strength);
  }

  function onLeave() {
    x.set(0);
    y.set(0);
  }

  return (
    <motion.div
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      style={off ? undefined : { x, y }}
      whileTap={off ? undefined : { scale: 0.98 }}
      className={cn("inline-flex", className)}
    >
      {children}
    </motion.div>
  );
}

/**
 * React Bits-inspired BlurText / SplitText editorial headline reveal.
 */
export function BlurText({
  text,
  className = "",
  delay = 0,
}: {
  text: string;
  className?: string;
  delay?: number;
}) {
  const reduced = useReducedMotion();
  if (reduced) return <span className={className}>{text}</span>;

  const words = text.split(" ");
  return (
    <span className={cn("inline", className)}>
      {words.map((word, idx) => (
        <span key={`${word}-${idx}`}>
          <motion.span
            initial={{ opacity: 0, filter: "blur(6px)", y: 8 }}
            animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
            transition={{
              duration: 0.42,
              delay: delay + idx * 0.045,
              ease: MOTION_EASE.editorial,
            }}
            className="inline-block"
          >
            {word}
          </motion.span>
          {idx < words.length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  );
}

/**
 * React Bits-inspired AnimatedContent section reveal.
 */
export function AnimatedContent({
  children,
  delay = 0,
  className = "",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  if (reduced) return <div className={className}>{children}</div>;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, delay, ease: MOTION_EASE.editorial }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * React Bits-inspired Elastic Mesh / Interactive Dot Grid Backdrop.
 * Renders a calm, obsidian studio grid that gently deflects near the pointer.
 */
export function ElasticMeshBackdrop({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const coarse = useCoarsePointer();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reduced || coarse) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let visible = true;
    const pointer = { x: -9999, y: -9999, active: false };

    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 },
    );
    observer.observe(canvas);

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(parent.clientWidth * dpr));
      canvas.height = Math.max(1, Math.floor(parent.clientHeight * dpr));
      canvas.style.width = `${parent.clientWidth}px`;
      canvas.style.height = `${parent.clientHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
        pointer.x = e.clientX - rect.left;
        pointer.y = e.clientY - rect.top;
        pointer.active = true;
      } else {
        pointer.active = false;
      }
    };

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const draw = () => {
      animId = window.requestAnimationFrame(draw);
      if (!visible || document.hidden) return;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;

      ctx.clearRect(0, 0, width, height);
      const isDark = document.documentElement.dataset.theme !== "light";
      const accent2 = getComputedStyle(canvas).getPropertyValue("--accent-2").trim() || "#2dd4bf";
      ctx.fillStyle = isDark ? "rgba(255, 255, 255, 0.085)" : "rgba(17, 17, 17, 0.1)";

      const gap = 30;
      const influence = 120;
      for (let gx = gap * 0.5; gx < width; gx += gap) {
        for (let gy = gap * 0.5; gy < height; gy += gap) {
          let dx = 0;
          let dy = 0;
          let radius = 1.05;
          let highlight = false;
          if (pointer.active) {
            const vx = gx - pointer.x;
            const vy = gy - pointer.y;
            const dist = Math.hypot(vx, vy);
            if (dist > 0.01 && dist < influence) {
              const force = Math.pow(1 - dist / influence, 2);
              dx = (vx / dist) * force * 8;
              dy = (vy / dist) * force * 8;
              radius = 1.05 + force * 1.3;
              highlight = force > 0.28;
            }
          }
          if (highlight) {
            ctx.save();
            ctx.fillStyle = accent2;
            ctx.globalAlpha = 0.42;
            ctx.beginPath();
            ctx.arc(gx + dx, gy + dy, radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else {
            ctx.beginPath();
            ctx.arc(gx + dx, gy + dy, radius, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    };

    animId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(animId);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, [reduced, coarse]);

  if (reduced || coarse) return null;
  return <canvas ref={canvasRef} aria-hidden="true" className={cn("pointer-events-none absolute inset-0 z-0 opacity-75", className)} />;
}
