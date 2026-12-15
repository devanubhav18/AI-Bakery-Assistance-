import crypto from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export type StorageProviderMode = "local" | "s3";

export interface StorageStatus {
  provider: StorageProviderMode;
  configured: boolean;
  persistentRecommended: boolean;
  missingVars: string[];
}

export function getStorageStatus(
  env: Record<string, string | undefined> = process.env
): StorageStatus {
  const mode: StorageProviderMode =
    env.STORAGE_PROVIDER?.trim().toLowerCase() === "s3" ? "s3" : "local";
  if (mode === "s3") {
    const missing = [
      "S3_BUCKET",
      "S3_REGION",
      "S3_ACCESS_KEY_ID",
      "S3_SECRET_ACCESS_KEY",
    ].filter((k) => !env[k]?.trim());
    return {
      provider: "s3",
      configured: missing.length === 0,
      persistentRecommended: true,
      missingVars: missing,
    };
  }
  return {
    provider: "local",
    configured: true,
    persistentRecommended: Boolean(env.UPLOADS_DIR?.trim()),
    missingVars: [],
  };
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function getSigV4Key(
  secretAccessKey: string,
  dateStamp: string,
  region: string,
  service: string
): Buffer {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  return hmacSha256(kService, "aws4_request");
}

async function uploadBufferToS3Compatible(params: {
  objectKey: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const bucket = process.env.S3_BUCKET!.trim();
  const region = process.env.S3_REGION?.trim() || "auto";
  const accessKeyId = process.env.S3_ACCESS_KEY_ID!.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY!.trim();
  const rawEndpoint =
    process.env.S3_ENDPOINT?.trim() || `https://s3.${region}.amazonaws.com`;

  const endpointUrl = new URL(rawEndpoint);
  const cleanKey = params.objectKey.replace(/^\/+/, "");
  const targetUrl = new URL(
    `${endpointUrl.origin.replace(/\/+$/, "")}/${bucket}/${cleanKey}`
  );

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(params.buffer);

  const canonicalHeaders =
    `content-type:${params.contentType}\n` +
    `host:${targetUrl.host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";

  const canonicalRequest = [
    "PUT",
    targetUrl.pathname,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const signingKey = getSigV4Key(secretAccessKey, dateStamp, region, "s3");
  const signature = crypto
    .createHmac("sha256", signingKey)
    .update(stringToSign, "utf8")
    .digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(targetUrl.toString(), {
    method: "PUT",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": params.contentType,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      Authorization: authorization,
    },
    body: new Uint8Array(params.buffer),
  });

  if (!res.ok) {
    throw new Error(`Object storage upload failed (HTTP ${res.status}).`);
  }

  const publicBase = process.env.S3_PUBLIC_BASE_URL?.trim();
  if (publicBase) {
    return `${publicBase.replace(/\/+$/, "")}/${cleanKey}`;
  }
  return targetUrl.toString();
}

export async function storeUploadedImage(params: {
  shopId: string;
  filename: string;
  buffer: Buffer;
  contentType: string;
}): Promise<{ url: string; provider: StorageProviderMode }> {
  const safeTenantDir = params.shopId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeFile = path.basename(params.filename);
  const status = getStorageStatus();

  if (status.provider === "s3") {
    if (!status.configured) {
      throw new Error(
        `Object storage misconfigured; missing: ${status.missingVars.join(", ")}`
      );
    }
    const url = await uploadBufferToS3Compatible({
      objectKey: `uploads/${safeTenantDir}/${safeFile}`,
      buffer: params.buffer,
      contentType: params.contentType,
    });
    return { url, provider: "s3" };
  }

  const baseDir =
    process.env.UPLOADS_DIR?.trim() ||
    path.join(process.cwd(), "public", "uploads");
  const uploadDir = path.join(/*turbopackIgnore: true*/ baseDir, safeTenantDir);
  await mkdir(uploadDir, { recursive: true });
  await writeFile(
    path.join(/*turbopackIgnore: true*/ uploadDir, safeFile),
    params.buffer
  );

  return {
    url: `/uploads/${safeTenantDir}/${safeFile}`,
    provider: "local",
  };
}
