// Only a complete structured reading can contribute a reusable result. A
// syntactically valid prefix can still arrive at an output-token boundary.
type Row = Record<string, unknown>;
const object = (value: unknown): value is Row => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function completeReading(data: Row, unitsExpected: boolean): Row {
  if (data.stop_reason !== "end_turn") throw new Error("reader_incomplete_response");
  const blocks = Array.isArray(data.content) ? data.content.filter(item => object(item) && item.type === "text") : [];
  if (blocks.length !== 1 || typeof blocks[0].text !== "string" || !blocks[0].text.trim()) {
    throw new Error("reader_incomplete_text");
  }
  let result: unknown;
  try { result = JSON.parse(blocks[0].text); }
  catch { throw new Error("claude_bad_json:end_turn"); }
  if (!object(result) || !Array.isArray(result.updates) || !result.updates.every(object)) {
    throw new Error("reader_incomplete_updates");
  }
  if (unitsExpected && (typeof result.is_inventory !== "boolean" || !Array.isArray(result.units)
      || !result.units.every(object) || (!result.is_inventory && result.units.length))) {
    throw new Error("reader_incomplete_units");
  }
  return result;
}

// The inbox accepts 100 rows per request. A 200 alone is not evidence that
// all rows were considered. Never treat a partial response as a reusable read.
export async function intakeAll(units: Row[], messageId: string, send: (batch: Row[]) => Promise<Row>): Promise<number> {
  if (!messageId.trim() && units.length > 100) throw new Error("reader_missing_batch_identity");
  let stored = 0;
  for (let offset = 0; offset < units.length; offset += 100) {
    const batch = units.slice(offset, offset + 100);
    const response = await send(batch);
    const outcomes = response.results;
    if (response.units !== batch.length || !Array.isArray(outcomes) || outcomes.length !== batch.length
        || !outcomes.every(row => object(row) && ((row.stored === true && row.id != null)
          || (row.stored === false && row.reason === "held_7_days" && row.id != null)))
        || response.stored !== outcomes.filter(row => row.stored).length) {
      throw new Error(`reader_incomplete_intake:offset=${offset},size=${batch.length}`);
    }
    stored += Number(response.stored);
  }
  return stored;
}
