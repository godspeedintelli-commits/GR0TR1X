import { getTableName } from "drizzle-orm";

type AnyRow = Record<string, unknown>;
type TableObj = Record<string, unknown>;

const globalForMock = globalThis as typeof globalThis & {
  __gr0tr1xMockTables?: Map<string, AnyRow[]>;
};

function getStore(): Map<string, AnyRow[]> {
  if (!globalForMock.__gr0tr1xMockTables) {
    globalForMock.__gr0tr1xMockTables = new Map<string, AnyRow[]>();
  }
  return globalForMock.__gr0tr1xMockTables;
}

function tableNameOf(table: unknown): string {
  try {
    return getTableName(table as Parameters<typeof getTableName>[0]);
  } catch {
    return String(table ?? "unknown");
  }
}

function getRows(table: unknown): AnyRow[] {
  const name = tableNameOf(table);
  const store = getStore();
  let rows = store.get(name);
  if (!rows) {
    rows = [];
    store.set(name, rows);
  }
  return rows;
}

function resolveColKey(table: TableObj, col: unknown): string | null {
  if (!col || typeof col !== "object") return null;
  const colObj = col as { name?: string };
  for (const [key, val] of Object.entries(table)) {
    if (val === col) return key;
    if (val && typeof val === "object" && "name" in val && (val as { name?: string }).name === colObj.name) {
      return key;
    }
  }
  return colObj.name ?? null;
}

function isSqlObj(v: unknown): v is { queryChunks: unknown[] } {
  return Boolean(v && typeof v === "object" && Array.isArray((v as { queryChunks?: unknown }).queryChunks));
}

function isStringChunk(v: unknown): v is { value: string[] } {
  return Boolean(
    v &&
      typeof v === "object" &&
      !("queryChunks" in v) &&
      !("table" in v) &&
      !("encoder" in v) &&
      Array.isArray((v as { value?: unknown }).value),
  );
}

function isColumn(v: unknown): v is { name: string; table: TableObj } {
  return Boolean(v && typeof v === "object" && "table" in v && "name" in v);
}

function isParam(v: unknown): v is { value: unknown; encoder: unknown } {
  return Boolean(v && typeof v === "object" && "value" in v && "encoder" in v);
}

function toComparable(v: unknown): number | string | boolean {
  if (v instanceof Date) return v.getTime();
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string") {
    const parsed = Date.parse(v);
    if (!Number.isNaN(parsed) && /^\d{4}-\d{2}-\d{2}T/.test(v)) return parsed;
    return v;
  }
  return String(v ?? "");
}

function eqVal(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof Date && typeof b === "string") return a.getTime() === Date.parse(b);
  if (typeof a === "string" && b instanceof Date) return Date.parse(a) === b.getTime();
  return a === b;
}

function evalChunks(chunks: unknown[], table: TableObj, row: AnyRow): boolean {
  if (chunks.length === 0) return true;

  // Strip outer wrapping parens: ["(", innerSql, ")"]
  if (
    chunks.length === 3 &&
    isStringChunk(chunks[0]) &&
    chunks[0].value.join("").trim() === "(" &&
    isSqlObj(chunks[1]) &&
    isStringChunk(chunks[2]) &&
    chunks[2].value.join("").trim() === ")"
  ) {
    return evalChunks(chunks[1].queryChunks, table, row);
  }

  // Check for top-level " and " / " or " separators
  const andGroups: unknown[][] = [[]];
  let hasAnd = false;
  for (const chunk of chunks) {
    if (isStringChunk(chunk) && chunk.value.join("").trim().toLowerCase() === "and") {
      hasAnd = true;
      andGroups.push([]);
    } else {
      andGroups[andGroups.length - 1].push(chunk);
    }
  }
  if (hasAnd) {
    return andGroups.every((group) => evalChunks(group, table, row));
  }

  const orGroups: unknown[][] = [[]];
  let hasOr = false;
  for (const chunk of chunks) {
    if (isStringChunk(chunk) && chunk.value.join("").trim().toLowerCase() === "or") {
      hasOr = true;
      orGroups.push([]);
    } else {
      orGroups[orGroups.length - 1].push(chunk);
    }
  }
  if (hasOr) {
    return orGroups.some((group) => evalChunks(group, table, row));
  }

  // Single nested SQL
  if (chunks.length === 1 && isSqlObj(chunks[0])) {
    return evalChunks(chunks[0].queryChunks, table, row);
  }

  // Flatten tokens for atomic predicates
  type Token =
    | { kind: "str"; text: string }
    | { kind: "col"; key: string }
    | { kind: "val"; value: unknown }
    | { kind: "list"; values: unknown[] };

  const tokens: Token[] = [];
  for (const chunk of chunks) {
    if (isStringChunk(chunk)) {
      const text = chunk.value.join("");
      if (text !== "") tokens.push({ kind: "str", text });
    } else if (isColumn(chunk)) {
      const key = resolveColKey(table, chunk);
      if (key) tokens.push({ kind: "col", key });
    } else if (isParam(chunk)) {
      tokens.push({ kind: "val", value: chunk.value });
    } else if (Array.isArray(chunk)) {
      tokens.push({ kind: "list", values: chunk.map((item) => (isParam(item) ? item.value : item)) });
    } else if (isSqlObj(chunk)) {
      // Inline simple nested sql if needed
      return evalChunks(chunk.queryChunks, table, row);
    } else {
      tokens.push({ kind: "val", value: chunk });
    }
  }

  if (tokens.length === 1 && tokens[0].kind === "str") {
    const s = tokens[0].text.trim().toLowerCase();
    if (s === "true") return true;
    if (s === "false") return false;
  }

  // lower(col) = lower(val)
  if (
    tokens.length === 5 &&
    tokens[0].kind === "str" &&
    tokens[0].text.trim().toLowerCase() === "lower(" &&
    tokens[1].kind === "col" &&
    tokens[2].kind === "str" &&
    tokens[2].text.trim().toLowerCase() === ") = lower(" &&
    tokens[3].kind === "val"
  ) {
    return String(row[tokens[1].key] ?? "").toLowerCase() === String(tokens[3].value ?? "").toLowerCase();
  }

  // col <= now() / col < now() / col is null / col is not null
  if (tokens.length === 2 && tokens[0].kind === "col" && tokens[1].kind === "str") {
    const op = tokens[1].text.trim().toLowerCase();
    const rowVal = row[tokens[0].key];
    if (op === "<= now()") return Number(toComparable(rowVal)) <= Date.now();
    if (op === "< now()") return Number(toComparable(rowVal)) < Date.now();
    if (op === ">= now()") return Number(toComparable(rowVal)) >= Date.now();
    if (op === "> now()") return Number(toComparable(rowVal)) > Date.now();
    if (op === "is null") return rowVal == null;
    if (op === "is not null") return rowVal != null;
  }

  // col OP valOrList
  if (tokens.length === 3 && tokens[0].kind === "col" && tokens[1].kind === "str") {
    const op = tokens[1].text.trim().toLowerCase();
    const rowVal = row[tokens[0].key];
    if (tokens[2].kind === "list" && op === "in") {
      return tokens[2].values.some((v) => eqVal(rowVal, v));
    }
    if (tokens[2].kind === "val") {
      const target = tokens[2].value;
      if (op === "=") return eqVal(rowVal, target);
      if (op === "<>" || op === "!=") return !eqVal(rowVal, target);
      if (op === ">") return toComparable(rowVal) > toComparable(target);
      if (op === ">=") return toComparable(rowVal) >= toComparable(target);
      if (op === "<") return toComparable(rowVal) < toComparable(target);
      if (op === "<=") return toComparable(rowVal) <= toComparable(target);
    }
  }

  return true;
}

function matchesWhere(whereExpr: unknown, table: TableObj, row: AnyRow): boolean {
  if (!whereExpr) return true;
  if (isSqlObj(whereExpr)) return evalChunks(whereExpr.queryChunks, table, row);
  return true;
}

function extractOrder(orderExprs: unknown[], table: TableObj): { key: string; dir: "asc" | "desc" }[] {
  const result: { key: string; dir: "asc" | "desc" }[] = [];
  for (const expr of orderExprs) {
    if (isSqlObj(expr)) {
      let key: string | null = null;
      let dir: "asc" | "desc" = "asc";
      for (const chunk of expr.queryChunks) {
        if (isColumn(chunk)) key = resolveColKey(table, chunk);
        if (isStringChunk(chunk) && chunk.value.join("").toLowerCase().includes("desc")) dir = "desc";
      }
      if (key) result.push({ key, dir });
    } else if (isColumn(expr)) {
      const key = resolveColKey(table, expr);
      if (key) result.push({ key, dir: "asc" });
    }
  }
  return result;
}

function defaultForColumn(key: string, col: Record<string, unknown>): unknown {
  if (!col.hasDefault) return undefined;
  const def = col.default;
  const colType = String(col.columnType ?? "");
  if (def !== undefined && !isSqlObj(def)) {
    return Array.isArray(def) ? [...def] : typeof def === "object" && def !== null ? { ...(def as object) } : def;
  }
  if (colType === "PgUUID") return crypto.randomUUID();
  if (colType === "PgTimestamp") return new Date();
  if (colType === "PgJsonb") {
    if (isSqlObj(def)) {
      const raw = def.queryChunks.map((c) => (isStringChunk(c) ? c.value.join("") : "")).join("");
      const match = raw.match(/'([^']*)'/);
      if (match) {
        try {
          return JSON.parse(match[1]);
        } catch {
          /* ignore parse failure */
        }
      }
      if (raw.includes("[]")) return [];
      if (raw.includes("{}")) return {};
    }
    return [
      "models",
      "providerFallbacks",
      "customLenses",
      "imports",
      "versions",
      "chat",
      "experiments",
      "archive",
      "labels",
      "chunks",
      "nodes",
      "edges",
      "clusters",
      "activity",
      "chapters",
      "messages",
      "files",
      "skills",
      "agents",
      "tools",
      "learnedParts",
      "instructionsHistory",
    ].includes(key)
      ? []
      : {};
  }
  return undefined;
}

function applyDefaults(table: TableObj, input: AnyRow): AnyRow {
  const row: AnyRow = { ...input };
  for (const [key, col] of Object.entries(table)) {
    if (!col || typeof col !== "object" || !("name" in col)) continue;
    if (row[key] === undefined) {
      const val = defaultForColumn(key, col as Record<string, unknown>);
      if (val !== undefined) row[key] = val;
    }
  }
  return row;
}

function cloneRow(row: AnyRow): AnyRow {
  return { ...row };
}

export function createMockDb(): Record<string, unknown> {
  const dbApi: Record<string, unknown> = {
    select(projection?: Record<string, unknown>) {
      let targetTable: TableObj = {};
      let whereExpr: unknown = null;
      let orderExprs: unknown[] = [];
      let limitCount: number | null = null;

      const executeSelect = async (): Promise<AnyRow[]> => {
        let rows = getRows(targetTable).filter((row) => matchesWhere(whereExpr, targetTable, row));
        const orders = extractOrder(orderExprs, targetTable);
        if (orders.length > 0) {
          rows = [...rows].sort((a, b) => {
            for (const { key, dir } of orders) {
              const av = toComparable(a[key]);
              const bv = toComparable(b[key]);
              if (av < bv) return dir === "asc" ? -1 : 1;
              if (av > bv) return dir === "asc" ? 1 : -1;
            }
            return 0;
          });
        }
        if (limitCount !== null) rows = rows.slice(0, limitCount);
        return rows.map((row) => {
          if (!projection) return cloneRow(row);
          const out: AnyRow = {};
          for (const [outKey, col] of Object.entries(projection)) {
            const srcKey = isColumn(col) ? resolveColKey(targetTable, col) ?? outKey : outKey;
            out[outKey] = row[srcKey];
          }
          return out;
        });
      };

      const builder: Record<string, unknown> = {
        from(table: TableObj) {
          targetTable = table;
          return builder;
        },
        where(expr: unknown) {
          whereExpr = expr;
          return builder;
        },
        orderBy(...exprs: unknown[]) {
          orderExprs = exprs;
          return builder;
        },
        limit(n: number) {
          limitCount = n;
          return builder;
        },
        for() {
          return builder;
        },
        then(onFulfilled: (v: AnyRow[]) => unknown, onRejected?: (r: unknown) => unknown) {
          return executeSelect().then(onFulfilled, onRejected);
        },
      };
      return builder;
    },

    insert(table: TableObj) {
      let pendingValues: AnyRow[] = [];
      let ignoreConflict = false;

      const executeInsert = async (): Promise<AnyRow[]> => {
        const storeRows = getRows(table);
        const inserted: AnyRow[] = [];
        for (const item of pendingValues) {
          const row = applyDefaults(table, item);
          if (ignoreConflict) {
            const pkKey = Object.entries(table).find(([, col]) => col && typeof col === "object" && (col as { primary?: boolean }).primary)?.[0];
            if (pkKey && row[pkKey] !== undefined && storeRows.some((r) => r[pkKey] === row[pkKey])) {
              continue;
            }
          }
          storeRows.push(row);
          inserted.push(cloneRow(row));
        }
        return inserted;
      };

      const builder: Record<string, unknown> = {
        values(vals: AnyRow | AnyRow[]) {
          pendingValues = Array.isArray(vals) ? vals : [vals];
          return builder;
        },
        onConflictDoNothing() {
          ignoreConflict = true;
          return builder;
        },
        returning() {
          return executeInsert();
        },
        then(onFulfilled: (v: AnyRow[]) => unknown, onRejected?: (r: unknown) => unknown) {
          return executeInsert().then(onFulfilled, onRejected);
        },
      };
      return builder;
    },

    update(table: TableObj) {
      let changes: AnyRow = {};
      let whereExpr: unknown = null;

      const executeUpdate = async (): Promise<AnyRow[]> => {
        const storeRows = getRows(table);
        const updated: AnyRow[] = [];
        for (let i = 0; i < storeRows.length; i++) {
          if (matchesWhere(whereExpr, table, storeRows[i])) {
            const next = { ...storeRows[i] };
            for (const [k, v] of Object.entries(changes)) {
              if (v !== undefined) next[k] = v;
            }
            storeRows[i] = next;
            updated.push(cloneRow(next));
          }
        }
        return updated;
      };

      const builder: Record<string, unknown> = {
        set(vals: AnyRow) {
          changes = vals;
          return builder;
        },
        where(expr: unknown) {
          whereExpr = expr;
          return builder;
        },
        returning() {
          return executeUpdate();
        },
        then(onFulfilled: (v: AnyRow[]) => unknown, onRejected?: (r: unknown) => unknown) {
          return executeUpdate().then(onFulfilled, onRejected);
        },
      };
      return builder;
    },

    delete(table: TableObj) {
      let whereExpr: unknown = null;

      const executeDelete = async (): Promise<AnyRow[]> => {
        const storeRows = getRows(table);
        const kept: AnyRow[] = [];
        const removed: AnyRow[] = [];
        for (const row of storeRows) {
          if (matchesWhere(whereExpr, table, row)) removed.push(cloneRow(row));
          else kept.push(row);
        }
        storeRows.length = 0;
        storeRows.push(...kept);
        return removed;
      };

      const builder: Record<string, unknown> = {
        where(expr: unknown) {
          whereExpr = expr;
          return builder;
        },
        returning() {
          return executeDelete();
        },
        then(onFulfilled: (v: AnyRow[]) => unknown, onRejected?: (r: unknown) => unknown) {
          return executeDelete().then(onFulfilled, onRejected);
        },
      };
      return builder;
    },

    async execute() {
      return { rows: [] };
    },

    async transaction<T>(fn: (tx: typeof dbApi) => Promise<T>): Promise<T> {
      return fn(dbApi);
    },

    query: new Proxy(
      {},
      {
        get: () => ({
          findMany: async () => [],
          findFirst: async () => null,
        }),
      },
    ),
  };

  return dbApi;
}
