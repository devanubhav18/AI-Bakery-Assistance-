import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { serializePrintJob } from "@/lib/serializers";

async function authenticateBridge(request: Request) {
  const authHeader = request.headers.get("authorization") || "";
  const xToken = request.headers.get("x-bridge-token") || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : xToken.trim();

  if (!token) return null;
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  return prisma.printerBridgeDevice.findUnique({ where: { tokenHash } });
}

/**
 * Local Print Bridge heartbeat + job polling endpoint (strictly shopId-isolated
 * via verified SHA-256 bridge token).
 */
export async function POST(request: Request) {
  const bridge = await authenticateBridge(request);
  if (!bridge) {
    return Response.json(
      { error: "Unauthorized print bridge token." },
      { status: 401 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    hostPlatform?: string;
    reportedPrinters?: { name: string; connection?: string; status?: string }[];
  };

  await prisma.printerBridgeDevice.update({
    where: { id: bridge.id },
    data: {
      status: "ONLINE",
      lastSeenAt: new Date(),
      hostPlatform: body.hostPlatform?.trim() || bridge.hostPlatform,
      reportedPrintersJson: Array.isArray(body.reportedPrinters)
        ? JSON.stringify(body.reportedPrinters.slice(0, 30))
        : bridge.reportedPrintersJson,
    },
  });

  const pendingJobs = await prisma.printJob.findMany({
    where: {
      shopId: bridge.shopId,
      status: "QUEUED_FOR_BRIDGE",
    },
    orderBy: { createdAt: "asc" },
    take: 20,
  });

  return Response.json({
    shopId: bridge.shopId,
    bridgeId: bridge.id,
    jobs: pendingJobs.map(serializePrintJob),
  });
}

/**
 * Bridge job completion/failure callback. Verifies strict shopId ownership
 * and never alters invoices or payments when printing fails.
 */
export async function PATCH(request: Request) {
  const bridge = await authenticateBridge(request);
  if (!bridge) {
    return Response.json(
      { error: "Unauthorized print bridge token." },
      { status: 401 }
    );
  }

  const body = (await request.json()) as {
    jobId?: string;
    status?: "COMPLETED" | "FAILED";
    errorMessage?: string;
  };

  if (!body.jobId || (body.status !== "COMPLETED" && body.status !== "FAILED")) {
    return Response.json(
      { error: "jobId and status (COMPLETED | FAILED) are required." },
      { status: 400 }
    );
  }

  const job = await prisma.printJob.findFirst({
    where: { id: body.jobId, shopId: bridge.shopId },
  });
  if (!job) {
    return Response.json(
      { error: "Print job not found for this bakery tenant." },
      { status: 404 }
    );
  }

  const updated = await prisma.printJob.update({
    where: { id: job.id },
    data: {
      status: body.status,
      completedAt: body.status === "COMPLETED" ? new Date() : null,
      errorMessage:
        body.status === "FAILED"
          ? body.errorMessage?.trim() || "Bridge printer reported failure."
          : null,
    },
  });

  if (job.printerId) {
    await prisma.printerProfile
      .update({
        where: { id: job.printerId },
        data: {
          status: body.status === "COMPLETED" ? "READY" : "ERROR",
          lastTestedAt: new Date(),
          lastError:
            body.status === "FAILED"
              ? body.errorMessage?.trim() || "Print failed"
              : null,
        },
      })
      .catch(() => {});
  }

  return Response.json({ job: serializePrintJob(updated) });
}
