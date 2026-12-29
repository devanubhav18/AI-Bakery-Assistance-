import path from "node:path";

export type ResolvedWhatsAppMedia =
  | { ok: true; mode: "REMOTE_HTTPS"; url: string }
  | {
      ok: true;
      mode: "LOCAL_FILE";
      filePath: string;
      mimeType: "image/jpeg" | "image/png";
      filename: string;
    }
  | { ok: false; reason: string };

/**
 * Resolves a product image URL into either an accessible public HTTPS link or
 * a validated local JPG/PNG file ready for Meta WhatsApp Media Upload API.
 * Never substitutes generated/placeholder images for missing or invalid photos.
 */
export function resolveWhatsAppMediaSource(
  rawUrl?: string | null
): ResolvedWhatsAppMedia {
  const val = (rawUrl || "").trim();
  if (!val) {
    return { ok: false, reason: "Missing product image URL." };
  }

  const lower = val.toLowerCase();
  if (lower.endsWith(".svg") || lower.includes(".svg?")) {
    return {
      ok: false,
      reason:
        "SVG placeholder graphics are not sent as WhatsApp product photos (Meta WhatsApp requires JPG or PNG).",
    };
  }

  const resolveLocalAsset = (prefix: string, defaultBase: string): ResolvedWhatsAppMedia => {
    const rel = val.slice(prefix.length);
    const baseDir = path.resolve(/*turbopackIgnore: true*/ defaultBase);
    const resolved = path.resolve(/*turbopackIgnore: true*/ baseDir, rel);
    if (!resolved.startsWith(baseDir + path.sep)) {
      return { ok: false, reason: "Invalid local image path." };
    }
    const ext = path.extname(resolved).toLowerCase();
    if (ext === ".jpg" || ext === ".jpeg") {
      return {
        ok: true,
        mode: "LOCAL_FILE",
        filePath: resolved,
        mimeType: "image/jpeg",
        filename: path.basename(resolved),
      };
    }
    if (ext === ".png") {
      return {
        ok: true,
        mode: "LOCAL_FILE",
        filePath: resolved,
        mimeType: "image/png",
        filename: path.basename(resolved),
      };
    }
    return {
      ok: false,
      reason: `Unsupported local image format (${ext || "unknown"}) for WhatsApp. Use JPG or PNG.`,
    };
  };

  if (val.startsWith("/uploads/")) {
    return resolveLocalAsset(
      "/uploads/",
      process.env.UPLOADS_DIR?.trim() ||
        path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "uploads")
    );
  }

  if (val.startsWith("/images/universal/")) {
    return resolveLocalAsset(
      "/images/universal/",
      path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "images", "universal")
    );
  }

  try {
    const parsed = new URL(val);
    if (parsed.protocol !== "https:") {
      return {
        ok: false,
        reason:
          "WhatsApp Cloud API requires an accessible HTTPS image URL or local uploaded JPG/PNG.",
      };
    }
    if (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1"
    ) {
      return {
        ok: false,
        reason: "Localhost image URLs are not reachable by Meta servers.",
      };
    }
    return { ok: true, mode: "REMOTE_HTTPS", url: parsed.toString() };
  } catch {
    return { ok: false, reason: "Invalid product image URL." };
  }
}
