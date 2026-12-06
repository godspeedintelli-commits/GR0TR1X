"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Check, Lock, LoaderCircle, Sparkles } from "lucide-react";
import { api } from "@/lib/client";
import type { PremiumFeatureKey } from "@/lib/premium";

type Access = {
  key: PremiumFeatureKey;
  name: string;
  route: string;
  description: string;
  unlocks: string[];
  plan: string;
  locked: boolean;
  testAccess: boolean;
  reason: string;
};

type Overview = { plan: string; testMode: boolean; features: Access[] };

export const FORCE_LOCKED_KEY = "gr0tr1x_force_locked";

export function forcedLocked(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(FORCE_LOCKED_KEY) === "1";
}

export default function PremiumGate({
  feature,
  children,
}: {
  feature: PremiumFeatureKey;
  children: ReactNode;
}) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [previewLocked, setPreviewLocked] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setPreviewLocked(forcedLocked());
    api<Overview>("premium")
      .then(setOverview)
      .catch((err) => setError((err as Error).message));
  }, []);

  if (error) return <div className="gx-page"><div className="gx-error">{error}</div></div>;

  if (!overview) {
    return (
      <div className="gx-boot" style={{ padding: "48px 32px" }}>
        <LoaderCircle size={17} className="gx-spin" /> Checking access…
      </div>
    );
  }

  const access = overview.features.find((entry) => entry.key === feature) ?? overview.features[0];
  // In test mode nothing is ever locked — the local "preview locked" switch is
  // ignored so testing can never be blocked by a paywall.
  const locked = overview.testMode ? false : access.locked || previewLocked;

  if (locked) {
    return (
      <div className="gx-page">
        <div className="gx-paywall">
          <div className="gx-paywall-card">
            <span className="gx-paywall-mark">
              <Lock size={20} />
            </span>
            <span className="gx-eyebrow">PREMIUM SURFACE</span>
            <h1>{access.name}</h1>
            <p>{access.description}</p>
            <ul className="gx-paywall-list">
              {access.unlocks.map((item) => (
                <li key={item}>
                  <Check size={14} /> {item}
                </li>
              ))}
            </ul>
            <div className="gx-paywall-actions">
              <button className="gx-btn gx-btn-primary" disabled title="Billing is not configured in this build">
                <Sparkles size={15} /> Upgrade (not configured)
              </button>
              <Link href="/genesis" className="gx-btn gx-btn-ghost">
                Back to Genesis <ArrowRight size={15} />
              </Link>
            </div>
            <p className="gx-paywall-note">{access.reason}</p>

          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {access.testAccess && (
        <div className="gx-testbar">
          <span>
            <Sparkles size={13} /> Test access — {access.name} is premium, currently unlocked for testing.
          </span>
          <Link href="/settings#access">Manage</Link>
        </div>
      )}
      {children}
    </>
  );
}
