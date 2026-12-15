import crypto from "node:crypto";
import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializePrinterBridgeDevice } from "@/lib/serializers";

export async function GET() {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const bridges = await prisma.printerBridgeDevice.findMany({
    where: { shopId: auth.session.activeShopId },
    orderBy: { createdAt: "desc" },
  });

  return Response.json({
    bridges: bridges.map(serializePrinterBridgeDevice),
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as { name?: string };
  const name = body.name?.trim();
  if (!name) {
    return Response.json(
      { error: "Bridge computer/device name is required." },
      { status: 400 }
    );
  }

  // Generate high-entropy bridge pairing token; only SHA-256 hash is stored!
  const rawToken = `abp_bridge_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const tokenPrefix = rawToken.slice(0, 18);

  const device = await prisma.printerBridgeDevice.create({
    data: {
      shopId,
      name,
      tokenHash,
      tokenPrefix,
      status: "PAIRED",
    },
  });

  return Response.json(
    {
      bridge: serializePrinterBridgeDevice(device),
      // Plaintext secret is returned ONLY once on creation and never retrievable again
      pairingSecret: rawToken,
    },
    { status: 201 }
  );
}

export async function DELETE(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return Response.json({ error: "Bridge ID is required." }, { status: 400 });
  }

  const existing = await prisma.printerBridgeDevice.findFirst({
    where: { id, shopId: auth.session.activeShopId },
  });
  if (!existing) {
    return Response.json({ error: "Bridge device not found." }, { status: 404 });
  }

  await prisma.printerBridgeDevice.delete({ where: { id } });
  return Response.json({ deleted: true });
}
