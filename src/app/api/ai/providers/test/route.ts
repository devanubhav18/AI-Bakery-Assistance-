import {
  getOrInitPlatformAiConfig,
  getProviderDescriptor,
  isValidAiProvider,
  testAiProviderConnection,
} from "@/lib/ai/providers";
import { recordSecurityAudit } from "@/lib/audit";
import { requireApiSession } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { checkRateLimitDistributed } from "@/lib/rateLimit";
import { serializePlatformAiConfig, serializeShop } from "@/lib/serializers";

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const rate = await checkRateLimitDistributed({
    key: `ai:test:${shopId}`,
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return Response.json(
      {
        error: `Too many connection tests. Try again in ${rate.retryAfterSeconds}s.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      }
    );
  }

  const body = (await request.json()) as {
    scope?: "PLATFORM" | "TENANT";
    provider?: string;
    model?: string;
    apiKey?: string;
    customEndpoint?: string;
  };

  const scope = body.scope === "PLATFORM" ? "PLATFORM" : "TENANT";
  if (scope === "PLATFORM" && !auth.session.isPlatformAdmin) {
    return Response.json(
      { error: "Only the Platform Administrator can test Platform AI credentials." },
      { status: 403 }
    );
  }

  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) {
    return Response.json({ error: "Shop not found." }, { status: 404 });
  }

  const platformRow =
    scope === "PLATFORM" ? await getOrInitPlatformAiConfig() : null;

  const baseProvider =
    body.provider && isValidAiProvider(body.provider)
      ? body.provider
      : scope === "PLATFORM"
        ? isValidAiProvider(platformRow?.provider)
          ? platformRow!.provider
          : "openai"
        : isValidAiProvider(shop.aiProvider)
          ? shop.aiProvider
          : "openai";

  const desc = getProviderDescriptor(baseProvider);
  const model =
    body.model?.trim() ||
    (scope === "PLATFORM" ? platformRow?.model : shop.aiModel) ||
    desc.models[0].id;

  const storedKey =
    scope === "PLATFORM"
      ? decryptSecret(platformRow?.apiKeyEnc)
      : decryptSecret(shop.aiApiKeyEnc);
  const effectiveKey = body.apiKey?.trim() || storedKey;
  const endpoint =
    body.customEndpoint !== undefined
      ? body.customEndpoint.trim() || null
      : scope === "PLATFORM"
        ? platformRow?.customEndpoint
        : shop.aiCustomEndpoint;

  const result = await testAiProviderConnection({
    provider: baseProvider,
    model,
    apiKey: effectiveKey,
    customEndpoint: endpoint,
  });

  const now = new Date();
  await recordSecurityAudit({
    shopId,
    actorUserId: auth.session.userId,
    actorRole: auth.session.role,
    action: "PROVIDER_TEST",
    summary: `${scope} connection test (${baseProvider}/${model}) -> ${result.statusCategory} (${result.latencyMs}ms)`,
    status: result.ok ? "OK" : "ERROR",
  });
  if (scope === "PLATFORM") {
    const updatedPlatform = await prisma.platformAiConfig.update({
      where: { id: "default" },
      data: {
        lastTestedAt: now,
        lastTestStatus: result.statusCategory,
        lastTestError: result.error ?? null,
      },
    });
    return Response.json(
      {
        ...result,
        platformConfig: serializePlatformAiConfig(updatedPlatform),
      },
      { status: result.ok ? 200 : result.statusCategory === "INVALID_KEY" ? 401 : 502 }
    );
  }

  const updatedShop = await prisma.shop.update({
    where: { id: shopId },
    data: {
      aiLastTestedAt: now,
      aiLastTestStatus: result.statusCategory,
      aiLastTestError: result.error ?? null,
    },
  });

  return Response.json(
    {
      ...result,
      shop: serializeShop(updatedShop),
    },
    { status: result.ok ? 200 : result.statusCategory === "INVALID_KEY" ? 401 : 502 }
  );
}
