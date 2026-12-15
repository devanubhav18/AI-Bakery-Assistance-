import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeBillingCounter } from "@/lib/serializers";

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const counters = await prisma.billingCounter.findMany({
    where: { shopId: auth.session.activeShopId },
    orderBy: { createdAt: "asc" },
  });

  return Response.json({ counters: counters.map(serializeBillingCounter) });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as {
    name?: string;
    registerCode?: string;
    printerName?: string;
    paperWidthMm?: number;
    autoPrintReceipt?: boolean;
  };

  const name = body.name?.trim();
  const registerCode = body.registerCode?.trim().toUpperCase();
  if (!name || !registerCode) {
    return Response.json(
      { error: "Counter name and register code are required." },
      { status: 400 }
    );
  }

  const duplicate = await prisma.billingCounter.findUnique({
    where: { shopId_registerCode: { shopId, registerCode } },
  });
  if (duplicate) {
    return Response.json(
      { error: `Register code ${registerCode} already exists in this bakery.` },
      { status: 409 }
    );
  }

  const created = await prisma.billingCounter.create({
    data: {
      shopId,
      name,
      registerCode,
      printerName: body.printerName?.trim() || null,
      paperWidthMm: body.paperWidthMm === 58 ? 58 : 80,
      autoPrintReceipt: Boolean(body.autoPrintReceipt),
      isActive: true,
    },
  });

  return Response.json(
    { counter: serializeBillingCounter(created) },
    { status: 201 }
  );
}
