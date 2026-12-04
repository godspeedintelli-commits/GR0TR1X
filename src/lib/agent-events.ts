"use client";

import { useEffect, useState } from "react";

export type AgentActivityState =
  | "idle"
  | "listening"
  | "thinking"
  | "working"
  | "communicating"
  | "success"
  | "error"
  | "sleeping";

export type AgentHandoffEvent = {
  id: string;
  fromAgentId: string;
  toAgentId: string;
  label: string;
  timestamp: number;
};

export type AgentStatusSnapshot = {
  agentId: string;
  state: AgentActivityState;
  label?: string;
  targetAgentId?: string;
  updatedAt: number;
};

const AGENT_EVENT_NAME = "gr0tr1x:agent-activity";
const HANDOFF_EVENT_NAME = "gr0tr1x:agent-handoff";

const statusMap = new Map<string, AgentStatusSnapshot>();
let latestHandoff: AgentHandoffEvent | null = null;
const resetTimers = new Map<string, number>();

export function setAgentActivity(
  agentId: string,
  state: AgentActivityState,
  options?: { label?: string; targetAgentId?: string; autoResetMs?: number },
) {
  if (typeof window === "undefined") return;
  const existingTimer = resetTimers.get(agentId);
  if (existingTimer) {
    window.clearTimeout(existingTimer);
    resetTimers.delete(agentId);
  }

  const snapshot: AgentStatusSnapshot = {
    agentId,
    state,
    label: options?.label,
    targetAgentId: options?.targetAgentId,
    updatedAt: Date.now(),
  };
  statusMap.set(agentId, snapshot);
  window.dispatchEvent(new CustomEvent(AGENT_EVENT_NAME, { detail: snapshot }));

  if (options?.autoResetMs && options.autoResetMs > 0) {
    const timer = window.setTimeout(() => {
      resetTimers.delete(agentId);
      setAgentActivity(agentId, "idle");
    }, options.autoResetMs);
    resetTimers.set(agentId, timer);
  }
}

export function triggerAgentHandoff(fromAgentId: string, toAgentId: string, label: string) {
  if (typeof window === "undefined") return;
  const event: AgentHandoffEvent = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    fromAgentId,
    toAgentId,
    label,
    timestamp: Date.now(),
  };
  latestHandoff = event;
  setAgentActivity(fromAgentId, "communicating", { label, targetAgentId: toAgentId, autoResetMs: 2600 });
  window.setTimeout(() => {
    setAgentActivity(toAgentId, "working", { label, autoResetMs: 2400 });
  }, 650);
  window.dispatchEvent(new CustomEvent(HANDOFF_EVENT_NAME, { detail: event }));
}

export function getAgentSnapshot(agentId: string): AgentStatusSnapshot {
  return statusMap.get(agentId) ?? { agentId, state: "idle", updatedAt: 0 };
}

export function useAgentActivity(agentId: string, fallbackState: AgentActivityState = "idle"): AgentStatusSnapshot {
  const [snapshot, setSnapshot] = useState<AgentStatusSnapshot>(() => {
    const current = statusMap.get(agentId);
    return current ?? { agentId, state: fallbackState, updatedAt: 0 };
  });

  useEffect(() => {
    const current = statusMap.get(agentId);
    setSnapshot(current ?? { agentId, state: fallbackState, updatedAt: 0 });

    const handler = (event: Event) => {
      const detail = (event as CustomEvent<AgentStatusSnapshot>).detail;
      if (detail?.agentId === agentId) {
        setSnapshot(detail);
      }
    };
    window.addEventListener(AGENT_EVENT_NAME, handler);
    return () => window.removeEventListener(AGENT_EVENT_NAME, handler);
  }, [agentId, fallbackState]);

  return snapshot;
}

export function useAllAgentActivities(): Record<string, AgentStatusSnapshot> {
  const [all, setAll] = useState<Record<string, AgentStatusSnapshot>>(() =>
    Object.fromEntries(statusMap.entries()),
  );

  useEffect(() => {
    const handler = () => {
      setAll(Object.fromEntries(statusMap.entries()));
    };
    window.addEventListener(AGENT_EVENT_NAME, handler);
    return () => window.removeEventListener(AGENT_EVENT_NAME, handler);
  }, []);

  return all;
}

export function useAgentHandoffs(onHandoff?: (event: AgentHandoffEvent) => void): AgentHandoffEvent | null {
  const [handoff, setHandoff] = useState<AgentHandoffEvent | null>(latestHandoff);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<AgentHandoffEvent>).detail;
      if (detail) {
        setHandoff(detail);
        onHandoff?.(detail);
      }
    };
    window.addEventListener(HANDOFF_EVENT_NAME, handler);
    return () => window.removeEventListener(HANDOFF_EVENT_NAME, handler);
  }, [onHandoff]);

  return handoff;
}
