import crypto from "node:crypto";
import { getSession } from "@/lib/auth";
import { createErrorId, createRequestId, recordSystemEvent } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rateLimit";
import { storeUploadedImage } from "@/lib/storage";

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const MAX_BYTES = 4 * 1024 * 1024; // 4 MB

function hasValidImageMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 12) return false;
  if (mimeType === "image/jpeg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }
  if (mimeType === "image/webp") {
    return (
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const rl = await checkRateLimitDistributed({
      key: `upload:${getClientIp(request)}`,
      maxRequests: 25,
      windowMs: 5 * 60 * 1000,
    });
    if (!rl.allowed) {
      return Response.json(
        { error: `Too many uploads. Try again in ${rl.retryAfterSec}s.` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const shopSlug = formData.get("shopSlug");

    const session = await getSession();
    let targetShopId: string | null = session?.activeShopId ?? null;

    if (!targetShopId && typeof shopSlug === "string" && shopSlug.trim()) {
      const shop = await prisma.shop.findUnique({
        where: { slug: shopSlug.trim() },
        select: {
          id: true,
          isActive: true,
          publicIntakeEnabled: true,
          miniSiteEnabled: true,
        },
      });
      if (
        shop &&
        shop.isActive &&
        (shop.publicIntakeEnabled || shop.miniSiteEnabled)
      ) {
        targetShopId = shop.id;
      }
    }

    if (!targetShopId) {
      return Response.json(
        { error: "Authentication or valid active shopSlug is required for uploads." },
        { status: 401 }
      );
    }

    if (!(file instanceof File)) {
      return Response.json(
        { error: "Image file is required." },
        { status: 400 }
      );
    }

    const ext = ALLOWED_TYPES[file.type];
    if (!ext) {
      await recordSystemEvent({
        level: "WARN",
        category: "AUTH",
        shopId: targetShopId,
        summary: "Blocked disallowed upload MIME type",
        detail: { mime: file.type, ip: getClientIp(request) },
      });
      return Response.json(
        { error: "Only JPG, PNG, and WebP images are supported." },
        { status: 400 }
      );
    }

    if (file.size > MAX_BYTES) {
      return Response.json(
        { error: "Image must be 4 MB or smaller." },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    if (!hasValidImageMagicBytes(buffer, file.type)) {
      await recordSystemEvent({
        level: "WARN",
        category: "AUTH",
        shopId: targetShopId,
        summary: "Blocked suspicious file upload with forged image magic bytes",
        detail: { claimedMime: file.type, ip: getClientIp(request) },
      });
      return Response.json(
        {
          error:
            "Uploaded file signature does not match a valid JPG, PNG, or WebP image.",
        },
        { status: 400 }
      );
    }
    const filename = `${crypto.randomUUID()}${ext}`;
    const stored = await storeUploadedImage({
      shopId: targetShopId,
      filename,
      buffer,
      contentType: file.type,
    });

    return Response.json(
      { url: stored.url, storageProvider: stored.provider },
      { status: 201, headers: { "x-request-id": requestId } }
    );
  } catch (error) {
    const errorId = createErrorId();
    await recordSystemEvent({
      level: "ERROR",
      category: "API",
      requestId,
      errorId,
      summary: "Upload storage failed",
      detail: {
        message: error instanceof Error ? error.message : "Unknown upload error",
      },
    });
    return Response.json(
      { error: "Failed to save uploaded image.", requestId, errorId },
      { status: 500, headers: { "x-request-id": requestId } }
    );
  }
}
