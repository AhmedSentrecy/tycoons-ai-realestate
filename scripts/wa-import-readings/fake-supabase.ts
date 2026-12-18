// In-memory stand-in for npm:@supabase/supabase-js@2, used ONLY by scripts/wa-import-readings/test.ts (Deno import map).
// It runs the real server/wa-inbox/index.ts against test data: no network, no Supabase, no real WhatsApp data.
// Supports the query-builder calls the import path uses (select / insert / update / upsert, eq, in, is, not, gte, gt,
// like, contains, order, range, limit, maybeSingle, single, count head).
type Row = Record<string, unknown>;
type Filter = (row: Row) => boolean;

export interface FakeDb {
  tables: Record<string, Row[]>;
  /** Unique columns per table (upsert onConflict). */
  unique: Record<string, string>;
  /** Column defaults per table, like the Postgres DEFAULTs (wa_unit_inbox.status default 'pending'). */
  defaults?: Record<string, Row>;
  /** Fail the Nth insert/upsert into a table (1-based), once. */
  failInsert?: { table: string; at: number; count: number };
  /** Fail the Nth select on a table (1-based), once. */
  failSelect?: { table: string; columns: string };
  /** Optional stand-in for database functions (admin_apply_ops in test-rules-path.ts). Without it every rpc fails. */
  rpc?: (name: string, args: Row) => { data: unknown; error: { message: string } | null };
  nextId: number;
}
/** Safety line for one .in() list, well under the length at which live requests failed. */
const MAX_IN_LENGTH = 12_000;
/** Like the live API: one request never answers with more rows than this, whatever .limit() asks. */
const MAX_ROWS = 1000;
/** Numbers in number order (id 9,003 before 10,001), like Postgres; everything else as text. */
const compare = (a: unknown, b: unknown) => {
  if (typeof a === "number" && typeof b === "number") return a - b;
  const x = String(a ?? ""), y = String(b ?? "");
  return x < y ? -1 : x > y ? 1 : 0;
};
const g = globalThis as unknown as { __fakeDb: FakeDb };
export const fakeDb = (): FakeDb => g.__fakeDb;

class Builder implements PromiseLike<{ data: unknown; error: { message: string } | null; count?: number | null }> {
  private filters: Filter[] = [];
  private mode: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private values: Row | Row[] | null = null;
  private returning = false;
  private orders: { col: string; asc: boolean }[] = [];
  private from_ = 0;
  private to_: number | null = null;
  private limit_: number | null = null;
  private single_: "maybe" | "one" | null = null;
  private countMode = false;
  private head = false;
  private upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {};
  private columns = "";
  constructor(private table: string) {}
  private rows() { return (fakeDb().tables[this.table] ??= []); }
  select(cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.mode === "select") this.columns = cols ?? "";
    if (this.mode === "select") this.mode = "select"; else this.returning = true;
    if (opts?.count) this.countMode = true;
    if (opts?.head) this.head = true;
    return this;
  }
  insert(values: Row | Row[]) { this.mode = "insert"; this.values = values; return this; }
  update(values: Row) { this.mode = "update"; this.values = values; return this; }
  upsert(values: Row | Row[], opts: { onConflict?: string; ignoreDuplicates?: boolean } = {}) { this.mode = "upsert"; this.values = values; this.upsertOpts = opts; return this; }
  delete() { this.mode = "delete"; return this; }
  eq(col: string, v: unknown) { this.filters.push((r) => r[col] === v || (r[col] != null && v != null && String(r[col]) === String(v))); return this; }
  neq(col: string, v: unknown) { this.filters.push((r) => r[col] !== v); return this; }
  in(col: string, vs: unknown[]) {
    // Like the real client: the values travel in the request URL, and a URL over the limit never reaches Supabase.
    const size = encodeURIComponent(vs.map(String).join(",")).length;
    if (this.mode === "select" && size > MAX_IN_LENGTH) throw new TypeError(`error sending request: URL too long (${this.table}.${col}, ${vs.length} values, ${size} characters)`);
    const set = new Set(vs.map(String)); this.filters.push((r) => r[col] != null && set.has(String(r[col]))); return this; }
  is(col: string, v: unknown) { this.filters.push((r) => (v === null ? r[col] == null : r[col] === v)); return this; }
  not(col: string, op: string, v: unknown) { if (op === "is" && v === null) this.filters.push((r) => r[col] != null); return this; }
  gte(col: string, v: unknown) { this.filters.push((r) => String(r[col] ?? "") >= String(v)); return this; }
  gt(col: string, v: unknown) { this.filters.push((r) => String(r[col] ?? "") > String(v)); return this; }
  lt(col: string, v: unknown) { this.filters.push((r) => r[col] != null && compare(r[col], v) < 0); return this; }
  lte(col: string, v: unknown) { this.filters.push((r) => String(r[col] ?? "") <= String(v)); return this; }
  /** Only the two forms the code uses: col.is.null and col.lt."value". Anything else stops the test. */
  or(expr: string) {
    const parts = expr.split(",").map((part) => {
      const m = part.match(/^(\w+)\.(?:(is)\.null|lt\."([^"]*)")$/);
      if (!m) throw new Error(`fake or(): ${part}`);
      return (r: Row) => (m[2] ? r[m[1]] == null : r[m[1]] != null && String(r[m[1]]) < m[3]);
    });
    this.filters.push((r) => parts.some((test) => test(r))); return this;
  }
  like(col: string, pattern: string) {
    const re = new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*")}$`);
    this.filters.push((r) => re.test(String(r[col] ?? ""))); return this;
  }
  contains(col: string, vs: unknown[]) { this.filters.push((r) => Array.isArray(r[col]) && vs.every((v) => (r[col] as unknown[]).includes(v))); return this; }
  order(col: string, opts?: { ascending?: boolean }) { this.orders.push({ col, asc: opts?.ascending !== false }); return this; }
  range(from: number, to: number) { this.from_ = from; this.to_ = to; return this; }
  limit(n: number) { this.limit_ = n; return this; }
  maybeSingle() { this.single_ = "maybe"; return this; }
  single() { this.single_ = "one"; return this; }
  then<A, B>(ok?: ((v: { data: unknown; error: { message: string } | null; count?: number | null }) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve().then(() => this.run()).then(ok, bad);
  }
  private match() { return this.rows().filter((r) => this.filters.every((f) => f(r))); }
  private maybeFail() {
    const f = fakeDb().failInsert;
    if (f && f.table === this.table) {
      f.count += 1;
      if (f.count === f.at) { fakeDb().failInsert = undefined; throw new Error("injected insert failure"); }
    }
  }
  private run(): { data: unknown; error: { message: string; code?: string } | null; count?: number | null } {
    try {
      if (this.mode === "select") {
        const fs = fakeDb().failSelect;
        if (fs && fs.table === this.table && fs.columns === this.columns) { fakeDb().failSelect = undefined; throw new Error("injected select failure"); }
        let rows = this.match();
        for (const o of [...this.orders].reverse()) rows = [...rows].sort((a, b) => compare(a[o.col], b[o.col]) * (o.asc ? 1 : -1));
        const count = rows.length;
        if (this.to_ !== null) rows = rows.slice(this.from_, this.to_ + 1);
        if (this.limit_ !== null) rows = rows.slice(0, this.limit_);
        rows = rows.slice(0, MAX_ROWS);
        if (this.head) return { data: null, error: null, count };
        return this.finish(rows.map((r) => ({ ...r })), count);
      }
      if (this.mode === "update") {
        const rows = this.match();
        for (const r of rows) Object.assign(r, this.values);
        return this.finish(rows.map((r) => ({ ...r })));
      }
      if (this.mode === "delete") {
        const keep = this.rows().filter((r) => !this.filters.every((f) => f(r)));
        fakeDb().tables[this.table] = keep;
        return { data: null, error: null };
      }
      const list = (Array.isArray(this.values) ? this.values : [this.values!]) as Row[];
      const out: Row[] = [];
      const key = this.upsertOpts.onConflict ?? fakeDb().unique[this.table];
      for (const value of list) {
        this.maybeFail();
        // onConflict may name several columns ("message_log_id,project_name,update_type"): all of them must match.
        const keys = key ? key.split(",") : [];
        const existing = keys.length ? this.rows().find((r) => keys.every((k) => value[k] != null && r[k] === value[k])) : undefined;
        if (existing) {
          if (this.mode === "insert") return { data: null, error: { message: "duplicate key", code: "23505" } };
          if (!this.upsertOpts.ignoreDuplicates) { Object.assign(existing, value); out.push({ ...existing }); }
          continue;
        }
        const row = { id: fakeDb().nextId++, created_at: new Date().toISOString(), ...(fakeDb().defaults?.[this.table] ?? {}), ...value };
        this.rows().push(row);
        out.push({ ...row });
      }
      return this.finish(out);
    } catch (error) {
      return { data: null, error: { message: (error as Error).message } };
    }
  }
  private finish(rows: Row[], count?: number) {
    if (this.single_ === "maybe") return { data: rows[0] ?? null, error: null, count };
    if (this.single_ === "one") return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { message: "not exactly one row" } };
    return { data: this.mode === "select" || this.returning ? rows : null, error: null, count };
  }
}

export function createClient(_url: string, _key: string, _opts?: unknown) {
  return {
    from: (table: string) => new Builder(table),
    rpc: (name: string, args: Row) => Promise.resolve(fakeDb().rpc ? fakeDb().rpc!(name, args) : { data: null, error: { message: "rpc not available in the fake" } }),
    storage: { from: () => ({ upload: () => Promise.resolve({ error: { message: "no storage in the fake" } }), getPublicUrl: () => ({ data: { publicUrl: "" } }) }) },
  };
}