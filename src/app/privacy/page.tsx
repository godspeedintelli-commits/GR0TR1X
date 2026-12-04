"use client";

import { useEffect, useState } from "react";
import { Download, Lock, LogOut, Monitor, Trash2, TriangleAlert } from "lucide-react";
import Shell from "@/components/Shell";
import { AnimatedContent } from "@/components/reactbits";
import { Badge, Button, Note, Panel } from "@/components/ui";
import { api, download, signOut } from "@/lib/client";

type Node = {
  id: string;
  name: string;
  domain: string;
  strength: number;
  status: string;
  recognition: number;
  explanation: number;
  application: number;
  transfer: number;
  observations: number;
};

type IntelData = {
  nodes: Node[];
  edges: { id: string; fromId: string; toId: string; relation: string; strength: number }[];
  evidence: { id: string; source: string; concept: string; kind: string; correct: boolean; createdAt: string }[];
  mistakes: { id: string; concept: string; misconception: string; createdAt: string }[];
};

export default function PrivacyPage() {
  // Sign-in is dormant in open mode, so this action releases the device workspace
  // instead of pretending an account session exists.
  const [loginEnabled, setLoginEnabled] = useState(true);
  useEffect(() => {
    void fetch("/api/auth", { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { loginEnabled?: boolean }) => setLoginEnabled(data?.loginEnabled !== false))
      .catch(() => setLoginEnabled(false));
  }, []);

  const [saved, setSaved] = useState("");
  const [data, setData] = useState<IntelData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      setData(await api<IntelData>("intel"));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function update(body: Record<string, unknown>) {
    setBusy(true);
    try {
      await api("preferences", { method: "PATCH", action: "update", body });
      setSaved("Preference saved");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function exportAll() {
    setBusy(true);
    try {
      const data = await api<Record<string, unknown>>("memory");
      download("gr0tr1x-data-export.json", JSON.stringify(data, null, 2));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function purge() {
    if (!window.confirm("Delete everything gr0tr1x holds for you — sessions, memory, evidence, projects? This cannot be undone.")) return;
    setBusy(true);
    try {
      await api("memory", { method: "DELETE", action: "purge" });
      window.location.href = "/";
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function forgetConcept(node: Node) {
    if (!window.confirm(`Forget "${node.name}" and its evidence?`)) return;
    try {
      await api("intel", { method: "DELETE", action: "delete", id: node.id });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Shell env="genesis" title="Memory & Privacy">
      <div className="gx-page">
        <header className="gx-hero gx-hero-compact">
          <div>
            <span className="gx-eyebrow">
              <Lock size={14} /> MEMORY & PRIVACY
            </span>
            <h1>Your memory, <em>inspectable.</em></h1>
            <p>Everything gr0tr1x knows about you is listed here. Edit it, export it, or delete it entirely.</p>
          </div>
        </header>

        {error && <div className="gx-error">{error}</div>}

        <div className="gx-columns">
          <AnimatedContent className="gx-col-main" delay={0.04}>
            <Panel title="Learner model" subtitle="What gr0tr1x believes you know, and why">
              {data?.nodes.length ? (
                <ul className="gx-node-list">
                  {data.nodes.map((node) => (
                    <li key={node.id}>
                      <div className="gx-node-head">
                        <b>{node.name}</b>
                        <Badge tone={node.status === "strong" ? "good" : node.status === "weak" ? "bad" : "warn"}>{node.status}</Badge>
                        <button className="gx-node-forget" onClick={() => void forgetConcept(node)} title="Forget this concept">
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <div className="gx-dims">
                        <span>recognition {node.recognition.toFixed(2)}</span>
                        <span>explanation {node.explanation.toFixed(2)}</span>
                        <span>application {node.application.toFixed(2)}</span>
                        <span>transfer {node.transfer.toFixed(2)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="gx-muted">No concepts recorded yet.</p>
              )}
            </Panel>

            <Panel title="Recorded misconceptions">
              {data?.mistakes.length ? (
                <ul className="gx-mistakes">
                  {data.mistakes.map((mistake) => (
                    <li key={mistake.id}>
                      <TriangleAlert size={14} />
                      <div>
                        <b>{mistake.concept}</b>
                        <p>{mistake.misconception}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="gx-muted">No misconceptions recorded.</p>
              )}
            </Panel>

            <Panel title="Recent evidence" subtitle="Every observation, with its source">
              {data?.evidence.length ? (
                <ul className="gx-evidence-log">
                  {data.evidence.slice(0, 25).map((row) => (
                    <li key={row.id}>
                      <span className={row.correct ? "gx-correct" : "gx-incorrect"}>{row.correct ? "✓" : "✕"}</span>
                      <div>
                        <b>{row.concept}</b>
                        <small>
                          {row.source} · {row.kind}
                        </small>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="gx-muted">No evidence yet.</p>
              )}
            </Panel>
          </AnimatedContent>

          <AnimatedContent className="gx-col-side" delay={0.1}>
            <Panel title="Appearance" subtitle="Managed in one place">
              <Note tone="info">
                Theme and motion are user-level preferences with a single control surface: Settings. They apply to every
                module at once and persist across sessions.
              </Note>
              <a href="/settings#appearance" className="gx-btn gx-btn-ghost gx-btn-block">
                <Monitor size={15} /> Open appearance settings
              </a>
              {saved && <Note tone="good">{saved}</Note>}
            </Panel>

            <Panel title="Your data">
              <Button variant="primary" onClick={() => void exportAll()} disabled={busy} className="gx-btn-block">
                <Download size={15} /> Export everything
              </Button>
              <Button variant="danger" onClick={() => void purge()} disabled={busy} className="gx-btn-block">
                <Trash2 size={15} /> Delete all my data
              </Button>
              <Button variant="ghost" onClick={() => void signOut()} className="gx-btn-block">
                <LogOut size={15} /> {loginEnabled ? "Sign out" : "Release this device workspace"}
              </Button>
            </Panel>

            <Panel title="How your data is used">
              <ul className="gx-bullets">
                <li>Memory is stored locally in your own database.</li>
                <li>Private notes are only sent to a model provider when you ask for help.</li>
                <li>No document is uploaded unless you paste it in.</li>
                <li>Nothing is shared between accounts.</li>
              </ul>
            </Panel>
          </AnimatedContent>
        </div>
      </div>
    </Shell>
  );
}
