"use client";

import type { AgentRosterStatus } from "./AgentUniverseSceneCanvas";
import { SafeLazy3D } from "./SafeDynamic3D";

const loadUniverseSceneCanvas = () => import("./AgentUniverseSceneCanvas");

type AgentUniverseSceneProps = {
  agents: AgentRosterStatus[];
  selectedId: string;
  onSelectAgent: (id: string) => void;
  onReplayLastHandoff?: () => void;
  canReplay?: boolean;
};

function UniverseLoading() {
  return (
    <div className="gx-stage3d-card" aria-busy="true">
      <div className="gx-stage3d-bar">
        <b className="text-[13px]">Interactive 3D Agent Studio</b>
        <span className="text-[11px] text-[var(--muted)]">Preparing 3D stage…</span>
      </div>
      <div className="gx-stage3d-viewport grid place-items-center text-xs text-[var(--muted)]">
        Loading specialist characters…
      </div>
    </div>
  );
}

function UniverseFallback({
  props,
  onRetry,
}: {
  props: AgentUniverseSceneProps;
  onRetry: () => void;
}) {
  return (
    <div className="gx-stage3d-card">
      <div className="gx-stage3d-bar">
        <b className="text-[13px]">Interactive Agent Roster</b>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-md border border-[var(--line)] bg-[var(--surface-1)] px-2.5 py-1 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)]"
        >
          Reload 3D stage
        </button>
      </div>
      <div className="gx-stage3d-viewport flex flex-wrap content-center justify-center gap-2 p-4">
        {props.agents.map((agent) => {
          const active = agent.id === props.selectedId;
          return (
            <button
              key={agent.id}
              type="button"
              onClick={() => props.onSelectAgent(agent.id)}
              className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors"
              style={{
                borderColor: active ? agent.accent : "var(--line)",
                background: active ? `color-mix(in srgb, ${agent.accent} 14%, var(--surface-2))` : "var(--surface-2)",
              }}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: agent.enabled ? agent.accent : "var(--muted)" }}
              />
              <span className="font-medium text-[var(--text)]">{agent.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export type { AgentRosterStatus };

export default function AgentUniverseScene(props: AgentUniverseSceneProps) {
  return (
    <SafeLazy3D
      loader={loadUniverseSceneCanvas}
      loading={<UniverseLoading />}
      errorFallback={(retry) => <UniverseFallback props={props} onRetry={retry} />}
      componentProps={props}
    />
  );
}
