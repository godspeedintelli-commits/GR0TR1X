/**
 * Safe expression engine for generated simulations.
 *
 * No `eval`, no `Function`, no dynamic imports. The parser accepts a small
 * grammar, rejects unknown identifiers, and the evaluator can only compute
 * numbers from a supplied scope. This is the execution boundary for
 * AI-generated models: a model is data, never code inside our process.
 */

export type Node =
  | { type: "number"; value: number }
  | { type: "var"; name: string }
  | { type: "unary"; op: "+" | "-"; arg: Node }
  | { type: "binary"; op: "+" | "-" | "*" | "/" | "^"; left: Node; right: Node }
  | { type: "call"; name: string; args: Node[] };

export class ExprError extends Error {}

const FUNCTIONS: Record<string, { arity: number; fn: (...args: number[]) => number }> = {
  sin: { arity: 1, fn: Math.sin },
  cos: { arity: 1, fn: Math.cos },
  tan: { arity: 1, fn: Math.tan },
  asin: { arity: 1, fn: Math.asin },
  acos: { arity: 1, fn: Math.acos },
  atan: { arity: 1, fn: Math.atan },
  sinh: { arity: 1, fn: Math.sinh },
  cosh: { arity: 1, fn: Math.cosh },
  exp: { arity: 1, fn: Math.exp },
  ln: { arity: 1, fn: Math.log },
  log: { arity: 1, fn: Math.log },
  log10: { arity: 1, fn: Math.log10 },
  sqrt: { arity: 1, fn: Math.sqrt },
  abs: { arity: 1, fn: Math.abs },
  floor: { arity: 1, fn: Math.floor },
  ceil: { arity: 1, fn: Math.ceil },
  round: { arity: 1, fn: Math.round },
  sign: { arity: 1, fn: Math.sign },
  min: { arity: 2, fn: Math.min },
  max: { arity: 2, fn: Math.max },
  pow: { arity: 2, fn: Math.pow },
  mod: { arity: 2, fn: (a, b) => a % b },
  clamp: { arity: 3, fn: (v, lo, hi) => Math.min(hi, Math.max(lo, v)) },
  logistic: { arity: 1, fn: (v) => 1 / (1 + Math.exp(-v)) },
};

export const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E, tau: Math.PI * 2 };

export const FUNCTION_NAMES = Object.keys(FUNCTIONS).sort();
export const CONSTANT_NAMES = Object.keys(CONSTANTS).sort();

const MAX_LENGTH = 500;
const MAX_TOKENS = 260;
const MAX_DEPTH = 24;

type Token = { kind: "num" | "ident" | "op" | "lparen" | "rparen" | "comma"; value: string; position: number };

function tokenize(input: string): Token[] {
  if (input.length > MAX_LENGTH) throw new ExprError(`Expression is too long (max ${MAX_LENGTH} characters).`);
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const char = input[i];
    if (/\s/.test(char)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(char)) {
      let j = i;
      while (j < input.length && /[0-9.]/.test(input[j])) j += 1;
      if (j < input.length && (input[j] === "e" || input[j] === "E")) {
        const sign = input[j + 1] === "+" || input[j + 1] === "-" ? 1 : 0;
        if (/[0-9]/.test(input[j + 1 + sign] ?? "")) {
          j += 1 + sign;
          while (j < input.length && /[0-9]/.test(input[j])) j += 1;
        }
      }
      const raw = input.slice(i, j);
      const value = Number(raw);
      if (!Number.isFinite(value)) throw new ExprError(`"${raw}" is not a valid number.`);
      tokens.push({ kind: "num", value: raw, position: i });
      i = j;
      continue;
    }
    if (/[a-zA-Z_]/.test(char)) {
      let j = i;
      while (j < input.length && /[a-zA-Z0-9_]/.test(input[j])) j += 1;
      tokens.push({ kind: "ident", value: input.slice(i, j).toLowerCase(), position: i });
      i = j;
      continue;
    }
    if (char === "×" || char === "·") {
      tokens.push({ kind: "op", value: "*", position: i });
      i += 1;
      continue;
    }
    if (char === "−" || char === "–") {
      tokens.push({ kind: "op", value: "-", position: i });
      i += 1;
      continue;
    }
    if ("+-*/^".includes(char)) {
      tokens.push({ kind: "op", value: char, position: i });
      i += 1;
      continue;
    }
    if (char === "(") {
      tokens.push({ kind: "lparen", value: char, position: i });
      i += 1;
      continue;
    }
    if (char === ")") {
      tokens.push({ kind: "rparen", value: char, position: i });
      i += 1;
      continue;
    }
    if (char === ",") {
      tokens.push({ kind: "comma", value: char, position: i });
      i += 1;
      continue;
    }
    throw new ExprError(`Unexpected character "${char}" at position ${i + 1}.`);
  }
  if (!tokens.length) throw new ExprError("Expression is empty.");
  if (tokens.length > MAX_TOKENS) throw new ExprError(`Expression has too many terms (max ${MAX_TOKENS}).`);
  return tokens;
}

export function parseExpression(input: string, allowedVars: string[]): Node {
  const tokens = tokenize(input);
  const allowed = new Set(allowedVars.map((name) => name.toLowerCase()));
  let index = 0;

  const peek = () => tokens[index];
  const next = () => tokens[index++];

  function parsePrimary(depth: number): Node {
    if (depth > MAX_DEPTH) throw new ExprError("Expression is nested too deeply.");
    const token = next();
    if (!token) throw new ExprError("Expression ended unexpectedly.");
    if (token.kind === "num") return { type: "number", value: Number(token.value) };
    if (token.kind === "lparen") {
      const inner = parseSum(depth + 1);
      const close = next();
      if (!close || close.kind !== "rparen") throw new ExprError("Missing a closing bracket.");
      return inner;
    }
    if (token.kind === "ident") {
      if (peek()?.kind === "lparen") {
        const fn = FUNCTIONS[token.value];
        if (!fn) throw new ExprError(`Unknown function "${token.value}".`);
        next();
        const args: Node[] = [];
        if (peek()?.kind !== "rparen") {
          args.push(parseSum(depth + 1));
          while (peek()?.kind === "comma") {
            next();
            args.push(parseSum(depth + 1));
          }
        }
        const close = next();
        if (!close || close.kind !== "rparen") throw new ExprError(`Missing ")" after ${token.value}(.`);
        if (args.length !== fn.arity) throw new ExprError(`${token.value}() takes ${fn.arity} argument(s), got ${args.length}.`);
        return { type: "call", name: token.value, args };
      }
      if (allowed.has(token.value)) return { type: "var", name: token.value };
      if (token.value in CONSTANTS) return { type: "number", value: CONSTANTS[token.value] };
      throw new ExprError(`Unknown variable "${token.value}".`);
    }
    throw new ExprError(`Unexpected "${token.value}".`);
  }

  function parsePower(depth: number): Node {
    const base = parsePrimary(depth);
    if (peek()?.kind === "op" && peek()?.value === "^") {
      next();
      return { type: "binary", op: "^", left: base, right: parsePower(depth + 1) };
    }
    return base;
  }

  function parseUnary(depth: number): Node {
    const token = peek();
    if (token?.kind === "op" && (token.value === "-" || token.value === "+")) {
      next();
      return { type: "unary", op: token.value as "+" | "-", arg: parseUnary(depth + 1) };
    }
    return parsePower(depth);
  }

  function parseProduct(depth: number): Node {
    let node = parseUnary(depth);
    while (peek()?.kind === "op" && (peek().value === "*" || peek().value === "/")) {
      const op = next().value as "*" | "/";
      node = { type: "binary", op, left: node, right: parseUnary(depth) };
    }
    return node;
  }

  function parseSum(depth: number): Node {
    let node = parseProduct(depth);
    while (peek()?.kind === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = next().value as "+" | "-";
      node = { type: "binary", op, left: node, right: parseProduct(depth) };
    }
    return node;
  }

  const tree = parseSum(0);
  if (index !== tokens.length) throw new ExprError(`Unexpected "${tokens[index]?.value ?? ""}" after a complete expression.`);
  return tree;
}

export function evaluate(node: Node, scope: Record<string, number>): number {
  switch (node.type) {
    case "number":
      return node.value;
    case "var": {
      const value = scope[node.name];
      if (value === undefined) throw new ExprError(`Variable "${node.name}" has no value.`);
      return value;
    }
    case "unary":
      return node.op === "-" ? -evaluate(node.arg, scope) : evaluate(node.arg, scope);
    case "binary": {
      const left = evaluate(node.left, scope);
      const right = evaluate(node.right, scope);
      switch (node.op) {
        case "+":
          return left + right;
        case "-":
          return left - right;
        case "*":
          return left * right;
        case "/":
          if (right === 0) throw new ExprError("Division by zero while computing the model.");
          return left / right;
        case "^": {
          if (Math.abs(right) > 64) throw new ExprError("Exponent is too large to compute safely.");
          return Math.pow(left, right);
        }
      }
      throw new ExprError("Unsupported operator.");
    }
    case "call": {
      const fn = FUNCTIONS[node.name];
      if (!fn) throw new ExprError(`Unknown function "${node.name}".`);
      return fn.fn(...node.args.map((arg) => evaluate(arg, scope)));
    }
  }
}

export function identifiersOf(node: Node, found = new Set<string>()): Set<string> {
  if (node.type === "var") found.add(node.name);
  else if (node.type === "unary") identifiersOf(node.arg, found);
  else if (node.type === "binary") {
    identifiersOf(node.left, found);
    identifiersOf(node.right, found);
  } else if (node.type === "call") node.args.forEach((arg) => identifiersOf(arg, found));
  return found;
}
