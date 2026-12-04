"use client";

import { useEffect, useState } from "react";
import { Award, Download, FileText, LoaderCircle, ShieldCheck } from "lucide-react";
import Shell from "@/components/Shell";
import { AnimatedContent, SpotlightTiltCard } from "@/components/reactbits";
import { Badge, Button, EmptyState, Panel } from "@/components/ui";
import { api, download } from "@/lib/client";

type Statement = { statement: string; source: string; refId: string };
type Record_ = {
  domain: string;
  level: string;
  concepts: number;
  statements: Statement[];
  gaps: string[];
  next: string[];
};
type PortfolioData = {
  records: Record_[];
  totals: { concepts: number; evidence: number; projects: number; assessments: number; reviews: number };
};

export default function PortfolioPage() {
  const [data, setData] = useState<PortfolioData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      setData(await api<PortfolioData>("portfolio"));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function exportReport() {
    setBusy(true);
    try {
      const result = await api<{ markdown: string }>("portfolio", { action: "export" });
      download("gr0tr1x-capability-report.md", result.markdown, "text/markdown");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell env="genesis" title="Capability Portfolio">
      <div className="gx-page">
        <header className="gx-hero gx-hero-compact">
          <div>
            <span className="gx-eyebrow">
              <Award size={14} /> CAPABILITY PORTFOLIO
            </span>
            <h1>Evidence of what you <em>can do.</em></h1>
            <p>
              A record built from recorded sessions, independent assessments and finished projects — not from topics the
              assistant merely discussed with you.
            </p>
          </div>
          <Button variant="primary" onClick={() => void exportReport()} disabled={busy || !data}>
            {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Download size={15} />} Export report
          </Button>
        </header>

        {error && <div className="gx-error">{error}</div>}

        {data && (
          <div className="gx-stats-row">
            <div>
              <b>{data.totals.concepts}</b>
              <span>concepts</span>
            </div>
            <div>
              <b>{data.totals.evidence}</b>
              <span>evidence records</span>
            </div>
            <div>
              <b>{data.totals.projects}</b>
              <span>projects</span>
            </div>
            <div>
              <b>{data.totals.assessments}</b>
              <span>assessments</span>
            </div>
            <div>
              <b>{data.totals.reviews}</b>
              <span>reviews scheduled</span>
            </div>
          </div>
        )}

        <div className="gx-columns">
          <AnimatedContent className="gx-col-main" delay={0.04}>
            {data?.records.length ? (
              data.records.map((record) => (
                <SpotlightTiltCard key={record.domain} className="rounded-xl mb-4" maxTilt={2}>
                  <Panel title={record.domain} subtitle={`${record.concepts} concepts tracked`}>
                  <div className="gx-record-head">
                    <Badge tone={record.level.includes("independently") ? "good" : record.level === "demonstrated with support" ? "accent" : "warn"}>
                      {record.level}
                    </Badge>
                  </div>
                  {record.statements.length ? (
                    <ul className="gx-evidence-list">
                      {record.statements.map((statement, index) => (
                        <li key={index}>
                          <ShieldCheck size={14} />
                          <div>
                            <b>{statement.statement}</b>
                            <small>{statement.source}</small>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="gx-muted">No evidence recorded for this domain yet.</p>
                  )}
                  {record.gaps.length > 0 && (
                    <div className="gx-record-gap">
                      <b>Gaps</b>
                      <div className="gx-chips">
                        {record.gaps.map((gap) => (
                          <Badge key={gap} tone="bad">
                            {gap}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  </Panel>
                </SpotlightTiltCard>
              ))
            ) : (
              <EmptyState
                icon={<FileText size={22} />}
                title="No capability records yet"
                body="Learn, think, build and prove something — evidence appears here automatically."
              />
            )}
          </AnimatedContent>

          <AnimatedContent className="gx-col-side" delay={0.1}>
            <Panel title="How mastery is decided">
              <ul className="gx-bullets">
                <li>Concepts carry four independent scores: recognition, explanation, application and transfer.</li>
                <li>A concept only reaches “strong” when application evidence exists.</li>
                <li>Independent assessments outrank assisted sessions.</li>
                <li>Discussion is never counted as mastery.</li>
              </ul>
            </Panel>
          </AnimatedContent>
        </div>
      </div>
    </Shell>
  );
}
