export type CharacterSilhouette = "capsule" | "pear" | "prism" | "broad" | "owl";
export type EyeStyle = "round" | "spectacles" | "visor" | "monocle";
export type AccessoryType =
  | "baton_crown"
  | "book_specs"
  | "crystal_prism"
  | "lantern_halo"
  | "sparring_horns"
  | "compass_ring"
  | "lens_slate"
  | "caliper_frame"
  | "workshop_goggles"
  | "laurel_gauge"
  | "judicial_scales"
  | "archive_key"
  | "director_triad"
  | "atom_orbits"
  | "dodeca_crown"
  | "rk4_gears"
  | "palette_beret"
  | "verify_shield"
  | "custom_totem";

export type AgentCharacterBlueprint = {
  id: string;
  silhouette: CharacterSilhouette;
  bodyColor: string;
  headColor: string;
  accentColor: string;
  trimColor: string;
  eyeStyle: EyeStyle;
  accessory: AccessoryType;
  scale: number;
};

const BLUEPRINTS: Record<string, AgentCharacterBlueprint> = {
  orchestrator: {
    id: "orchestrator",
    silhouette: "prism",
    bodyColor: "#e6dfd3",
    headColor: "#f3eee5",
    accentColor: "#d0824f",
    trimColor: "#243133",
    eyeStyle: "round",
    accessory: "baton_crown",
    scale: 1.08,
  },
  tutor: {
    id: "tutor",
    silhouette: "owl",
    bodyColor: "#dde8ee",
    headColor: "#eef5f8",
    accentColor: "#4f8fbf",
    trimColor: "#284b63",
    eyeStyle: "spectacles",
    accessory: "book_specs",
    scale: 1.0,
  },
  thinker: {
    id: "thinker",
    silhouette: "capsule",
    bodyColor: "#e4e0ef",
    headColor: "#f2eff8",
    accentColor: "#7a6bb0",
    trimColor: "#382f5c",
    eyeStyle: "round",
    accessory: "crystal_prism",
    scale: 1.0,
  },
  mentor: {
    id: "mentor",
    silhouette: "pear",
    bodyColor: "#eee1e5",
    headColor: "#f7eff2",
    accentColor: "#c2697f",
    trimColor: "#5e2b39",
    eyeStyle: "round",
    accessory: "lantern_halo",
    scale: 1.01,
  },
  challenger: {
    id: "challenger",
    silhouette: "broad",
    bodyColor: "#eadbd4",
    headColor: "#f5ebe7",
    accentColor: "#b3603f",
    trimColor: "#4f2617",
    eyeStyle: "visor",
    accessory: "sparring_horns",
    scale: 1.03,
  },
  strategist: {
    id: "strategist",
    silhouette: "prism",
    bodyColor: "#dceae2",
    headColor: "#edf5f0",
    accentColor: "#5f9c7d",
    trimColor: "#234a36",
    eyeStyle: "monocle",
    accessory: "compass_ring",
    scale: 1.02,
  },
  researcher: {
    id: "researcher",
    silhouette: "owl",
    bodyColor: "#dce9ec",
    headColor: "#edf5f7",
    accentColor: "#3f8f9c",
    trimColor: "#1b4b54",
    eyeStyle: "spectacles",
    accessory: "lens_slate",
    scale: 0.99,
  },
  architect: {
    id: "architect",
    silhouette: "prism",
    bodyColor: "#e9e5d8",
    headColor: "#f5f2ea",
    accentColor: "#8a7d55",
    trimColor: "#3f3822",
    eyeStyle: "monocle",
    accessory: "caliper_frame",
    scale: 1.04,
  },
  engineer: {
    id: "engineer",
    silhouette: "broad",
    bodyColor: "#dce8e8",
    headColor: "#ecf4f4",
    accentColor: "#3f8f8f",
    trimColor: "#1a4244",
    eyeStyle: "visor",
    accessory: "workshop_goggles",
    scale: 1.02,
  },
  examiner: {
    id: "examiner",
    silhouette: "capsule",
    bodyColor: "#eae0ef",
    headColor: "#f6f0f9",
    accentColor: "#a06ab5",
    trimColor: "#4b2b59",
    eyeStyle: "spectacles",
    accessory: "laurel_gauge",
    scale: 1.0,
  },
  judge: {
    id: "judge",
    silhouette: "broad",
    bodyColor: "#ece4d6",
    headColor: "#f7f2e8",
    accentColor: "#aa8558",
    trimColor: "#4a3721",
    eyeStyle: "monocle",
    accessory: "judicial_scales",
    scale: 1.09,
  },
  curator: {
    id: "curator",
    silhouette: "pear",
    bodyColor: "#e2e7e5",
    headColor: "#eff3f2",
    accentColor: "#7b8b86",
    trimColor: "#34403c",
    eyeStyle: "spectacles",
    accessory: "archive_key",
    scale: 0.98,
  },
  sim_director: {
    id: "sim_director",
    silhouette: "prism",
    bodyColor: "#efe0d8",
    headColor: "#f8eee8",
    accentColor: "#c2704e",
    trimColor: "#522a19",
    eyeStyle: "visor",
    accessory: "director_triad",
    scale: 1.06,
  },
  domain_expert: {
    id: "domain_expert",
    silhouette: "capsule",
    bodyColor: "#d9e9ec",
    headColor: "#ecf5f7",
    accentColor: "#2f7d8c",
    trimColor: "#14414a",
    eyeStyle: "round",
    accessory: "atom_orbits",
    scale: 1.0,
  },
  model_architect: {
    id: "model_architect",
    silhouette: "prism",
    bodyColor: "#e3def0",
    headColor: "#f1eef8",
    accentColor: "#74589f",
    trimColor: "#33224f",
    eyeStyle: "monocle",
    accessory: "dodeca_crown",
    scale: 1.01,
  },
  sim_engineer: {
    id: "sim_engineer",
    silhouette: "broad",
    bodyColor: "#dbe5ee",
    headColor: "#ecf2f8",
    accentColor: "#3c6a8e",
    trimColor: "#1b364d",
    eyeStyle: "visor",
    accessory: "rk4_gears",
    scale: 1.01,
  },
  viz_designer: {
    id: "viz_designer",
    silhouette: "pear",
    bodyColor: "#eee2d9",
    headColor: "#f8f0ea",
    accentColor: "#b06a3f",
    trimColor: "#542e17",
    eyeStyle: "round",
    accessory: "palette_beret",
    scale: 0.99,
  },
  sim_verifier: {
    id: "sim_verifier",
    silhouette: "broad",
    bodyColor: "#dcebe1",
    headColor: "#edf6f0",
    accentColor: "#3f7d55",
    trimColor: "#1a4229",
    eyeStyle: "visor",
    accessory: "verify_shield",
    scale: 1.03,
  },
};

const SILHOUETTES: CharacterSilhouette[] = ["capsule", "pear", "prism", "broad", "owl"];
const EYE_STYLES: EyeStyle[] = ["round", "spectacles", "visor", "monocle"];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getAgentBlueprint(id: string, accentOverride?: string): AgentCharacterBlueprint {
  const found = BLUEPRINTS[id];
  if (found) {
    return accentOverride ? { ...found, accentColor: accentOverride } : found;
  }
  const h = hashString(id);
  const accent = accentOverride || "#4b6ea8";
  return {
    id,
    silhouette: SILHOUETTES[h % SILHOUETTES.length],
    bodyColor: "#e4e6e4",
    headColor: "#f3f4f2",
    accentColor: accent,
    trimColor: "#263234",
    eyeStyle: EYE_STYLES[(h >> 3) % EYE_STYLES.length],
    accessory: "custom_totem",
    scale: 0.99,
  };
}
