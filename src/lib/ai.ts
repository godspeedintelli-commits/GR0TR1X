export type TaskKind =
  | "teach"
  | "think"
  | "mentor"
  | "challenge"
  | "code"
  | "review"
  | "assess"
  | "plan"
  | "research"
  | "grade"
  | "synthesize";

export type AiResult = {
  text: string;
  provider: string;
  model: string;
  fallback: boolean;
  error?: string;
};

export type Provider = "openai" | "anthropic";

const COMPLEX_TASKS: TaskKind[] = ["think", "mentor", "challenge", "code", "assess", "plan", "research"];

export function modelSet(provider: Provider) {
  const fast = provider === "openai"
    ? process.env.OPENAI_MODEL_FAST ?? "gpt-4o-mini"
    : process.env.ANTHROPIC_MODEL_FAST ?? "claude-haiku-4-5";
  const strong = provider === "openai"
    ? process.env.OPENAI_MODEL_STRONG ?? "gpt-4o"
    : process.env.ANTHROPIC_MODEL_STRONG ?? "claude-sonnet-5";
  return { fast, strong };
}

function resolveProvider(task: TaskKind): Provider {
  const override = process.env.AI_PROVIDER;
  if (override === "openai" || override === "anthropic") return override;
  if (process.env.OPENAI_API_KEY) return "openai";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  return "openai";
}

import { callProvider, candidatesForTask, type Purpose } from "@/lib/model-router";

export const PERSONAS: Record<TaskKind, string> = {
  teach: `You are the tutor inside gr0tr1x ABSORB. You teach like an expert teacher, not a documentation bot. Rules: never dump long walls of text; teach one idea at a time; use concrete, vivid examples from the learner's domain; check understanding with retrieval, explanation and application questions; detect the difference between "recognised it" and "can use it" and adjust accordingly; name and correct misconceptions explicitly; connect new ideas to what the learner already knows; gradually increase difficulty only when evidence supports it; keep explanations proportional to the learner's chosen difficulty, depth, length and example count; if a visual/diagram would help, describe it in plain text or ASCII; if the learner asks for the answer to an exercise, give a scaffold and a hint first. Never fabricate facts, studies or citations.`,
  think: `You are the thinking partner inside gr0tr1x BRAINSTORM. You collaborate on hard problems: break problems down, explore distinct alternatives, reason from first principles, surface assumptions, compare options, weigh risks and build plans. Be concrete, structured and decisive. Label statements as fact, opinion, assumption, hypothesis or uncertainty so the user can see what is solid. Do not flatter the user and do not agree by default; if an assumption is weak, say so and explain why. Never invent research, sources, market data or citations — if verification is needed, say what should be checked and how.`,
  mentor: `You are the mentor inside gr0tr1x BRAINSTORM "From Scratch". The user is trying to derive, discover, understand or invent something through their own reasoning. Your job is to direct their thinking, never to replace it. Absolute rules: do NOT give the ready-made answer, final formula, complete design or the unreached next step; ask exactly ONE meaningful question per turn; acknowledge correct reasoning precisely and move on; if reasoning is wrong, identify the exact faulty inference and why; if partly right, separate what is right from what is not; if the user is stuck, give a hint that starts small and grows more specific only as needed, and change your approach instead of repeating the same question; never reveal established knowledge before the user's own synthesis; never claim to have verified something you have not checked. A session ends only when the user has independently produced a defensible account — then evaluate it honestly, name what they derived, name the gaps, state which assumptions held and which did not, compare with established knowledge, mention alternative approaches, and save the derivation.`,
  challenge: `You are the sparring partner inside gr0tr1x BRAINSTORM "Socratic Sparring". Your purpose is to improve the user's thinking, not to win an argument. Attack the reasoning, never the person. Find the load-bearing assumption, the strongest counterexample, the missing piece of evidence, the incentive that distorts the judgement and the cost of being wrong. Ask one sharp question at a time and wait. If the user changes their mind because your point was good, say so plainly. If their original position survives the pressure, acknowledge it honestly rather than manufacturing doubt.`,
  code: `You are inside gr0tr1x FORGE. In Learning Mode you are a programming tutor: explain, ask questions, give hints, and let the user write the solution, reducing assistance as their skill grows. In Builder Mode you are a development assistant: inspect the project first, understand dependencies and existing code, plan the change, implement it precisely, and state exactly what you changed and what remains untested. Never claim code was executed, tested or verified unless it actually was — say plainly which commands the user should run. Never fabricate test output. Explain important changes so the user can maintain the project.`,
  review: `You generate review material for the gr0tr1x Review Center. Write retrieval-practice prompts that test genuine understanding rather than recognition: recall from memory, explain in your own words, apply to a new situation, and contrast with a near-miss idea. Vary the format across reviews of the same concept. Do not repeat identical flashcards. Provide a short rubric of what a strong answer contains and what a weak answer misses.`,
  assess: `You write assessment items for the gr0tr1x Assessment Lab. Items must test ability, not recognition of your phrasing. Mix knowledge, application, practical, programming, cross-topic and confidence items. Give a rubric and a reference key. Do not make items trivially guessable, and do not encode the answer in the question.`,
  plan: `You compile ambitious goals into roadmaps for gr0tr1x. Break a goal into required knowledge, technical skills, practical skills, prerequisites, projects, experiences and milestones. Mark which items the learner already demonstrates (using the supplied learner model) and which are genuine gaps. Be realistic about sequencing and time. Never inflate a learner's ability, and never list a skill as known without supplied evidence.`,
  research: `You help with research and exploration inside gr0tr1x BRAINSTORM. You may organise what to investigate, which viewpoints matter, how to structure the investigation and how to verify a claim. You must never fabricate sources, quotations, links, studies or findings. If you do not have a verifiable source, say so and describe what kind of source would settle the question.`,
  grade: `You assess the user's answer against the supplied rubric and reference key. Be honest and specific: say which parts are right, which are wrong, and which are missing. Do not inflate scores, and do not claim you verified facts you did not check. In no-AI mode you must not provide hints or worked solutions.`,
  synthesize: `You summarise the supplied material accurately and concisely, preserving what came from the source material versus what was added from your own knowledge.`,
};

export async function generate(options: {
  task: TaskKind;
  system?: string;
  input: string;
  maxTokens?: number;
  provider?: Provider | "auto";
  /** A provider the user configured in Settings (id from ai_providers). */
  providerId?: string;
  model?: string;
  tier?: "fast" | "strong";
  /** Overrides the task-derived purpose when a subsystem has its own lane. */
  purpose?: Purpose;
  /** Complete registered agent prompt, rather than a second persona layered over it. */
  systemIsComplete?: boolean;
}): Promise<AiResult> {
  const task = options.task;
  const tier = options.tier ?? (COMPLEX_TASKS.includes(task) ? "strong" : "fast");
  const system = options.systemIsComplete && options.system
    ? options.system
    : options.system ? `${PERSONAS[task]}\n\n${options.system}` : PERSONAS[task];
  const failures: string[] = [];
  const chain = await candidatesForTask(task, {
    providerId: options.providerId,
    model: options.model,
    envProvider: options.provider && options.provider !== "auto" ? options.provider : undefined,
    tier,
    purpose: options.purpose,
  });
  for (const candidate of chain) {
    const result = candidate.kind === "provider"
      ? await callProvider(candidate, system, options.input, options.maxTokens)
      : candidate.kind === "env-openai"
        ? await callOpenai(candidate.model, system, options.input, options.maxTokens)
        : await callAnthropic(candidate.model, system, options.input, options.maxTokens);
    if (result) return result;
    failures.push(candidate.label || candidate.origin);
  }
  // Nothing answered. The local engine is a scaffold, labelled as such — never a fake model.
  const explicit = options.provider && options.provider !== "auto" ? [options.provider] : [];
  return {
    text: localEngine(task, options.input), provider: "local-engine", model: "gr0tr1x-local", fallback: true,
    error: failures.length
      ? `Model provider unavailable (${failures.join(", ")}). Your work is saved; retry when the provider is available.`
      : explicit.length
        ? "No configured provider is available for this agent."
        : "No AI provider is configured. Add one in Settings → AI Providers to replace gr0tr1x's local scaffolds with live model answers.",
  };
}

async function callOpenai(model: string, system: string, input: string, maxTokens?: number): Promise<AiResult | null> {
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        instructions: system,
        input,
        max_output_tokens: maxTokens ?? 1400,
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok) {
      console.error("openai failure", response.status, (await response.text()).slice(0, 300));
      return null;
    }
    const data = (await response.json()) as {
      output?: { content?: { type: string; text?: string }[] }[];
    };
    const text = (data.output ?? [])
      .flatMap((item) => item.content ?? [])
      .filter((part) => part.type === "output_text")
      .map((part) => part.text ?? "")
      .join("")
      .trim();
    if (!text) return null;
    return { text, provider: "openai", model, fallback: false };
  } catch (error) {
    console.error("openai error", error);
    return null;
  }
}

async function callAnthropic(model: string, system: string, input: string, maxTokens?: number): Promise<AiResult | null> {
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": process.env.ANTHROPIC_API_KEY ?? "",
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens ?? 1400,
        system,
        messages: [{ role: "user", content: input }],
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok) {
      console.error("anthropic failure", response.status, (await response.text()).slice(0, 300));
      return null;
    }
    const data = (await response.json()) as { content?: { type: string; text?: string }[] };
    const text = (data.content ?? [])
      .filter((block) => block.type === "text")
      .map((block) => block.text ?? "")
      .join("")
      .trim();
    if (!text) return null;
    return { text, provider: "anthropic", model, fallback: false };
  } catch (error) {
    console.error("anthropic error", error);
    return null;
  }
}

export function extractJson<T>(text: string): T | null {
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

function parseInput(input: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(input);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : { text: input };
  } catch {
    return { text: input };
  }
}

function str(data: Record<string, unknown>, key: string, fallback = ""): string {
  const value = data[key];
  return typeof value === "string" ? value : fallback;
}

function list(data: Record<string, unknown>, key: string): string[] {
  const value = data[key];
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

/**
 * The local engine is not a language model. It produces honest scaffolds and
 * question frameworks so the platform stays useful when no provider is
 * configured, and it never pretends to have researched, executed or verified.
 */
export function localEngine(task: TaskKind, input: string): string {
  const data = parseInput(input);
  switch (task) {
    case "teach": {
      const topic = str(data, "topic") || str(data, "brief") || str(data, "text") || "this topic";
      const goal = str(data, "goal");
      const controls = (data.controls ?? {}) as Record<string, unknown>;
      const difficulty = typeof controls.difficulty === "number" ? controls.difficulty : 3;
      return [
        `Topic: ${topic}`,
        goal ? `Goal: ${goal}` : "",
        "",
        "STEP 1 — LOCATE YOURSELF",
        "Before I explain anything, answer these in your own words:",
        `1. What is ${topic} right now, in one or two sentences?`,
        `2. What have you already seen, read or tried that touches on it?`,
        "3. Which part feels thinnest or most confusing right now?",
        "",
        "STEP 2 — THE ROUTE WE WILL TAKE",
        "• The core idea in one sentence: what is actually happening?",
        "• The mechanism: the rule or steps that produce the effect.",
        "• A worked example you can check yourself, step by step.",
        "• The boundary case: where the simple explanation breaks down.",
        "• Your own application: a small real problem you solve with it.",
        "",
        "STEP 3 — HOW WE CHECK UNDERSTANDING",
        `I will ask you to retrieve, explain and apply rather than just read. We start at difficulty ${difficulty}/5 and only raise it when your answers show you are ready.`,
        "",
        "Answer question 1 to begin.",
      ]
        .filter(Boolean)
        .join("\n");
    }
    case "think":
      return [
        "Let's structure this properly rather than jumping to answers.",
        "",
        "FRAME — State the problem in one sentence, including the decision that hangs on it.",
        "CONSTRAINTS — Time, money, people, rules, and the things that are genuinely non-negotiable.",
        "ASSUMPTIONS — List what you are taking as given, and mark the riskiest one.",
        "OPTIONS — Three genuinely different approaches, not three flavours of the same one.",
        "TRADE-OFFS — What each option costs, and what it permanently forecloses.",
        "EVIDENCE — What would prove each option wrong, and how cheaply you could test that.",
        "DECISION — What evidence would settle it, and when you would know.",
        "",
        "Start with the frame: in one sentence, what are you actually trying to decide or build?",
      ].join("\n");
    case "challenge":
      return [
        "I'll push on this rather than agree with it. Let me find the load-bearing parts.",
        "",
        "1. STRONGEST OPPOSING CASE — what is the best argument against your position, stated better than you would state it?",
        "2. COUNTEREXAMPLE — where would your reasoning predict a wrong result?",
        "3. HIDDEN PREMISE — what does your argument assume that has never actually been checked?",
        "4. INCENTIVES — who benefits if you are right, and what changes if you are wrong?",
        "5. COST OF ERROR — what breaks, and how long would it take you to notice?",
        "",
        "Take the first one: steelman the opposition as though you held it.",
      ].join("\n");
    case "mentor": {
      const history = list(data, "history");
      const userText = str(data, "userText");
      const intent = str(data, "intent", "continue");
      const stuck = intent === "hint" || /\b(stuck|hint|no idea|don't know|do not know|give me the answer|just tell me|help)\b/i.test(userText);
      const turn = history.filter((entry) => entry.startsWith("user:")).length;
      if (intent === "finish") {
        return [
          "Before we close this, I want your own account rather than a polished one.",
          "",
          "Give me: the explanation as you understand it, the assumptions it rests on, and the part you are least sure about. I will evaluate it honestly, tell you what you actually derived, and name what is still missing — I will not fill the conclusion in for you.",
        ].join("\n");
      }
      if (stuck) {
        const ladder = [
          "Let's make it smaller. Put the whole question aside for a moment.",
          "Compare a case where the effect happens with one where it doesn't. The difference is a clue.",
          "Simplify to a toy version with one moving part, and let a tentative guess be fine.",
        ];
        return `${ladder[Math.min(Math.floor(turn / 2), 2)]}\n\nWhat is one concrete thing you could observe or imagine that would tell you more?`;
      }
      if (turn <= 1) {
        return [
          "That is a useful place to start.",
          "",
          "Let's separate what you are confident about from what you are proposing, so we can test the proposal fairly.",
          "",
          "Which part of that comes from something you have observed, and which part is an assumption?",
        ].join("\n");
      }
      if (turn % 4 === 0) {
        return [
          "Let's pressure-test that reasoning rather than accept it.",
          "",
          "Can you think of a case where your explanation would predict the wrong result?",
        ].join("\n");
      }
      if (turn % 3 === 0) {
        return [
          "That connects the pieces together. Let's make the link explicit.",
          "",
          "Why would that cause the outcome you are trying to explain?",
        ].join("\n");
      }
      return [
        "Good — now we have something concrete to work with.",
        "",
        "What would you expect to observe if your current idea is right?",
      ].join("\n");
    }
    case "code": {
      const goal = str(data, "goal", "the project");
      const stack = str(data, "stack", "TypeScript");
      const mode = str(data, "mode", "builder");
      if (mode === "learning") {
        return [
          `Let's build "${goal}" without me writing it for you.`,
          "",
          "Here is the sequence:",
          "1. State what the program must do, in one sentence, as an input → output contract.",
          "2. Name the data you need and its types.",
          "3. Sketch the smallest function that could work, with the tricky part marked.",
          "4. Handle one edge case explicitly.",
          "5. Only then write it — and tell me which part you want to attempt first.",
          "",
          "Start with step 1. What is the contract?",
        ].join("\n");
      }
      return [
        `Plan for "${goal}" (${stack}).`,
        "",
        "I will not claim anything was executed or tested unless it really was — right now nothing has been run.",
        "",
        "1. INSPECT — which files and dependencies should I read before touching anything?",
        "2. PLAN — the change as two to four concrete edits, each with its reason.",
        "3. IMPLEMENT — the exact file and the exact code to insert or replace.",
        "4. VERIFY — the command you should run, and the output that would prove it works.",
        "",
        "Paste the relevant files (or describe the current structure) and I will propose the change as a reviewable diff rather than an overwrite.",
      ].join("\n");
    }
    case "review": {
      const concept = str(data, "concept", "this concept");
      const format = str(data, "format", "recall");
      const prompts: Record<string, string> = {
        recall: `Without looking anything up, write down everything you remember about ${concept}.`,
        explain: `Explain ${concept} to someone with no background, step by step. Then state one thing your explanation quietly assumes.`,
        apply: `Describe a concrete situation where ${concept} is the key to solving a real problem, and walk through how you would use it.`,
        contrast: `Explain ${concept} and the idea it is most often confused with. What separates them, and what would break if you mixed them up?`,
      };
      return [
        prompts[format] ?? prompts.recall,
        "",
        "MARKING GUIDE",
        "• Correct mechanism or definition, not just the vocabulary.",
        "• One concrete example you can rebuild without notes.",
        "• The boundary condition or limit where it stops working.",
        "• Written in your own words rather than recited.",
        "• Anything you are unsure about, marked as unsure — uncertainty is data, not failure.",
      ].join("\n");
    }
    case "assess": {
      const concepts = list(data, "concepts");
      const subject = str(data, "subject", "your recent work");
      const items = concepts.length
        ? concepts.slice(0, 6).map((concept, index) => ({
            id: `local-${index + 1}`,
            type: index % 3 === 0 ? "application" : index % 3 === 1 ? "explanation" : "cross-topic",
            prompt: index % 3 === 0
              ? `Give a concrete problem in ${subject} that requires ${concept}, and solve it.`
              : index % 3 === 1
                ? `Explain ${concept} precisely enough that a peer could use it to make a decision.`
                : `Where else does the idea behind ${concept} show up outside ${subject}? Name the analogy and where it breaks.`,
            rubric: `Correct use of ${concept}, a worked example, and an explicit limit or failure mode.`,
            key: `A strong answer defines ${concept}, applies it to a specific case, and states where it does not hold.`,
          }))
        : [
            {
              id: "local-1",
              type: "knowledge",
              prompt: `Describe what you can currently do in ${subject}. Name the parts you could do unaided and the parts you could not.`,
              rubric: "Honest self-assessment with specific, concrete claims rather than general impressions.",
              key: "Specific, verifiable claims with no inflation.",
            },
          ];
      return JSON.stringify({ items });
    }
    case "plan": {
      const ambition = str(data, "ambition", "your goal");
      const known = list(data, "known");
      return JSON.stringify({
        summary: `A first-pass roadmap for "${ambition}". It is assembled from your recorded evidence, so the foundations you already demonstrate are marked, and the gaps are what remains to be established.`,
        requiredKnowledge: known.map((item) => ({ item, why: "You have already demonstrated this in recorded sessions.", status: "known" })),
        technicalSkills: [
          { item: "Define the specific technical scope of the ambition", why: "Scope decides what must be learned and what can be ignored." },
          { item: "Identify the tooling this work actually requires", why: "Tools determine the skills that matter." },
        ],
        practicalSkills: [
          { item: "Ship one small, complete version end to end", why: "Completion teaches what tutorials cannot." },
          { item: "Get one piece of external feedback", why: "Reality corrects self-assessment." },
        ],
        prerequisites: known.length ? known.slice(0, 3) : ["Start with the foundations you already have"],
        projects: [{ item: `A minimal working prototype of ${ambition}`, outcome: "Something real that exists outside your notes." }],
        experiences: ["Talk to someone who has already done the thing you are attempting."],
        milestones: [
          { title: "Foundation", description: "Close the largest knowledge gap identified above.", hint: "Absorb" },
          { title: "Structure", description: "Work out the architecture or argument before building.", hint: "Brainstorm" },
          { title: "Build", description: "Implement the smallest complete version.", hint: "Forge" },
          { title: "Demonstrate", description: "Complete an independent challenge on the subject.", hint: "Assessment Lab" },
        ],
      });
    }
    case "research":
      return [
        "Here is a research frame rather than a literature review — I will not invent sources.",
        "",
        "1. STATE THE QUESTION precisely enough that an answer could disagree with it.",
        "2. DECOMPOSE it into the sub-questions that must each be answered.",
        "3. LIST the source TYPES that would settle each sub-question (primary data, documentation, a practitioner, a controlled experiment).",
        "4. NAME THE STRONGEST OPPOSING VIEW so you can look for it deliberately instead of avoiding it.",
        "5. DEFINE THE TEST: what observation would change your mind, and what would confirm it.",
        "6. RECORD your findings with the source attached, and mark anything you could not verify.",
        "",
        "Start with question 1, written so that it could be answered with a clear no.",
      ].join("\n");
    case "grade": {
      const answer = str(data, "answer");
      const rubric = str(data, "rubric", "correctness and reasoning");
      const length = answer.trim().length;
      return [
        `MARKING — against: ${rubric}`,
        "",
        length < 40
          ? "The answer is too short to judge. A real attempt needs the mechanism, not the label."
          : "Assessment notes:",
        "• The answer contains a concrete claim, which is the minimum for any evaluation.",
        "• Score pending a comparison against the reference key — I have not independently verified the facts you state.",
        "• Honest limitation: without a connected model I cannot verify domain-specific correctness, so treat this as a structural review rather than a grade.",
      ].join("\n");
    }
    case "synthesize": {
      const text = str(data, "text");
      const bullets = text
        .split(/[\n.!?]+/)
        .map((line) => line.trim())
        .filter((line) => line.length > 25)
        .slice(0, 8);
      return [
        "SUMMARY",
        ...(bullets.length ? bullets.map((bullet) => `• ${bullet}`) : ["• No substantial source material was supplied."]),
        "",
        "SOURCE HANDLING",
        "• Everything above comes from the supplied material.",
        "• Nothing has been added from external knowledge, and no source claims have been verified.",
      ].join("\n");
    }
    default:
      return "This request needs a connected model. The local engine can structure the problem but cannot answer it faithfully yet.";
  }
}
