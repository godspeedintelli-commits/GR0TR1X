import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSelectedSourcesContext,
  chunkText,
  extractFromBuffer,
  validatePublicSourceUrl,
} from "../src/lib/sources";
import {
  createStoryScenario,
  executeStoryQuery,
  sanitizeStoryForClient,
  verifyStorySolution,
} from "../src/lib/story";
import {
  CANVAS_CATEGORIES,
  analyzeCanvasWithAi,
  starterCanvasData,
} from "../src/lib/canvas";
import type { NotebookSourceRecord } from "../src/lib/types";

test("validatePublicSourceUrl blocks localhost, private IPs, and metadata endpoints", async () => {
  await assert.rejects(validatePublicSourceUrl("http://127.0.0.1:8080/secret"), /blocked/i);
  await assert.rejects(validatePublicSourceUrl("http://localhost:3000/api"), /blocked/i);
  await assert.rejects(validatePublicSourceUrl("http://169.254.169.254/latest/meta-data"), /blocked/i);
  await assert.rejects(validatePublicSourceUrl("ftp://example.com/file.txt"), /http/i);
  const ok = await validatePublicSourceUrl("https://example.com/article");
  assert.equal(ok.hostname, "example.com");
});

test("chunkText and extractFromBuffer handle text files cleanly and flag unsupported images honestly", async () => {
  const { content, chunks } = chunkText("First paragraph about thermodynamics.\n\nSecond paragraph about entropy and heat transfer.");
  assert(content.includes("thermodynamics"));
  assert(chunks.length >= 1);
  assert.equal(chunks[0].id, "c1");

  const txt = await extractFromBuffer({
    fileName: "notes.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Title\n\nKey equation: F = m * a.\n\nAnother line.", "utf8"),
  });
  assert.equal(txt.extractionStatus, "ready");
  assert(txt.chunks.length >= 1);
  assert(txt.content.includes("F = m * a"));

  const img = await extractFromBuffer({
    fileName: "diagram.png",
    mimeType: "image/png",
    buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  });
  assert.equal(img.extractionStatus, "unsupported");
  assert.match(img.errorMessage, /OCR/i);
});

test("buildSelectedSourcesContext strictly excludes unselected and failed sources and emits [S1#c1] citations", () => {
  const now = new Date().toISOString();
  const sources: NotebookSourceRecord[] = [
    {
      id: "src-1",
      notebookId: "nb-1",
      kind: "text",
      displayName: "Selected Ready Source",
      sourceRef: "",
      mimeType: "text/plain",
      folder: "Physics",
      labels: [],
      selected: true,
      extractionStatus: "ready",
      processingStatus: "ready",
      errorMessage: "",
      content: "Energy conservation states total energy remains constant in an isolated system.",
      chunks: [
        {
          id: "c1",
          label: "Conservation",
          location: "Lines 1-1",
          excerpt: "Energy conservation states total energy remains constant in an isolated system.",
          startOffset: 0,
          endOffset: 79,
        },
      ],
      version: 1,
      importedRef: null,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "src-2",
      notebookId: "nb-1",
      kind: "text",
      displayName: "Unselected Secret Source",
      sourceRef: "",
      mimeType: "text/plain",
      folder: "",
      labels: [],
      selected: false,
      extractionStatus: "ready",
      processingStatus: "ready",
      errorMessage: "",
      content: "UNSELECTED_CANARY_TOKEN_DO_NOT_INCLUDE",
      chunks: [{ id: "c1", label: "Canary", location: "Lines 1-1", excerpt: "UNSELECTED_CANARY_TOKEN_DO_NOT_INCLUDE", startOffset: 0, endOffset: 38 }],
      version: 1,
      importedRef: null,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "src-3",
      notebookId: "nb-1",
      kind: "file",
      displayName: "Failed Binary Source",
      sourceRef: "broken.bin",
      mimeType: "application/octet-stream",
      folder: "",
      labels: [],
      selected: true,
      extractionStatus: "failed",
      processingStatus: "failed",
      errorMessage: "Failed to parse",
      content: "FAILED_CANARY_TOKEN_DO_NOT_INCLUDE",
      chunks: [],
      version: 1,
      importedRef: null,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    },
  ];

  const ctx = buildSelectedSourcesContext(sources);
  assert(ctx.promptBlock.includes("Selected Ready Source"));
  assert(ctx.promptBlock.includes("[S1#c1]"));
  assert(!ctx.promptBlock.includes("UNSELECTED_CANARY_TOKEN_DO_NOT_INCLUDE"));
  assert(!ctx.promptBlock.includes("FAILED_CANARY_TOKEN_DO_NOT_INCLUDE"));
  assert.equal(ctx.citationCatalog.length, 1);
  assert.equal(ctx.citationCatalog[0].citeKey, "S1#c1");
});

test("Story engine SQL query execution, canonical truth sealing, and solution verification", async () => {
  const scenario = await createStoryScenario({
    module: "brainstorm",
    genre: "mystery",
    difficulty: "standard",
    customPrompt: "",
    selectedSources: [],
  });

  const now = new Date();
  const baseRow = {
    id: "story-1",
    notebookId: null,
    module: "brainstorm",
    projectId: null,
    genre: "mystery",
    difficulty: "standard",
    title: scenario.title,
    premise: scenario.premise,
    objective: scenario.objective,
    status: "active",
    chapters: scenario.chapters,
    currentChapter: 0,
    canonicalTruth: scenario.canonicalTruth,
    world: scenario.world,
    state: scenario.state,
    messages: [],
    createdAt: now,
    updatedAt: now,
  };

  // Client serialization must never leak canonicalTruth or character secretFacts while active
  const activeClient = sanitizeStoryForClient(baseRow);
  assert.equal(activeClient.canonicalReveal, null);
  assert.equal("secretFacts" in activeClient.world.characters[0], false);

  // SQL read-only execution works and rejects mutating SQL
  const tablesRes = executeStoryQuery(scenario.world, scenario.state, "SHOW TABLES");
  assert.equal(tablesRes.error, undefined);
  assert(tablesRes.rows.some((r) => r.table === "access_logs"));

  const logsRes = executeStoryQuery(scenario.world, scenario.state, "SELECT * FROM access_logs WHERE status = 'cloned'");
  assert.equal(logsRes.error, undefined);
  assert.equal(logsRes.rows.length, 1);
  assert.equal(logsRes.rows[0].owner_name, "Julian Mercer");
  assert(logsRes.newlyDiscoveredClueIds.includes("clue-badge-clone"));

  const badRes = executeStoryQuery(scenario.world, scenario.state, "DROP TABLE access_logs");
  assert(typeof badRes.error === "string" && badRes.error.length > 0);

  // Verification accepts real culprit and rejects wrong culprit
  const wrong = await verifyStorySolution({
    row: baseRow,
    accusedOrRootCause: "Mara Sato",
    explanation: "Her badge was on the door log.",
    citedClueIds: [],
  });
  assert.equal(wrong.solved, false);

  const right = await verifyStorySolution({
    row: baseRow,
    accusedOrRootCause: "Julian Mercer",
    explanation: "He cloned Mara's RFID badge B-904 at Terminal 2 and exited the stairwell.",
    citedClueIds: ["clue-badge-clone", "clue-witness-contradiction"],
  });
  assert.equal(right.solved, true);
  assert(right.score >= 70);

  const solvedClient = sanitizeStoryForClient({ ...baseRow, status: "completed" });
  assert.notEqual(solvedClient.canonicalReveal, null);
  assert.equal(solvedClient.canonicalReveal?.culpritOrRootCause, "Julian Mercer");
});

test("Thinking Canvas has all 12 categories and non-destructive AI structural analysis", async () => {
  assert.equal(CANVAS_CATEGORIES.length, 12);
  const required = [
    "main_idea",
    "question",
    "hypothesis",
    "fact",
    "evidence",
    "assumption",
    "argument",
    "counterargument",
    "alternative",
    "decision",
    "conclusion",
    "open_problem",
  ];
  for (const id of required) {
    assert(CANVAS_CATEGORIES.some((c) => c.id === id), `Missing category ${id}`);
  }

  const starter = starterCanvasData("Zero-downtime blue-green rollouts");
  assert.equal(starter.nodes.length, 2);
  assert.equal(starter.edges.length, 1);

  const analysis = await analyzeCanvasWithAi({
    canvas: { title: "Rollouts", nodes: starter.nodes, edges: starter.edges },
    prompt: "Find unstated assumptions",
    selectedSources: [],
  });
  assert(analysis.nodes.length >= 1);
  assert(analysis.nodes.every((n) => n.status === "ai-proposed" && n.author === "ai"));
});
