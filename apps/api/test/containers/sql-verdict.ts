/*
 * What PostgreSQL says to one SQL statement, with no lasting effect: the statement runs inside a PL/pgSQL block
 * that always ends in an exception, so whatever it did is rolled back. The answer is `accepted`, or the SQLSTATE
 * and the name of the constraint that refused it (`23503 sessions_user_id_fkey`) — read from PostgreSQL's own
 * diagnostics, not parsed out of a driver's error text. Only for container tests, with statements the test
 * writes itself (no user input): the values are inlined into the block.
 */

/** The one method this needs; a PrismaClient has it. */
export interface RawExecutor {
  $executeRawUnsafe(query: string): Promise<number>;
}

export async function sqlVerdict(database: RawExecutor, statement: string): Promise<string> {
  if (statement.includes('$verdict$')) throw new Error('sqlVerdict: the statement must not contain $verdict$');
  const block = `DO $verdict$
DECLARE state text; refused_by text;
BEGIN
  ${statement};
  RAISE EXCEPTION 'verdict: accepted';
EXCEPTION
  WHEN raise_exception THEN RAISE;
  WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS state = RETURNED_SQLSTATE, refused_by = CONSTRAINT_NAME;
    RAISE EXCEPTION 'verdict: % %', state, refused_by;
END
$verdict$`;
  const failure: unknown = await database.$executeRawUnsafe(block).then(
    () => new Error('sqlVerdict: the block did not raise'),
    (error: unknown) => error,
  );
  // The driver adapter may put PostgreSQL's message into the error text, its `meta` or its `cause`: look at all.
  const text = [String(failure), safeJson((failure as { meta?: unknown } | null)?.meta), String((failure as { cause?: unknown } | null)?.cause)].join('\n');
  const verdict = /verdict: (accepted|[0-9A-Z]{5} \w*)/.exec(text);
  if (verdict === null) throw failure;
  return verdict[1]!.trim();
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return '';
  }
}
