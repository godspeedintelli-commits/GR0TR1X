import { generateJson } from "@/lib/ai-json";
import { buildSelectedSourcesContext } from "@/lib/sources";
import { CANVAS_CATEGORIES } from "@/lib/workspace-constants";
import type {
  CanvasEdge,
  CanvasNode,
  CanvasNodeCategory,
  CanvasSourceRef,
  NotebookSourceRecord,
  ThinkingCanvasRecord,
} from "@/lib/types";

export { CANVAS_CATEGORIES };

export function starterCanvasData(topic: string): {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
} {
  const now = new Date().toISOString();
  const rootId = `node-${crypto.randomUUID().slice(0, 8)}`;
  const qId = `node-${crypto.randomUUID().slice(0, 8)}`;
  const cleanTopic = topic.trim() || "Central inquiry";
  return {
    nodes: [
      {
        id: rootId,
        category: "main_idea",
        title: cleanTopic.slice(0, 72),
        body: "Frame the core claim, system, or decision here. Attach evidence from selected sources or connect hypotheses.",
        x: 160,
        y: 120,
        width: 248,
        sourceRefs: [],
        status: "accepted",
        author: "user",
        createdAt: now,
      },
      {
        id: qId,
        category: "question",
        title: "What load-bearing assumption needs checking first?",
        body: "Double-click to edit or drag to connect.",
        x: 490,
        y: 130,
        width: 240,
        sourceRefs: [],
        status: "accepted",
        author: "user",
        createdAt: now,
      },
    ],
    edges: [
      {
        id: `edge-${crypto.randomUUID().slice(0, 8)}`,
        fromId: rootId,
        toId: qId,
        label: "raises",
        status: "accepted",
        author: "user",
      },
    ],
  };
}

type AiCanvasPayload = {
  summary?: string;
  proposedNodes?: {
    category?: CanvasNodeCategory;
    title?: string;
    body?: string;
    rationale?: string;
    citeKey?: string;
    connectToNodeId?: string;
    edgeLabel?: string;
  }[];
  proposedEdges?: {
    fromId?: string;
    toId?: string;
    label?: string;
  }[];
};

const VALID_CATEGORIES = new Set<CanvasNodeCategory>(CANVAS_CATEGORIES.map((c) => c.id));

export async function analyzeCanvasWithAi(params: {
  canvas: Pick<ThinkingCanvasRecord, "title" | "nodes" | "edges">;
  prompt?: string;
  selectedSources: Parameters<typeof buildSelectedSourcesContext>[0];
  workspaceDirective?: string;
}): Promise<{
  summary: string;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  provider: string;
  fallback: boolean;
}> {
  const { canvas, prompt, selectedSources, workspaceDirective } = params;
  const acceptedNodes = canvas.nodes.filter((n) => n.status === "accepted");
  const { promptBlock, citationCatalog } = buildSelectedSourcesContext(selectedSources);

  const { data, result } = await generateJson<AiCanvasPayload>({
    task: "think",
    system: `You are reviewing a user's visual Thinking Canvas inside gr0tr1x Brainstorm. Return ONLY valid JSON:
{
  "summary": string,
  "proposedNodes": [
    {
      "category": "question|hypothesis|evidence|assumption|argument|counterargument|alternative|decision|conclusion|open_problem|fact|main_idea",
      "title": string,
      "body": string,
      "rationale": string,
      "citeKey": string,
      "connectToNodeId": string,
      "edgeLabel": string
    }
  ],
  "proposedEdges": [
    { "fromId": string, "toId": string, "label": string }
  ]
}
Rules:
- NEVER propose deleting or overwriting user nodes.
- Propose 2 to 4 sharp, non-generic nodes: missing assumptions, counterarguments, critical questions, alternative frames, or source-backed evidence nodes.
- Only include "citeKey" if it exactly matches one from citationCatalog.
- Respect workspaceInstructions if present without fabricating facts or citations.`,
    payload: {
      canvasTitle: canvas.title,
      userRequest: prompt || "Analyze gaps, unstated assumptions, missing links, and counterarguments.",
      existingNodes: acceptedNodes.map((n) => ({
        id: n.id,
        category: n.category,
        title: n.title,
        body: n.body,
        x: n.x,
        y: n.y,
        evidenceCount: n.sourceRefs.length,
      })),
      existingEdges: canvas.edges.filter((e) => e.status === "accepted"),
      sources: promptBlock || undefined,
      workspaceInstructions: workspaceDirective || undefined,
      citationCatalog: citationCatalog.map((c) => ({ citeKey: c.citeKey, sourceName: c.sourceName, location: c.location })),
    },
  });

  const now = new Date().toISOString();
  const newNodes: CanvasNode[] = [];
  const newEdges: CanvasEdge[] = [];

  if (!result.fallback && data && Array.isArray(data.proposedNodes) && data.proposedNodes.length > 0) {
    data.proposedNodes.slice(0, 4).forEach((item, idx) => {
      if (!item?.title) return;
      const category = item.category && VALID_CATEGORIES.has(item.category) ? item.category : "assumption";
      const anchor = acceptedNodes.find((n) => n.id === item.connectToNodeId) ?? acceptedNodes[idx % Math.max(1, acceptedNodes.length)];
      const baseX = anchor ? anchor.x + 290 : 180 + idx * 270;
      const baseY = anchor ? anchor.y + (idx % 2 === 0 ? -90 : 120) : 340;
      const cite = item.citeKey ? citationCatalog.find((c) => c.citeKey === item.citeKey) : undefined;
      const sourceRefs: CanvasSourceRef[] = cite
        ? [{ sourceId: cite.sourceId, sourceName: cite.sourceName, chunkId: cite.chunkId, location: cite.location, excerpt: cite.excerpt }]
        : [];
      const nodeId = `node-ai-${crypto.randomUUID().slice(0, 8)}`;
      newNodes.push({
        id: nodeId,
        category,
        title: String(item.title).slice(0, 110),
        body: String(item.body ?? "").slice(0, 500),
        rationale: String(item.rationale ?? "Proposed for critical review").slice(0, 260),
        x: Math.max(40, baseX),
        y: Math.max(40, baseY),
        width: 248,
        sourceRefs,
        status: "ai-proposed",
        author: "ai",
        createdAt: now,
      });
      if (anchor) {
        newEdges.push({
          id: `edge-ai-${crypto.randomUUID().slice(0, 8)}`,
          fromId: nodeId,
          toId: anchor.id,
          label: String(item.edgeLabel || "challenges").slice(0, 36),
          status: "ai-proposed",
          author: "ai",
        });
      }
    });

    for (const edge of (data.proposedEdges ?? []).slice(0, 4)) {
      if (!edge?.fromId || !edge?.toId || edge.fromId === edge.toId) continue;
      const hasFrom = acceptedNodes.some((n) => n.id === edge.fromId) || newNodes.some((n) => n.id === edge.fromId);
      const hasTo = acceptedNodes.some((n) => n.id === edge.toId) || newNodes.some((n) => n.id === edge.toId);
      if (hasFrom && hasTo) {
        newEdges.push({
          id: `edge-ai-${crypto.randomUUID().slice(0, 8)}`,
          fromId: edge.fromId,
          toId: edge.toId,
          label: String(edge.label || "relates to").slice(0, 36),
          status: "ai-proposed",
          author: "ai",
        });
      }
    }

    return {
      summary: data.summary || "Added AI-proposed nodes and links for your approval.",
      nodes: newNodes,
      edges: newEdges,
      provider: result.provider,
      fallback: false,
    };
  }

  // Honest structural analysis when no external model answered
  const unsupportedClaims = acceptedNodes.filter(
    (n) => (n.category === "hypothesis" || n.category === "argument" || n.category === "conclusion" || n.category === "main_idea") &&
      n.sourceRefs.length === 0,
  );
  const hasCounter = acceptedNodes.some((n) => n.category === "counterargument");
  const target = unsupportedClaims[0] ?? acceptedNodes[0];

  if (target) {
    const assumptionId = `node-ai-${crypto.randomUUID().slice(0, 8)}`;
    newNodes.push({
      id: assumptionId,
      category: "assumption",
      title: `Hidden assumption in "${target.title.slice(0, 34)}"`,
      body: "Structural critique: this claim has no attached source evidence yet. Specify what must hold true for it to stand.",
      rationale: "Detected unsupported claim with 0 linked citations.",
      x: target.x + 280,
      y: Math.max(40, target.y - 60),
      width: 248,
      sourceRefs: [],
      status: "ai-proposed",
      author: "ai",
      createdAt: now,
    });
    newEdges.push({
      id: `edge-ai-${crypto.randomUUID().slice(0, 8)}`,
      fromId: assumptionId,
      toId: target.id,
      label: "underlies",
      status: "ai-proposed",
      author: "ai",
    });

    if (!hasCounter) {
      const counterId = `node-ai-${crypto.randomUUID().slice(0, 8)}`;
      newNodes.push({
        id: counterId,
        category: "counterargument",
        title: "Strongest counter-case to test",
        body: "No counterargument node exists on this canvas yet. Frame the scenario or mechanism under which the main idea fails.",
        rationale: "Canvas lacks explicit counterarguments.",
        x: target.x + 280,
        y: target.y + 130,
        width: 248,
        sourceRefs: [],
        status: "ai-proposed",
        author: "ai",
        createdAt: now,
      });
      newEdges.push({
        id: `edge-ai-${crypto.randomUUID().slice(0, 8)}`,
        fromId: counterId,
        toId: target.id,
        label: "challenges",
        status: "ai-proposed",
        author: "ai",
      });
    }
  }

  if (citationCatalog.length > 0 && target) {
    const firstCite = citationCatalog[0];
    const evId = `node-ai-${crypto.randomUUID().slice(0, 8)}`;
    newNodes.push({
      id: evId,
      category: "evidence",
      title: `Evidence from ${firstCite.sourceName.slice(0, 36)}`,
      body: firstCite.excerpt.slice(0, 260),
      rationale: `Grounded in selected source [${firstCite.citeKey}].`,
      x: Math.max(40, target.x - 270),
      y: target.y + 80,
      width: 248,
      sourceRefs: [
        {
          sourceId: firstCite.sourceId,
          sourceName: firstCite.sourceName,
          chunkId: firstCite.chunkId,
          location: firstCite.location,
          excerpt: firstCite.excerpt,
        },
      ],
      status: "ai-proposed",
      author: "ai",
      createdAt: now,
    });
    newEdges.push({
      id: `edge-ai-${crypto.randomUUID().slice(0, 8)}`,
      fromId: evId,
      toId: target.id,
      label: "grounds",
      status: "ai-proposed",
      author: "ai",
    });
  }

  return {
    summary:
      "Structural canvas review complete (local engine): proposed an assumption check, counterargument prompt, and selected-source evidence link for your approval.",
    nodes: newNodes,
    edges: newEdges,
    provider: "local-engine",
    fallback: true,
  };
}
