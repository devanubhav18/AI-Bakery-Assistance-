import { requireApiSession } from "@/lib/auth";
import { getWhatsAppEmbeddedSignupConfig } from "@/lib/services/whatsapp";
import type { WhatsAppOnboardingMode } from "@/types/database";

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  let mode: WhatsAppOnboardingMode = "CLOUD_API";
  try {
    const body = (await request.json()) as { mode?: WhatsAppOnboardingMode };
    if (body.mode === "COEXISTENCE_QR") {
      mode = "COEXISTENCE_QR";
    }
  } catch {
    // default CLOUD_API
  }

  const cfg = getWhatsAppEmbeddedSignupConfig({
    shopId: auth.session.activeShopId,
    userId: auth.session.userId,
    mode,
  });

  if (!cfg.configured) {
    return Response.json(
      {
        configured: false,
        mode,
        error: cfg.error,
        missingVars: cfg.missingVars,
        prerequisites: cfg.prerequisites,
      },
      { status: 503 }
    );
  }

  return Response.json(cfg);
}
