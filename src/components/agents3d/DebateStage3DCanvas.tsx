"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import gsap from "gsap";
import * as THREE from "three";
import type { AgentActivityState } from "@/lib/agent-events";
import { useReducedMotion } from "@/lib/motion";
import { createClayBumpTexture, hasWebGL, isSoftwareGl, StudioEnvironment, useViewportPause } from "@/lib/three-utils";
import AgentCharacter3D from "./AgentCharacter3D";

export type DebateSeatView = {
  seatId: string;
  agentId: string;
  name: string;
  accent: string;
};

type DebateStage3DProps = {
  participants: DebateSeatView[];
  activeSpeakerAgentId?: string | null;
  targetAgentId?: string | null;
  isBusy?: boolean;
  roundNumber?: number;
  selectedSeatAgentId?: string | null;
  onSelectAgent?: (agentId: string) => void;
};

function computeSeatLayout(participants: DebateSeatView[]) {
  const count = participants.length;
  const positions: Record<string, { pos: [number, number, number]; rotY: number }> = {};
  participants.forEach((p, idx) => {
    const t = count > 1 ? idx / (count - 1) : 0.5;
    const angle = (t - 0.5) * 1.65;
    const x = Math.sin(angle) * 2.25;
    const z = 0.9 - Math.cos(angle) * 0.85;
    positions[p.agentId] = { pos: [x, 0, z], rotY: -angle * 0.95 };
  });
  positions.judge = { pos: [0, 0.24, -1.65], rotY: 0 };
  return positions;
}

function DebateArena({
  participants,
  activeSpeakerAgentId,
  targetAgentId,
  isBusy,
  roundNumber,
  selectedSeatAgentId,
  reducedMotion,
  softGl,
  onSelectAgent,
}: DebateStage3DProps & { reducedMotion: boolean; softGl: boolean }) {
  const clayMap = useMemo(() => createClayBumpTexture(96), []);
  const layout = useMemo(() => computeSeatLayout(participants), [participants]);
  const focusRingRef = useRef<THREE.Mesh>(null);

  useEffect(() => {
    return () => clayMap?.dispose();
  }, [clayMap]);

  const speakerId = roundNumber === 6 ? "judge" : activeSpeakerAgentId;

  useEffect(() => {
    const ring = focusRingRef.current;
    if (!ring) return;
    const targetPos = (speakerId && layout[speakerId]?.pos) || [0, 0, 0.2];
    if (reducedMotion) {
      ring.position.set(targetPos[0], targetPos[1] + 0.015, targetPos[2]);
      return;
    }
    const tween = gsap.to(ring.position, {
      x: targetPos[0],
      y: targetPos[1] + 0.015,
      z: targetPos[2],
      duration: 0.55,
      ease: "power2.out",
    });
    return () => {
      tween.kill();
    };
  }, [speakerId, layout, reducedMotion]);

  const faceTargetPos = targetAgentId && layout[targetAgentId] ? layout[targetAgentId].pos : null;

  return (
    <>
      <StudioEnvironment intensity={0.62} />
      <directionalLight position={[4, 6, 4.5]} intensity={1.08} color="#fff7ed" castShadow={!softGl} shadow-mapSize={[512, 512]} />
      <directionalLight position={[-4.5, 3, -2]} intensity={0.4} color="#dbe8f6" />

      {/* Deliberation floor & central roundtable */}
      <mesh position={[0, -0.04, -0.2]} receiveShadow>
        <cylinderGeometry args={[4.4, 4.6, 0.08, 40]} />
        <meshStandardMaterial color="#1f282a" roughness={0.86} metalness={0.08} />
      </mesh>
      <mesh position={[0, 0.28, 0.15]} receiveShadow castShadow>
        <cylinderGeometry args={[1.15, 1.05, 0.12, 32]} />
        <meshStandardMaterial color="#2b373a" roughness={0.65} metalness={0.14} />
      </mesh>

      {/* Judge raised dais */}
      <mesh position={[0, 0.12, -1.65]} receiveShadow castShadow>
        <cylinderGeometry args={[0.85, 0.95, 0.24, 28]} />
        <meshStandardMaterial color="#382f24" roughness={0.7} metalness={0.18} />
      </mesh>

      {/* GSAP Speaker Highlight Ring */}
      <mesh ref={focusRingRef} position={[0, 0.02, 0.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.52, 0.62, 32]} />
        <meshBasicMaterial color="#d0824f" transparent opacity={speakerId ? 0.6 : 0.18} />
      </mesh>

      {/* Debating Specialists */}
      {participants.map((p) => {
        const seat = layout[p.agentId];
        if (!seat) return null;
        const isSpeaker = activeSpeakerAgentId === p.agentId;
        const isTarget = targetAgentId === p.agentId;
        let state: AgentActivityState = "idle";
        if (isBusy && isSpeaker) state = "working";
        else if (isSpeaker) state = "communicating";
        else if (isTarget) state = "listening";
        else if (isBusy) state = "thinking";

        return (
          <AgentCharacter3D
            key={`${p.seatId}-${p.agentId}`}
            agentId={p.agentId}
            accentColor={p.accent}
            position={seat.pos}
            rotationY={seat.rotY}
            state={state}
            selected={selectedSeatAgentId === p.agentId || isSpeaker}
            facePoint={isSpeaker ? faceTargetPos : null}
            pointerTrack={isSpeaker}
            interactive
            enableDrag={false}
            onSelect={onSelectAgent}
            reducedMotion={reducedMotion}
            clayMap={clayMap}
          />
        );
      })}

      {/* Impartial Judge */}
      <AgentCharacter3D
        agentId="judge"
        accentColor="#aa8558"
        position={layout.judge.pos}
        rotationY={layout.judge.rotY}
        state={roundNumber === 6 ? (isBusy ? "working" : "communicating") : isBusy ? "listening" : "idle"}
        selected={roundNumber === 6 || selectedSeatAgentId === "judge"}
        pointerTrack={roundNumber === 6}
        interactive
        enableDrag={false}
        onSelect={onSelectAgent}
        reducedMotion={reducedMotion}
        clayMap={clayMap}
      />

      <OrbitControls
        makeDefault
        enablePan={false}
        enableDamping
        dampingFactor={0.07}
        target={[0, 0.55, -0.25]}
        minDistance={3.2}
        maxDistance={9.5}
        minPolarAngle={0.35}
        maxPolarAngle={Math.PI / 2.15}
      />
    </>
  );
}

export default function DebateStage3DCanvas(props: DebateStage3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const paused = useViewportPause(containerRef);
  const reduced = useReducedMotion();
  const [webglReady, setWebglReady] = useState(true);
  const [softGl, setSoftGl] = useState(false);

  useEffect(() => {
    setWebglReady(hasWebGL());
  }, []);

  const speakerName =
    props.roundNumber === 6
      ? "Judge"
      : props.participants.find((p) => p.agentId === props.activeSpeakerAgentId)?.name ?? null;

  return (
    <div className="gx-debate-stage3d">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line-soft)] px-3.5 py-2 text-[11px]">
        <b className="text-[var(--text)]">3D Deliberation Table</b>
        <span className="text-[var(--muted)]">
          {props.isBusy
            ? `Deliberating${speakerName ? ` · ${speakerName}` : ""}…`
            : speakerName
              ? `Latest speaker: ${speakerName}`
              : `${props.participants.length} debaters + Judge`}
        </span>
      </div>
      <div ref={containerRef} className="gx-debate-stage3d-viewport">
        {webglReady ? (
          <Canvas
            dpr={softGl ? 1 : [1, 1.5]}
            camera={{ position: [0, 3.1, 5.2], fov: 38 }}
            frameloop={paused ? "never" : "always"}
            gl={{ antialias: true, alpha: true, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping }}
            onCreated={({ gl }) => setSoftGl(isSoftwareGl(gl))}
          >
            <DebateArena {...props} reducedMotion={reduced} softGl={softGl} />
          </Canvas>
        ) : (
          <div className="grid h-full w-full place-items-center text-xs text-[var(--muted)]">
            3D deliberation view unavailable in this browser context.
          </div>
        )}
      </div>
    </div>
  );
}
