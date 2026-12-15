export const DEFAULT_CURRENCY = "INR";
export const DEFAULT_COUNTRY = "India";
export const DEFAULT_TIMEZONE = "Asia/Kolkata";

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
  AED: "AED ",
  SGD: "S$",
};

export function normalizeCurrencyCode(currency?: string | null): string {
  const code = (currency || DEFAULT_CURRENCY).trim().toUpperCase();
  return code || DEFAULT_CURRENCY;
}

export function getCurrencySymbol(currency?: string | null): string {
  const code = normalizeCurrencyCode(currency);
  return CURRENCY_SYMBOLS[code] ?? `${code} `;
}

export function getNumberLocale(currency?: string | null): string {
  return normalizeCurrencyCode(currency) === "INR" ? "en-IN" : "en-US";
}

/**
 * Centralized currency formatter defaulting to Indian Rupees (INR / ₹)
 * with Indian numbering system grouping (e.g. ₹250, ₹1,500, ₹25,000, ₹1,00,000).
 */
export function formatCurrency(
  amount: number,
  currency: string = DEFAULT_CURRENCY,
  options?: {
    minimumFractionDigits?: number;
    maximumFractionDigits?: number;
  }
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const code = normalizeCurrencyCode(currency);
  const locale = getNumberLocale(code);

  const roundedTwo = Math.round(safe * 100) / 100;
  const hasFraction = Math.abs(roundedTwo - Math.round(roundedTwo)) > 0.001;

  const maxDigits = options?.maximumFractionDigits ?? 2;
  const minDigits =
    options?.minimumFractionDigits ?? (hasFraction ? Math.min(2, maxDigits) : 0);

  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: minDigits,
      maximumFractionDigits: maxDigits,
    }).format(safe);
  } catch {
    const num = new Intl.NumberFormat(locale, {
      minimumFractionDigits: minDigits,
      maximumFractionDigits: maxDigits,
    }).format(safe);
    return `${getCurrencySymbol(code)}${num}`;
  }
}

export function formatNumberIN(
  value: number,
  currency: string = DEFAULT_CURRENCY,
  maximumFractionDigits = 2
): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat(getNumberLocale(currency), {
    maximumFractionDigits,
  }).format(safe);
}

/**
 * ASCII-safe currency formatter for PDF 1.4 Type1 Helvetica streams,
 * where Unicode ₹ is outside WinAnsi encoding.
 */
export function formatCurrencyAscii(
  amount: number,
  currency: string = DEFAULT_CURRENCY,
  decimals = 2
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const code = normalizeCurrencyCode(currency);
  const locale = getNumberLocale(code);
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
  const prefix = code === "INR" ? "Rs." : code;
  return `${prefix} ${formatted}`;
}

export function formatDateTimeIN(
  value: string | Date,
  timezone: string = DEFAULT_TIMEZONE
): string {
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return String(value);
  try {
    return d.toLocaleString("en-IN", {
      timeZone: timezone || DEFAULT_TIMEZONE,
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return d.toLocaleString("en-IN");
  }
}

export function formatTimeIN(
  value: string | Date,
  timezone: string = DEFAULT_TIMEZONE
): string {
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return String(value);
  try {
    return d.toLocaleTimeString("en-IN", {
      timeZone: timezone || DEFAULT_TIMEZONE,
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return d.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
}
