import { generateJson } from "@/lib/ai-json";
import { buildSelectedSourcesContext } from "@/lib/sources";
import { STORY_GENRES } from "@/lib/workspace-constants";
import type {
  ChatMessage,
  NotebookSourceRecord,
  StoryCanonicalTruth,
  StoryCharacter,
  StoryGenre,
  StoryQueryTable,
  StoryRecord,
  StoryState,
  StoryWorld,
} from "@/lib/types";

export { STORY_GENRES };

type RawStoryRow = {
  id: string;
  notebookId: string | null;
  module: string;
  projectId: string | null;
  genre: string;
  difficulty: string;
  title: string;
  premise: string;
  objective: string;
  status: string;
  chapters: { index: number; title: string; summary: string; unlocked: boolean }[];
  currentChapter: number;
  canonicalTruth: StoryCanonicalTruth;
  world: StoryWorld;
  state: StoryState;
  messages: ChatMessage[];
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Strips locked canonical truth & secret character facts while the story is active
 * so the mystery solution cannot leak early to the client.
 */
export function sanitizeStoryForClient(row: RawStoryRow): StoryRecord {
  const solved = row.status !== "active";
  const discoveredSet = new Set(row.state.discoveredClueIds);
  const revealedTimelineSet = new Set(row.state.revealedTimelineIds);
  const inspectedSet = new Set(row.state.inspectedLocations);

  return {
    id: row.id,
    notebookId: row.notebookId,
    module: (row.module === "absorb" || row.module === "forge" ? row.module : "brainstorm") as "absorb" | "brainstorm" | "forge",
    projectId: row.projectId,
    genre: row.genre as StoryGenre,
    difficulty: (row.difficulty === "accessible" || row.difficulty === "rigorous" ? row.difficulty : "standard") as
      | "accessible"
      | "standard"
      | "rigorous",
    title: row.title,
    premise: row.premise,
    objective: row.objective,
    status: (row.status === "completed" || row.status === "failed" ? row.status : "active") as "active" | "completed" | "failed",
    chapters: row.chapters,
    currentChapter: row.currentChapter,
    world: {
      setting: row.world.setting,
      locations: row.world.locations.map((loc) => ({
        ...loc,
        inspected: inspectedSet.has(loc.id) || loc.inspected,
      })),
      characters: row.world.characters.map(({ secretFacts: _s, knowledgeBoundary: _kb, ...pub }) => pub),
      timeline: row.world.timeline.filter((t) => solved || t.revealed || revealedTimelineSet.has(t.id)),
      clues: row.world.clues.filter((c) => solved || c.discovered || discoveredSet.has(c.id)),
      queryTables: row.world.queryTables,
    },
    state: row.state,
    messages: row.messages,
    canonicalReveal: solved
      ? {
          culpritOrRootCause: row.canonicalTruth.culpritOrRootCause,
          mechanism: row.canonicalTruth.mechanism,
          summary: row.canonicalTruth.summary,
        }
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Deterministic SQL-subset interpreter inspired by SQL Murder Mystery.
 * Strictly read-only in-memory against the story's structured queryTables.
 */
export function executeStoryQuery(
  world: StoryWorld,
  state: StoryState,
  rawQuery: string,
): {
  columns: string[];
  rows: Record<string, string | number | boolean>[];
  totalMatched: number;
  newlyDiscoveredClueIds: string[];
  error?: string;
} {
  const query = rawQuery.trim().replace(/;+\s*$/, "");
  if (!query) return { columns: [], rows: [], totalMatched: 0, newlyDiscoveredClueIds: [], error: "Enter a SQL query (e.g. SHOW TABLES or SELECT * FROM suspects)." };

  if (/^SHOW\s+TABLES$/i.test(query)) {
    return {
      columns: ["table", "rows", "description"],
      rows: world.queryTables.map((t) => ({ table: t.table, rows: t.rows.length, description: t.description })),
      totalMatched: world.queryTables.length,
      newlyDiscoveredClueIds: [],
    };
  }

  const descMatch = /^DESCRIBE\s+([A-Za-z_]\w*)$/i.exec(query);
  if (descMatch) {
    const tbl = world.queryTables.find((t) => t.table.toLowerCase() === descMatch[1].toLowerCase());
    if (!tbl) return { columns: [], rows: [], totalMatched: 0, newlyDiscoveredClueIds: [], error: `Table "${descMatch[1]}" not found. Run SHOW TABLES.` };
    return {
      columns: ["column", "table"],
      rows: tbl.columns.map((c) => ({ column: c, table: tbl.table })),
      totalMatched: tbl.columns.length,
      newlyDiscoveredClueIds: [],
    };
  }

  const selectRe =
    /^SELECT\s+([\s\S]+?)\s+FROM\s+([A-Za-z_]\w*)(?:\s+WHERE\s+([\s\S]+?))?(?:\s+ORDER\s+BY\s+([A-Za-z_]\w*)(?:\s+(ASC|DESC))?)?(?:\s+LIMIT\s+(\d+))?$/i;
  const match = selectRe.exec(query);
  if (!match) {
    return {
      columns: [],
      rows: [],
      totalMatched: 0,
      newlyDiscoveredClueIds: [],
      error: "Supported syntax: SHOW TABLES | DESCRIBE <table> | SELECT <cols|*> FROM <table> [WHERE col OP val] [ORDER BY col ASC|DESC] [LIMIT n]",
    };
  }

  const [, rawCols, tableName, whereClause, orderCol, orderDir, rawLimit] = match;
  const table = world.queryTables.find((t) => t.table.toLowerCase() === tableName.toLowerCase());
  if (!table) {
    return {
      columns: [],
      rows: [],
      totalMatched: 0,
      newlyDiscoveredClueIds: [],
      error: `Unknown table "${tableName}". Available: ${world.queryTables.map((t) => t.table).join(", ")}`,
    };
  }

  let rows = [...table.rows];

  if (whereClause) {
    const orGroups = whereClause.split(/\s+OR\s+/i);
    const evalPredicate = (row: Record<string, string | number | boolean>, expr: string): boolean => {
      const andParts = expr.split(/\s+AND\s+/i);
      return andParts.every((part) => {
        const likeRe = /^([A-Za-z_]\w*)\s+LIKE\s+['"]([^'"]*)['"]$/i.exec(part.trim());
        if (likeRe) {
          const [, col, pat] = likeRe;
          const actualKey = table.columns.find((c) => c.toLowerCase() === col.toLowerCase());
          if (!actualKey) return false;
          const regex = new RegExp(`^${pat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".")}$`, "i");
          return regex.test(String(row[actualKey] ?? ""));
        }
        const cmpRe = /^([A-Za-z_]\w*)\s*(=|!=|<>|>=|<=|>|<)\s*(.+)$/.exec(part.trim());
        if (!cmpRe) return false;
        const [, col, op, rawVal] = cmpRe;
        const actualKey = table.columns.find((c) => c.toLowerCase() === col.toLowerCase());
        if (!actualKey) return false;
        const cell = row[actualKey];
        const stripped = rawVal.trim().replace(/^['"]|['"]$/g, "");
        const cellNum = Number(cell);
        const valNum = Number(stripped);
        const bothNum = typeof cell === "number" && !Number.isNaN(valNum);
        if (op === "=") return bothNum ? cellNum === valNum : String(cell).toLowerCase() === stripped.toLowerCase();
        if (op === "!=" || op === "<>") return bothNum ? cellNum !== valNum : String(cell).toLowerCase() !== stripped.toLowerCase();
        if (op === ">") return bothNum ? cellNum > valNum : String(cell) > stripped;
        if (op === ">=") return bothNum ? cellNum >= valNum : String(cell) >= stripped;
        if (op === "<") return bothNum ? cellNum < valNum : String(cell) < stripped;
        if (op === "<=") return bothNum ? cellNum <= valNum : String(cell) <= stripped;
        return false;
      });
    };
    rows = rows.filter((row) => orGroups.some((g) => evalPredicate(row, g)));
  }

  if (orderCol) {
    const actualOrder = table.columns.find((c) => c.toLowerCase() === orderCol.toLowerCase());
    if (actualOrder) {
      const desc = (orderDir ?? "ASC").toUpperCase() === "DESC";
      rows.sort((a, b) => {
        const av = a[actualOrder];
        const bv = b[actualOrder];
        if (typeof av === "number" && typeof bv === "number") return desc ? bv - av : av - bv;
        return desc ? String(bv).localeCompare(String(av)) : String(av).localeCompare(String(bv));
      });
    }
  }

  const totalMatched = rows.length;
  const limit = rawLimit ? Math.min(Math.max(1, parseInt(rawLimit, 10)), 50) : 25;
  rows = rows.slice(0, limit);

  let columns = table.columns;
  if (rawCols.trim() !== "*") {
    const requested = rawCols
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const resolved = requested
      .map((req) => table.columns.find((c) => c.toLowerCase() === req.toLowerCase()))
      .filter((c): c is string => Boolean(c));
    if (resolved.length) {
      columns = resolved;
      rows = rows.map((row) => Object.fromEntries(resolved.map((c) => [c, row[c]])));
    }
  }

  // Unlock hidden clues whose clue_id / reference is surfaced in returned rows!
  const newlyDiscoveredClueIds: string[] = [];
  const discovered = new Set(state.discoveredClueIds);
  const serializedRows = JSON.stringify(rows).toLowerCase();
  for (const clue of world.clues) {
    if (discovered.has(clue.id)) continue;
    if (clue.sourceRef && serializedRows.includes(clue.sourceRef.toLowerCase())) {
      newlyDiscoveredClueIds.push(clue.id);
    }
  }

  return { columns, rows, totalMatched, newlyDiscoveredClueIds };
}

function buildModuleSeedStory(params: {
  module: "absorb" | "brainstorm" | "forge";
  genre: StoryGenre;
  difficulty: "accessible" | "standard" | "rigorous";
  customPrompt: string;
  selectedSources: Parameters<typeof buildSelectedSourcesContext>[0];
}): {
  title: string;
  premise: string;
  objective: string;
  chapters: { index: number; title: string; summary: string; unlocked: boolean }[];
  canonicalTruth: StoryCanonicalTruth;
  world: StoryWorld;
  state: StoryState;
  openingMessage: string;
} {
  const { module, genre, customPrompt, selectedSources } = params;
  const sourceHint = selectedSources.filter((s) => s.selected && s.extractionStatus === "ready").slice(0, 2);
  const sourceNote = sourceHint.length
    ? ` Grounded context from selected source(s): ${sourceHint.map((s) => s.displayName).join(", ")}.`
    : "";

  if (module === "absorb") {
    const title = customPrompt.trim() ? `Field Mystery: ${customPrompt.slice(0, 58)}` : "The Thermal Loop Anomaly";
    const premise = customPrompt.trim()
      ? `Investigate "${customPrompt.trim()}" inside an active research station where failing measurements hide an underlying physical principle.${sourceNote}`
      : `Cryo-cooling bay 4 at the Meridian Station is losing efficiency faster than valve wear can explain. Three specialists hold conflicting hypotheses; query the sensor logs, inspect the manifold, and discover the real mechanism.${sourceNote}`;

    const canonicalTruth: StoryCanonicalTruth = {
      culpritOrRootCause: "Feedback cavitation from upstream pressure drop",
      acceptedAliases: ["cavitation", "pressure drop", "vapor bubble", "pump cavitation", "upstream pressure"],
      mechanism: "When intake valve V-2 throttled below 18 kPa vapor pressure, dissolved coolant flashed into micro-bubbles that collapsed at the impeller, spiking heat dissipation while reducing mass flow.",
      essentialEvidenceIds: ["clue-sensor-dip", "clue-log-v2"],
      summary: "Upstream throttling lowered static pressure below the coolant vapor pressure, causing impeller cavitation rather than sensor drift or insulation failure.",
    };

    const world: StoryWorld = {
      setting: "Meridian Thermal Research Bay",
      locations: [
        { id: "loc-control", name: "Control Console", description: "Displays telemetry streams, operator notes, and alert history.", inspected: true, clueIds: ["clue-briefing"] },
        { id: "loc-manifold", name: "Pump Manifold B", description: "High-frequency vibration marks line the titanium casing near intake V-2.", inspected: false, clueIds: ["clue-sensor-dip"] },
        { id: "loc-bench", name: "Calibration Bench", description: "Portable pressure gauges and historical lab samples.", inspected: false, clueIds: ["clue-thermocouple"] },
      ],
      characters: [
        {
          id: "char-lin",
          name: "Dr. Vera Lin",
          role: "Thermal Physicist",
          motive: "Focused on phase-change physics; skeptical of sensor-fault excuses.",
          location: "loc-control",
          trustworthy: true,
          knowledgeBoundary: ["Knows thermodynamic phase rules and bench readings; was absent during the night valve trim."],
          knownFacts: ["Coolant vapor pressure at 240K is 18.0 kPa.", "Thermocouple #4 passed bench calibration yesterday."],
          secretFacts: ["She left a note warning that throttling intake V-2 below 20 kPa risks phase flashing."],
          interviewed: false,
        },
        {
          id: "char-omar",
          name: "Omar Reyes",
          role: "Shift Technician",
          motive: "Avoids blame for last night's manual valve adjustment.",
          location: "loc-manifold",
          trustworthy: false,
          knowledgeBoundary: ["Knows he throttled V-2 to 40% at 02:15; does not know pump acoustic physics."],
          knownFacts: ["I trimmed valve V-2 slightly to quiet a rattle at 02:15."],
          secretFacts: ["He throttled V-2 far lower than logged (pressure hit 14.2 kPa) and erased the acoustic spike note."],
          interviewed: false,
        },
      ],
      timeline: [
        { id: "tl-1", time: "01:40", event: "Loop steady at 29.4 kPa intake pressure; mass flow 4.2 kg/s.", revealed: true },
        { id: "tl-2", time: "02:15", event: "Manual trim executed on intake valve V-2.", revealed: false, source: "access_logs" },
        { id: "tl-3", time: "02:19", event: "Intake pressure dropped to 14.2 kPa; acoustic RMS jumped 6x.", revealed: false, source: "sensor_readings" },
      ],
      clues: [
        {
          id: "clue-briefing",
          title: "Initial Shift Alert",
          kind: "document",
          location: "loc-control",
          summary: "Outlet temp rose +14K at 02:20 while pump power stayed flat.",
          detail: "Alert #408: Heat exchanger delta-T collapsed despite constant shaft RPM. Query telemetry tables to compare pressure vs acoustic vibration.",
          discovered: true,
        },
        {
          id: "clue-sensor-dip",
          title: "Manifold Pitting & Cavitation Signature",
          kind: "observation",
          location: "loc-manifold",
          summary: "Micro-pitting inside the bronze impeller chamber + high-frequency chatter.",
          detail: "Pitting only appears on the low-pressure suction side, matching collapsing vapor pockets.",
          discovered: false,
          sourceRef: "ROW-SENS-0219",
        },
        {
          id: "clue-thermocouple",
          title: "Calibration Certificate #4",
          kind: "experiment",
          location: "loc-bench",
          summary: "Thermocouples read within ±0.1K across all ice/boiling baths.",
          detail: "Rules out broken temperature sensors as the root cause.",
          discovered: false,
        },
        {
          id: "clue-log-v2",
          title: "Unlogged V-2 Pressure Drop",
          kind: "log",
          location: "loc-control",
          summary: "Telemetry row ROW-SENS-0219 shows intake_kpa = 14.2 (below 18 kPa vapor limit).",
          detail: "At 02:19 intake pressure fell below coolant vapor threshold immediately after Omar's valve action.",
          discovered: false,
          sourceRef: "14.2",
        },
      ],
      queryTables: [
        {
          table: "sensor_readings",
          description: "High-resolution telemetry across intake pressure, flow rate, and acoustic RMS.",
          columns: ["reading_id", "time", "intake_kpa", "flow_kgs", "acoustic_rms", "outlet_k"],
          rows: [
            { reading_id: "ROW-SENS-0140", time: "01:40", intake_kpa: 29.4, flow_kgs: 4.2, acoustic_rms: 1.1, outlet_k: 240.2 },
            { reading_id: "ROW-SENS-0215", time: "02:15", intake_kpa: 21.0, flow_kgs: 3.8, acoustic_rms: 1.5, outlet_k: 241.0 },
            { reading_id: "ROW-SENS-0219", time: "02:19", intake_kpa: 14.2, flow_kgs: 1.4, acoustic_rms: 6.9, outlet_k: 254.6 },
          ],
        },
        {
          table: "operator_actions",
          description: "Control console valve and calibration events.",
          columns: ["action_id", "time", "operator", "component", "note"],
          rows: [
            { action_id: "ACT-11", time: "01:10", operator: "Vera Lin", component: "thermocouple_4", note: "bench verified within 0.1K" },
            { action_id: "ACT-12", time: "02:15", operator: "Omar Reyes", component: "valve_v2", note: "trimmed intake choke" },
          ],
        },
      ],
    };

    const state: StoryState = {
      currentLocation: "loc-control",
      turn: 0,
      inventory: ["Calibration Ledger"],
      discoveredClueIds: ["clue-briefing"],
      inspectedLocations: ["loc-control"],
      interviewedIds: [],
      revealedTimelineIds: ["tl-1"],
      hypotheses: [],
      choicesMade: [],
      currentChoices: [
        { id: "inspect-manifold", label: "Inspect Pump Manifold B closely", impact: "Reveals physical flow evidence at Bay 4." },
        { id: "interview-lin", label: "Ask Dr. Vera Lin about vapor thresholds", impact: "Learns fluid phase boundaries." },
        { id: "query-tip", label: "Query sensor_readings for pressure drops", impact: "Surfaces telemetry anomaly." },
      ],
      checkpoints: [],
      boardNotes: "",
      queryHistory: [],
    };

    return {
      title,
      premise,
      objective: "Identify the true physical root cause and the mechanism explaining the temperature spike without falling for the sensor-fault red herring.",
      chapters: [
        { index: 0, title: "Symptom Triage", summary: "Verify instrumentation and gather baseline readings.", unlocked: true },
        { index: 1, title: "Mechanism Discovery", summary: "Connect pressure logs to fluid behavior.", unlocked: false },
        { index: 2, title: "Causal Proof", summary: "Verify the root cause against evidence.", unlocked: false },
      ],
      canonicalTruth,
      world,
      state,
      openingMessage: `${premise}\n\nInspect locations, interview Dr. Lin or Omar, or run SQL queries on \`sensor_readings\` and \`operator_actions\` in the Investigation Board.`,
    };
  }

  if (module === "forge") {
    const title = customPrompt.trim() ? `Incident: ${customPrompt.slice(0, 58)}` : "Operation Cold-Vault: Auth Token Replay";
    const premise = customPrompt.trim()
      ? `Technical debugging & forensic engineering mission: "${customPrompt.trim()}". Inspect service logs, trace config diffs, verify invariants honestly, and pinpoint the fault.${sourceNote}`
      : `At 03:12 UTC a staging build bypassed key-rotation checks on the gateway service, leaking short-lived signing keys into diagnostic headers. Query the auth logs, inspect service endpoints, and isolate the vulnerable commit & fix.${sourceNote}`;

    const canonicalTruth: StoryCanonicalTruth = {
      culpritOrRootCause: "Unbounded debug header middleware on /internal/health",
      acceptedAliases: ["debug header", "middleware", "internal/health", "x-debug-token", "deploy-482", "elena"],
      mechanism: "Deploy-482 mounted debugTraceMiddleware globally before route guards, echoing Authorization headers into public health telemetry.",
      essentialEvidenceIds: ["clue-deploy-diff", "clue-audit-spike"],
      summary: "Deploy-482 by Elena introduced global debugTraceMiddleware that echoed raw bearer headers on cache misses.",
    };

    const world: StoryWorld = {
      setting: "Production Cluster & Incident War Room",
      locations: [
        { id: "loc-warroom", name: "Telemetry War Room", description: "Streaming gateway metrics and deployment timeline.", inspected: true, clueIds: ["clue-alert"] },
        { id: "loc-gateway", name: "Gateway Router Config", description: "Contains middleware ordering and environment flags.", inspected: false, clueIds: ["clue-deploy-diff"] },
        { id: "loc-vault", name: "Key Vault Audit Node", description: "Immutable signing audit trail (read-only).", inspected: false, clueIds: ["clue-audit-spike"] },
      ],
      characters: [
        {
          id: "char-soren",
          name: "Soren Patel",
          role: "Platform SRE",
          motive: "Wants to confirm whether rollback resolves header leakage.",
          location: "loc-warroom",
          trustworthy: true,
          knowledgeBoundary: ["Knows cluster traffic and latency; did not author deploy-482 middleware code."],
          knownFacts: ["Alerts fired right after 03:12 UTC rollout deploy-482."],
          secretFacts: ["Rollback candidate deploy-481 had zero debug headers exposed."],
          interviewed: false,
        },
        {
          id: "char-elena",
          name: "Elena Vance",
          role: "Backend Engineer",
          motive: "Was debugging latency on /internal/health late at night.",
          location: "loc-gateway",
          trustworthy: false,
          knowledgeBoundary: ["Author of deploy-482; assumed debug flag was gated to dev."],
          knownFacts: ["I only added lightweight tracing for /internal/health."],
          secretFacts: ["She forgot `if (env === 'dev')` around debugTraceMiddleware when merging deploy-482."],
          interviewed: false,
        },
      ],
      timeline: [
        { id: "tl-1", time: "03:05 UTC", event: "Deploy-481 healthy; zero abnormal 401/200 header leaks.", revealed: true },
        { id: "tl-2", time: "03:12 UTC", event: "Deploy-482 shipped to gateway-edge by Elena.", revealed: false, source: "deployments" },
        { id: "tl-3", time: "03:14 UTC", event: "Public probe on /internal/health returned leaked X-Debug-Auth.", revealed: false, source: "service_logs" },
      ],
      clues: [
        {
          id: "clue-alert",
          title: "Security Alert SEC-901",
          kind: "log",
          location: "loc-warroom",
          summary: "Unexpected token replays detected from edge probe IP 198.51.100.44.",
          detail: "Probe hit public endpoints without brute forcing passwords — indicating token disclosure in responses.",
          discovered: true,
        },
        {
          id: "clue-deploy-diff",
          title: "Middleware Ordering Regression (deploy-482)",
          kind: "document",
          location: "loc-gateway",
          summary: "debugTraceMiddleware registered at top of router chain without env check.",
          detail: "Echoes request.headers.authorization into X-Debug-Trace response header on cache-miss paths.",
          discovered: false,
          sourceRef: "deploy-482",
        },
        {
          id: "clue-audit-spike",
          title: "Correlated Leak in service_logs",
          kind: "log",
          location: "loc-vault",
          summary: "Entry LOG-772 shows X-Debug-Auth populated on /internal/health.",
          detail: "Token hash matches subsequent replay in auth_audit 90 seconds later.",
          discovered: false,
          sourceRef: "X-Debug-Auth",
        },
      ],
      queryTables: [
        {
          table: "deployments",
          description: "Recent gateway deployments and authors.",
          columns: ["deploy_id", "time_utc", "author", "module", "change_summary"],
          rows: [
            { deploy_id: "deploy-480", time_utc: "01:15", author: "Soren Patel", module: "rate-limit", change_summary: "bump burst cap" },
            { deploy_id: "deploy-481", time_utc: "02:30", author: "Soren Patel", module: "tls-config", change_summary: "renew cert chain" },
            { deploy_id: "deploy-482", time_utc: "03:12", author: "Elena Vance", module: "debugTraceMiddleware", change_summary: "add header tracing for health route" },
          ],
        },
        {
          table: "service_logs",
          description: "HTTP gateway edge request and header trace audit.",
          columns: ["log_id", "time_utc", "path", "status", "leaked_header"],
          rows: [
            { log_id: "LOG-770", time_utc: "03:06", path: "/api/status", status: 200, leaked_header: "none" },
            { log_id: "LOG-771", time_utc: "03:13", path: "/api/login", status: 200, leaked_header: "none" },
            { log_id: "LOG-772", time_utc: "03:14", path: "/internal/health", status: 200, leaked_header: "X-Debug-Auth" },
          ],
        },
      ],
    };

    const state: StoryState = {
      currentLocation: "loc-warroom",
      turn: 0,
      inventory: ["Read-Only Log CLI"],
      discoveredClueIds: ["clue-alert"],
      inspectedLocations: ["loc-warroom"],
      interviewedIds: [],
      revealedTimelineIds: ["tl-1"],
      hypotheses: [],
      choicesMade: [],
      currentChoices: [
        { id: "inspect-gateway", label: "Inspect Gateway Router Config", impact: "Reads active middleware chain." },
        { id: "interview-elena", label: "Question Elena Vance on deploy-482", impact: "Tests whether debug flags were gated." },
        { id: "inspect-vault", label: "Inspect Key Vault Audit Node", impact: "Cross-references token hashes." },
      ],
      checkpoints: [],
      boardNotes: "",
      queryHistory: [],
    };

    return {
      title,
      premise,
      objective: "Identify the root cause of the token leak and specify the exact deployment/mechanism without fabricating unexecuted commands.",
      chapters: [
        { index: 0, title: "Incident Triage", summary: "Correlate alert timestamps with rollout logs.", unlocked: true },
        { index: 1, title: "Root-Cause Isolation", summary: "Trace middleware code & header leakage.", unlocked: false },
        { index: 2, title: "Remediation Proof", summary: "Submit verified root cause & mitigation.", unlocked: false },
      ],
      canonicalTruth,
      world,
      state,
      openingMessage: `${premise}\n\nNote: Log tables reflect simulated mission telemetry — run SQL queries on \`deployments\` and \`service_logs\` to isolate the regression.`,
    };
  }

  // Brainstorm (Mystery / Investigation / Strategy / Thriller)
  const title = customPrompt.trim() ? `Case: ${customPrompt.slice(0, 58)}` : "The Obsidian Vault Disappearance";
  const premise = customPrompt.trim()
    ? `Interactive ${genre} investigation: "${customPrompt.trim()}". Examine conflicting accounts, query structured records, test hypotheses, and prove who is responsible.${sourceNote}`
    : `At 23:40 during the annual Glasshouse Archive gala, a sealed cryptographic ledger vanished from Vault Wing C. Three insiders had opportunity, two testimonies contradict badge logs, and an unreliable witness insists the power went out early. Query the SQL tables, interview suspects, and expose the culprit.${sourceNote}`;

  const canonicalTruth: StoryCanonicalTruth = {
    culpritOrRootCause: "Julian Mercer",
    acceptedAliases: ["julian", "mercer", "julian mercer", "archivist"],
    mechanism: "Julian Mercer cloned Mara's RFID badge onto a maintenance pass at 23:18, disabled the secondary chime, and exited through the loading stairwell at 23:42 while staging a false power-flicker report.",
    essentialEvidenceIds: ["clue-badge-clone", "clue-witness-contradiction"],
    summary: "Head Archivist Julian Mercer cloned Mara's badge and framed the security delay to remove the ledger at 23:42.",
  };

  const world: StoryWorld = {
    setting: "Glasshouse Archive · Vault Wing C",
    locations: [
      { id: "loc-foyer", name: "Grand Foyer", description: "Gala guests gathered here; clear view of the main vault stairs.", inspected: true, clueIds: ["clue-brief"] },
      { id: "loc-vault", name: "Vault Wing C", description: "Magnetic lock intact — no forced entry. Overhead camera blurred between 23:38 and 23:44.", inspected: false, clueIds: ["clue-badge-clone"] },
      { id: "loc-stair", name: "Loading Stairwell", description: "Dusty fire exit smelling faintly of ozone; a discarded visitor sleeve lies near the bin.", inspected: false, clueIds: ["clue-witness-contradiction"] },
    ],
    characters: [
      {
        id: "char-mara",
        name: "Mara Sato",
        role: "Security Lead",
        motive: "Her badge ID logged at Vault C at 23:40, though she swears she was on stage.",
        location: "loc-foyer",
        trustworthy: true,
        knowledgeBoundary: ["Was visible on stage toast from 23:30–23:50; spotted Julian near badge desk earlier."],
        knownFacts: ["I was giving the archive toast on stage at 23:40 in front of 40 guests.", "I left my lanyard briefly at the check-in desk at 23:15."],
        secretFacts: ["Julian offered to watch her coat and lanyard tray at 23:16."],
        interviewed: false,
      },
      {
        id: "char-julian",
        name: "Julian Mercer",
        role: "Head Archivist",
        motive: "The ledger contains an audit proving he falsified provenance certificates.",
        location: "loc-vault",
        trustworthy: false,
        knowledgeBoundary: ["Knows exact vault chime bypass and loading stairwell exit."],
        knownFacts: ["I remained in the Reading Annex all evening reviewing manuscripts."],
        secretFacts: ["He cloned Mara's badge at 23:18 and entered Vault C at 23:40 using duplicated token B-904."],
        interviewed: false,
      },
      {
        id: "char-nadia",
        name: "Nadia Brooks",
        role: "Catering Coordinator",
        motive: "Unreliable witness — misremembered the clock near the loading dock.",
        location: "loc-stair",
        trustworthy: true,
        knowledgeBoundary: ["Saw someone in a charcoal coat hurry down the Loading Stairwell carrying a slim brass case."],
        knownFacts: ["I saw someone in a charcoal coat carrying a brass box down the stairwell right before midnight."],
        secretFacts: ["The coat had an archivist lapel pin."],
        interviewed: false,
      },
    ],
    timeline: [
      { id: "tl-1", time: "23:15", event: "Mara Sato sets her badge tray near check-in desk.", revealed: true },
      { id: "tl-2", time: "23:18", event: "RFID programmer pinged on Terminal 2 (badge clone event).", revealed: false, source: "access_logs" },
      { id: "tl-3", time: "23:40", event: "Vault C opened by cloned credential B-904.", revealed: false, source: "access_logs" },
      { id: "tl-4", time: "23:43", event: "Charcoal-coat figure exits Loading Stairwell with brass case.", revealed: false, source: "interviews" },
    ],
    clues: [
      {
        id: "clue-brief",
        title: "Vault Theft Briefing",
        kind: "document",
        location: "loc-foyer",
        summary: "Ledger gone at 23:40; Mara's badge ID appears on the door log despite her stage alibi.",
        detail: "Verify alibis in `suspects`, read `interviews`, and trace badge pings in `access_logs`.",
        discovered: true,
      },
      {
        id: "clue-badge-clone",
        title: "Duplicate RFID Signature B-904",
        kind: "log",
        location: "loc-vault",
        summary: "Door reader flagged a 0.2s timing offset typical of a cloned maintenance fob.",
        detail: "Access log ACC-2318 shows programmer usage at Terminal 2 while Mara was on the Foyer floor.",
        discovered: false,
        sourceRef: "B-904",
      },
      {
        id: "clue-witness-contradiction",
        title: "Archivist Coat & Stairwell Exit",
        kind: "testimony",
        location: "loc-stair",
        summary: "Discarded maintenance pass + witness sighting contradict Julian's Annex alibi.",
        detail: "Nadia saw a charcoal coat with archivist brass pin exiting at 23:43 — matching Julian's wardrobe, not Mara's.",
        discovered: false,
        sourceRef: "charcoal coat",
      },
    ],
    queryTables: [
      {
        table: "suspects",
        description: "Case roster with stated alibis and attire.",
        columns: ["suspect_id", "name", "role", "stated_alibi", "attire"],
        rows: [
          { suspect_id: "S-01", name: "Mara Sato", role: "Security Lead", stated_alibi: "On stage toast 23:30-23:50", attire: "Navy blazer" },
          { suspect_id: "S-02", name: "Julian Mercer", role: "Head Archivist", stated_alibi: "Reading Annex alone", attire: "Charcoal coat with lapel pin" },
          { suspect_id: "S-03", name: "Nadia Brooks", role: "Catering Lead", stated_alibi: "Loading dock", attire: "White apron" },
        ],
      },
      {
        table: "access_logs",
        description: "Electronic door and programmer events.",
        columns: ["log_id", "time", "door_or_terminal", "badge_id", "owner_name", "status"],
        rows: [
          { log_id: "ACC-2318", time: "23:18", door_or_terminal: "Terminal-2-Programmer", badge_id: "B-904-CLONE", owner_name: "Julian Mercer", status: "cloned" },
          { log_id: "ACC-2340", time: "23:40", door_or_terminal: "Vault-Wing-C", badge_id: "B-904", owner_name: "Mara Sato (spoofed)", status: "granted" },
          { log_id: "ACC-2342", time_utc: "23:42", door_or_terminal: "Loading-Stairwell", badge_id: "MAINT-07", owner_name: "Unassigned", status: "exit" },
        ].map((r) => ({
          log_id: r.log_id,
          time: (r as { time?: string; time_utc?: string }).time ?? (r as { time_utc?: string }).time_utc ?? "",
          door_or_terminal: r.door_or_terminal,
          badge_id: r.badge_id,
          owner_name: r.owner_name,
          status: r.status,
        })),
      },
      {
        table: "interviews",
        description: "Recorded initial witness statements.",
        columns: ["interview_id", "person", "statement"],
        rows: [
          { interview_id: "INT-1", person: "Mara Sato", statement: "Forty guests watched my toast at 23:40. Julian held my tray at 23:16." },
          { interview_id: "INT-2", person: "Nadia Brooks", statement: "Someone in a charcoal coat carried a brass box down the stairwell near 23:43." },
          { interview_id: "INT-3", person: "Julian Mercer", statement: "I never left the Reading Annex and never touched any badge programmer." },
        ],
      },
    ],
  };

  const state: StoryState = {
    currentLocation: "loc-foyer",
    turn: 0,
    inventory: ["Gala Guest Roster"],
    discoveredClueIds: ["clue-brief"],
    inspectedLocations: ["loc-foyer"],
    interviewedIds: [],
    revealedTimelineIds: ["tl-1"],
    hypotheses: [],
    choicesMade: [],
    currentChoices: [
      { id: "inspect-vault", label: "Examine Vault Wing C lock and reader", impact: "Checks physical tamper evidence." },
      { id: "interview-mara", label: "Interview Mara Sato about her lanyard", impact: "Tests Mara's alibi timeline." },
      { id: "inspect-stair", label: "Search the Loading Stairwell", impact: "Finds escape route clues." },
    ],
    checkpoints: [],
    boardNotes: "",
    queryHistory: [],
  };

  return {
    title,
    premise,
    objective: "Cross-examine suspects, run SQL queries on `suspects`, `access_logs`, and `interviews`, build your hypothesis, and submit your verified culprit & mechanism.",
    chapters: [
      { index: 0, title: "The Vanishing", summary: "Establish alibis and inspect the Grand Foyer.", unlocked: true },
      { index: 1, title: "Conflicting Trails", summary: "Compare badge telemetry against witness accounts.", unlocked: false },
      { index: 2, title: "Final Accusation", summary: "Present evidence-backed proof.", unlocked: false },
    ],
    canonicalTruth,
    world,
    state,
    openingMessage: `${premise}\n\nStart by querying \`SHOW TABLES\` or \`SELECT * FROM access_logs\` in the Investigation Query Console, or choose an investigative move below.`,
  };
}

export async function createStoryScenario(params: {
  module: "absorb" | "brainstorm" | "forge";
  genre: StoryGenre;
  difficulty: "accessible" | "standard" | "rigorous";
  customPrompt: string;
  selectedSources: Parameters<typeof buildSelectedSourcesContext>[0];
  workspaceDirective?: string;
}) {
  const seed = buildModuleSeedStory(params);
  const { promptBlock } = buildSelectedSourcesContext(params.selectedSources);

  // If user gave a rich custom premise OR selected notebook sources and an AI provider is active,
  // enrich/customize the mystery while keeping SQL tables & canonicalTruth structurally guaranteed.
  if (params.customPrompt.trim() || promptBlock || params.workspaceDirective?.trim()) {
    const { data, result } = await generateJson<{
      title?: string;
      premise?: string;
      objective?: string;
      openingMessage?: string;
      canonicalTruth?: Partial<StoryCanonicalTruth>;
      locations?: StoryWorld["locations"];
      characters?: StoryCharacter[];
      clues?: StoryWorld["clues"];
      queryTables?: StoryQueryTable[];
    }>({
      task: params.module === "absorb" ? "teach" : params.module === "forge" ? "code" : "think",
      system: `Generate a playable SQL-Murder-Mystery-style interactive story for gr0tr1x module "${params.module}" (genre: ${params.genre}, difficulty: ${params.difficulty}).
Return ONLY JSON:
{
  "title": string,
  "premise": string,
  "objective": string,
  "openingMessage": string,
  "canonicalTruth": { "culpritOrRootCause": string, "acceptedAliases": string[], "mechanism": string, "essentialEvidenceIds": string[], "summary": string },
  "locations": [{"id": string, "name": string, "description": string, "inspected": boolean, "clueIds": string[]}],
  "characters": [{"id": string, "name": string, "role": string, "motive": string, "location": string, "trustworthy": boolean, "knowledgeBoundary": string[], "knownFacts": string[], "secretFacts": string[], "interviewed": boolean}],
  "clues": [{"id": string, "title": string, "kind": "document|testimony|log|observation|artifact|experiment", "location": string, "summary": string, "detail": string, "discovered": boolean, "sourceRef": string}],
  "queryTables": [{"table": string, "description": string, "columns": string[], "rows": [object]}]
}
Requirements:
- canonicalTruth MUST lock the exact culprit/rootCause before turn 1.
- Never leak canonicalTruth in openingMessage or initially discovered clues.
- Characters must have realistic knowledgeBoundary rules.
- If selected notebook sources or workspaceInstructions are provided, ground framing and domain tone in them.`,
      payload: {
        module: params.module,
        genre: params.genre,
        difficulty: params.difficulty,
        customPrompt: params.customPrompt,
        selectedSources: promptBlock || undefined,
        workspaceInstructions: params.workspaceDirective || undefined,
      },
    });

    if (!result.fallback && data?.title && data?.canonicalTruth?.culpritOrRootCause && Array.isArray(data?.clues) && data.clues.length >= 2) {
      const locs = Array.isArray(data.locations) && data.locations.length ? data.locations : seed.world.locations;
      const chars = Array.isArray(data.characters) && data.characters.length ? data.characters : seed.world.characters;
      const clues = data.clues.map((c, idx) => ({ ...c, discovered: idx === 0 }));
      const tables = Array.isArray(data.queryTables) && data.queryTables.length ? data.queryTables : seed.world.queryTables;
      const firstLoc = locs[0]?.id ?? "loc-start";
      return {
        title: data.title.slice(0, 120),
        premise: (data.premise ?? seed.premise).slice(0, 1500),
        objective: (data.objective ?? seed.objective).slice(0, 600),
        chapters: seed.chapters,
        canonicalTruth: {
          culpritOrRootCause: data.canonicalTruth.culpritOrRootCause,
          acceptedAliases: data.canonicalTruth.acceptedAliases ?? [data.canonicalTruth.culpritOrRootCause.toLowerCase()],
          mechanism: data.canonicalTruth.mechanism ?? seed.canonicalTruth.mechanism,
          essentialEvidenceIds: data.canonicalTruth.essentialEvidenceIds ?? clues.slice(1, 3).map((c) => c.id),
          summary: data.canonicalTruth.summary ?? seed.canonicalTruth.summary,
        },
        world: {
          setting: data.title,
          locations: locs,
          characters: chars,
          timeline: seed.world.timeline,
          clues,
          queryTables: tables,
        },
        state: {
          ...seed.state,
          currentLocation: firstLoc,
          discoveredClueIds: clues.filter((c) => c.discovered).map((c) => c.id),
          inspectedLocations: [firstLoc],
          currentChoices: [
            ...locs.slice(0, 2).map((l) => ({
              id: `move:${l.id}`,
              label: `Inspect ${l.name}`,
              impact: `Moves investigation to ${l.name}.`,
            })),
            ...(chars[0]
              ? [{ id: `talk:${chars[0].id}`, label: `Question ${chars[0].name}`, impact: `Interrogate ${chars[0].role}.` }]
              : []),
          ],
        },
        openingMessage: data.openingMessage || data.premise || seed.openingMessage,
      };
    }
  }

  return seed;
}

export async function advanceStoryTurn(params: {
  row: RawStoryRow;
  userText: string;
  actionType?: "message" | "choice" | "inspect" | "interview";
  targetId?: string;
  selectedSources: Parameters<typeof buildSelectedSourcesContext>[0];
  workspaceDirective?: string;
}): Promise<{
  reply: string;
  world: StoryWorld;
  state: StoryState;
  currentChapter: number;
  chapters: RawStoryRow["chapters"];
  provider: string;
  fallback: boolean;
}> {
  const { row, userText, actionType = "message", targetId, selectedSources, workspaceDirective } = params;
  const world: StoryWorld = structuredClone(row.world);
  const state: StoryState = structuredClone(row.state);
  const chapters = structuredClone(row.chapters);
  let currentChapter = row.currentChapter;

  state.turn += 1;

  // Handle deterministic state transitions for location inspection / character interview / choice
  const unlockedNotes: string[] = [];

  if (actionType === "inspect" || (actionType === "choice" && targetId?.startsWith("inspect-"))) {
    const loc =
      world.locations.find((l) => l.id === targetId) ??
      world.locations.find((l) => targetId && targetId.includes(l.id.replace("loc-", "")));
    if (loc) {
      state.currentLocation = loc.id;
      if (!state.inspectedLocations.includes(loc.id)) state.inspectedLocations.push(loc.id);
      loc.inspected = true;
      for (const cid of loc.clueIds) {
        if (!state.discoveredClueIds.includes(cid)) {
          state.discoveredClueIds.push(cid);
          const clue = world.clues.find((c) => c.id === cid);
          if (clue) {
            clue.discovered = true;
            unlockedNotes.push(`Discovered evidence [${clue.title}]: ${clue.summary}`);
          }
        }
      }
      unlockedNotes.push(`Moved to ${loc.name}: ${loc.description}`);
    }
  }

  if (actionType === "interview" || (actionType === "choice" && targetId?.startsWith("interview-"))) {
    const char =
      world.characters.find((c) => c.id === targetId) ??
      world.characters.find((c) => targetId && c.id.includes(targetId.replace("interview-", "")));
    if (char) {
      char.interviewed = true;
      if (!state.interviewedIds.includes(char.id)) state.interviewedIds.push(char.id);
      const revealFact = char.secretFacts[0] && state.discoveredClueIds.length >= 2
        ? `${char.knownFacts.join(" ")} (Under pressure: ${char.secretFacts[0]})`
        : char.knownFacts.join(" ");
      char.lastStatement = revealFact;
      unlockedNotes.push(`${char.name} (${char.role}): "${revealFact}"`);
      if (!char.trustworthy) {
        unlockedNotes.push(`Note: Compare ${char.name}'s claim against structured telemetry/access logs.`);
      }
    }
  }

  if (actionType === "choice" && targetId) {
    if (!state.choicesMade.includes(targetId)) state.choicesMade.push(targetId);
  }

  // Advance timeline entries unlocked by discoveries
  if (state.discoveredClueIds.length >= 2 && world.timeline[1] && !state.revealedTimelineIds.includes(world.timeline[1].id)) {
    state.revealedTimelineIds.push(world.timeline[1].id);
    world.timeline[1].revealed = true;
  }
  if (state.discoveredClueIds.length >= 3 && world.timeline[2] && !state.revealedTimelineIds.includes(world.timeline[2].id)) {
    state.revealedTimelineIds.push(world.timeline[2].id);
    world.timeline[2].revealed = true;
  }

  if (state.discoveredClueIds.length >= 2 && currentChapter < 1) {
    currentChapter = 1;
    if (chapters[1]) chapters[1].unlocked = true;
  }
  if (state.discoveredClueIds.length >= Math.min(3, world.clues.length) && currentChapter < 2) {
    currentChapter = 2;
    if (chapters[2]) chapters[2].unlocked = true;
  }

  const { promptBlock } = buildSelectedSourcesContext(selectedSources);

  // Ask AI to narrate response strictly respecting canonicalTruth & character knowledge boundaries
  const { data, result } = await generateJson<{
    reply?: string;
    choices?: { id: string; label: string; impact: string }[];
    revealClueId?: string;
  }>({
    task: row.module === "absorb" ? "teach" : row.module === "forge" ? "code" : "think",
    system: `You are running an interactive Story Mode turn inside gr0tr1x (${row.module} module, genre: ${row.genre}).
Reply ONLY with JSON:
{
  "reply": string,
  "choices": [{"id": string, "label": string, "impact": string}],
  "revealClueId": string
}
CRITICAL RULES:
1. Respect the locked canonicalTruth silently — NEVER reveal the culprit/rootCause until the player explicitly submits the right accusation via the Solve tool.
2. Enforce strict character knowledge boundaries: NPCs only know what their knowledgeBoundary permits.
3. If the player inspects a location or cross-examines a contradiction, update the scene crisply and suggest 2-3 meaningful next choices.
4. For Forge missions, NEVER pretend unexecuted code ran in real life.`,
    payload: {
      turn: state.turn,
      currentLocation: state.currentLocation,
      playerInput: userText,
      stateEvents: unlockedNotes,
      discoveredClues: world.clues.filter((c) => state.discoveredClueIds.includes(c.id)),
      undiscoveredClueIds: world.clues.filter((c) => !state.discoveredClueIds.includes(c.id)).map((c) => ({ id: c.id, location: c.location })),
      characters: world.characters.map((c) => ({ id: c.id, name: c.name, role: c.role, knowledgeBoundary: c.knowledgeBoundary, knownFacts: c.knownFacts })),
      canonicalTruthDoNotLeak: row.canonicalTruth,
      selectedSources: promptBlock || undefined,
      workspaceInstructions: workspaceDirective || undefined,
      recentMessages: row.messages.slice(-6).map((m) => `${m.role}: ${m.text}`),
    },
  });

  if (data?.revealClueId && !state.discoveredClueIds.includes(data.revealClueId)) {
    const clue = world.clues.find((c) => c.id === data.revealClueId);
    if (clue) {
      clue.discovered = true;
      state.discoveredClueIds.push(clue.id);
      unlockedNotes.push(`New clue surfaced: ${clue.title}`);
    }
  }

  if (Array.isArray(data?.choices) && data.choices.length > 0) {
    state.currentChoices = data.choices.slice(0, 3).map((c, idx) => ({
      id: c.id || `choice-${state.turn}-${idx}`,
      label: c.label,
      impact: c.impact || "Advances investigation.",
    }));
  } else {
    // Refresh deterministic relevant next moves
    const uninspected = world.locations.filter((l) => !state.inspectedLocations.includes(l.id));
    const uninterviewed = world.characters.filter((c) => !state.interviewedIds.includes(c.id));
    state.currentChoices = [
      ...uninspected.slice(0, 2).map((l) => ({
        id: `inspect-${l.id.replace("loc-", "")}`,
        label: `Inspect ${l.name}`,
        impact: `Searches ${l.name} for hidden evidence.`,
      })),
      ...uninterviewed.slice(0, 1).map((c) => ({
        id: `interview-${c.id.replace("char-", "")}`,
        label: `Interview ${c.name}`,
        impact: `Questions ${c.role} within their knowledge boundary.`,
      })),
    ];
  }

  const reply =
    (!result.fallback && data?.reply) ||
    [
      ...unlockedNotes,
      !unlockedNotes.length
        ? `At ${world.locations.find((l) => l.id === state.currentLocation)?.name ?? "your current location"}: you note "${userText.slice(0, 120)}". Cross-check ${world.queryTables.map((t) => `\`${t.table}\``).join(" / ")} or inspect unvisited locations to surface contradicting evidence.`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");

  return {
    reply,
    world,
    state,
    currentChapter,
    chapters,
    provider: result.provider,
    fallback: result.fallback,
  };
}

export async function verifyStorySolution(params: {
  row: RawStoryRow;
  accusedOrRootCause: string;
  explanation: string;
  citedClueIds: string[];
}): Promise<{
  solved: boolean;
  score: number;
  feedback: string;
}> {
  const { row, accusedOrRootCause, explanation, citedClueIds } = params;
  const guessNorm = accusedOrRootCause.trim().toLowerCase();
  const targetNorm = row.canonicalTruth.culpritOrRootCause.trim().toLowerCase();
  const aliases = (row.canonicalTruth.acceptedAliases ?? []).map((a) => a.toLowerCase());

  const matchesTarget =
    guessNorm.length >= 2 &&
    (targetNorm.includes(guessNorm) ||
      guessNorm.includes(targetNorm) ||
      aliases.some((alias) => guessNorm.includes(alias) || alias.includes(guessNorm)));

  const essentialHits = row.canonicalTruth.essentialEvidenceIds.filter((id) => citedClueIds.includes(id) || row.state.discoveredClueIds.includes(id)).length;
  const mechanismBonus = explanation.trim().length >= 30 ? 25 : 10;
  const evidenceScore = Math.round((essentialHits / Math.max(1, row.canonicalTruth.essentialEvidenceIds.length)) * 35);

  if (matchesTarget) {
    const score = Math.min(100, 40 + evidenceScore + mechanismBonus);
    return {
      solved: true,
      score,
      feedback: `Verified against locked case truth (${row.canonicalTruth.culpritOrRootCause}). ${row.canonicalTruth.mechanism} You surfaced ${row.state.discoveredClueIds.length}/${row.world.clues.length} clues.`,
    };
  }

  return {
    solved: false,
    score: Math.min(45, evidenceScore),
    feedback: `Your accusation ("${accusedOrRootCause}") does not match the locked canonical evidence. Re-check contradictions across the timeline, witness interviews, and SQL query tables — or rewind to a checkpoint.`,
  };
}
