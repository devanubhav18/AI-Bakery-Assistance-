import crypto from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { UserRole } from "@/types/database";

export const SESSION_COOKIE_NAME = "bakery_pro_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface AuthSession {
  userId: string;
  email: string;
  fullName: string;
  role: UserRole;
  isPlatformAdmin: boolean;
  activeShopId: string;
  tokenVersion?: number;
  exp: number;
}

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= 16) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET environment variable must be configured in production.");
  }
  return "dev-fallback-secret-configure-auth-secret-env";
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function signSessionToken(
  payload: Omit<AuthSession, "exp" | "isPlatformAdmin"> & {
    isPlatformAdmin?: boolean;
    tokenVersion?: number;
  }
): string {
  const session: AuthSession = {
    ...payload,
    isPlatformAdmin: Boolean(payload.isPlatformAdmin),
    tokenVersion: Number(payload.tokenVersion ?? 0),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(session), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): AuthSession | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(encoded)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as AuthSession;
    if (!parsed.userId || !parsed.activeShopId || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<AuthSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const parsed = verifySessionToken(token);
  if (!parsed) return null;

  // Verify user & membership still exist and are active
  const user = await prisma.user.findUnique({
    where: { id: parsed.userId },
    include: { memberships: true },
  });
  if (!user || !user.isActive) return null;
  if ((parsed.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
    return null;
  }

  const membership = user.memberships.find(
    (m) => m.shopId === parsed.activeShopId
  );
  const effectiveShopId = membership?.shopId ?? user.shopId;
  const effectiveRole = (membership?.role ?? user.role) as UserRole;

  return {
    userId: user.id,
    email: user.email,
    fullName: user.fullName,
    role: effectiveRole,
    isPlatformAdmin: Boolean(user.isPlatformAdmin),
    activeShopId: effectiveShopId,
    tokenVersion: user.tokenVersion,
    exp: parsed.exp,
  };
}

export async function requireApiSession(allowedRoles?: UserRole[]): Promise<
  | { session: AuthSession; errorResponse?: never }
  | { session?: never; errorResponse: Response }
> {
  const session = await getSession();
  if (!session) {
    return {
      errorResponse: Response.json(
        { error: "Authentication required. Please sign in." },
        { status: 401 }
      ),
    };
  }
  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return {
      errorResponse: Response.json(
        {
          error: `Access denied. Required role: ${allowedRoles.join(" or ")}.`,
        },
        { status: 403 }
      ),
    };
  }
  return { session };
}
