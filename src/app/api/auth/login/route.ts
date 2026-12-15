import { cookies } from "next/headers";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import { ensureDatabaseSeeded } from "@/lib/ensureSeeded";
import { recordSystemEvent } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rateLimit";
import { serializeShop } from "@/lib/serializers";
import type { UserRole } from "@/types/database";

export async function POST(request: Request) {
  try {
    await ensureDatabaseSeeded();
    const clientIp = getClientIp(request);
    const ipLimit = await checkRateLimitDistributed({
      key: `login_ip:${clientIp}`,
      maxRequests: 40,
      windowMs: 5 * 60 * 1000,
    });
    if (!ipLimit.allowed) {
      await recordSystemEvent({
        level: "WARN",
        category: "AUTH",
        summary: `IP login brute-force rate limit triggered (${clientIp})`,
      });
      return Response.json(
        { error: `Too many sign-in attempts. Try again in ${ipLimit.retryAfterSec}s.` },
        {
          status: 429,
          headers: { "Retry-After": String(ipLimit.retryAfterSec) },
        }
      );
    }

    const body = (await request.json()) as {
      email?: string;
      password?: string;
    };

    const email = body.email?.trim().toLowerCase();
    const password = body.password ?? "";

    if (!email || !password) {
      return Response.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const accountLimit = await checkRateLimitDistributed({
      key: `login_acct:${clientIp}:${email}`,
      maxRequests: 10,
      windowMs: 5 * 60 * 1000,
    });
    if (!accountLimit.allowed) {
      await recordSystemEvent({
        level: "WARN",
        category: "AUTH",
        summary: `Account brute-force rate limit triggered (${email.replace(/(^.).*(@.*$)/, "$1***$2")})`,
      });
      return Response.json(
        {
          error: `Account temporarily rate-limited due to repeated attempts. Wait ${accountLimit.retryAfterSec}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(accountLimit.retryAfterSec) },
        }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          include: { shop: true },
        },
      },
    });

    if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
      await recordSystemEvent({
        level: "WARN",
        category: "AUTH",
        summary: `Failed login attempt (${email.replace(/(^.).*(@.*$)/, "$1***$2")})`,
        detail: { ip: clientIp },
      });
      return Response.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const activeMembership =
      user.memberships.find((m) => m.shopId === user.shopId) ??
      user.memberships[0];
    const activeShopId = activeMembership?.shopId ?? user.shopId;
    const role = (activeMembership?.role ?? user.role) as UserRole;

    const token = signSessionToken({
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      role,
      isPlatformAdmin: Boolean(user.isPlatformAdmin),
      activeShopId,
      tokenVersion: user.tokenVersion,
    });

    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    const shops = user.memberships.map((m) => serializeShop(m.shop));

    return Response.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role,
        activeShopId,
      },
      shops,
    });
  } catch (error) {
    console.error("Login error:", error);
    return Response.json(
      { error: "Unable to sign in right now." },
      { status: 500 }
    );
  }
}
