import type { TaskKind } from "@/lib/ai";

type Data = Record<string, unknown>;

function str(data: Data, key: string, fallback = ""): string {
  const value = data[key];
  return typeof value === "string" ? value : fallback;
}

function list(data: Data, key: string): string[] {
  const value = data[key];
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

/**
 * Structured responses used when no model provider is configured. These are
 * honest scaffolds: they ask questions and organise thinking, and they never
 * claim to have graded, researched or verified anything.
 */
export function localEngineJson(task: TaskKind, data: Data): string {
  const brief = str(data, "brief");
  const topic = str(data, "topic") || brief || str(data, "problem") || "this topic";
  const problem = str(data, "problem", "this problem");
  const concept = str(data, "concept", "this concept");
  const format = str(data, "format", "recall");
  const learnerText = str(data, "learnerText") || brief;
  const userText = str(data, "userText") || brief;
  const intent = str(data, "intent", "continue");
  const history = list(data, "history");
  const learnerTurns = history.filter((entry) => entry.startsWith("user:")).length;

  switch (task) {
    case "teach":
      if (!learnerText.trim()) {
        return JSON.stringify({
          reply: [
            `Topic: ${topic}`,
            "",
            "Before I explain anything, let's find out where you actually are.",
            "",
            "1. What is this, in one or two sentences, in your own words right now?",
            "2. What have you already seen, read or tried that touches on it?",
            "3. Which part feels thinnest or most confusing?",
            "",
            "Once you answer, I will build the path: core idea → mechanism → worked example → boundary case → your own application.",
          ].join("\n"),
          question: "What do you already know about this, and where do you feel least sure?",
          check: null,
          concepts: [],
        });
      }
      return JSON.stringify({
        reply: [
          `You wrote: "${learnerText.slice(0, 160)}${learnerText.length > 160 ? "…" : ""}"`,
          "",
          "That is a real starting model, so let's treat it as a hypothesis rather than a fact: it predicts things, and predictions can be checked.",
          "I am not going to hand you the explanation — I want to find out which part of your model is load-bearing before we build on it.",
          "",
          "Here is how the path runs from here:",
          "• The core idea in one sentence — what is actually happening?",
          "• The mechanism — the rule or steps that produce the effect.",
          "• A worked example you can check yourself.",
          "• The boundary case — where the simple explanation breaks.",
          "• Your own application — a small problem you solve with it.",
        ].join("\n"),
        question: "Take your explanation and split it: which part comes from something you observed, and which part are you assuming?",
        check: null,
        concepts: [],
      });

    case "think":
      return JSON.stringify({
        reply: [
          "Let's structure this rather than jump to answers.",
          "",
          "FRAME — the problem in one sentence, with the decision that hangs on it.",
          "CONSTRAINTS — time, money, people, rules, and the genuinely non-negotiable.",
          "ASSUMPTIONS — what you are taking as given, with the riskiest one marked.",
          "OPTIONS — three genuinely different approaches, not three flavours of one.",
          "TRADE-OFFS — what each option costs and what it forecloses.",
          "EVIDENCE — what would prove each option wrong, and how cheaply you could test it.",
        ].join("\n"),
        question: "In one sentence, what are you actually trying to decide or build?",
        findings: [],
      });

    case "mentor": {
      if (intent === "finish") {
        return JSON.stringify({
          reply: [
            "Before we close this, I want your own account rather than a polished one.",
            "",
            "Give me three things: the explanation as you understand it, the assumptions it rests on, and the part you are least sure about.",
            "I will then evaluate it honestly — what you actually derived, what is still missing, and which assumptions held — without filling in the conclusion for you.",
          ].join("\n"),
          question: "",
          check: null,
          advance: false,
          review: null,
        });
      }
      if (intent === "hint" || /\b(stuck|hint|no idea|don't know|do not know|give me the answer|just tell me)\b/i.test(userText)) {
        const ladder = [
          "Let's make it smaller. Put the whole question aside for a moment.",
          "Compare a case where the effect happens with one where it doesn't. The difference is your clue.",
          "Simplify to a toy version with one moving part. A tentative guess is fine here.",
        ];
        return JSON.stringify({
          reply: ladder[Math.min(Math.floor(learnerTurns / 2), 2)],
          question: "What is one concrete thing you could observe or imagine that would tell you more?",
          check: null,
          advance: false,
          review: null,
        });
      }
      if (learnerTurns <= 1) {
        return JSON.stringify({
          reply: "That's a useful starting point. Let's separate what you're confident about from what you're proposing, so the proposal can be tested fairly.",
          question: "Which part of that comes from something you've observed, and which part is an assumption?",
          check: null,
          advance: false,
          review: null,
        });
      }
      if (learnerTurns % 3 === 0) {
        return JSON.stringify({
          reply: "Let's pressure-test that rather than accept it — a good explanation predicts things, and predictions can fail.",
          question: "Can you think of a case where your explanation would predict the wrong result?",
          check: null,
          advance: false,
          review: null,
        });
      }
      return JSON.stringify({
        reply: "That connects the pieces together. Now make the link explicit, because that is where the real understanding lives.",
        question: "Why would that cause the outcome you are trying to explain?",
        check: null,
        advance: false,
        review: null,
      });
    }

    case "challenge":
      return JSON.stringify({
        reply: [
          "I'll push on this rather than agree with it.",
          "",
          "1. Strongest opposing case — the best argument against you, stated better than you would state it.",
          "2. Counterexample — where your reasoning predicts the wrong result.",
          "3. Hidden premise — what it assumes that has never been checked.",
          "4. Incentives — who benefits if you are right.",
          "5. Cost of error — what breaks, and how long until you notice.",
        ].join("\n"),
        question: "Take the first one: steelman the opposition as though you held it.",
        findings: [],
      });

    case "code":
      return JSON.stringify({
        reply: [
          "I will not claim anything was executed or tested unless it really was — right now nothing has been run.",
          "",
          "1. INSPECT — which files and dependencies should I read before changing anything?",
          "2. PLAN — the change as two to four concrete edits, each with its reason.",
          "3. IMPLEMENT — the exact file and the exact code to insert or replace.",
          "4. VERIFY — the command you should run and the output that would prove it works.",
        ].join("\n"),
        question: "Which files should I read first?",
        plan: ["Inspect", "Plan", "Implement", "Verify"],
        files: [],
      });

    case "review": {
      const prompts: Record<string, string> = {
        recall: `Without looking anything up, write down everything you remember about ${concept}.`,
        explain: `Explain ${concept} to someone with no background, step by step. Then state one thing your explanation quietly assumes.`,
        apply: `Describe a concrete situation where ${concept} is the key to solving a real problem, and walk through how you would use it.`,
        contrast: `Explain ${concept} and the idea it is most often confused with. What separates them, and what would break if you mixed them up?`,
      };
      return JSON.stringify({
        prompt: prompts[format] ?? prompts.recall,
        rubric: "Correct mechanism or definition, one rebuildable example, the boundary condition, and written in your own words.",
        key: `A strong answer defines ${concept} precisely, uses a concrete example, and states where it stops working.`,
      });
    }

    case "assess": {
      const concepts = list(data, "concepts");
      const subject = str(data, "subject", "your recent work");
      const items = concepts.length
        ? concepts.slice(0, 6).map((name, index) => ({
            id: `local-${index + 1}`,
            type: index % 3 === 0 ? "application" : index % 3 === 1 ? "explanation" : "cross-topic",
            prompt:
              index % 3 === 0
                ? `Give a concrete problem in ${subject} that requires ${name}, and solve it.`
                : index % 3 === 1
                  ? `Explain ${name} precisely enough that a peer could use it to make a decision.`
                  : `Where else does the idea behind ${name} show up outside ${subject}? Name the analogy and where it breaks.`,
            rubric: `Correct use of ${name}, a worked example, and an explicit limit or failure mode.`,
            key: `A strong answer defines ${name}, applies it to a specific case, and states where it does not hold.`,
          }))
        : [
            {
              id: "local-1",
              type: "knowledge",
              prompt: `Describe what you can currently do in ${subject}. Name the parts you could do unaided and the parts you could not.`,
              rubric: "Honest self-assessment with specific, verifiable claims rather than general impressions.",
              key: "Specific claims with no inflation.",
            },
          ];
      return JSON.stringify({ items });
    }

    case "plan": {
      const ambition = str(data, "ambition", "your goal");
      const known = list(data, "known");
      return JSON.stringify({
        roadmap: {
          summary: `A first-pass roadmap for "${ambition}", assembled from your recorded evidence. Marked items are ones you have already demonstrated; everything else is still to establish.`,
          requiredKnowledge: known.map((item) => ({
            item,
            why: "You have already demonstrated this in recorded sessions.",
            status: "known",
          })),
          technicalSkills: [
            { item: "Define the precise technical scope of the ambition", why: "Scope decides what must be learned." },
            { item: "Identify the tooling this work actually requires", why: "Tools determine the skills that matter." },
          ],
          practicalSkills: [
            { item: "Ship one small, complete version end to end", why: "Completion teaches what tutorials cannot." },
            { item: "Get one piece of external feedback", why: "Reality corrects self-assessment." },
          ],
          prerequisites: known.length ? known.slice(0, 3) : ["Start from the foundations you already have"],
          projects: [{ item: `A minimal working prototype of ${ambition}`, outcome: "Something real that exists outside your notes." }],
          experiences: ["Talk to someone who has already done the thing you are attempting."],
          milestones: [
            { title: "Foundation", description: "Close the largest knowledge gap identified above.", hint: "Absorb" },
            { title: "Structure", description: "Work out the architecture or argument before building.", hint: "Brainstorm" },
            { title: "Build", description: "Implement the smallest complete version.", hint: "Forge" },
            { title: "Demonstrate", description: "Complete an independent challenge on the subject.", hint: "Assessment Lab" },
          ],
        },
      });
    }

    case "research":
      return JSON.stringify({
        reply: [
          "Here is a research frame rather than a literature review — I will not invent sources.",
          "",
          "1. State the question so precisely that an answer could disagree with it.",
          "2. Decompose it into the sub-questions that must each be answered.",
          "3. List the source TYPES that would settle each sub-question.",
          "4. Name the strongest opposing view so you look for it deliberately.",
          "5. Define the test: what observation would change your mind.",
          "6. Record findings with the source attached, and mark what you could not verify.",
        ].join("\n"),
        question: "What is the question, written so that it could be answered with a clear no?",
        findings: [],
      });

    case "grade": {
      const answer = str(data, "answer");
      const rubric = str(data, "rubric", "correctness and reasoning");
      const thin = answer.trim().length < 60;
      return JSON.stringify({
        score: null,
        feedback: thin
          ? `Too short to judge against ${rubric}. A real attempt needs the mechanism, not the label. I have not verified any facts you stated, so I am not issuing a score.`
          : `Structured review against ${rubric}. I have not independently verified domain-specific claims, so this is a structural review rather than a verified grade.`,
        strengths: thin ? [] : ["The answer makes a concrete claim rather than restating the question."],
        weaknesses: thin ? ["The answer does not contain enough reasoning to evaluate."] : ["Claim needs a worked example and a stated limit."],
      });
    }

    case "synthesize": {
      const text = str(data, "text");
      const bullets = text
        .split(/[\n.!?]+/)
        .map((line) => line.trim())
        .filter((line) => line.length > 25)
        .slice(0, 8);
      return JSON.stringify({
        summary: bullets.join(" "),
        bullets,
      });
    }

    default:
      return JSON.stringify({
        reply: `This request needs a connected model. The local engine can structure "${problem}" but cannot answer it faithfully yet.`,
        question: "",
      });
  }
}
