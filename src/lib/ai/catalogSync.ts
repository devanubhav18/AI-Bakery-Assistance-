import { prisma } from "@/lib/prisma";

/**
 * Invalidates pending unapproved AI drafts whenever a shop's catalog
 * (prices, images, stock, availability, or WhatsApp visibility) changes,
 * ensuring customers are never sent outdated prices or stale product info.
 */
export async function invalidateStaleAiDraftsForShop(
  shopId: string
): Promise<void> {
  await Promise.all([
    prisma.whatsAppConversation.updateMany({
      where: { shopId, pendingAiDraft: { not: null } },
      data: {
        pendingAiDraft: null,
        pendingAiDraftAt: null,
        pendingAiMediaJson: null,
      },
    }),
    prisma.instagramConversation.updateMany({
      where: { shopId, pendingAiDraft: { not: null } },
      data: {
        pendingAiDraft: null,
        pendingAiDraftAt: null,
      },
    }),
  ]).catch(() => {});
}
