import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializePrinterProfile } from "@/lib/serializers";

const VALID_ROLES = new Set(["COUNTER", "KITCHEN", "PACKING", "OFFICE", "GENERAL"]);
const VALID_CONNECTIONS = new Set([
  "USB",
  "LAN_ETHERNET",
  "WIFI",
  "BLUETOOTH",
  "OS_SYSTEM",
  "BROWSER",
]);
const VALID_PAPERS = new Set(["58MM", "80MM", "A4"]);

export async function GET() {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const printers = await prisma.printerProfile.findMany({
    where: { shopId: auth.session.activeShopId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });

  return Response.json({ printers: printers.map(serializePrinterProfile) });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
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
    copies?: number;
  };

  const name = body.name?.trim();
  if (!name) {
    return Response.json({ error: "Printer name is required." }, { status: 400 });
  }

  const printerRole = VALID_ROLES.has(body.printerRole || "")
    ? body.printerRole!
    : "COUNTER";
  const connectionType = VALID_CONNECTIONS.has(body.connectionType || "")
    ? body.connectionType!
    : "BROWSER";
  const paperSize = VALID_PAPERS.has(body.paperSize || "")
    ? body.paperSize!
    : "80MM";

  if (
    (connectionType === "LAN_ETHERNET" || connectionType === "WIFI") &&
    body.ipAddress?.trim() &&
    !/^[0-9a-zA-Z.:_-]+$/.test(body.ipAddress.trim())
  ) {
    return Response.json({ error: "Invalid IP address or hostname." }, { status: 400 });
  }

  const requiresBridge =
    typeof body.requiresBridge === "boolean"
      ? body.requiresBridge
      : connectionType === "LAN_ETHERNET" || connectionType === "WIFI";

  // Check if an online bridge already exists for this tenant before computing initial honest status
  const onlineBridgeCount = await prisma.printerBridgeDevice.count({
    where: { shopId, status: "ONLINE" },
  });

  const initialStatus =
    connectionType === "BROWSER" || connectionType === "OS_SYSTEM"
      ? "UNVERIFIED"
      : requiresBridge && onlineBridgeCount === 0
        ? "BRIDGE_REQUIRED"
        : "UNVERIFIED";

  const created = await prisma.$transaction(async (tx) => {
    const existingCount = await tx.printerProfile.count({ where: { shopId } });
    const makeDefault = Boolean(body.isDefault) || existingCount === 0;
    if (makeDefault) {
      await tx.printerProfile.updateMany({
        where: { shopId, isDefault: true },
        data: { isDefault: false },
      });
    }

    return tx.printerProfile.create({
      data: {
        shopId,
        name,
        printerRole,
        connectionType,
        paperSize,
        ipAddress: body.ipAddress?.trim() || null,
        port:
          body.port !== undefined && Number(body.port) > 0
            ? Math.round(Number(body.port))
            : connectionType === "LAN_ETHERNET" || connectionType === "WIFI"
              ? 9100
              : null,
        deviceIdentifier: body.deviceIdentifier?.trim() || null,
        vendorId: body.vendorId?.trim() || null,
        productId: body.productId?.trim() || null,
        driverOrAppNote: body.driverOrAppNote?.trim() || null,
        requiresBridge,
        isDefault: makeDefault,
        isActive: true,
        status: initialStatus,
        copies: Math.max(1, Math.min(5, Math.round(Number(body.copies) || 1))),
      },
    });
  });

  return Response.json({ printer: serializePrinterProfile(created) }, { status: 201 });
}
