/**
 * Parse bounded pagination query parameters (`limit` / `offset`) for list APIs.
 * Keeps endpoints fast under high tenant volume while preserving backwards compatibility.
 */
export function parsePagination(
  request: Request,
  defaultLimit = 250,
  maxLimit = 500
): { take: number; skip: number; limit: number; offset: number } {
  const { searchParams } = new URL(request.url);
  const rawLimit = Number.parseInt(searchParams.get("limit") ?? "", 10);
  const rawOffset = Number.parseInt(searchParams.get("offset") ?? "", 10);

  const limit = Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.min(rawLimit, maxLimit)
    : defaultLimit;
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

  return { take: limit, skip: offset, limit, offset };
}
