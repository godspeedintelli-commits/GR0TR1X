"use client";

import { useEffect, useState, type RefObject } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/** Checks whether the current browser context can create a WebGL context. */
export function hasWebGL(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl") || canvas.getContext("experimental-webgl")),
    );
  } catch {
    return false;
  }
}

/**
 * Probes whether the active WebGL renderer is software-emulated (e.g. SwiftShader, llvmpipe).
 * Used only to bound DPR and shadow resolution, never to strip scene geometry.
 */
export function isSoftwareGl(gl: THREE.WebGLRenderer): boolean {
  try {
    const context = gl.getContext();
    const debugInfo = context.getExtension("WEBGL_debug_renderer_info");
    const rendererString = String(
      debugInfo ? context.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : context.getParameter(context.RENDERER),
    );
    return /swiftshader|llvmpipe|software|mesa/i.test(rendererString);
  } catch {
    return false;
  }
}

/**
 * Generates a subtle matte-clay micro-grain bump texture procedurally in memory.
 * Caller owns disposal or shares via cached factory.
 */
export function createClayBumpTexture(size = 128): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;
  // Deterministic LCG so the clay texture is consistent and crisp
  let seed = 1337;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const n = 120 + ((seed >>> 24) % 24);
    data[i] = n;
    data[i + 1] = n;
    data[i + 2] = n;
    data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates an environment map using Three.js RoomEnvironment + PMREMGenerator
 * for realistic matte-clay and satin-vinyl reflections without external HDR files.
 */
export function StudioEnvironment({ intensity = 0.65 }: { intensity?: number }) {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const renderTarget = pmrem.fromScene(room, 0.04);
    const prevEnv = scene.environment;
    const prevIntensity = scene.environmentIntensity;

    scene.environment = renderTarget.texture;
    if ("environmentIntensity" in scene) {
      scene.environmentIntensity = intensity;
    }

    return () => {
      scene.environment = prevEnv;
      if ("environmentIntensity" in scene) {
        scene.environmentIntensity = prevIntensity;
      }
      renderTarget.dispose();
      room.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, intensity]);

  return null;
}

/**
 * Pauses 3D frame loops automatically when the container leaves the viewport
 * or the browser tab is hidden.
 */
export function useViewportPause(ref: RefObject<HTMLElement | null>): boolean {
  const [visible, setVisible] = useState(true);
  const [tabHidden, setTabHidden] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        setVisible(entries[0]?.isIntersecting ?? true);
      },
      { threshold: 0.04 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  return !visible || tabHidden;
}
