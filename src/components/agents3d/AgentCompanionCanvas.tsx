"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { ContactShadows } from "@react-three/drei";
import * as THREE from "three";
import { getAgent } from "@/lib/agents";
import { useAgentActivity, type AgentActivityState } from "@/lib/agent-events";
import { useReducedMotion } from "@/lib/motion";
import { createClayBumpTexture, hasWebGL, isSoftwareGl, StudioEnvironment, useViewportPause } from "@/lib/three-utils";
import AgentCharacter3D from "./AgentCharacter3D";

const STATE_LABEL: Record<AgentActivityState, string> = {
  idle: "ready",
  listening: "listening",
  thinking: "thinking",
  working: "working",
  communicating: "responding",
  success: "done",
  error: "attention",
  sleeping: "disabled",
};

export type AgentCompanionProps = {
  agentId: string;
  accentColor?: string;
  stateOverride?: AgentActivityState;
  subtitle?: string;
  variant?: "dock" | "studio";
  height?: number;
  className?: string;
};

function CompanionStage({
  agentId,
  accentColor,
  state,
  reducedMotion,
  softGl,
  onSelect,
}: {
  agentId: string;
  accentColor?: string;
  state: AgentActivityState;
  reducedMotion: boolean;
  softGl: boolean;
  onSelect: () => void;
}) {
  const clayMap = useMemo(() => createClayBumpTexture(96), []);
  useEffect(() => {
    return () => clayMap?.dispose();
  }, [clayMap]);

  return (
    <>
      <StudioEnvironment intensity={0.68} />
      <directionalLight position={[2.8, 4.2, 3.6]} intensity={1.15} color="#fff6eb" castShadow={!softGl} shadow-mapSize={[512, 512]} />
      <directionalLight position={[-3.0, 2.4, 1.5]} intensity={0.45} color="#dceaf7" />
      <pointLight position={[0, 1.8, -2.2]} intensity={0.65} color={accentColor ?? "#ffffff"} />
      <AgentCharacter3D
        agentId={agentId}
        accentColor={accentColor}
        position={[0, -0.72, 0]}
        state={state}
        interactive
        enableDrag
        pointerTrack
        onSelect={onSelect}
        reducedMotion={reducedMotion}
        clayMap={clayMap}
      />
      {!softGl ? (
        <ContactShadows position={[0, -0.71, 0]} opacity={0.35} scale={3.2} blur={2.1} far={1.8} />
      ) : (
        <mesh position={[0, -0.715, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.56, 24]} />
          <meshBasicMaterial color="#0b1113" transparent opacity={0.18} />
        </mesh>
      )}
    </>
  );
}

const STATE_SUGGESTION: Record<AgentActivityState, string> = {
  idle: "Ready for your next question, source analysis, or build step.",
  listening: "Focused on your active prompt and source context.",
  thinking: "Evaluating hypotheses and grounding claims in your workspace.",
  working: "Synthesizing grounded output with verifiable steps.",
  communicating: "Delivering an insight or routing update.",
  success: "Task complete! Click any citation or output to inspect.",
  error: "Needs attention — check input constraints or provider status.",
  sleeping: "Currently paused in Agent Studio.",
};

export default function AgentCompanionCanvas({
  agentId,
  accentColor,
  stateOverride,
  subtitle,
  variant = "dock",
  height = 220,
  className = "",
}: AgentCompanionProps) {
  const agent = getAgent(agentId);
  const live = useAgentActivity(agentId, "idle");
  const state = stateOverride ?? live.state;
  const reduced = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const paused = useViewportPause(containerRef);
  const [webglReady, setWebglReady] = useState(true);
  const [contextLost, setContextLost] = useState(false);
  const [softGl, setSoftGl] = useState(false);
  const [greetCount, setGreetCount] = useState(0);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setWebglReady(hasWebGL());
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  const displayAccent = accentColor ?? agent.accent;
  const statusText = live.label || STATE_LABEL[state];

  function handleCharacterClick() {
    setGreetCount((c) => c + 1);
    setPopoverOpen((open) => !open);
  }

  const canvasBox = (
    <div
      ref={containerRef}
      className={variant === "studio" ? "relative w-full overflow-hidden rounded-xl border border-[var(--line)]" : "gx-companion-canvas"}
      style={
        variant === "studio"
          ? {
              height,
              background: `radial-gradient(circle at 50% 35%, color-mix(in srgb, ${displayAccent} 14%, var(--surface-2)), var(--surface-3))`,
            }
          : undefined
      }
      title="Click or drag character to interact"
    >
      {webglReady && !contextLost ? (
        <Canvas
          dpr={softGl ? 1 : [1, 1.5]}
          camera={{ position: [0, 0.28, 2.35], fov: 35 }}
          frameloop={paused ? "never" : "always"}
          gl={{ antialias: true, alpha: true, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping }}
          onCreated={({ gl }) => {
            setSoftGl(isSoftwareGl(gl));
            cleanupRef.current?.();
            const dom = gl.domElement;
            const onLost = (ev: Event) => {
              ev.preventDefault();
              setContextLost(true);
            };
            const onRestored = () => {
              setContextLost(false);
            };
            dom.addEventListener("webglcontextlost", onLost);
            dom.addEventListener("webglcontextrestored", onRestored);
            cleanupRef.current = () => {
              dom.removeEventListener("webglcontextlost", onLost);
              dom.removeEventListener("webglcontextrestored", onRestored);
            };
          }}
        >
          <CompanionStage
            agentId={agentId}
            accentColor={displayAccent}
            state={state}
            reducedMotion={reduced}
            softGl={softGl}
            onSelect={handleCharacterClick}
          />
        </Canvas>
      ) : (
        <button
          type="button"
          onClick={handleCharacterClick}
          className="grid h-full w-full place-items-center text-xs font-semibold"
          style={{ color: displayAccent }}
        >
          {agent.name.slice(0, 2).toUpperCase()}
        </button>
      )}
    </div>
  );

  if (variant === "studio") {
    return (
      <div className={`flex flex-col gap-2 ${className}`}>
        {canvasBox}
        <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
          <button
            type="button"
            onClick={handleCharacterClick}
            className="text-left hover:text-[var(--text)] transition-colors"
          >
            Interactive preview · drag or click character
            {greetCount > 0 ? " (waved)" : ""}
          </button>
          <span className="gx-companion-state" style={{ color: displayAccent }}>
            {statusText}
          </span>
        </div>
        {popoverOpen && (
          <div className="gx-companion-popover">
            <div className="flex items-center justify-between gap-2 mb-1">
              <b style={{ color: displayAccent }}>{agent.name} · {STATE_LABEL[state]}</b>
              <button type="button" className="text-[10px] text-[var(--muted)] hover:text-[var(--text)]" onClick={() => setPopoverOpen(false)}>
                close
              </button>
            </div>
            <div>{STATE_SUGGESTION[state]}</div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`gx-companion-dock ${className}`}>
      {canvasBox}
      <div className="gx-companion-copy">
        <div className="gx-companion-head">
          <button
            type="button"
            onClick={handleCharacterClick}
            className="text-left hover:underline"
            title="Click to inspect live agent status"
          >
            <b>{agent.name}</b>
          </button>
          <span className="gx-companion-state" style={{ color: displayAccent }}>
            {statusText}
          </span>
          {greetCount > 0 && (
            <span className="text-[10px] font-mono text-[var(--muted)]">waved ×{greetCount}</span>
          )}
        </div>
        <p>{subtitle ?? agent.purpose}</p>
        {popoverOpen && (
          <div className="gx-companion-popover">
            <div className="flex items-center justify-between gap-2 mb-0.5">
              <strong className="text-[11px]" style={{ color: displayAccent }}>
                {agent.name} · {statusText}
              </strong>
              <button
                type="button"
                className="text-[10px] text-[var(--muted)] hover:text-[var(--text)]"
                onClick={() => setPopoverOpen(false)}
              >
                dismiss
              </button>
            </div>
            <div>{STATE_SUGGESTION[state]}</div>
          </div>
        )}
      </div>
    </div>
  );
}
