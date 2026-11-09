"use client";

import type { ReactNode } from "react";
import { AlertTriangle, Bot, User } from "lucide-react";
import type { ChatMessage } from "@/lib/types";
import { formatTime } from "@/lib/client";

export function ChatThread({ messages, empty }: { messages: ChatMessage[]; empty?: ReactNode }) {
  if (!messages.length) return <>{empty ?? null}</>;
  return (
    <div className="gx-thread">
      {messages.map((entry, index) => {
        const meta = (entry.meta ?? {}) as Record<string, unknown>;
        const question = typeof meta.question === "string" ? meta.question : "";
        const provider = typeof meta.provider === "string" ? meta.provider : "";
        const fallback = meta.fallback === true;
        const error = typeof meta.error === "string" ? meta.error : "";
        const isUser = entry.role === "user";
        return (
          <article key={entry.id} className={`gx-msg ${isUser ? "gx-msg-user" : "gx-msg-bot"}`}>
            <div className="gx-msg-avatar">{isUser ? <User size={14} /> : <Bot size={15} />}</div>
            <div className="gx-msg-body">
              <div className="gx-msg-meta">
                <b>{isUser ? "You" : "gr0tr1x"}</b>
                <span>{index === 0 ? "start" : formatTime(entry.createdAt)}</span>
                {fallback && (
                  <span className="gx-chip gx-chip-warn" title="No model provider is connected, so this turn came from the local engine.">
                    local engine
                  </span>
                )}
              </div>
              <div className="gx-msg-text">
                {entry.text.split("\n\n").map((part, partIndex) => (
                  <p key={partIndex}>{part}</p>
                ))}
              </div>
              {question && <div className="gx-question">{question}</div>}
              {error && (
                <div className="gx-msg-warn">
                  <AlertTriangle size={14} /> {error}
                </div>
              )}
              {provider && !fallback && <div className="gx-msg-model">answered by {provider}</div>}
            </div>
          </article>
        );
      })}
    </div>
  );
}
