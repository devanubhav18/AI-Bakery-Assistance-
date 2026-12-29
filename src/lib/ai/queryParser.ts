const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
};

/**
 * Strips polite conversational prefixes and converts leading number words
 * (e.g. "Send me five Dairy Milk" -> "5 Dairy Milk") while keeping product numbers intact ("5 star").
 */
export function normalizeCustomerCatalogQuery(raw: string): string {
  let q = raw.trim().replace(/[?!.]+$/g, "").trim();
  const prefixes = [
    /^(?:hi|hello|hey)[,\s]+/i,
    /^(?:please\s+)?(?:can you|could you|do you)\s+(?:have|stock|sell|show me|send me|give me)\s+/i,
    /^(?:do you have|got any|have you got|show me|send me|give me|i want|i need|looking for)\s+/i,
    /^(?:what is|what's|whats|tell me|how much is|how much for)\s+(?:the\s+)?(?:price\s+of\s+|cost\s+of\s+)?/i,
    /^(?:price of|rate of|cost of)\s+/i,
  ];
  let changed = true;
  while (changed) {
    changed = false;
    for (const rx of prefixes) {
      const next = q.replace(rx, "").trim();
      if (next !== q) {
        q = next;
        changed = true;
      }
    }
  }

  const tokens = q.split(/\s+/);
  if (tokens.length >= 2) {
    const firstLower = tokens[0].toLowerCase();
    if (WORD_NUMBERS[firstLower] !== undefined) {
      tokens[0] = String(WORD_NUMBERS[firstLower]);
      q = tokens.join(" ");
    }
  }

  return q.trim();
}
