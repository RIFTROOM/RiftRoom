/** Any RFC 9562 UUID in canonical text form; the id columns are `uuid`, so nothing else can be stored. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A malformed id cannot belong to anything; asking PostgreSQL would fail on the uuid cast instead. */
export function isUuid(id: string): boolean {
  return UUID.test(id);
}
