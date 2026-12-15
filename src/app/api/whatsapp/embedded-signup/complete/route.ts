import { requireApiSession } from "@/lib/auth";
import { verifyHmacState } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { serializeWhatsAppConnection } from "@/lib/serializers";
import { completeWhatsAppEmbeddedSignup } from "@/lib/services/whatsapp";
import type { WhatsAppOnboardingMode } from "@/types/database";

type WaSignupState = {
  shopId: string;
  userId: string;
  mode: WhatsAppOnboardingMode;
  exp: number;
};

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await request.json()) as {
    code?: string;
    state?: string;
    wabaId?: string;
    phoneNumberId?: string;
    businessId?: string;
    mode?: WhatsAppOnboardingMode;
  };

  if (!body.code?.trim()) {
    return Response.json(
      { error: "Authorization code from Meta Embedded Signup is required." },
      { status: 400 }
    );
  }

  if (body.state) {
    const parsedState = verifyHmacState<WaSignupState>(body.state);
    if (
      !parsedState ||
      parsedState.shopId !== auth.session.activeShopId ||
      parsedState.userId !== auth.session.userId ||
      parsedState.exp < Math.floor(Date.now() / 1000)
    ) {
      return Response.json(
        { error: "Embedded Signup state token is invalid or expired." },
        { status: 400 }
      );
    }
  }

  const result = await completeWhatsAppEmbeddedSignup({
    shopId: auth.session.activeShopId,
    code: body.code.trim(),
    wabaId: body.wabaId?.trim(),
    phoneNumberId: body.phoneNumberId?.trim(),
    businessId: body.businessId?.trim(),
    mode:
      body.mode === "COEXISTENCE_QR" ? "COEXISTENCE_QR" : "CLOUD_API",
  });

  if (!result.ok) {
    return Response.json({ ok: false, error: result.error }, { status: 502 });
  }

  const conn = await prisma.whatsAppConnection.findUnique({
    where: { shopId: auth.session.activeShopId },
  });

  return Response.json({
    ok: true,
    coexistenceActive: result.coexistenceActive,
    displayPhoneNumber: result.displayPhoneNumber,
    connection: conn ? serializeWhatsAppConnection(conn) : null,
  });
}
