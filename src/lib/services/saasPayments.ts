import crypto from "node:crypto";

export interface GatewayOrderResult {
  configured: boolean;
  created: boolean;
  gateway: "RAZORPAY" | "STRIPE";
  keyId?: string;
  orderId?: string;
  checkoutUrl?: string;
  missingVars?: string[];
  error?: string;
}

export function getRazorpayMissingEnv(): string[] {
  const missing: string[] = [];
  if (!process.env.RAZORPAY_KEY_ID?.trim()) missing.push("RAZORPAY_KEY_ID");
  if (!process.env.RAZORPAY_KEY_SECRET?.trim()) missing.push("RAZORPAY_KEY_SECRET");
  return missing;
}

export function getActiveSaasGatewayStatus() {
  const rzMissing = getRazorpayMissingEnv();
  const stMissing: string[] = [];
  if (!process.env.PAYMENT_SECRET_KEY?.trim()) stMissing.push("PAYMENT_SECRET_KEY");
  if (!process.env.PAYMENT_WEBHOOK_SECRET?.trim()) {
    stMissing.push("PAYMENT_WEBHOOK_SECRET");
  }
  return {
    razorpayConfigured: rzMissing.length === 0,
    razorpayWebhookConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim()),
    razorpayMissingVars: rzMissing,
    stripeConfigured: stMissing.length === 0,
    stripeMissingVars: stMissing,
  };
}

/**
 * Creates a real Razorpay Order via official REST API (`/v1/orders`).
 * Supports UPI, Debit/Credit Cards, NetBanking & Wallets via Razorpay Checkout.
 * Returns `configured: false` with missing env names if keys are not configured.
 */
export async function createRazorpaySubscriptionOrder(params: {
  transactionId: string;
  shopId: string;
  shopName: string;
  planCode: string;
  planName: string;
  amountInr: number;
  currency?: string;
  customerEmail?: string;
}): Promise<GatewayOrderResult> {
  const missingVars = getRazorpayMissingEnv();
  if (missingVars.length > 0) {
    return {
      configured: false,
      created: false,
      gateway: "RAZORPAY",
      missingVars,
      error: `Razorpay credentials missing (${missingVars.join(", ")}). Configure keys in .env to enable live online UPI/Card/NetBanking checkout.`,
    };
  }

  const keyId = process.env.RAZORPAY_KEY_ID!.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET!.trim();
  const amountPaise = Math.round(params.amountInr * 100);
  if (amountPaise < 100) {
    return {
      configured: true,
      created: false,
      gateway: "RAZORPAY",
      error: "Razorpay payable amount must be at least ₹1.00 (100 paise).",
    };
  }

  try {
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: (params.currency || "INR").toUpperCase(),
        receipt: params.transactionId.slice(0, 40),
        notes: {
          type: "SAAS_MEMBERSHIP",
          transactionId: params.transactionId,
          shopId: params.shopId,
          shopName: params.shopName,
          planCode: params.planCode,
          planName: params.planName,
          customerEmail: params.customerEmail || "",
        },
      }),
    });

    const data = (await res.json()) as {
      id?: string;
      error?: { description?: string; reason?: string };
    };

    if (!res.ok || !data.id) {
      return {
        configured: true,
        created: false,
        gateway: "RAZORPAY",
        error:
          data.error?.description ||
          data.error?.reason ||
          `Razorpay API returned HTTP ${res.status}`,
      };
    }

    return {
      configured: true,
      created: true,
      gateway: "RAZORPAY",
      keyId,
      orderId: data.id,
    };
  } catch (err) {
    return {
      configured: true,
      created: false,
      gateway: "RAZORPAY",
      error:
        err instanceof Error
          ? err.message
          : "Network error reaching Razorpay Orders API.",
    };
  }
}

/**
 * Verifies Razorpay Checkout handler payment signature (`order_id|payment_id`)
 * strictly using server-side `RAZORPAY_KEY_SECRET` and timingSafeEqual.
 */
export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!secret || !params.orderId || !params.paymentId || !params.signature) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${params.orderId}|${params.paymentId}`, "utf8")
    .digest("hex");
  try {
    const a = Buffer.from(params.signature, "hex");
    const b = Buffer.from(expected, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Verifies official Razorpay Webhook `x-razorpay-signature` header over raw body.
 */
export function verifyRazorpayWebhookSignature(
  rawBody: string,
  sigHeader: string | null,
  overrideSecret?: string
): boolean {
  const secret = (overrideSecret ?? process.env.RAZORPAY_WEBHOOK_SECRET)?.trim();
  if (!secret || !sigHeader) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
  try {
    const a = Buffer.from(sigHeader.trim(), "hex");
    const b = Buffer.from(expected, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Issues real Razorpay Refund when RAZORPAY credentials and paymentId are present.
 */
export async function issueRazorpayRefund(params: {
  paymentId: string;
  amountInr: number;
  reason?: string;
}): Promise<{
  configured: boolean;
  refunded: boolean;
  refundId?: string;
  error?: string;
}> {
  const missing = getRazorpayMissingEnv();
  if (missing.length > 0) {
    return {
      configured: false,
      refunded: false,
      error: `Razorpay keys missing (${missing.join(", ")}). Cannot call gateway refund API.`,
    };
  }
  const keyId = process.env.RAZORPAY_KEY_ID!.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET!.trim();
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");

  try {
    const res = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.paymentId)}/refund`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: Math.round(params.amountInr * 100),
          notes: { reason: params.reason || "Super Admin refund" },
        }),
      }
    );
    const data = (await res.json()) as {
      id?: string;
      error?: { description?: string };
    };
    if (!res.ok || !data.id) {
      return {
        configured: true,
        refunded: false,
        error: data.error?.description || `Razorpay refund HTTP ${res.status}`,
      };
    }
    return { configured: true, refunded: true, refundId: data.id };
  } catch (err) {
    return {
      configured: true,
      refunded: false,
      error: err instanceof Error ? err.message : "Failed reaching Razorpay refund API.",
    };
  }
}
