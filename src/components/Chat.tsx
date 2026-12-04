"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";
import { AlertTriangle, Bot, FileText, LoaderCircle, User } from "lucide-react";
import type { ChatMessage } from "@/lib/types";
import { formatTime } from "@/lib/client";
import { MOTION_EASE, useReducedMotion } from "@/lib/motion";

export type CitationEntry = {
  citeKey: string;
  sourceId: string;
  sourceName: string;
  chunkId: string;
  location: string;
  excerpt: string;
};

function renderWithCitations(
  paragraph: string,
  citations: CitationEntry[],
  onCiteClick?: (cite: CitationEntry) => void,
): ReactNode {
  if (!citations.length) return paragraph;
  const byKey = new Map(citations.map((c) => [c.citeKey, c]));
  const parts = paragraph.split(/(\[S\d+#c\d+\])/g);
  return parts.map((part, idx) => {
    const match = /^\[(S\d+#c\d+)\]$/.exec(part);
    if (match) {
      const cite = byKey.get(match[1]);
      if (cite) {
        return (
          <button
            key={`${part}-${idx}`}
            type="button"
            className="gx-cite-chip"
            style={{ margin: "0 3px", verticalAlign: "baseline" }}
            title={`${cite.sourceName} · ${cite.location}`}
            onClick={() => onCiteClick?.(cite)}
          >
            [{cite.citeKey}]
          </button>
        );
      }
    }
    return <span key={idx}>{part}</span>;
  });
}

export function ChatThread({
  messages,
  empty,
  thinking,
  agentLabel = "gr0tr1x",
  onCiteClick,
}: {
  messages: ChatMessage[];
  empty?: ReactNode;
  thinking?: boolean;
  agentLabel?: string;
  onCiteClick?: (cite: CitationEntry) => void;
}) {
  const reduced = useReducedMotion();
  if (!messages.length && !thinking) return <>{empty ?? null}</>;

  return (
    <div className="gx-thread">
      {messages.map((entry, index) => {
        const meta = (entry.meta ?? {}) as Record<string, unknown>;
        const question = typeof meta.question === "string" ? meta.question : "";
        const provider = typeof meta.provider === "string" ? meta.provider : "";
        const fallback = meta.fallback === true;
        const error = typeof meta.error === "string" ? meta.error : "";
        const citations = Array.isArray(meta.citations) ? (meta.citations as CitationEntry[]) : [];
        const isUser = entry.role === "user";
        return (
          <motion.article
            key={entry.id}
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reduced ? { duration: 0 } : { duration: 0.24, ease: MOTION_EASE.editorial }}
            className={`gx-msg ${isUser ? "gx-msg-user" : "gx-msg-bot"}`}
          >
            <div className="gx-msg-avatar">{isUser ? <User size={14} /> : <Bot size={15} />}</div>
            <div className="gx-msg-body">
              <div className="gx-msg-meta">
                <b>{isUser ? "You" : agentLabel}</b>
                <span>{index === 0 ? "start" : formatTime(entry.createdAt)}</span>
                {fallback && (
                  <span className="gx-chip gx-chip-warn" title="No model provider is connected, so this turn came from the local engine.">
                    local engine
                  </span>
                )}
              </div>
              <div className="gx-msg-text">
                {entry.text.split("\n\n").map((part, partIndex) => (
                  <p key={partIndex}>{renderWithCitations(part, citations, onCiteClick)}</p>
                ))}
              </div>
              {citations.length > 0 && (
                <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
                  {citations.slice(0, 6).map((c) => (
                    <button
                      key={c.citeKey}
                      type="button"
                      className="gx-cite-chip"
                      title={c.excerpt}
                      onClick={() => onCiteClick?.(c)}
                    >
                      <FileText size={11} /> [{c.citeKey}] {c.sourceName.slice(0, 22)} · {c.location}
                    </button>
                  ))}
                </div>
              )}
              {question && <div className="gx-question">{renderWithCitations(question, citations, onCiteClick)}</div>}
              {error && (
                <div className="gx-msg-warn">
                  <AlertTriangle size={14} /> {error}
                </div>
              )}
              {provider && !fallback && <div className="gx-msg-model">answered by {provider}</div>}
            </div>
          </motion.article>
        );
      })}
      {thinking && (
        <motion.div
          initial={reduced ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="gx-msg gx-msg-bot"
          role="status"
          aria-live="polite"
        >
          <div className="gx-msg-avatar">
            <LoaderCircle size={15} className="gx-spin" />
          </div>
          <div className="gx-msg-body">
            <div className="gx-msg-meta">
              <b>{agentLabel}</b>
              <span>working</span>
            </div>
            <div className="gx-msg-text text-[var(--muted)]">
              <p>Thinking through your response…</p>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}
