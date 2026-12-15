import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeBillingCounter } from "@/lib/serializers";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await params;
  const existing = await prisma.billingCounter.findFirst({
    where: { id, shopId: auth.session.activeShopId },
  });
  if (!existing) {
    return Response.json(
      { error: "Billing counter not found." },
      { status: 404 }
    );
  }

  const body = (await request.json()) as {
    name?: string;
    printerName?: string;
    paperWidthMm?: number;
    autoPrintReceipt?: boolean;
    isActive?: boolean;
  };

  const updated = await prisma.billingCounter.update({
    where: { id: existing.id },
    data: {
      name: body.name?.trim() || existing.name,
      printerName:
        body.printerName !== undefined
          ? body.printerName.trim() || null
          : existing.printerName,
      paperWidthMm:
        body.paperWidthMm === 58 || body.paperWidthMm === 80
          ? body.paperWidthMm
          : existing.paperWidthMm,
      autoPrintReceipt: body.autoPrintReceipt ?? existing.autoPrintReceipt,
      isActive: body.isActive ?? existing.isActive,
    },
  });

  return Response.json({ counter: serializeBillingCounter(updated) });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await params;
  const existing = await prisma.billingCounter.findFirst({
    where: { id, shopId: auth.session.activeShopId },
  });
  if (!existing) {
    return Response.json(
      { error: "Billing counter not found." },
      { status: 404 }
    );
  }

  await prisma.billingCounter.delete({ where: { id: existing.id } });
  return Response.json({ ok: true });
}
