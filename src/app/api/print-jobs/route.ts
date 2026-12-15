import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializePrintJob } from "@/lib/serializers";

export async function GET() {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const jobs = await prisma.printJob.findMany({
    where: { shopId: auth.session.activeShopId },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return Response.json({ jobs: jobs.map(serializePrintJob) });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as {
    printerId?: string;
    printerName?: string;
    invoiceId?: string;
    orderId?: string;
    documentType?: "INVOICE_RECEIPT" | "KITCHEN_TICKET" | "PACKING_SLIP" | "TEST_PAGE";
    paperSize?: "58MM" | "80MM" | "A4";
    connectionType?: string;
    title?: string;
    status?: "PENDING" | "QUEUED_FOR_BRIDGE" | "COMPLETED" | "FAILED";
    isReprint?: boolean;
    dedupeKey?: string;
    errorMessage?: string;
    printableHtml?: string;
    escPosBase64?: string;
  };

  if (!body.documentType || !body.title?.trim()) {
    return Response.json(
      { error: "documentType and title are required." },
      { status: 400 }
    );
  }

  const dedupeKey = body.dedupeKey?.trim() || undefined;
  if (dedupeKey && !body.isReprint) {
    const existingDup = await prisma.printJob.findFirst({
      where: { shopId, dedupeKey },
    });
    if (existingDup) {
      return Response.json({
        job: serializePrintJob(existingDup),
        deduplicated: true,
      });
    }
  }

  // Verify tenant ownership of printer / invoice / order if supplied
  let resolvedPrinter: {
    id: string;
    name: string;
    connectionType: string;
    paperSize: string;
  } | null = null;

  if (body.printerId?.trim()) {
    resolvedPrinter = await prisma.printerProfile.findFirst({
      where: { id: body.printerId.trim(), shopId },
      select: { id: true, name: true, connectionType: true, paperSize: true },
    });
    if (!resolvedPrinter) {
      return Response.json(
        { error: "Selected printer not found in this bakery." },
        { status: 404 }
      );
    }
  }

  if (body.invoiceId?.trim()) {
    const inv = await prisma.invoice.findFirst({
      where: { id: body.invoiceId.trim(), shopId },
      select: { id: true, status: true },
    });
    if (!inv) {
      return Response.json(
        { error: "Invoice not found in this bakery." },
        { status: 404 }
      );
    }
  }

  if (body.orderId?.trim()) {
    const ord = await prisma.order.findFirst({
      where: { id: body.orderId.trim(), shopId },
      select: { id: true },
    });
    if (!ord) {
      return Response.json(
        { error: "Order not found in this bakery." },
        { status: 404 }
      );
    }
  }

  const initialStatus =
    body.status === "COMPLETED" ||
    body.status === "FAILED" ||
    body.status === "QUEUED_FOR_BRIDGE"
      ? body.status
      : "PENDING";

  const job = await prisma.printJob.create({
    data: {
      shopId,
      printerId: resolvedPrinter?.id ?? null,
      printerName:
        resolvedPrinter?.name || body.printerName?.trim() || "Browser / OS Print",
      invoiceId: body.invoiceId?.trim() || null,
      orderId: body.orderId?.trim() || null,
      documentType: body.documentType,
      paperSize: body.paperSize || resolvedPrinter?.paperSize || "80MM",
      connectionType:
        body.connectionType || resolvedPrinter?.connectionType || "BROWSER",
      title: body.title.trim(),
      status: initialStatus,
      attempts: 1,
      isReprint: Boolean(body.isReprint),
      dedupeKey: body.isReprint ? null : dedupeKey || null,
      errorMessage: body.errorMessage?.trim() || null,
      printableHtml: body.printableHtml?.slice(0, 60000) || null,
      escPosBase64: body.escPosBase64?.slice(0, 40000) || null,
      createdByUserId: auth.session.userId,
      createdByName: auth.session.fullName,
      completedAt: initialStatus === "COMPLETED" ? new Date() : null,
    },
  });

  if (resolvedPrinter && (initialStatus === "COMPLETED" || initialStatus === "FAILED")) {
    await prisma.printerProfile
      .update({
        where: { id: resolvedPrinter.id },
        data: {
          status: initialStatus === "COMPLETED" ? "READY" : "ERROR",
          lastTestedAt: new Date(),
          lastError:
            initialStatus === "FAILED" ? body.errorMessage?.trim() || "Print failed" : null,
        },
      })
      .catch(() => {});
  }

  return Response.json({ job: serializePrintJob(job) }, { status: 201 });
}
