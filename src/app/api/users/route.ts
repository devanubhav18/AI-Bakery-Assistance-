import { hashPassword, requireApiSession } from "@/lib/auth";
import { checkBackendFeatureAccess, checkBackendUsageLimit } from "@/lib/membership";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const memberships = await prisma.userShopMembership.findMany({
    where: { shopId: auth.session.activeShopId },
    include: {
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
          isActive: true,
          createdAt: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return Response.json({
    users: memberships.map((m) => ({
      id: m.user.id,
      fullName: m.user.fullName,
      email: m.user.email,
      role: m.role,
      isActive: m.user.isActive,
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;

  const [featCheck, limitCheck] = await Promise.all([
    checkBackendFeatureAccess(shopId, "staffAccounts"),
    checkBackendUsageLimit(shopId, "STAFF"),
  ]);
  if (!featCheck.allowed) {
    return Response.json(
      { error: featCheck.reason, upgradeRequired: true },
      { status: 403 }
    );
  }
  if (!limitCheck.allowed) {
    return Response.json(
      { error: limitCheck.reason, upgradeRequired: true },
      { status: 403 }
    );
  }

  const body = (await request.json()) as {
    fullName?: string;
    email?: string;
    password?: string;
    role?: "OWNER" | "MANAGER" | "STAFF";
  };

  const fullName = body.fullName?.trim();
  const email = body.email?.trim().toLowerCase();
  const password = body.password ?? "";
  const role =
    body.role === "OWNER" || body.role === "MANAGER" || body.role === "STAFF"
      ? body.role
      : "STAFF";

  if (!fullName || !email || password.length < 8) {
    return Response.json(
      { error: "Full name, email, and password (8+ chars) are required." },
      { status: 400 }
    );
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return Response.json(
      { error: "A user with this email already exists." },
      { status: 409 }
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        shopId,
        fullName,
        email,
        passwordHash: hashPassword(password),
        role,
        isActive: true,
      },
    });
    await tx.userShopMembership.create({
      data: {
        userId: user.id,
        shopId,
        role,
      },
    });
    return user;
  });

  return Response.json(
    {
      user: {
        id: created.id,
        fullName: created.fullName,
        email: created.email,
        role: created.role,
        isActive: created.isActive,
      },
    },
    { status: 201 }
  );
}
