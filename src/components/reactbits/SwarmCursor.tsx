"use client";

import { useEffect, useRef } from "react";
import { isInteractiveTextTarget, useCoarsePointer, useReducedMotion } from "@/lib/motion";

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  orbit: number;
  size: number;
  alpha: number;
};

/**
 * Ambient 8-particle swarm cursor overlay inspired by React Bits cursor swarms.
 * Crisp cool-white + subtle teal particles tuned for obsidian #050505 surfaces,
 * tightening into an interactive reticle over clickable controls and fading over text inputs.
 */
export function SwarmCursor() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const coarse = useCoarsePointer();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reduced || coarse) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    const pointer = { x: -200, y: -200, active: false, paused: false, hoveringInteractive: false };
    let opacity = 0;
    let reticleAlpha = 0;

    const particles: Particle[] = Array.from({ length: 8 }, (_, idx) => ({
      x: -200,
      y: -200,
      vx: 0,
      vy: 0,
      angle: (idx / 8) * Math.PI * 2,
      orbit: 10 + (idx % 3) * 5.5,
      size: 1.35 + (idx % 3) * 0.45,
      alpha: 0.36 + (idx % 3) * 0.14,
    }));

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
      canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
      pointer.paused = isInteractiveTextTarget(e.target);
      const el =
        e.target instanceof HTMLElement
          ? e.target.closest("button, a, [role='tab'], [role='menuitem'], [role='option'], [role='combobox']")
          : null;
      pointer.hoveringInteractive = Boolean(el) && !pointer.paused;
    };

    const onLeave = () => {
      pointer.active = false;
      pointer.hoveringInteractive = false;
    };

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("mouseleave", onLeave);

    let tick = 0;
    const draw = () => {
      animId = window.requestAnimationFrame(draw);
      if (document.hidden) return;

      const targetOpacity = pointer.active && !pointer.paused ? 1 : 0;
      opacity += (targetOpacity - opacity) * 0.15;
      const targetReticle = pointer.hoveringInteractive && pointer.active && !pointer.paused ? 1 : 0;
      reticleAlpha += (targetReticle - reticleAlpha) * 0.16;

      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      if (opacity < 0.02) return;

      tick += 0.032;
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#f5f5f5";
      const accent2 = getComputedStyle(document.documentElement).getPropertyValue("--accent-2").trim() || "#2dd4bf";

      if (reticleAlpha > 0.04) {
        ctx.save();
        ctx.strokeStyle = accent2;
        ctx.globalAlpha = 0.24 * opacity * reticleAlpha;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (p.x < -100) {
          p.x = pointer.x;
          p.y = pointer.y;
        }
        const orbitRadius = pointer.hoveringInteractive ? p.orbit * 0.54 : p.orbit;
        const targetX = pointer.x + Math.cos(p.angle + tick * (i % 2 === 0 ? 1 : -0.82)) * orbitRadius;
        const targetY = pointer.y + Math.sin(p.angle + tick * (i % 2 === 0 ? 1 : -0.82)) * orbitRadius;
        const stiffness = 0.15 + i * 0.014;
        p.vx = (p.vx + (targetX - p.x) * stiffness) * 0.68;
        p.vy = (p.vy + (targetY - p.y) * stiffness) * 0.68;
        p.x += p.vx;
        p.y += p.vy;

        ctx.save();
        ctx.globalAlpha = p.alpha * opacity;
        ctx.fillStyle = i % 3 === 0 ? accent2 : accent;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    animId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("mouseleave", onLeave);
    };
  }, [reduced, coarse]);

  if (reduced || coarse) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50"
    />
  );
}
