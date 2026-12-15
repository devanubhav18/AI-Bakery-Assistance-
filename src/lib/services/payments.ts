import crypto from "node:crypto";

export interface CheckoutSessionResult {
  configured: boolean;
  created: boolean;
  sessionId?: string;
  checkoutUrl?: string;
  missingVars?: string[];
  error?: string;
}

export function getPaymentMissingEnv(): string[] {
  const missing: string[] = [];
  if (!process.env.PAYMENT_SECRET_KEY) missing.push("PAYMENT_SECRET_KEY");
  return missing;
}

/**
 * Creates a real Stripe Checkout Session using server-side PAYMENT_SECRET_KEY.
 * Never simulates payment success and never stores raw card data.
 */
export async function createStripeCheckoutSession(params: {
  orderId: string;
  orderNumber: string;
  shopId: string;
  currency: string;
  amount: number;
  customerEmail?: string;
  description: string;
}): Promise<CheckoutSessionResult> {
  const missingVars = getPaymentMissingEnv();
  if (missingVars.length > 0) {
    return {
      configured: false,
      created: false,
      missingVars,
      error: `Stripe payment credentials missing: ${missingVars.join(", ")}`,
    };
  }

  const secretKey = process.env.PAYMENT_SECRET_KEY!;
  const appUrl = process.env.APP_URL || "http://localhost:3000";
  const amountMinor = Math.round(params.amount * 100);
  if (amountMinor <= 0) {
    return {
      configured: true,
      created: false,
      error: "Payment amount must be greater than zero.",
    };
  }

  const form = new URLSearchParams();
  form.set("mode", "payment");
  form.set("success_url", `${appUrl}/?payment=success&order=${encodeURIComponent(params.orderNumber)}`);
  form.set("cancel_url", `${appUrl}/?payment=cancelled&order=${encodeURIComponent(params.orderNumber)}`);
  form.set("line_items[0][price_data][currency]", params.currency.toLowerCase());
  form.set("line_items[0][price_data][product_data][name]", params.description);
  form.set("line_items[0][price_data][unit_amount]", String(amountMinor));
  form.set("line_items[0][quantity]", "1");
  form.set("metadata[orderId]", params.orderId);
  form.set("metadata[shopId]", params.shopId);
  if (params.customerEmail) {
    form.set("customer_email", params.customerEmail);
  }

  try {
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });

    const data = (await res.json()) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    };

    if (!res.ok || !data.id || !data.url) {
      return {
        configured: true,
        created: false,
        error: data.error?.message || `Stripe error (${res.status})`,
      };
    }

    return {
      configured: true,
      created: true,
      sessionId: data.id,
      checkoutUrl: data.url,
    };
  } catch (err) {
    return {
      configured: true,
      created: false,
      error: err instanceof Error ? err.message : "Failed to reach Stripe API.",
    };
  }
}

/**
 * Creates a real Stripe Checkout Session for SaaS Bakery Membership activation/upgrade.
 */
export async function createMembershipStripeCheckoutSession(params: {
  transactionId: string;
  shopId: string;
  shopName: string;
  planTier: string;
  planName: string;
  currency: string;
  amount: number;
  customerEmail?: string;
}): Promise<CheckoutSessionResult> {
  const missingVars = getPaymentMissingEnv();
  if (missingVars.length > 0) {
    return {
      configured: false,
      created: false,
      missingVars,
      error: `Stripe payment credentials missing: ${missingVars.join(", ")}`,
    };
  }

  const secretKey = process.env.PAYMENT_SECRET_KEY!;
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
  const amountMinor = Math.round(params.amount * 100);
  if (amountMinor <= 0) {
    return {
      configured: true,
      created: false,
      error: "Membership amount must be greater than zero.",
    };
  }

  const form = new URLSearchParams();
  form.set("mode", "payment");
  form.set(
    "success_url",
    `${appUrl}/?section=assistant&membership=success&plan=${encodeURIComponent(params.planTier)}`
  );
  form.set(
    "cancel_url",
    `${appUrl}/?section=assistant&membership=cancelled&plan=${encodeURIComponent(params.planTier)}`
  );
  form.set("line_items[0][price_data][currency]", params.currency.toLowerCase());
  form.set(
    "line_items[0][price_data][product_data][name]",
    `${params.shopName} — ${params.planName} (Monthly SaaS)`
  );
  form.set("line_items[0][price_data][unit_amount]", String(amountMinor));
  form.set("line_items[0][quantity]", "1");
  form.set("metadata[type]", "MEMBERSHIP");
  form.set("metadata[transactionId]", params.transactionId);
  form.set("metadata[shopId]", params.shopId);
  form.set("metadata[planTier]", params.planTier);
  if (params.customerEmail) {
    form.set("customer_email", params.customerEmail);
  }

  try {
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });
    const data = (await res.json()) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    };
    if (!res.ok || !data.id || !data.url) {
      return {
        configured: true,
        created: false,
        error: data.error?.message || `Stripe error (${res.status})`,
      };
    }
    return {
      configured: true,
      created: true,
      sessionId: data.id,
      checkoutUrl: data.url,
    };
  } catch (err) {
    return {
      configured: true,
      created: false,
      error: err instanceof Error ? err.message : "Failed to reach Stripe API.",
    };
  }
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  sigHeader: string | null
): boolean {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret || !sigHeader) return false;

  const parts = Object.fromEntries(
    sigHeader.split(",").map((kv) => {
      const [k, v] = kv.split("=");
      return [k, v];
    })
  );
  const timestamp = parts["t"];
  const signature = parts["v1"];
  if (!timestamp || !signature) return false;

  const signedPayload = `${timestamp}.${rawBody}`;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(signedPayload, "utf8")
    .digest("hex");

  const a = Buffer.from(signature, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
