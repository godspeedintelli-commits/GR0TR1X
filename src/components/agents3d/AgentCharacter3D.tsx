"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import type { AgentActivityState } from "@/lib/agent-events";
import { getAgentBlueprint, type AgentCharacterBlueprint } from "./characterBlueprints";

type AgentCharacter3DProps = {
  agentId: string;
  accentColor?: string;
  position?: [number, number, number];
  rotationY?: number;
  state?: AgentActivityState;
  selected?: boolean;
  facePoint?: [number, number, number] | null;
  pointerTrack?: boolean;
  interactive?: boolean;
  enableDrag?: boolean;
  onSelect?: (agentId: string) => void;
  reducedMotion?: boolean;
  clayMap?: THREE.Texture | null;
};

function damp(current: number, target: number, lambda: number, delta: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * Math.min(delta, 0.05)));
}

function CharacterTorso({
  bp,
  clayMap,
}: {
  bp: AgentCharacterBlueprint;
  clayMap?: THREE.Texture | null;
}) {
  const clayProps = {
    color: bp.bodyColor,
    roughness: 0.8,
    metalness: 0.03,
    bumpMap: clayMap ?? undefined,
    bumpScale: clayMap ? 0.006 : 0,
  };

  if (bp.silhouette === "prism") {
    return (
      <group>
        <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.25, 0.34, 0.56, 8]} />
          <meshStandardMaterial {...clayProps} />
        </mesh>
        <mesh position={[0, 0.74, 0]} castShadow>
          <cylinderGeometry args={[0.26, 0.27, 0.09, 8]} />
          <meshStandardMaterial color={bp.accentColor} roughness={0.32} metalness={0.14} />
        </mesh>
      </group>
    );
  }

  if (bp.silhouette === "pear") {
    return (
      <group>
        <mesh position={[0, 0.45, 0]} scale={[1.05, 1.05, 0.96]} castShadow receiveShadow>
          <sphereGeometry args={[0.31, 24, 20]} />
          <meshStandardMaterial {...clayProps} />
        </mesh>
        <mesh position={[0, 0.69, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[0.2, 0.042, 12, 24]} />
          <meshStandardMaterial color={bp.accentColor} roughness={0.28} metalness={0.1} />
        </mesh>
      </group>
    );
  }

  if (bp.silhouette === "broad") {
    return (
      <group>
        <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
          <capsuleGeometry args={[0.26, 0.24, 12, 22]} />
          <meshStandardMaterial {...clayProps} />
        </mesh>
        <mesh position={[0, 0.66, 0.02]} castShadow>
          <boxGeometry args={[0.48, 0.11, 0.3]} />
          <meshStandardMaterial color={bp.trimColor} roughness={0.55} metalness={0.15} />
        </mesh>
        <mesh position={[0, 0.54, 0.27]} castShadow>
          <boxGeometry args={[0.16, 0.12, 0.04]} />
          <meshStandardMaterial color={bp.accentColor} roughness={0.2} metalness={0.25} />
        </mesh>
      </group>
    );
  }

  if (bp.silhouette === "owl") {
    return (
      <group>
        <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
          <capsuleGeometry args={[0.25, 0.22, 12, 22]} />
          <meshStandardMaterial {...clayProps} />
        </mesh>
        <mesh position={[0, 0.47, 0.2]} scale={[0.85, 1, 0.45]} castShadow>
          <sphereGeometry args={[0.2, 18, 16]} />
          <meshStandardMaterial color={bp.accentColor} roughness={0.4} metalness={0.08} />
        </mesh>
      </group>
    );
  }

  // capsule default
  return (
    <group>
      <mesh position={[0, 0.49, 0]} castShadow receiveShadow>
        <capsuleGeometry args={[0.24, 0.26, 12, 22]} />
        <meshStandardMaterial {...clayProps} />
      </mesh>
      <mesh position={[0, 0.71, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.19, 0.036, 10, 24]} />
        <meshStandardMaterial color={bp.accentColor} roughness={0.25} metalness={0.15} />
      </mesh>
    </group>
  );
}

function CharacterAccessory({
  bp,
  accessoryRef,
}: {
  bp: AgentCharacterBlueprint;
  accessoryRef: React.RefObject<THREE.Group | null>;
}) {
  const accentMat = { color: bp.accentColor, roughness: 0.24, metalness: 0.22 };
  const metalMat = { color: "#d9c293", roughness: 0.28, metalness: 0.72 };
  const darkMat = { color: bp.trimColor, roughness: 0.42, metalness: 0.25 };

  switch (bp.accessory) {
    case "baton_crown":
      return (
        <group ref={accessoryRef} position={[0, 0.44, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.24, 0.022, 10, 28]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
          <mesh position={[0.24, 0.06, 0]}>
            <sphereGeometry args={[0.045, 12, 12]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
          <mesh position={[-0.24, 0.06, 0]}>
            <sphereGeometry args={[0.045, 12, 12]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
          <mesh position={[0, 0.14, 0]} rotation={[0, 0, -0.45]}>
            <cylinderGeometry args={[0.015, 0.022, 0.36, 10]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
        </group>
      );
    case "book_specs":
      return (
        <group ref={accessoryRef} position={[0, 0.32, 0]}>
          <mesh position={[0, 0.02, 0]} rotation={[0.06, 0.4, 0]}>
            <boxGeometry args={[0.36, 0.04, 0.36]} />
            <meshStandardMaterial {...darkMat} />
          </mesh>
          <mesh position={[0, -0.02, 0]}>
            <cylinderGeometry args={[0.17, 0.19, 0.06, 16]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
          <mesh position={[0.17, -0.05, 0.14]}>
            <sphereGeometry args={[0.032, 10, 10]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
        </group>
      );
    case "crystal_prism":
      return (
        <group ref={accessoryRef} position={[0, 0.46, 0]}>
          <mesh>
            <octahedronGeometry args={[0.14, 0]} />
            <meshStandardMaterial color={bp.accentColor} roughness={0.16} metalness={0.3} emissive={bp.accentColor} emissiveIntensity={0.22} />
          </mesh>
          <mesh rotation={[0.45, 0, 0.3]}>
            <torusGeometry args={[0.22, 0.015, 8, 24]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
        </group>
      );
    case "lantern_halo":
      return (
        <group ref={accessoryRef} position={[0, 0.38, -0.04]}>
          <mesh rotation={[0.25, 0, 0]}>
            <torusGeometry args={[0.28, 0.022, 12, 28]} />
            <meshStandardMaterial color={bp.accentColor} roughness={0.2} metalness={0.18} emissive={bp.accentColor} emissiveIntensity={0.35} />
          </mesh>
        </group>
      );
    case "sparring_horns":
      return (
        <group ref={accessoryRef} position={[0, 0.24, 0]}>
          <mesh position={[-0.22, 0.09, 0]} rotation={[0.15, 0, 0.45]}>
            <coneGeometry args={[0.075, 0.24, 12]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
          <mesh position={[0.22, 0.09, 0]} rotation={[0.15, 0, -0.45]}>
            <coneGeometry args={[0.075, 0.24, 12]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
        </group>
      );
    case "compass_ring":
      return (
        <group ref={accessoryRef} position={[0, 0.42, 0]}>
          <mesh rotation={[Math.PI / 2.6, 0.2, 0]}>
            <torusGeometry args={[0.24, 0.024, 10, 28]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
          <mesh rotation={[0, 0, 0.5]}>
            <coneGeometry args={[0.04, 0.28, 6]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
        </group>
      );
    case "lens_slate":
      return (
        <group ref={accessoryRef} position={[0.21, 0.14, 0.22]}>
          <mesh rotation={[0, -0.25, 0]}>
            <torusGeometry args={[0.09, 0.018, 10, 22]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
          <mesh rotation={[0, -0.25, 0]}>
            <cylinderGeometry args={[0.078, 0.078, 0.016, 18]} />
            <meshStandardMaterial color={bp.accentColor} roughness={0.12} metalness={0.25} transparent opacity={0.72} />
          </mesh>
        </group>
      );
    case "caliper_frame":
      return (
        <group ref={accessoryRef} position={[0, 0.34, 0]}>
          <mesh position={[0, 0.06, 0]}>
            <boxGeometry args={[0.42, 0.045, 0.05]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
          <mesh position={[-0.19, -0.06, 0]}>
            <boxGeometry args={[0.045, 0.24, 0.05]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
          <mesh position={[0.19, -0.06, 0]}>
            <boxGeometry args={[0.045, 0.24, 0.05]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
        </group>
      );
    case "workshop_goggles":
      return (
        <group ref={accessoryRef} position={[0, 0.19, 0.24]}>
          <mesh position={[-0.1, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.078, 0.078, 0.05, 16]} />
            <meshStandardMaterial {...darkMat} />
          </mesh>
          <mesh position={[0.1, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.078, 0.078, 0.05, 16]} />
            <meshStandardMaterial {...darkMat} />
          </mesh>
          <mesh position={[-0.1, 0, 0.026]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.06, 0.06, 0.02, 16]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
          <mesh position={[0.1, 0, 0.026]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.06, 0.06, 0.02, 16]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
        </group>
      );
    case "laurel_gauge":
      return (
        <group ref={accessoryRef} position={[0, 0.35, 0]}>
          <mesh rotation={[0.3, 0, 0]}>
            <torusGeometry args={[0.25, 0.025, 10, 24, Math.PI * 1.4]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
          <mesh position={[0, 0.14, 0]}>
            <cylinderGeometry args={[0.07, 0.07, 0.03, 16]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
        </group>
      );
    case "judicial_scales":
      return (
        <group ref={accessoryRef} position={[0, 0.38, 0]}>
          <mesh position={[0, 0.04, 0]}>
            <boxGeometry args={[0.54, 0.035, 0.035]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
          <mesh position={[-0.24, -0.07, 0]}>
            <cylinderGeometry args={[0.09, 0.04, 0.05, 14]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
          <mesh position={[0.24, -0.07, 0]}>
            <cylinderGeometry args={[0.09, 0.04, 0.05, 14]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
        </group>
      );
    case "archive_key":
      return (
        <group ref={accessoryRef} position={[0, 0.4, 0]}>
          <mesh position={[-0.1, 0, 0]}>
            <torusGeometry args={[0.09, 0.022, 10, 20]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
          <mesh position={[0.09, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.022, 0.022, 0.24, 10]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
          <mesh position={[0.16, -0.04, 0]}>
            <boxGeometry args={[0.06, 0.06, 0.025]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
        </group>
      );
    case "director_triad":
      return (
        <group ref={accessoryRef} position={[0, 0.43, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.25, 0.02, 10, 28]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
          {[0, 1, 2].map((i) => {
            const ang = (i * Math.PI * 2) / 3;
            return (
              <mesh key={i} position={[Math.cos(ang) * 0.25, 0.05, Math.sin(ang) * 0.25]}>
                <sphereGeometry args={[0.048, 12, 12]} />
                <meshStandardMaterial {...metalMat} />
              </mesh>
            );
          })}
        </group>
      );
    case "atom_orbits":
      return (
        <group ref={accessoryRef} position={[0, 0.45, 0]}>
          <mesh>
            <sphereGeometry args={[0.065, 14, 14]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
          <mesh rotation={[0.7, 0.5, 0]}>
            <torusGeometry args={[0.21, 0.014, 8, 24]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
          <mesh rotation={[-0.7, -0.5, 0]}>
            <torusGeometry args={[0.21, 0.014, 8, 24]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
        </group>
      );
    case "dodeca_crown":
      return (
        <group ref={accessoryRef} position={[0, 0.45, 0]}>
          <mesh>
            <dodecahedronGeometry args={[0.125, 0]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
        </group>
      );
    case "rk4_gears":
      return (
        <group ref={accessoryRef} position={[0, 0.4, 0]}>
          <mesh position={[-0.1, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.11, 0.11, 0.035, 8]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
          <mesh position={[0.11, 0.06, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.085, 0.085, 0.035, 6]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
        </group>
      );
    case "palette_beret":
      return (
        <group ref={accessoryRef} position={[0.04, 0.28, 0]} rotation={[0.12, 0, -0.22]}>
          <mesh scale={[1.25, 0.45, 1.15]}>
            <sphereGeometry args={[0.23, 18, 14]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
          <mesh position={[0.02, 0.1, 0]}>
            <cylinderGeometry args={[0.018, 0.018, 0.07, 8]} />
            <meshStandardMaterial {...darkMat} />
          </mesh>
        </group>
      );
    case "verify_shield":
      return (
        <group ref={accessoryRef} position={[0, 0.39, 0]}>
          <mesh>
            <cylinderGeometry args={[0.15, 0.04, 0.22, 6]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
          <mesh position={[0, 0.04, 0.08]}>
            <sphereGeometry args={[0.045, 12, 12]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
        </group>
      );
    case "custom_totem":
    default:
      return (
        <group ref={accessoryRef} position={[0, 0.43, 0]}>
          <mesh rotation={[0.4, 0.4, 0]}>
            <octahedronGeometry args={[0.11, 0]} />
            <meshStandardMaterial {...accentMat} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.2, 0.016, 8, 22]} />
            <meshStandardMaterial {...metalMat} />
          </mesh>
        </group>
      );
  }
}

export default function AgentCharacter3D({
  agentId,
  accentColor,
  position = [0, 0, 0],
  rotationY = 0,
  state = "idle",
  selected = false,
  facePoint = null,
  pointerTrack = true,
  interactive = true,
  enableDrag = false,
  onSelect,
  reducedMotion = false,
  clayMap,
}: AgentCharacter3DProps) {
  const bp = useMemo(() => getAgentBlueprint(agentId, accentColor), [agentId, accentColor]);

  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftPupilRef = useRef<THREE.Mesh>(null);
  const rightPupilRef = useRef<THREE.Mesh>(null);
  const leftLidRef = useRef<THREE.Mesh>(null);
  const rightLidRef = useRef<THREE.Mesh>(null);
  const leftBrowRef = useRef<THREE.Mesh>(null);
  const rightBrowRef = useRef<THREE.Mesh>(null);
  const mouthRef = useRef<THREE.Group>(null);
  const mouthArcRef = useRef<THREE.Mesh>(null);
  const accessoryRef = useRef<THREE.Group>(null);
  const pedestalRingMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const [hovered, setHovered] = useState(false);
  const clickImpulseRef = useRef(0);
  const blinkTimerRef = useRef(1.8 + (agentId.length % 5) * 0.4);
  const blinkPhaseRef = useRef(0);

  // Drag elastic tilt
  const dragStateRef = useRef<{ active: boolean; startX: number; startY: number; tiltX: number; tiltY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    tiltX: 0,
    tiltY: 0,
  });

  // Pre-allocated scratch values to avoid GC pressure inside useFrame
  const targetRingColor = useMemo(() => new THREE.Color(), []);
  const phaseOffset = useMemo(() => (agentId.charCodeAt(0) % 13) * 0.45, [agentId]);

  useEffect(() => {
    if (!enableDrag) return;
    const handleUp = () => {
      dragStateRef.current.active = false;
      dragStateRef.current.tiltX = 0;
      dragStateRef.current.tiltY = 0;
    };
    window.addEventListener("pointerup", handleUp);
    return () => window.removeEventListener("pointerup", handleUp);
  }, [enableDrag]);

  useEffect(() => {
    if (hovered) {
      document.body.style.cursor = "pointer";
      return () => {
        document.body.style.cursor = "";
      };
    }
  }, [hovered]);

  useFrame((r3fState, delta) => {
    const root = rootRef.current;
    const body = bodyRef.current;
    const head = headRef.current;
    if (!root || !body || !head) return;

    const t = r3fState.clock.elapsedTime + phaseOffset;
    const ptr = r3fState.pointer;

    // Decay click bounce impulse
    clickImpulseRef.current = Math.max(0, clickImpulseRef.current - delta * 2.8);
    const bounceWave = Math.sin(clickImpulseRef.current * Math.PI) * 0.18;

    // Compute desired yaw (facePoint overrides default rotationY when active)
    let desiredYaw = rotationY;
    if (facePoint) {
      const dx = facePoint[0] - position[0];
      const dz = facePoint[2] - position[2];
      if (Math.hypot(dx, dz) > 0.05) {
        desiredYaw = Math.atan2(dx, dz);
      }
    }

    if (reducedMotion) {
      root.rotation.y = desiredYaw;
      body.position.y = 0;
      body.rotation.set(0, 0, 0);
      head.rotation.set(state === "sleeping" ? 0.28 : 0, 0, 0);
      return;
    }

    // Smooth yaw turn
    const angleDiff = Math.atan2(Math.sin(desiredYaw - root.rotation.y), Math.cos(desiredYaw - root.rotation.y));
    root.rotation.y += angleDiff * (1 - Math.exp(-8 * Math.min(delta, 0.05)));

    // Blink schedule
    blinkTimerRef.current -= delta;
    if (blinkTimerRef.current <= 0) {
      blinkTimerRef.current = 2.6 + (Math.sin(t * 1.7) + 1) * 1.6;
      blinkPhaseRef.current = 1;
    }
    if (blinkPhaseRef.current > 0) {
      blinkPhaseRef.current = Math.max(0, blinkPhaseRef.current - delta * 6.5);
    }
    const blinkAmount = Math.sin(blinkPhaseRef.current * Math.PI);

    // State-driven targets
    let bodyY = Math.sin(t * 2.1) * 0.015;
    let bodyPitch = 0;
    let bodyRoll = 0;
    let headPitch = 0;
    let headYaw = 0;
    let headRoll = 0;
    let leftArmRotX = 0.08;
    let leftArmRotZ = 0.16;
    let rightArmRotX = 0.08;
    let rightArmRotZ = -0.16;
    let lidOpen = 0.08; // small upper lid resting position (0.08..1.0)
    let browTilt = 0;
    let browY = 0;
    let mouthScaleX = 1;
    let mouthScaleY = 1;
    let accessorySpin = 0.4;
    let accessoryBob = 0;

    if (hovered) {
      bodyY += 0.045;
      headPitch -= 0.06;
      browY += 0.014;
      if (state === "idle" || state === "listening") {
        rightArmRotX = -1.15;
        rightArmRotZ = -0.52 + Math.sin(t * 7.5) * 0.24;
        mouthScaleX = 1.18;
      }
    }

    switch (state) {
      case "listening":
        bodyPitch = 0.07;
        headPitch = -0.05;
        headRoll = 0.16;
        lidOpen = 0.04;
        browY = 0.015;
        rightArmRotX = -0.25;
        break;
      case "thinking":
        bodyY = Math.sin(t * 1.4) * 0.02;
        headPitch = -0.16;
        headYaw = 0.22 + Math.sin(t * 1.2) * 0.1;
        headRoll = -0.08;
        browTilt = 0.18;
        rightArmRotX = -0.65;
        rightArmRotZ = -0.35;
        accessorySpin = 1.6;
        accessoryBob = Math.sin(t * 3.2) * 0.03;
        break;
      case "working":
        bodyY = Math.abs(Math.sin(t * 5.2)) * 0.045;
        bodyPitch = 0.1;
        headPitch = 0.12 + Math.sin(t * 6.5) * 0.06;
        leftArmRotX = -0.55 + Math.sin(t * 7.5) * 0.35;
        rightArmRotX = -0.55 - Math.sin(t * 7.5) * 0.35;
        accessorySpin = 2.8;
        mouthScaleX = 1.15;
        break;
      case "communicating":
        bodyY = Math.sin(t * 3.8) * 0.03;
        headYaw = Math.sin(t * 2.8) * 0.1;
        headPitch = -0.04;
        rightArmRotX = -0.85 + Math.sin(t * 4.2) * 0.18;
        rightArmRotZ = -0.28;
        leftArmRotX = -0.25;
        mouthScaleY = 1 + Math.abs(Math.sin(t * 11)) * 1.2;
        mouthScaleX = 0.9 + Math.abs(Math.cos(t * 11)) * 0.35;
        accessorySpin = 1.4;
        break;
      case "success":
        bodyY = Math.abs(Math.sin(t * 5.5)) * 0.11;
        headPitch = -0.12;
        leftArmRotX = -1.35;
        leftArmRotZ = 0.45;
        rightArmRotX = -1.35;
        rightArmRotZ = -0.45;
        lidOpen = 0.42;
        browY = 0.024;
        mouthScaleX = 1.35;
        accessorySpin = 3.2;
        break;
      case "error":
        headYaw = Math.sin(t * 14) * 0.24;
        bodyRoll = Math.sin(t * 14) * 0.04;
        browTilt = -0.26;
        browY = -0.012;
        mouthScaleX = 0.72;
        accessorySpin = 0.1;
        break;
      case "sleeping":
        bodyY = Math.sin(t * 0.9) * 0.008;
        bodyPitch = 0.08;
        headPitch = 0.32 + Math.sin(t * 0.9) * 0.03;
        lidOpen = 0.92;
        browY = -0.01;
        accessorySpin = 0.05;
        break;
      case "idle":
      default:
        break;
    }

    // Pointer eye/head tracking when not locked in sleep/error
    if (pointerTrack && state !== "sleeping" && state !== "error" && !facePoint) {
      headYaw += THREE.MathUtils.clamp(ptr.x * 0.32, -0.35, 0.35);
      headPitch += THREE.MathUtils.clamp(-ptr.y * 0.2, -0.25, 0.25);
    }

    // Drag elastic lean + click bounce + spring squash/stretch
    const dragX = dragStateRef.current.tiltX;
    const dragY = dragStateRef.current.tiltY;
    bodyY += bounceWave;
    if (clickImpulseRef.current > 0) {
      rightArmRotX = -1.45;
      rightArmRotZ = -0.45 + Math.sin(clickImpulseRef.current * Math.PI * 3.5) * 0.28;
    }
    const recoilStretch = clickImpulseRef.current > 0 ? Math.sin(clickImpulseRef.current * Math.PI * 2) * 0.08 : 0;
    const targetScaleY = 1 + recoilStretch;
    const targetScaleXZ = 1 - recoilStretch * 0.45;

    // Apply damped kinematics
    body.position.y = damp(body.position.y, bodyY, 12, delta);
    body.scale.y = damp(body.scale.y, targetScaleY, 18, delta);
    body.scale.x = damp(body.scale.x, targetScaleXZ, 18, delta);
    body.scale.z = damp(body.scale.z, targetScaleXZ, 18, delta);
    body.rotation.x = damp(body.rotation.x, bodyPitch + dragY * 0.28, 10, delta);
    body.rotation.z = damp(body.rotation.z, bodyRoll - dragX * 0.28, 10, delta);

    head.rotation.x = damp(head.rotation.x, headPitch + dragY * 0.22, 11, delta);
    head.rotation.y = damp(head.rotation.y, headYaw + dragX * 0.25, 11, delta);
    head.rotation.z = damp(head.rotation.z, headRoll, 11, delta);

    if (leftArmRef.current) {
      leftArmRef.current.rotation.x = damp(leftArmRef.current.rotation.x, leftArmRotX, 11, delta);
      leftArmRef.current.rotation.z = damp(leftArmRef.current.rotation.z, leftArmRotZ, 11, delta);
    }
    if (rightArmRef.current) {
      rightArmRef.current.rotation.x = damp(rightArmRef.current.rotation.x, rightArmRotX, 11, delta);
      rightArmRef.current.rotation.z = damp(rightArmRef.current.rotation.z, rightArmRotZ, 11, delta);
    }

    // Eyelids & Pupils
    const effectiveLid = THREE.MathUtils.clamp(lidOpen + blinkAmount * 0.9, 0.04, 0.96);
    if (leftLidRef.current && rightLidRef.current) {
      leftLidRef.current.scale.y = damp(leftLidRef.current.scale.y, effectiveLid, 22, delta);
      rightLidRef.current.scale.y = damp(rightLidRef.current.scale.y, effectiveLid, 22, delta);
    }
    const pupilTargetX = pointerTrack && state !== "sleeping" ? THREE.MathUtils.clamp(ptr.x * 0.022, -0.025, 0.025) : 0;
    const pupilTargetY = pointerTrack && state !== "sleeping" ? THREE.MathUtils.clamp(ptr.y * 0.018, -0.02, 0.02) : 0;
    if (leftPupilRef.current && rightPupilRef.current) {
      leftPupilRef.current.position.x = damp(leftPupilRef.current.position.x, pupilTargetX, 15, delta);
      leftPupilRef.current.position.y = damp(leftPupilRef.current.position.y, pupilTargetY, 15, delta);
      rightPupilRef.current.position.x = damp(rightPupilRef.current.position.x, pupilTargetX, 15, delta);
      rightPupilRef.current.position.y = damp(rightPupilRef.current.position.y, pupilTargetY, 15, delta);
    }

    // Eyebrows & Mouth
    if (leftBrowRef.current && rightBrowRef.current) {
      leftBrowRef.current.rotation.z = damp(leftBrowRef.current.rotation.z, browTilt, 12, delta);
      rightBrowRef.current.rotation.z = damp(rightBrowRef.current.rotation.z, -browTilt, 12, delta);
      leftBrowRef.current.position.y = damp(leftBrowRef.current.position.y, 0.145 + browY, 12, delta);
      rightBrowRef.current.position.y = damp(rightBrowRef.current.position.y, 0.145 + browY, 12, delta);
    }
    if (mouthRef.current) {
      mouthRef.current.scale.x = damp(mouthRef.current.scale.x, mouthScaleX, 14, delta);
      mouthRef.current.scale.y = damp(mouthRef.current.scale.y, mouthScaleY, 14, delta);
    }
    if (mouthArcRef.current) {
      const smileTarget =
        state === "error"
          ? -0.7
          : state === "success" || hovered || clickImpulseRef.current > 0
            ? 1.15
            : state === "communicating"
              ? 0.4
              : 0.22;
      mouthArcRef.current.scale.y = damp(mouthArcRef.current.scale.y, smileTarget, 14, delta);
    }

    // Accessory motion
    if (accessoryRef.current) {
      if (bp.accessory === "crystal_prism" || bp.accessory === "atom_orbits" || bp.accessory === "dodeca_crown" || bp.accessory === "director_triad" || bp.accessory === "custom_totem" || bp.accessory === "rk4_gears") {
        accessoryRef.current.rotation.y += delta * accessorySpin;
      }
      accessoryRef.current.position.y = damp(
        accessoryRef.current.position.y,
        (bp.accessory === "palette_beret" ? 0.28 : bp.accessory === "sparring_horns" ? 0.24 : bp.accessory === "workshop_goggles" ? 0.19 : bp.accessory === "lens_slate" ? 0.14 : 0.42) + accessoryBob,
        10,
        delta,
      );
    }

    // Pedestal rim color & glow
    if (pedestalRingMatRef.current) {
      if (state === "error") {
        targetRingColor.set("#b2564a");
      } else if (state === "success") {
        targetRingColor.set("#3f7d55");
      } else {
        targetRingColor.set(bp.accentColor);
      }
      pedestalRingMatRef.current.color.lerp(targetRingColor, 0.12);
      pedestalRingMatRef.current.emissive.lerp(targetRingColor, 0.12);
      const targetEmissive = selected || hovered || state === "working" || state === "communicating" ? 0.85 : state === "sleeping" ? 0.08 : 0.35;
      pedestalRingMatRef.current.emissiveIntensity = damp(pedestalRingMatRef.current.emissiveIntensity, targetEmissive, 8, delta);
    }
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (!interactive) return;
    e.stopPropagation();
    clickImpulseRef.current = 1;
    onSelect?.(agentId);
  };

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!interactive || !enableDrag) return;
    e.stopPropagation();
    dragStateRef.current.active = true;
    dragStateRef.current.startX = e.clientX;
    dragStateRef.current.startY = e.clientY;
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!interactive || !enableDrag || !dragStateRef.current.active) return;
    const dx = THREE.MathUtils.clamp((e.clientX - dragStateRef.current.startX) / 80, -1, 1);
    const dy = THREE.MathUtils.clamp((e.clientY - dragStateRef.current.startY) / 80, -1, 1);
    dragStateRef.current.tiltX = dx;
    dragStateRef.current.tiltY = dy;
  };

  return (
    <group
      ref={rootRef}
      position={position}
      scale={bp.scale}
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerOver={(e) => {
        if (!interactive) return;
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => {
        if (!interactive) return;
        setHovered(false);
      }}
    >
      {/* Matte studio pedestal + glowing rim */}
      <mesh position={[0, 0.05, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[0.42, 0.46, 0.1, 28]} />
        <meshStandardMaterial color={bp.trimColor} roughness={0.62} metalness={0.18} />
      </mesh>
      <mesh position={[0, 0.102, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.37, 0.42, 32]} />
        <meshStandardMaterial
          ref={pedestalRingMatRef}
          color={bp.accentColor}
          emissive={bp.accentColor}
          emissiveIntensity={selected ? 0.85 : 0.35}
          roughness={0.25}
          metalness={0.2}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Articulated character body */}
      <group ref={bodyRef} position={[0, 0.1, 0]}>
        <CharacterTorso bp={bp} clayMap={clayMap} />

        {/* Left Arm */}
        <group ref={leftArmRef} position={[-0.31, 0.56, 0]}>
          <mesh position={[0, -0.14, 0]} castShadow>
            <capsuleGeometry args={[0.068, 0.18, 8, 12]} />
            <meshStandardMaterial color={bp.bodyColor} roughness={0.78} metalness={0.04} />
          </mesh>
          <mesh position={[0, -0.27, 0.02]} castShadow>
            <sphereGeometry args={[0.072, 12, 12]} />
            <meshStandardMaterial color={bp.accentColor} roughness={0.35} metalness={0.1} />
          </mesh>
        </group>

        {/* Right Arm */}
        <group ref={rightArmRef} position={[0.31, 0.56, 0]}>
          <mesh position={[0, -0.14, 0]} castShadow>
            <capsuleGeometry args={[0.068, 0.18, 8, 12]} />
            <meshStandardMaterial color={bp.bodyColor} roughness={0.78} metalness={0.04} />
          </mesh>
          <mesh position={[0, -0.27, 0.02]} castShadow>
            <sphereGeometry args={[0.072, 12, 12]} />
            <meshStandardMaterial color={bp.accentColor} roughness={0.35} metalness={0.1} />
          </mesh>
        </group>

        {/* Head & Expressive Face */}
        <group ref={headRef} position={[0, 1.0, 0]}>
          <mesh scale={[1.05, 0.96, 0.98]} castShadow receiveShadow>
            <sphereGeometry args={[0.28, 28, 22]} />
            <meshStandardMaterial
              color={bp.headColor}
              roughness={0.76}
              metalness={0.03}
              bumpMap={clayMap ?? undefined}
              bumpScale={clayMap ? 0.005 : 0}
            />
          </mesh>

          {/* Cheek ear nodes */}
          <mesh position={[-0.27, 0.02, 0]} castShadow>
            <cylinderGeometry args={[0.055, 0.055, 0.07, 14]} />
            <meshStandardMaterial color={bp.accentColor} roughness={0.28} metalness={0.16} />
          </mesh>
          <mesh position={[0.27, 0.02, 0]} castShadow>
            <cylinderGeometry args={[0.055, 0.055, 0.07, 14]} />
            <meshStandardMaterial color={bp.accentColor} roughness={0.28} metalness={0.16} />
          </mesh>

          {/* Left Eye */}
          <group position={[-0.1, 0.045, 0.235]}>
            <mesh>
              <sphereGeometry args={[0.062, 16, 16]} />
              <meshStandardMaterial color="#fbfaf7" roughness={0.15} metalness={0.05} />
            </mesh>
            <mesh ref={leftPupilRef} position={[0, 0, 0.045]}>
              <sphereGeometry args={[0.034, 14, 14]} />
              <meshStandardMaterial color="#182022" roughness={0.14} metalness={0.15} />
            </mesh>
            <mesh position={[0.015, 0.018, 0.074]}>
              <sphereGeometry args={[0.011, 8, 8]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            <mesh ref={leftLidRef} position={[0, 0.058, 0.012]} scale={[1.08, 0.08, 1.08]}>
              <boxGeometry args={[0.13, 0.13, 0.12]} />
              <meshStandardMaterial color={bp.headColor} roughness={0.78} />
            </mesh>
          </group>

          {/* Right Eye */}
          <group position={[0.1, 0.045, 0.235]}>
            <mesh>
              <sphereGeometry args={[0.062, 16, 16]} />
              <meshStandardMaterial color="#fbfaf7" roughness={0.15} metalness={0.05} />
            </mesh>
            <mesh ref={rightPupilRef} position={[0, 0, 0.045]}>
              <sphereGeometry args={[0.034, 14, 14]} />
              <meshStandardMaterial color="#182022" roughness={0.14} metalness={0.15} />
            </mesh>
            <mesh position={[0.015, 0.018, 0.074]}>
              <sphereGeometry args={[0.011, 8, 8]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            <mesh ref={rightLidRef} position={[0, 0.058, 0.012]} scale={[1.08, 0.08, 1.08]}>
              <boxGeometry args={[0.13, 0.13, 0.12]} />
              <meshStandardMaterial color={bp.headColor} roughness={0.78} />
            </mesh>
          </group>

          {/* Eye style framing (spectacles / monocle / visor) */}
          {bp.eyeStyle === "spectacles" && (
            <group position={[0, 0.045, 0.265]}>
              <mesh position={[-0.1, 0, 0]}>
                <torusGeometry args={[0.072, 0.011, 8, 20]} />
                <meshStandardMaterial color={bp.trimColor} roughness={0.3} metalness={0.45} />
              </mesh>
              <mesh position={[0.1, 0, 0]}>
                <torusGeometry args={[0.072, 0.011, 8, 20]} />
                <meshStandardMaterial color={bp.trimColor} roughness={0.3} metalness={0.45} />
              </mesh>
              <mesh position={[0, 0.01, 0]}>
                <boxGeometry args={[0.06, 0.014, 0.014]} />
                <meshStandardMaterial color={bp.trimColor} roughness={0.3} metalness={0.45} />
              </mesh>
            </group>
          )}
          {bp.eyeStyle === "monocle" && (
            <mesh position={[0.1, 0.045, 0.268]}>
              <torusGeometry args={[0.076, 0.012, 8, 20]} />
              <meshStandardMaterial color="#d9c293" roughness={0.25} metalness={0.7} />
            </mesh>
          )}
          {bp.eyeStyle === "visor" && (
            <mesh position={[0, 0.048, 0.27]} scale={[1.15, 0.42, 0.4]}>
              <boxGeometry args={[0.32, 0.24, 0.12]} />
              <meshStandardMaterial color={bp.accentColor} roughness={0.14} metalness={0.35} transparent opacity={0.38} />
            </mesh>
          )}

          {/* Expressive Eyebrows */}
          <mesh ref={leftBrowRef} position={[-0.1, 0.145, 0.255]}>
            <boxGeometry args={[0.095, 0.022, 0.026]} />
            <meshStandardMaterial color={bp.trimColor} roughness={0.45} />
          </mesh>
          <mesh ref={rightBrowRef} position={[0.1, 0.145, 0.255]}>
            <boxGeometry args={[0.095, 0.022, 0.026]} />
            <meshStandardMaterial color={bp.trimColor} roughness={0.45} />
          </mesh>

          {/* Expressive Mouth + Dynamic Smile Curve */}
          <group ref={mouthRef} position={[0, -0.072, 0.256]}>
            <mesh ref={mouthArcRef} position={[0, 0.018, 0]} rotation={[0, 0, Math.PI * 1.14]}>
              <torusGeometry args={[0.044, 0.012, 8, 16, Math.PI * 0.72]} />
              <meshStandardMaterial color={bp.trimColor} roughness={0.32} />
            </mesh>
          </group>

          {/* Unique Specialist Accessory */}
          <CharacterAccessory bp={bp} accessoryRef={accessoryRef} />
        </group>
      </group>
    </group>
  );
}
