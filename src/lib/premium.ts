export type PremiumFeatureKey = "agentStudio" | "agentUniverse" | "simulationStudio";

export type PremiumFeature = {
  key: PremiumFeatureKey;
  name: string;
  route: string;
  description: string;
  unlocks: string[];
};

/**
 * These surfaces are intended to be monetised later. Right now they are open
 * so the workspace can be tested end to end. See PREMIUM_AND_AUTH.md for the
 * exact steps to enforce the gate in production.
 */
export const PREMIUM_FEATURES: PremiumFeature[] = [
  // Settings (including AI provider configuration) is deliberately NOT premium.
  {
    key: "agentStudio",
    name: "Agent Studio",
    route: "/agents/studio",
    description: "Configure the specialist agents, their instructions and which model tier they use.",
    unlocks: ["Per-agent custom instructions", "Enable or disable specialists", "Fast or strong model tier per agent", "Real test runs of any agent"],
  },
  {
    key: "agentUniverse",
    name: "Agent Universe",
    route: "/agents",
    description: "See every specialist agent, its capabilities and its real execution history.",
    unlocks: ["All specialist agents and capabilities", "Real execution history", "Which agent handled which environment", "Live status from actual activity"],
  },
  {
    key: "simulationStudio",
    name: "Simulation Studio",
    route: "/sim",
    description: "A six-agent team that builds, verifies and explains interactive simulations from your own ideas, lessons and sessions.",
    unlocks: [
      "Director, Domain Expert, Architect, Engineer, Visualization and Verification agents",
      "Import any lesson, thinking session, project or note as shared memory",
      "Saved library with version history and experiment snapshots",
      "Ask the simulation agents to explain or modify any model",
    ],
  },
];

/**
 * Test access is ON by default. Set PREMIUM_TEST_MODE=0 to enforce the gate
 * according to each user's plan. This default is deliberate: a fresh checkout
 * should be fully explorable without payment configuration.
 */
export function isPremiumTestMode(): boolean {
  return process.env.PREMIUM_TEST_MODE !== "0";
}

export type PremiumAccess = {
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

export function resolvePremiumAccess(plan: string, key: PremiumFeatureKey): PremiumAccess {
  const feature = PREMIUM_FEATURES.find((entry) => entry.key === key) ?? PREMIUM_FEATURES[0];
  const testAccess = isPremiumTestMode();
  const paid = plan === "premium";
  const locked = !testAccess && !paid;
  return {
    key: feature.key,
    name: feature.name,
    route: feature.route,
    description: feature.description,
    unlocks: feature.unlocks,
    plan,
    locked,
    testAccess,
    reason: locked
      ? "This surface is part of the gr0tr1x premium tier. Your workspace is on the free plan."
      : testAccess && !paid
        ? "Open for testing. Premium enforcement is currently disabled (PREMIUM_TEST_MODE is on)."
        : "Included with your premium plan.",
  };
}

export function premiumOverview(plan: string) {
  return {
    plan,
    testMode: isPremiumTestMode(),
    features: PREMIUM_FEATURES.map((feature) => resolvePremiumAccess(plan, feature.key)),
  };
}
