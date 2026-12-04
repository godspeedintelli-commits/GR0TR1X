"use client";

import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import gsap from "gsap";
import * as THREE from "three";
import { Focus, Play, RotateCcw, Sparkles } from "lucide-react";
import { AGENTS, SIM_AGENT_IDS } from "@/lib/agents";
import { useAllAgentActivities, useAgentHandoffs, type AgentActivityState, type AgentHandoffEvent } from "@/lib/agent-events";
import { useReducedMotion } from "@/lib/motion";
import { createClayBumpTexture, hasWebGL, isSoftwareGl, StudioEnvironment, useViewportPause } from "@/lib/three-utils";
import AgentCharacter3D from "./AgentCharacter3D";

export type AgentRosterStatus = {
  id: string;
  name: string;
  accent: string;
  enabled: boolean;
  isPersonal?: boolean;
};

type AgentUniverseSceneProps = {
  agents: AgentRosterStatus[];
  selectedId: string;
  onSelectAgent: (id: string) => void;
  onReplayLastHandoff?: () => void;
  canReplay?: boolean;
};

type Placement = {
  position: [number, number, number];
  rotationY: number;
};

const CORE_IDS = [
  "tutor",
  "thinker",
  "mentor",
  "challenger",
  "strategist",
  "researcher",
  "architect",
  "engineer",
  "examiner",
  "judge",
  "curator",
];

function computePlacements(agents: AgentRosterStatus[]): Record<string, Placement> {
  const map: Record<string, Placement> = {};
  map.orchestrator = { position: [0, 0, 1.85], rotationY: 0 };

  const coreCount = CORE_IDS.length;
  CORE_IDS.forEach((id, idx) => {
    const t = coreCount > 1 ? idx / (coreCount - 1) : 0.5;
    const angle = (t - 0.5) * 2.35; // -1.175 .. +1.175 rad
    const x = Math.sin(angle) * 4.35;
    const z = 1.4 - Math.cos(angle) * 3.1;
    map[id] = { position: [x, 0, z], rotationY: -angle * 0.65 };
  });

  const simCount = SIM_AGENT_IDS.length;
  SIM_AGENT_IDS.forEach((id, idx) => {
    const t = simCount > 1 ? idx / (simCount - 1) : 0.5;
    const angle = (t - 0.5) * 1.95;
    const x = Math.sin(angle) * 5.75;
    const z = 0.7 - Math.cos(angle) * 4.85;
    map[id] = { position: [x, 0.22, z], rotationY: -angle * 0.6 };
  });

  // Personal agents placed on dedicated studio bench along right/left foreground flanks
  const personal = agents.filter((a) => a.isPersonal && !map[a.id]);
  personal.forEach((p, idx) => {
    const side = idx % 2 === 0 ? -1 : 1;
    const row = Math.floor(idx / 2);
    const x = side * (2.25 + row * 1.15);
    const z = 2.05 - row * 0.75;
    map[p.id] = { position: [x, 0, z], rotationY: -side * 0.45 };
  });

  return map;
}

type CameraPreset = "overview" | "core" | "simulation" | "focus";

function UniverseStage({
  agents,
  placements,
  selectedId,
  preset,
  presetNonce,
  handoff,
  reducedMotion,
  softGl,
  onSelectAgent,
}: {
  agents: AgentRosterStatus[];
  placements: Record<string, Placement>;
  selectedId: string;
  preset: CameraPreset;
  presetNonce: number;
  handoff: AgentHandoffEvent | null;
  reducedMotion: boolean;
  softGl: boolean;
  onSelectAgent: (id: string) => void;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const packetRef = useRef<THREE.Group>(null);
  const packetCoreMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const clayMap = useMemo(() => createClayBumpTexture(96), []);
  const liveActivities = useAllAgentActivities();
  const [faceOverrides, setFaceOverrides] = useState<Record<string, [number, number, number]>>({});
  const lastHandoffIdRef = useRef<string | null>(null);

  useEffect(() => {
    return () => clayMap?.dispose();
  }, [clayMap]);

  // GSAP Camera preset transitions
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;

    let camPos: [number, number, number] = [0, 4.3, 8.9];
    let targetPos: [number, number, number] = [0, 0.55, -1.1];

    if (preset === "core") {
      camPos = [0, 3.1, 6.2];
      targetPos = [0, 0.55, -0.9];
    } else if (preset === "simulation") {
      camPos = [0, 4.2, 4.6];
      targetPos = [0, 0.75, -3.5];
    } else if (preset === "focus") {
      const p = placements[selectedId]?.position ?? [0, 0, 1.85];
      camPos = [p[0] * 0.78, p[1] + 1.95, p[2] + 3.45];
      targetPos = [p[0], p[1] + 0.65, p[2]];
    }

    if (reducedMotion) {
      camera.position.set(...camPos);
      controls.target.set(...targetPos);
      controls.update();
      return;
    }

    const tween1 = gsap.to(camera.position, {
      x: camPos[0],
      y: camPos[1],
      z: camPos[2],
      duration: 0.9,
      ease: "power3.out",
    });
    const tween2 = gsap.to(controls.target, {
      x: targetPos[0],
      y: targetPos[1],
      z: targetPos[2],
      duration: 0.9,
      ease: "power3.out",
      onUpdate: () => controls.update(),
    });

    return () => {
      tween1.kill();
      tween2.kill();
    };
  }, [preset, presetNonce, selectedId, placements, camera, reducedMotion]);

  // GSAP Real Agent-to-Agent Handoff Arc Choreography
  useEffect(() => {
    if (!handoff || handoff.id === lastHandoffIdRef.current) return;
    lastHandoffIdRef.current = handoff.id;

    const fromPlace = placements[handoff.fromAgentId] ?? placements.orchestrator;
    const toPlace = placements[handoff.toAgentId];
    if (!fromPlace || !toPlace) return;

    const fromPos = fromPlace.position;
    const toPos = toPlace.position;
    setFaceOverrides({
      [handoff.fromAgentId]: toPos,
      [handoff.toAgentId]: fromPos,
    });

    const packet = packetRef.current;
    const toAgent = agents.find((a) => a.id === handoff.toAgentId);
    if (packetCoreMatRef.current && toAgent) {
      packetCoreMatRef.current.color.set(toAgent.accent);
      packetCoreMatRef.current.emissive.set(toAgent.accent);
    }

    if (reducedMotion || !packet) {
      const t = window.setTimeout(() => setFaceOverrides({}), 1200);
      return () => window.clearTimeout(t);
    }

    packet.visible = true;
    const state = { progress: 0 };
    const tl = gsap.timeline({
      onComplete: () => {
        packet.visible = false;
        setFaceOverrides({});
      },
    });

    tl.to(state, {
      progress: 1,
      duration: 0.95,
      ease: "power2.inOut",
      onUpdate: () => {
        const u = state.progress;
        const x = THREE.MathUtils.lerp(fromPos[0], toPos[0], u);
        const z = THREE.MathUtils.lerp(fromPos[2], toPos[2], u);
        const baseY = THREE.MathUtils.lerp(fromPos[1], toPos[1], u) + 1.05;
        const arcLift = Math.sin(u * Math.PI) * 1.45;
        packet.position.set(x, baseY + arcLift, z);
        packet.rotation.y = u * Math.PI * 4;
        packet.rotation.x = u * Math.PI * 2;
      },
    });

    return () => {
      tl.kill();
      packet.visible = false;
    };
  }, [handoff, placements, agents, reducedMotion]);

  useFrame((_, delta) => {
    if (packetRef.current?.visible) {
      packetRef.current.rotation.z += delta * 3.5;
    }
  });

  return (
    <>
      <StudioEnvironment intensity={0.62} />
      <directionalLight position={[5, 8.5, 6]} intensity={1.1} color="#fff7ed" castShadow={!softGl} shadow-mapSize={[512, 512]} />
      <directionalLight position={[-6, 4, -3]} intensity={0.42} color="#d6e5f5" />
      <pointLight position={[0, 3.2, 2.2]} intensity={0.45} color="#f5d5bd" />

      {/* Architectural studio stage floor + simulation terrace */}
      <mesh position={[0, -0.04, -1.35]} receiveShadow>
        <cylinderGeometry args={[7.4, 7.6, 0.08, 48]} />
        <meshStandardMaterial color="#232d2f" roughness={0.86} metalness={0.08} />
      </mesh>
      <mesh position={[0, 0.005, -1.1]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[3.75, 3.82, 48]} />
        <meshBasicMaterial color="#4b6ea8" transparent opacity={0.25} />
      </mesh>
      {/* Elevated simulation terrace arc */}
      <mesh position={[0, 0.11, -3.55]} receiveShadow>
        <cylinderGeometry args={[4.85, 5.1, 0.22, 40, 1, false, -Math.PI * 0.45, Math.PI * 0.9]} />
        <meshStandardMaterial color="#1b2426" roughness={0.82} metalness={0.12} />
      </mesh>

      {/* Orchestrator central podium highlight */}
      <mesh position={[0, 0.005, 1.85]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.68, 0.74, 32]} />
        <meshBasicMaterial color="#d0824f" transparent opacity={0.45} />
      </mesh>

      {/* Articulated 3D Agent Characters */}
      {agents.map((agent) => {
        const place = placements[agent.id];
        if (!place) return null;
        const live = liveActivities[agent.id]?.state;
        const state: AgentActivityState = !agent.enabled ? "sleeping" : live ?? "idle";
        return (
          <AgentCharacter3D
            key={agent.id}
            agentId={agent.id}
            accentColor={agent.accent}
            position={place.position}
            rotationY={place.rotationY}
            state={state}
            selected={selectedId === agent.id}
            facePoint={faceOverrides[agent.id] ?? null}
            pointerTrack={selectedId === agent.id || agent.id === "orchestrator"}
            interactive
            enableDrag={false}
            onSelect={onSelectAgent}
            reducedMotion={reducedMotion}
            clayMap={clayMap}
          />
        );
      })}

      {/* Physical GSAP Handoff Packet */}
      <group ref={packetRef} visible={false}>
        <mesh>
          <octahedronGeometry args={[0.16, 0]} />
          <meshStandardMaterial
            ref={packetCoreMatRef}
            color="#d0824f"
            emissive="#d0824f"
            emissiveIntensity={0.85}
            roughness={0.15}
            metalness={0.3}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.24, 0.018, 8, 20]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.75} />
        </mesh>
      </group>

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enablePan={false}
        enableDamping
        dampingFactor={0.07}
        minDistance={3.6}
        maxDistance={15}
        minPolarAngle={0.32}
        maxPolarAngle={Math.PI / 2.12}
      />
    </>
  );
}

export default function AgentUniverseSceneCanvas({
  agents,
  selectedId,
  onSelectAgent,
  onReplayLastHandoff,
  canReplay = false,
}: AgentUniverseSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const paused = useViewportPause(containerRef);
  const reduced = useReducedMotion();
  const [webglReady, setWebglReady] = useState(true);
  const [contextLost, setContextLost] = useState(false);
  const [softGl, setSoftGl] = useState(false);
  const [preset, setPreset] = useState<CameraPreset>("overview");
  const [presetNonce, setPresetNonce] = useState(0);
  const handoff = useAgentHandoffs();
  const cleanupGlRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setWebglReady(hasWebGL());
    return () => {
      cleanupGlRef.current?.();
      cleanupGlRef.current = null;
    };
  }, []);

  const placements = useMemo(() => computePlacements(agents), [agents]);
  const selectedAgent = agents.find((a) => a.id === selectedId) ?? AGENTS[0];

  function selectAndFocus(id: string) {
    onSelectAgent(id);
    setPreset("focus");
    setPresetNonce((n) => n + 1);
  }

  return (
    <div className="gx-stage3d-card">
      <div className="gx-stage3d-bar">
        <div className="flex items-center gap-2">
          <Sparkles size={15} className="text-[var(--accent)]" />
          <b className="text-[13px]">Interactive 3D Agent Studio</b>
          <span className="text-[11px] text-[var(--muted)]">
            Selected: <strong className="text-[var(--text)]">{selectedAgent.name}</strong>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className={`gx-viz-tab ${preset === "overview" ? "active" : ""}`}
            onClick={() => {
              setPreset("overview");
              setPresetNonce((n) => n + 1);
            }}
          >
            <RotateCcw size={12} /> Overview
          </button>
          <button
            type="button"
            className={`gx-viz-tab ${preset === "core" ? "active" : ""}`}
            onClick={() => {
              setPreset("core");
              setPresetNonce((n) => n + 1);
            }}
          >
            Core arc
          </button>
          <button
            type="button"
            className={`gx-viz-tab ${preset === "simulation" ? "active" : ""}`}
            onClick={() => {
              setPreset("simulation");
              setPresetNonce((n) => n + 1);
            }}
          >
            Simulation wing
          </button>
          <button
            type="button"
            className={`gx-viz-tab ${preset === "focus" ? "active" : ""}`}
            onClick={() => {
              setPreset("focus");
              setPresetNonce((n) => n + 1);
            }}
          >
            <Focus size={12} /> Focus selected
          </button>
          {onReplayLastHandoff && (
            <button
              type="button"
              className="gx-viz-tab"
              disabled={!canReplay}
              onClick={onReplayLastHandoff}
              title="Animate the latest recorded routing handoff"
            >
              <Play size={12} /> Replay handoff
            </button>
          )}
        </div>
      </div>

      <div ref={containerRef} className="gx-stage3d-viewport">
        {webglReady && !contextLost ? (
          <Canvas
            dpr={softGl ? 1 : [1, 1.5]}
            camera={{ position: [0, 4.3, 8.9], fov: 40 }}
            frameloop={paused ? "never" : "always"}
            gl={{ antialias: true, alpha: true, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping }}
            onCreated={({ gl }) => {
              setSoftGl(isSoftwareGl(gl));
              cleanupGlRef.current?.();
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
              cleanupGlRef.current = () => {
                dom.removeEventListener("webglcontextlost", onLost);
                dom.removeEventListener("webglcontextrestored", onRestored);
              };
            }}
          >
            <UniverseStage
              agents={agents}
              placements={placements}
              selectedId={selectedId}
              preset={preset}
              presetNonce={presetNonce}
              handoff={handoff}
              reducedMotion={reduced}
              softGl={softGl}
              onSelectAgent={selectAndFocus}
            />
          </Canvas>
        ) : (
          <div className="grid h-full w-full place-items-center p-6 text-center text-xs text-[var(--muted)]">
            {contextLost
              ? "3D stage paused after WebGL context loss — specialist routing and studio controls remain active."
              : "WebGL is unavailable in this browser context. All specialist controls and routing remain active below."}
          </div>
        )}
      </div>

      <div className="gx-stage3d-hud">
        <span>Drag empty stage to orbit · scroll to zoom · click any specialist to focus &amp; greet</span>
        {handoff ? (
          <span className="text-[var(--accent)] font-medium">
            Last handoff: {agents.find((a) => a.id === handoff.fromAgentId)?.name ?? handoff.fromAgentId} →{" "}
            {agents.find((a) => a.id === handoff.toAgentId)?.name ?? handoff.toAgentId} ({handoff.label})
          </span>
        ) : (
          <span>Route a request below to watch Orchestrator pass work across the floor</span>
        )}
      </div>
    </div>
  );
}
