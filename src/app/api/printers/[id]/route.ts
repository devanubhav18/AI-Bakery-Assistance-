import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializePrinterProfile } from "@/lib/serializers";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const { id } = await params;

  const existing = await prisma.printerProfile.findFirst({
    where: { id, shopId },
  });
  if (!existing) {
    return Response.json({ error: "Printer not found in this bakery." }, { status: 404 });
  }

  const body = (await request.json()) as {
    name?: string;
    printerRole?: string;
    connectionType?: string;
    paperSize?: string;
    ipAddress?: string;
    port?: number;
    deviceIdentifier?: string;
    vendorId?: string;
    productId?: string;
    driverOrAppNote?: string;
    requiresBridge?: boolean;
    isDefault?: boolean;
    isActive?: boolean;
    status?: string;
    copies?: number;
    lastError?: string | null;
  };

  const nextConn = body.connectionType ?? existing.connectionType;
  const nextRequiresBridge =
    typeof body.requiresBridge === "boolean"
      ? body.requiresBridge
      : nextConn === "LAN_ETHERNET" || nextConn === "WIFI";

  const updated = await prisma.$transaction(async (tx) => {
    if (body.isDefault === true) {
      await tx.printerProfile.updateMany({
        where: { shopId, isDefault: true },
        data: { isDefault: false },
      });
    }

    return tx.printerProfile.update({
      where: { id },
      data: {
        name: body.name !== undefined ? body.name.trim() || existing.name : existing.name,
        printerRole: body.printerRole ?? existing.printerRole,
        connectionType: nextConn,
        paperSize: body.paperSize ?? existing.paperSize,
        ipAddress:
          body.ipAddress !== undefined
            ? body.ipAddress.trim() || null
            : existing.ipAddress,
        port:
          body.port !== undefined && Number(body.port) > 0
            ? Math.round(Number(body.port))
            : existing.port,
        deviceIdentifier:
          body.deviceIdentifier !== undefined
            ? body.deviceIdentifier.trim() || null
            : existing.deviceIdentifier,
        vendorId:
          body.vendorId !== undefined
            ? body.vendorId.trim() || null
            : existing.vendorId,
        productId:
          body.productId !== undefined
            ? body.productId.trim() || null
            : existing.productId,
        driverOrAppNote:
          body.driverOrAppNote !== undefined
            ? body.driverOrAppNote.trim() || null
            : existing.driverOrAppNote,
        requiresBridge: nextRequiresBridge,
        isDefault:
          typeof body.isDefault === "boolean" ? body.isDefault : existing.isDefault,
        isActive:
          typeof body.isActive === "boolean" ? body.isActive : existing.isActive,
        status: body.status ?? existing.status,
        copies:
          body.copies !== undefined
            ? Math.max(1, Math.min(5, Math.round(Number(body.copies) || 1)))
            : existing.copies,
        lastError:
          body.lastError !== undefined ? body.lastError : existing.lastError,
      },
    });
  });

  return Response.json({ printer: serializePrinterProfile(updated) });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const { id } = await params;

  const existing = await prisma.printerProfile.findFirst({
    where: { id, shopId },
  });
  if (!existing) {
    return Response.json({ error: "Printer not found in this bakery." }, { status: 404 });
  }

  await prisma.printerProfile.delete({ where: { id } });

  if (existing.isDefault) {
    const nextFirst = await prisma.printerProfile.findFirst({
      where: { shopId, isActive: true },
      orderBy: { createdAt: "asc" },
    });
    if (nextFirst) {
      await prisma.printerProfile.update({
        where: { id: nextFirst.id },
        data: { isDefault: true },
      });
    }
  }

  return Response.json({ deleted: true });
}
