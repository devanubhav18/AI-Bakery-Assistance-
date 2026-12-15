# Multi-Tenant Database Architecture (Phase 1 Planning)

The relational schema is defined in [`prisma/schema.prisma`](../../prisma/schema.prisma) and mirrored in TypeScript at [`src/types/database.ts`](../types/database.ts).

## Tenant Isolation Strategy

- **Tenant Root:** `Shop` is the top-level tenant entity.
- **Strict Scoping:** Every operational table (`User`, `Customer`, `Category`, `Product`, `ProductImage`, `Order`, `OrderItem`, `CustomCakeRequest`, `Quotation`, `Payment`, `WhatsAppConversation`, `WhatsAppMessage`) includes a mandatory `shopId` foreign key and `shopId`-prefixed composite indexes.
- **Unique Constraints:** Slugs, SKUs, customer phone numbers, and order/request numbers are scoped per shop (`@@unique([shopId, ...])`) so multiple bakeries can operate independently on the same platform.

## Owner-Controlled Pricing Business Rule

- **Catalog Prices:** `Product.price` is managed exclusively by shop owners/managers.
- **Custom Cake Quotations:** `Quotation` records start in `DRAFT_OWNER_ONLY`. AI assistants may collect cake requirements (`CustomCakeRequest`) and summarize them, but **must never invent, estimate, or independently decide custom cake prices**.
- **Approval Gate:** A quotation can only move to `OWNER_APPROVED` and `SENT_TO_CUSTOMER` when `approvedByUserId` (a `User` with `role = OWNER`) and `ownerApprovedAt` are recorded.
