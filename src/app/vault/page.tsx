"use client";

import { useEffect, useState } from "react";
import { Lightbulb, Link2, LoaderCircle, Plus, Search, Trash2 } from "lucide-react";
import Shell from "@/components/Shell";
import { AnimatedContent } from "@/components/reactbits";
import { Badge, Button, EmptyState, Field, Note, Panel } from "@/components/ui";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { api, relative } from "@/lib/client";

type VaultItem = {
  id: string;
  kind: string;
  title: string;
  body: string;
  tags: string[];
  source: string;
  createdAt: string;
  updatedAt: string;
};

type Connection = { id: string; label: string; detail: string; score: number };

const KINDS = ["note", "concept", "explanation", "research", "idea", "diagram", "code", "decision", "source", "discovery", "derivation"];

export default function VaultPage() {
  const [items, setItems] = useState<VaultItem[]>([]);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("note");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tags, setTags] = useState("");
  const [connections, setConnections] = useState<Connection[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(search = query) {
    try {
      setItems(await api<VaultItem[]>("vault", { query: search ? { q: search } : {} }));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function create() {
    if (title.trim().length < 2) {
      setError("Give the item a title.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await api<{ item: VaultItem; connections: Connection[] }>("vault", {
        method: "POST",
        action: "create",
        body: {
          title: title.trim(),
          body: body.trim(),
          kind,
          tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean),
        },
      });
      setConnections(result.connections);
      setTitle("");
      setBody("");
      setTags("");
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: VaultItem) {
    if (!window.confirm(`Delete "${item.title}"?`)) return;
    try {
      await api("vault", { method: "DELETE", action: "delete", id: item.id });
      setItems((prev) => prev.filter((entry) => entry.id !== item.id));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Shell env="genesis" title="Knowledge Vault">
      <div className="gx-page">
        <header className="gx-hero gx-hero-compact">
          <div>
            <span className="gx-eyebrow">
              <Lightbulb size={14} /> PERSONAL KNOWLEDGE VAULT
            </span>
            <h1>Everything worth <em>keeping.</em></h1>
            <p>Your own library. Nothing is saved without your say-so, and every item can be edited or deleted.</p>
          </div>
          <div className="gx-search">
            <Search size={16} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void load();
              }}
              placeholder="Search your vault…"
            />
            <button onClick={() => void load()}>Search</button>
          </div>
        </header>

        {error && <div className="gx-error">{error}</div>}

        <div className="gx-columns">
          <AnimatedContent className="gx-col-main" delay={0.04}>
            <Panel title="Library" subtitle={`${items.length} item${items.length === 1 ? "" : "s"}`}>
              {items.length ? (
                <ul className="gx-vault">
                  {items.map((item) => (
                    <li key={item.id}>
                      <div className="gx-vault-head">
                        <Badge tone="accent">{item.kind}</Badge>
                        <b>{item.title}</b>
                        <button onClick={() => void remove(item)} title="Delete">
                          <Trash2 size={13} />
                        </button>
                      </div>
                      {item.body && <p>{item.body.slice(0, 420)}</p>}
                      <div className="gx-vault-meta">
                        {item.tags.map((tag) => (
                          <span key={tag} className="gx-chip">
                            {tag}
                          </span>
                        ))}
                        <small>
                          {item.source ? `${item.source} · ` : ""}
                          {relative(item.updatedAt)}
                        </small>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState icon={<Lightbulb size={22} />} title="Nothing here yet" body="Save a note, a discovery or a decision and it becomes part of your library." />
              )}
            </Panel>

            {connections.length > 0 && (
              <Panel title="Suggested connections" subtitle="Based on what you already hold">
                <ul className="gx-simple-list">
                  {connections.map((connection) => (
                    <li key={connection.id}>
                      <Link2 size={15} />
                      <div>
                        <b>{connection.label}</b>
                        <small>{connection.detail}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </AnimatedContent>

          <AnimatedContent className="gx-col-side" delay={0.1}>
            <Panel title="Save something">
              <Field label="Kind">
                <AnimatedSelect
                  ariaLabel="Vault item kind"
                  value={kind}
                  onValueChange={setKind}
                  options={KINDS.map((entry) => ({ value: entry, label: entry }))}
                />
              </Field>
              <Field label="Title">
                <input className="gx-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="A useful idea" maxLength={200} />
              </Field>
              <Field label="Body">
                <textarea
                  className="gx-textarea gx-textarea-sm"
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  placeholder="The content you want to keep…"
                  rows={5}
                  maxLength={12000}
                />
              </Field>
              <Field label="Tags" hint="Comma separated.">
                <input className="gx-input" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="physics, open-question" />
              </Field>
              <Button variant="primary" onClick={() => void create()} disabled={busy} className="gx-btn-block">
                {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Plus size={15} />} Save to vault
              </Button>
              <Note tone="info">Saved items are searchable and can be linked to concepts in your learner model.</Note>
            </Panel>
          </AnimatedContent>
        </div>
      </div>
    </Shell>
  );
}
