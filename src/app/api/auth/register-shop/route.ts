import { cookies } from "next/headers";
import {
  SESSION_COOKIE_NAME,
  hashPassword,
  signSessionToken,
} from "@/lib/auth";
import { ensureDatabaseSeeded } from "@/lib/ensureSeeded";
import { activateFreeTrialForShop } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rateLimit";
import { serializeShop, slugify } from "@/lib/serializers";

export async function POST(request: Request) {
  try {
    const rl = await checkRateLimitDistributed({
      key: `register_ip:${getClientIp(request)}`,
      maxRequests: 30,
      windowMs: 15 * 60 * 1000,
    });
    if (!rl.allowed) {
      return Response.json(
        { error: `Too many registrations from this IP. Wait ${rl.retryAfterSec}s.` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }
    await ensureDatabaseSeeded();
    const body = (await request.json()) as {
      shopName?: string;
      fullName?: string;
      email?: string;
      password?: string;
      phone?: string;
      country?: string;
      currency?: string;
      timezone?: string;
      startTrial?: boolean;
    };

    const shopName = body.shopName?.trim();
    const fullName = body.fullName?.trim();
    const email = body.email?.trim().toLowerCase();
    const password = body.password ?? "";

    if (!shopName || !fullName || !email || password.length < 8) {
      return Response.json(
        {
          error:
            "Bakery name, owner full name, email, and a password (8+ chars) are required.",
        },
        { status: 400 }
      );
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return Response.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const baseSlug = slugify(shopName) || "bakery";
    const uniqueSlug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;

    const created = await prisma.$transaction(async (tx) => {
      const shop = await tx.shop.create({
        data: {
          name: shopName,
          slug: uniqueSlug,
          email,
          phone: body.phone?.trim() || null,
          country: body.country?.trim() || "India",
          currency: body.currency?.trim() || "INR",
          timezone: body.timezone?.trim() || "Asia/Kolkata",
          strictOwnerPricing: true,
          planTier: "PRO_SAAS",
        },
      });

      const user = await tx.user.create({
        data: {
          shopId: shop.id,
          fullName,
          email,
          passwordHash: hashPassword(password),
          role: "OWNER",
          isActive: true,
        },
      });

      await tx.userShopMembership.create({
        data: {
          userId: user.id,
          shopId: shop.id,
          role: "OWNER",
        },
      });

      return { shop, user };
    });

    let finalShop = created.shop;
    let trialStarted = false;
    if (body.startTrial) {
      try {
        finalShop = await activateFreeTrialForShop({
          shopId: created.shop.id,
          userEmail: email,
          actorUserId: created.user.id,
          actorName: created.user.fullName,
        });
        trialStarted = true;
      } catch {
        // Eligibility guard blocked duplicate trial without blocking registration
        trialStarted = false;
      }
    }

    const token = signSessionToken({
      userId: created.user.id,
      email: created.user.email,
      fullName: created.user.fullName,
      role: "OWNER",
      activeShopId: created.shop.id,
    });

    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return Response.json(
      {
        user: {
          id: created.user.id,
          email: created.user.email,
          fullName: created.user.fullName,
          role: "OWNER",
          activeShopId: created.shop.id,
        },
        shops: [serializeShop(finalShop)],
        trialStarted,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Shop registration error:", error);
    return Response.json(
      { error: "Failed to register bakery tenant." },
      { status: 500 }
    );
  }
}
