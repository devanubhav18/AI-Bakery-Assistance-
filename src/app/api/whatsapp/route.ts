import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeWhatsAppConnection } from "@/lib/serializers";
import {
  disconnectWhatsAppConnection,
  getWhatsAppEmbeddedSignupConfig,
} from "@/lib/services/whatsapp";

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const conn = await prisma.whatsAppConnection.findUnique({ where: { shopId } });

  const cloudCfg = getWhatsAppEmbeddedSignupConfig({
    shopId,
    userId: auth.session.userId,
    mode: "CLOUD_API",
  });
  const coexistenceCfg = getWhatsAppEmbeddedSignupConfig({
    shopId,
    userId: auth.session.userId,
    mode: "COEXISTENCE_QR",
  });

  return Response.json({
    connection: conn ? serializeWhatsAppConnection(conn) : null,
    onboarding: {
      cloudApiConfigured: cloudCfg.configured,
      cloudMissingVars: cloudCfg.configured ? [] : cloudCfg.missingVars,
      coexistenceConfigured: coexistenceCfg.configured,
      coexistenceMissingVars: coexistenceCfg.configured
        ? []
        : coexistenceCfg.missingVars,
      coexistencePrerequisites: coexistenceCfg.prerequisites,
    },
  });
}

export async function DELETE() {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  await disconnectWhatsAppConnection(auth.session.activeShopId);
  return Response.json({ disconnected: true });
}
