import { prisma } from "@/lib/prisma";

export const DEFAULT_LEGAL_DOCS = [
  {
    slug: "privacy-policy",
    title: "Privacy Policy",
    content: `AI Bakery Assistant Pro collects bakery owner account details (name, email, phone, business GST/address), catalog/inventory records, POS invoices, and customer order/chat messages supplied by each bakery tenant.

1. Data Isolation: Each bakery workspace operates strictly under its isolated tenant identifier (shopId). Customer records, chat histories, and AI keys of one bakery are never shared with another bakery.
2. AI Processing Disclosure: When a bakery owner enables WhatsApp/Instagram AI replies or the Dashboard Assistant using Platform AI or their own API key (BYOK), only the active bakery's catalog and conversation snippet are sent to the configured AI provider solely to generate a reply.
3. Payment Privacy: Card numbers, UPI PINs, NetBanking passwords, and CVVs are processed strictly on hosted Razorpay/Stripe checkout pages and are never collected or stored by our servers.
4. Data Export & Deletion: Bakery owners can export their workspace JSON archive or submit a deletion request anytime from Dashboard Settings or by contacting support.`,
  },
  {
    slug: "terms",
    title: "Terms & Conditions",
    content: `By registering a bakery workspace on AI Bakery Assistant Pro, you confirm you are authorized to operate POS billing, storefront publishing, and customer messaging on behalf of your business.

1. Pricing & Tax Compliance: Bakery owners are solely responsible for verifying GST percentages, HSN/tax applicability, and custom cake pricing rules configured in their workspace.
2. Messaging Compliance: Bakery owners connecting WhatsApp Business Cloud API or Instagram Professional accounts must comply with official Meta Messaging Policies and opt-in requirements.
3. Acceptable Use: Attempting cross-tenant access, brute-force attacks, or repeated free trial abuse results in account suspension.`,
  },
  {
    slug: "subscription-terms",
    title: "SaaS Subscription & Trial Terms",
    content: `1. Free Trial: Newly registered eligible bakeries receive one 3-day Free Trial at ₹0. Trials expire automatically after 72 hours and NEVER auto-convert into a paid subscription without explicit owner checkout and authorization.
2. Plan Pricing: Paid plan rates (Monthly, Quarterly, Half-Yearly, Yearly, Lifetime, or Custom Enterprise) are controlled dynamically by the Super Admin in INR (₹). Active paid subscriptions retain their agreed locked price until renewal.
3. Grace Period & Expiry: When a paid subscription expires, any grace period rules configured by the Super Admin apply. Existing bakery customer, catalog, and invoice records remain preserved and exportable; automated deletion does not occur on expiry.`,
  },
  {
    slug: "refund-policy",
    title: "Refund & Cancellation Policy",
    content: `1. Cancellation: Bakery owners may cancel upcoming renewals anytime from Dashboard -> Subscription -> My Subscription. Data remains intact cleanly.
2. Refunds: Refunds for eligible duplicate charges or verified service issues are processed via the original payment gateway (Razorpay/Stripe) or Super Admin review in INR (₹), subject to gateway settlement timelines (typically 5–7 business days).
3. Lifetime Scope Disclosure: Any optional Lifetime SaaS License covers dashboard software access only and excludes external third-party API token fees or Meta messaging charges.`,
  },
  {
    slug: "cookie-policy",
    title: "Cookie Policy",
    content: `AI Bakery Assistant Pro uses strictly necessary HTTP-only authentication cookies ("bakery_pro_session") signed with HMAC SHA-256 for secure login sessions and CSRF SameSite=Lax protection, alongside local UI preference storage (theme polarity and offline POS queue state in localStorage). We do not use third-party advertising cookies.`,
  },
  {
    slug: "support-contact",
    title: "Contact, Support & Data Deletion Process",
    content: `Billing & Technical Support Email: support@aibakerypro.in
Data Deletion Requests:
- Signed-in Bakery Owners: Open Settings -> Privacy, Export & Account Deletion (or submit via My Subscription).
- Unauthenticated / Offline Requests: Email support@aibakerypro.in from your registered owner email with your Bakery Slug for identity verification and erasure confirmation.`,
  },
];

let legalInitPromise: Promise<void> | null = null;

export async function ensureLegalDocsSeeded() {
  if (legalInitPromise) return legalInitPromise;
  legalInitPromise = (async () => {
    for (const doc of DEFAULT_LEGAL_DOCS) {
      await prisma.legalPolicyDoc.upsert({
        where: { slug: doc.slug },
        update: {},
        create: doc,
      });
    }
  })();
  return legalInitPromise;
}
