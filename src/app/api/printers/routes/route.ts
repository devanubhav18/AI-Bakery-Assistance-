import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializePrinterRoutingRule } from "@/lib/serializers";

export async function GET() {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const routes = await prisma.printerRoutingRule.findMany({
    where: { shopId: auth.session.activeShopId },
    include: { printer: { select: { name: true } } },
    orderBy: [{ priority: "asc" }, { createdAt: "desc" }],
  });

  return Response.json({ routes: routes.map(serializePrinterRoutingRule) });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as {
    printerId?: string;
    documentType?: "INVOICE_RECEIPT" | "KITCHEN_TICKET" | "PACKING_SLIP";
    orderSource?: "ALL" | "POS" | "WEBSITE" | "WHATSAPP" | "INSTAGRAM";
    categoryId?: string;
    priority?: number;
    copies?: number;
  };

  if (!body.printerId || !body.documentType) {
    return Response.json(
      { error: "Target printer and document type are required." },
      { status: 400 }
    );
  }

  const printer = await prisma.printerProfile.findFirst({
    where: { id: body.printerId, shopId },
  });
  if (!printer) {
    return Response.json(
      { error: "Referenced printer does not belong to this bakery." },
      { status: 404 }
    );
  }

  if (body.categoryId?.trim()) {
    const cat = await prisma.category.findFirst({
      where: { id: body.categoryId.trim(), shopId },
    });
    if (!cat) {
      return Response.json(
        { error: "Referenced category does not belong to this bakery." },
        { status: 404 }
      );
    }
  }

  const created = await prisma.printerRoutingRule.create({
    data: {
      shopId,
      printerId: printer.id,
      documentType: body.documentType,
      orderSource: body.orderSource || "ALL",
      categoryId: body.categoryId?.trim() || null,
      priority: Math.max(1, Math.min(999, Math.round(Number(body.priority) || 10))),
      copies: Math.max(1, Math.min(5, Math.round(Number(body.copies) || 1))),
      isActive: true,
    },
    include: { printer: { select: { name: true } } },
  });

  return Response.json({ route: serializePrinterRoutingRule(created) }, { status: 201 });
}

export async function DELETE(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return Response.json({ error: "Missing routing rule id." }, { status: 400 });
  }

  const existing = await prisma.printerRoutingRule.findFirst({
    where: { id, shopId: auth.session.activeShopId },
  });
  if (!existing) {
    return Response.json({ error: "Routing rule not found." }, { status: 404 });
  }

  await prisma.printerRoutingRule.delete({ where: { id } });
  return Response.json({ deleted: true });
}
