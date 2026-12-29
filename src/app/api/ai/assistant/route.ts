import { requireApiSession } from "@/lib/auth";
import { checkBackendAiEntitlement } from "@/lib/membership";
import { generateBakeryAiReply } from "@/lib/services/ai-assistant";

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as {
    message?: string;
    enforceMembership?: boolean;
  };
  const message = body.message?.trim();
  if (!message) {
    return Response.json(
      { error: "A customer message is required." },
      { status: 400 }
    );
  }

  const entitlement = await checkBackendAiEntitlement(shopId);
  if (body.enforceMembership !== false && !entitlement.entitledForAi) {
    return Response.json(
      {
        configured: Boolean(
          process.env.GROQ_API_KEY?.trim() ||
            process.env.OPENAI_API_KEY?.trim() ||
            process.env.AI_API_KEY?.trim()
        ),
        entitled: false,
        error:
          entitlement.reason ||
          "Active Pro or Enterprise membership entitlement required for AI Assistant.",
      },
      { status: 403 }
    );
  }

  const result = await generateBakeryAiReply({
    shopId,
    customerMessage: message,
    channel: "TEST_SANDBOX",
    enforceMembership: body.enforceMembership !== false,
  });

  if (!result.configured) {
    return Response.json(
      {
        configured: false,
        entitled: result.entitled,
        providerUsed: result.providerUsed,
        configMode: result.configMode,
        modelUsed: result.modelUsed,
        errorCategory: result.errorCategory,
        error: result.error,
      },
      { status: 503 }
    );
  }

  if (result.error) {
    const errStatus =
      result.errorCategory === "INVALID_KEY"
        ? 401
        : result.blockedReason
          ? 429
          : 502;
    return Response.json(
      {
        configured: true,
        entitled: result.entitled,
        providerUsed: result.providerUsed,
        configMode: result.configMode,
        modelUsed: result.modelUsed,
        errorCategory: result.errorCategory,
        error: result.error,
      },
      { status: errStatus }
    );
  }

  return Response.json({
    configured: true,
    entitled: result.entitled,
    reply: result.reply,
    mediaAttachments: result.mediaAttachments ?? [],
    customCakeIntentDetected: result.customCakeIntentDetected,
    humanHandoverRequested: result.humanHandoverRequested,
    priceApprovalRequired: result.priceApprovalRequired,
    extractedCakeDraft: result.extractedCakeDraft,
    providerUsed: result.providerUsed,
    configMode: result.configMode,
    modelUsed: result.modelUsed,
    visionSupported: result.visionSupported,
    toolCallingSupported: result.toolCallingSupported,
    usedFallback: result.usedFallback,
    usage: result.usage,
  });
}
