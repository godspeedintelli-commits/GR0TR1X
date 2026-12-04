"use client";

import type { DebateSeatView } from "./DebateStage3DCanvas";
import { SafeLazy3D } from "./SafeDynamic3D";

const loadDebateStageCanvas = () => import("./DebateStage3DCanvas");

type DebateStage3DProps = {
  participants: DebateSeatView[];
  activeSpeakerAgentId?: string | null;
  targetAgentId?: string | null;
  isBusy?: boolean;
  roundNumber?: number;
  selectedSeatAgentId?: string | null;
  onSelectAgent?: (agentId: string) => void;
};

function DebateStageLoading() {
  return (
    <div className="gx-debate-stage3d" aria-busy="true">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line-soft)] px-3.5 py-2 text-[11px]">
        <b>3D Deliberation Table</b>
        <span className="text-[var(--muted)]">Loading stage…</span>
      </div>
      <div className="gx-debate-stage3d-viewport grid place-items-center text-xs text-[var(--muted)]">
        Seating specialists…
      </div>
    </div>
  );
}

function DebateStageFallback({
  props,
  onRetry,
}: {
  props: DebateStage3DProps;
  onRetry: () => void;
}) {
  return (
    <div className="gx-debate-stage3d">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line-soft)] px-3.5 py-2 text-[11px]">
        <b>Deliberation Table</b>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-md border border-[var(--line)] bg-[var(--surface-1)] px-2 py-0.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)]"
        >
          Reload 3D stage
        </button>
      </div>
      <div className="gx-debate-stage3d-viewport flex flex-wrap content-center justify-center gap-2 p-4">
        {props.participants.map((seat) => {
          const isActive = seat.agentId === props.activeSpeakerAgentId;
          const isSelected = seat.agentId === props.selectedSeatAgentId;
          return (
            <button
              key={seat.seatId}
              type="button"
              onClick={() => props.onSelectAgent?.(seat.agentId)}
              className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors"
              style={{
                borderColor: isActive || isSelected ? seat.accent : "var(--line)",
                background: isActive ? `color-mix(in srgb, ${seat.accent} 16%, var(--surface-2))` : "var(--surface-2)",
              }}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: seat.accent }} />
              <span className="font-medium text-[var(--text)]">{seat.name}</span>
              {isActive && <span className="text-[10px] text-[var(--muted)]">speaking</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export type { DebateSeatView };

export default function DebateStage3D(props: DebateStage3DProps) {
  return (
    <SafeLazy3D
      loader={loadDebateStageCanvas}
      loading={<DebateStageLoading />}
      errorFallback={(retry) => <DebateStageFallback props={props} onRetry={retry} />}
      componentProps={props}
    />
  );
}
