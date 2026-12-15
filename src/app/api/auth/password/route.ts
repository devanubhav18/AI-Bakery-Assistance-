import { cookies } from "next/headers";
import {
  SESSION_COOKIE_NAME,
  hashPassword,
  requireApiSession,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import { recordSystemEvent } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

/**
 * Authenticated password change endpoint (users verify current password;
 * Shop OWNER or Super Admin can reset staff/target passwords safely).
 */
export async function POST(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await request.json()) as {
    currentPassword?: string;
    newPassword?: string;
    targetUserId?: string;
  };

  const newPassword = body.newPassword ?? "";
  if (newPassword.length < 8) {
    return Response.json(
      { error: "New password must be at least 8 characters long." },
      { status: 400 }
    );
  }

  // Optional Admin/Owner password reset for a team user strictly inside active shop
  if (body.targetUserId && body.targetUserId !== auth.session.userId) {
    if (auth.session.role !== "OWNER" && !auth.session.isPlatformAdmin) {
      return Response.json(
        { error: "Only Bakery Owner or Super Admin can reset team passwords." },
        { status: 403 }
      );
    }
    const targetMember = await prisma.userShopMembership.findFirst({
      where: auth.session.isPlatformAdmin
        ? { userId: body.targetUserId }
        : { userId: body.targetUserId, shopId: auth.session.activeShopId },
      include: { user: true },
    });
    if (!targetMember) {
      return Response.json(
        { error: "Target user not found in your bakery." },
        { status: 404 }
      );
    }
    await prisma.user.update({
      where: { id: targetMember.userId },
      data: {
        passwordHash: hashPassword(newPassword),
        tokenVersion: { increment: 1 },
      },
    });
    await recordSystemEvent({
      level: "INFO",
      category: "AUTH",
      shopId: auth.session.activeShopId,
      summary: `Password reset performed by ${auth.session.role} for team user ${targetMember.userId}`,
    });
    return Response.json({ updated: true });
  }

  // Self password change (strictly verifies currentPassword)
  const user = await prisma.user.findUnique({
    where: { id: auth.session.userId },
  });
  if (!user) {
    return Response.json({ error: "Account not found." }, { status: 404 });
  }
  if (!body.currentPassword || !verifyPassword(body.currentPassword, user.passwordHash)) {
    return Response.json(
      { error: "Current password is incorrect." },
      { status: 400 }
    );
  }

  const updatedUser = await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: hashPassword(newPassword),
      tokenVersion: { increment: 1 },
    },
  });
  const freshToken = signSessionToken({
    userId: updatedUser.id,
    email: updatedUser.email,
    fullName: updatedUser.fullName,
    role: auth.session.role,
    isPlatformAdmin: Boolean(updatedUser.isPlatformAdmin),
    activeShopId: auth.session.activeShopId,
    tokenVersion: updatedUser.tokenVersion,
  });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, freshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  await recordSystemEvent({
    level: "INFO",
    category: "AUTH",
    shopId: auth.session.activeShopId,
    summary: `Owner/user changed password cleanly (${user.id})`,
  });

  return Response.json({ updated: true });
}
