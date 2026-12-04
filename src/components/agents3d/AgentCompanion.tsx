"use client";

import { getAgent } from "@/lib/agents";
import type { AgentCompanionProps } from "./AgentCompanionCanvas";
import { SafeLazy3D } from "./SafeDynamic3D";

const loadCompanionCanvas = () => import("./AgentCompanionCanvas");

function CompanionLoading({ className = "" }: { className?: string }) {
  return (
    <div className={`gx-companion-dock ${className}`} aria-busy="true">
      <div className="gx-companion-canvas" />
      <div className="gx-companion-copy">
        <div className="gx-companion-head">
          <b>Specialist</b>
          <span className="gx-companion-state">loading 3d</span>
        </div>
        <p>Preparing interactive 3D specialist…</p>
      </div>
    </div>
  );
}

function CompanionFallback({
  props,
  onRetry,
}: {
  props: AgentCompanionProps;
  onRetry: () => void;
}) {
  const agent = getAgent(props.agentId);
  const accent = props.accentColor ?? agent.accent;

  if (props.variant === "studio") {
    return (
      <div className={`flex flex-col gap-2 ${props.className ?? ""}`}>
        <div
          className="relative grid w-full place-items-center overflow-hidden rounded-xl border border-[var(--line)] px-4 text-center"
          style={{
            height: props.height ?? 220,
            background: `radial-gradient(circle at 50% 35%, color-mix(in srgb, ${accent} 14%, var(--surface-2)), var(--surface-3))`,
          }}
        >
          <div className="flex flex-col items-center gap-2">
            <span
              className="grid h-11 w-11 place-items-center rounded-full border text-sm font-semibold"
              style={{ borderColor: accent, color: accent }}
            >
              {agent.name.slice(0, 2).toUpperCase()}
            </span>
            <span className="text-xs text-[var(--muted)]">3D preview paused</span>
            <button
              type="button"
              onClick={onRetry}
              className="rounded-md border border-[var(--line)] bg-[var(--surface-1)] px-2.5 py-1 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)]"
            >
              Retry 3D preview
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`gx-companion-dock ${props.className ?? ""}`}>
      <div className="gx-companion-canvas grid place-items-center">
        <span
          className="grid h-10 w-10 place-items-center rounded-full border text-xs font-semibold"
          style={{ borderColor: accent, color: accent }}
        >
          {agent.name.slice(0, 2).toUpperCase()}
        </span>
      </div>
      <div className="gx-companion-copy">
        <div className="gx-companion-head">
          <b>{agent.name}</b>
          <span className="gx-companion-state" style={{ color: accent }}>
            {props.stateOverride ?? "ready"}
          </span>
        </div>
        <p>{props.subtitle ?? agent.purpose}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 text-[11px] font-medium text-[var(--muted)] underline-offset-2 hover:text-[var(--text)] hover:underline"
        >
          Reload 3D companion
        </button>
      </div>
    </div>
  );
}

export type { AgentCompanionProps };

export default function AgentCompanion(props: AgentCompanionProps) {
  return (
    <SafeLazy3D
      loader={loadCompanionCanvas}
      loading={<CompanionLoading className={props.className} />}
      errorFallback={(retry) => <CompanionFallback props={props} onRetry={retry} />}
      componentProps={props}
    />
  );
}
