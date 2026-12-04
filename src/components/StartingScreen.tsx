"use client";

import { useEffect } from "react";
import { motion } from "motion/react";
import { ArrowRight, Plus, Upload } from "lucide-react";
import {
  BlurText,
  ElasticMeshBackdrop,
  GlareHover,
  LatticeLoader,
  SpotlightTiltCard,
  SwarmCursor,
} from "@/components/reactbits";
import { MOTION_EASE, useReducedMotion } from "@/lib/motion";

export default function StartingScreen({
  onSelectAddSources,
  onSelectStartBlank,
  onOpenPalette,
  busyMode = null,
  error = "",
}: {
  onSelectAddSources: () => void;
  onSelectStartBlank: () => void;
  onOpenPalette: () => void;
  busyMode?: "sources" | "blank" | null;
  error?: string;
}) {
  const reduced = useReducedMotion();
  const isBusy = busyMode !== null;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenPalette();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpenPalette]);

  return (
    <div className="gx-start-shell">
      <SwarmCursor />
      <ElasticMeshBackdrop />

      <header className="gx-start-top">
        <div className="gx-start-wordmark" aria-label="gr0tr1x">
          <span className="gx-start-wordmark-badge" aria-hidden="true">
            ✳
          </span>
          <span>
            gr0tr1x<em>.</em>
          </span>
        </div>

        <button
          type="button"
          className="gx-start-cmdk"
          onClick={onOpenPalette}
          title="Open workspace switcher and commands"
        >
          <span>Workspaces</span>
          <kbd>Ctrl K</kbd>
        </button>
      </header>

      <main className="gx-start-center">
        <motion.h1
          initial={reduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0 : 0.4, ease: MOTION_EASE.editorial }}
          className="gx-start-title"
        >
          <BlurText text="What are we working on today?" />
        </motion.h1>

        <motion.p
          initial={reduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0 : 0.42, delay: reduced ? 0 : 0.08, ease: MOTION_EASE.editorial }}
          className="gx-start-subtitle"
        >
          Bring your sources or begin with a blank workspace.
        </motion.p>

        <motion.div
          initial={reduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0 : 0.44, delay: reduced ? 0 : 0.14, ease: MOTION_EASE.editorial }}
          className="gx-start-cards"
        >
          <SpotlightTiltCard className="rounded-2xl" accentColor="rgba(45, 212, 191, 0.12)" maxTilt={2.8}>
            <GlareHover glareOpacity={0.07} className="h-full rounded-2xl">
              <button
                type="button"
                disabled={isBusy}
                onClick={onSelectAddSources}
                className="gx-start-card"
                data-testid="start-add-sources"
              >
                <div className="flex items-start justify-between gap-4">
                  <span className="gx-start-card-icon" aria-hidden="true">
                    <Upload size={19} />
                  </span>
                  {busyMode === "sources" && <LatticeLoader label="Creating…" />}
                </div>

                <div>
                  <h2>ADD SOURCES</h2>
                  <p>Bring documents, notes, research and previous session summaries into a new workspace.</p>
                </div>

                <div className="gx-start-card-foot">
                  <span>Open source library</span>
                  <ArrowRight size={15} className="gx-start-card-arrow" />
                </div>
              </button>
            </GlareHover>
          </SpotlightTiltCard>

          <SpotlightTiltCard className="rounded-2xl" accentColor="rgba(255, 255, 255, 0.09)" maxTilt={2.8}>
            <GlareHover glareOpacity={0.06} className="h-full rounded-2xl">
              <button
                type="button"
                disabled={isBusy}
                onClick={onSelectStartBlank}
                className="gx-start-card"
                data-testid="start-blank"
              >
                <div className="flex items-start justify-between gap-4">
                  <span className="gx-start-card-icon" aria-hidden="true">
                    <Plus size={19} />
                  </span>
                  {busyMode === "blank" && <LatticeLoader label="Opening…" />}
                </div>

                <div>
                  <h2>START BLANK</h2>
                  <p>Start with an empty workspace and explore your ideas.</p>
                </div>

                <div className="gx-start-card-foot">
                  <span>Enter workspace</span>
                  <ArrowRight size={15} className="gx-start-card-arrow" />
                </div>
              </button>
            </GlareHover>
          </SpotlightTiltCard>
        </motion.div>

        {error && (
          <p className="gx-status-err mt-2" role="alert">
            {error}
          </p>
        )}
      </main>

      <footer className="gx-start-foot" aria-hidden="true" />
    </div>
  );
}
