"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Compass, LoaderCircle, Sparkles } from "lucide-react";
import { auth } from "@/lib/client";

export default function AuthForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    if (!email || password.length < 8) {
      setError("Enter an email and a password of at least 8 characters.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await auth(mode, { email, password, displayName });
      router.push("/");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="gx-auth">
      <section className="gx-auth-intro">
        <div className="gx-auth-brand">
          <span className="gx-brand-mark">✳</span>
          gr0tr1x<span>.</span>
        </div>
        <h1>
          Think better.
          <br />
          Learn better.
          <br />
          <em>Grow faster.</em>
        </h1>
        <p>
          One connected environment for learning, thinking and building — powered by a shared model of what you actually
          know.
        </p>
        <ul className="gx-auth-list">
          <li>
            <strong>Absorb</strong> — an intelligent tutor that adapts to your real ability.
          </li>
          <li>
            <strong>Brainstorm</strong> — thinking partners, from open collaboration to Socratic sparring.
          </li>
          <li>
            <strong>Forge</strong> — a workshop that builds real things and never fakes a test result.
          </li>
        </ul>
      </section>

      <section className="gx-auth-card">
        <div className="gx-auth-tabs">
          <button className={mode === "register" ? "active" : ""} onClick={() => setMode("register")}>
            Create account
          </button>
          <button className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>
            Sign in
          </button>
        </div>
        <h2>{mode === "register" ? "Start your workspace" : "Welcome back"}</h2>
        <p className="gx-auth-note">
          <Compass size={14} /> Your data stays yours — export or delete it at any time.
        </p>
        {mode === "register" && (
          <label className="gx-field">
            <span className="gx-field-label">Name</span>
            <input
              className="gx-input"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="How should we address you?"
              maxLength={60}
            />
          </label>
        )}
        <label className="gx-field">
          <span className="gx-field-label">Email</span>
          <input
            className="gx-input"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
          />
        </label>
        <label className="gx-field">
          <span className="gx-field-label">Password</span>
          <input
            className="gx-input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 8 characters"
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            onKeyDown={(event) => {
              if (event.key === "Enter") void submit();
            }}
          />
        </label>
        {error && <div className="gx-error">{error}</div>}
        <button className="gx-btn gx-btn-primary gx-btn-wide" onClick={() => void submit()} disabled={busy}>
          {busy ? <LoaderCircle size={16} className="gx-spin" /> : <Sparkles size={16} />}
          {mode === "register" ? "Create my workspace" : "Sign in"}
        </button>
      </section>
    </main>
  );
}

