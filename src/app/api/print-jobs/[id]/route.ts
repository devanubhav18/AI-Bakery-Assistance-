import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializePrintJob } from "@/lib/serializers";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const { id } = await params;

  const existing = await prisma.printJob.findFirst({
    where: { id, shopId },
  });
  if (!existing) {
    return Response.json(
      { error: "Print job not found in this bakery." },
      { status: 404 }
    );
  }

  const body = (await request.json()) as {
    action?: "RETRY" | "CANCEL" | "MARK_COMPLETED" | "MARK_FAILED";
    errorMessage?: string;
    nextStatus?: "QUEUED_FOR_BRIDGE" | "COMPLETED" | "FAILED";
  };

  if (body.action === "CANCEL") {
    if (existing.status === "COMPLETED") {
      return Response.json(
        { error: "Completed print jobs cannot be cancelled." },
        { status: 400 }
      );
    }
    const cancelled = await prisma.printJob.update({
      where: { id },
      data: { status: "CANCELLED" },
    });
    return Response.json({ job: serializePrintJob(cancelled) });
  }

  if (body.action === "RETRY") {
    const nextStatus =
      body.nextStatus ||
      (existing.connectionType === "LAN_ETHERNET" ||
      existing.connectionType === "WIFI"
        ? "QUEUED_FOR_BRIDGE"
        : "PENDING");
    const retried = await prisma.printJob.update({
      where: { id },
      data: {
        status: nextStatus,
        attempts: { increment: 1 },
        errorMessage:
          nextStatus === "FAILED"
            ? body.errorMessage?.trim() || existing.errorMessage
            : null,
        completedAt: nextStatus === "COMPLETED" ? new Date() : null,
      },
    });
    return Response.json({ job: serializePrintJob(retried) });
  }

  if (body.action === "MARK_COMPLETED" || body.action === "MARK_FAILED") {
    const isOk = body.action === "MARK_COMPLETED";
    const updated = await prisma.printJob.update({
      where: { id },
      data: {
        status: isOk ? "COMPLETED" : "FAILED",
        completedAt: isOk ? new Date() : null,
        errorMessage: isOk
          ? null
          : body.errorMessage?.trim() || "Print failed.",
      },
    });
    if (existing.printerId) {
      await prisma.printerProfile
        .update({
          where: { id: existing.printerId },
          data: {
            status: isOk ? "READY" : "ERROR",
            lastTestedAt: new Date(),
            lastError: isOk
              ? null
              : body.errorMessage?.trim() || "Print failed.",
          },
        })
        .catch(() => {});
    }
    return Response.json({ job: serializePrintJob(updated) });
  }

  return Response.json({ error: "Unsupported print job action." }, { status: 400 });
}
