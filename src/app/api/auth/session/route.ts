import { cookies } from "next/headers";
import {
  SESSION_COOKIE_NAME,
  getSession,
  requireApiSession,
  signSessionToken,
} from "@/lib/auth";
import { ensureDatabaseSeeded } from "@/lib/ensureSeeded";
import { getIntegrationStatus } from "@/lib/env";
import { recordSystemEvent } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { serializeShop } from "@/lib/serializers";
import type { UserRole } from "@/types/database";

export async function GET() {
  await ensureDatabaseSeeded();
  const session = await getSession();
  const integrations = getIntegrationStatus();

  if (!session) {
    return Response.json({
      authenticated: false,
      integrations,
    });
  }

  const memberships = await prisma.userShopMembership.findMany({
    where: { userId: session.userId },
    include: { shop: true },
    orderBy: { createdAt: "asc" },
  });

  const shops = memberships.map((m) => serializeShop(m.shop));

  return Response.json({
    authenticated: true,
    user: {
      id: session.userId,
      email: session.email,
      fullName: session.fullName,
      role: session.role,
      isPlatformAdmin: session.isPlatformAdmin,
      activeShopId: session.activeShopId,
    },
    shops,
    integrations,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await request.json()) as { shopId?: string };
  const targetShopId = body.shopId?.trim();
  if (!targetShopId) {
    return Response.json({ error: "shopId is required." }, { status: 400 });
  }

  const membership = await prisma.userShopMembership.findUnique({
    where: {
      userId_shopId: {
        userId: auth.session.userId,
        shopId: targetShopId,
      },
    },
    include: { shop: true },
  });

  if (!membership) {
    await recordSystemEvent({
      level: "WARN",
      category: "AUTH",
      shopId: auth.session.activeShopId,
      summary: `Blocked cross-tenant shop switch attempt by user ${auth.session.userId}`,
    });
    return Response.json(
      { error: "You do not have access to this bakery tenant." },
      { status: 403 }
    );
  }

  const token = signSessionToken({
    userId: auth.session.userId,
    email: auth.session.email,
    fullName: auth.session.fullName,
    role: membership.role as UserRole,
    isPlatformAdmin: auth.session.isPlatformAdmin,
    activeShopId: membership.shopId,
    tokenVersion: auth.session.tokenVersion ?? 0,
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return Response.json({
    activeShopId: membership.shopId,
    role: membership.role,
    shop: serializeShop(membership.shop),
  });
}
