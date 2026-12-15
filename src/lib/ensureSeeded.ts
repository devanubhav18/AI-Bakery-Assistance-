import { DEMO_CATEGORIES, DEMO_PRODUCTS, DEMO_SHOPS } from "@/data/demoData";
import { hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

let seedPromise: Promise<void> | null = null;

/**
 * Ensures initial bakery tenants, owner/staff accounts, and the preserved
 * Phase 1 catalog (categories, products, and product images) exist in DB.
 *
 * IMPORTANT: Never seeds fake customers, fake orders, or fake payments.
 */
export async function ensureDatabaseSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    const ownerEmail =
      process.env.SEED_OWNER_EMAIL || "owner@maisondoree.local";
    const existingShops = await prisma.shop.count();
    if (existingShops > 0) {
      await prisma.user
        .updateMany({
          where: { email: ownerEmail, isPlatformAdmin: false },
          data: { isPlatformAdmin: true },
        })
        .catch(() => {});
      return;
    }

    // 1. Seed multi-tenant shops & default billing counter
    for (const shop of DEMO_SHOPS) {
      await prisma.shop.upsert({
        where: { id: shop.id },
        update: {},
        create: {
          id: shop.id,
          name: shop.name,
          slug: shop.slug,
          email: shop.email,
          phone: shop.phone,
          whatsappPhoneNumber: shop.whatsappPhoneNumber,
          country: shop.country || "India",
          currency: shop.currency || "INR",
          timezone: shop.timezone || "Asia/Kolkata",
          address: shop.address,
          planTier: shop.planTier.replace("_PREVIEW", ""),
          isActive: shop.isActive,
          strictOwnerPricing: shop.strictOwnerPricing,
          defaultGstRate: shop.defaultGstRate,
        },
      });
      await prisma.billingCounter.upsert({
        where: {
          shopId_registerCode: { shopId: shop.id, registerCode: "POS-01" },
        },
        update: {},
        create: {
          shopId: shop.id,
          name: "Main Front Counter",
          registerCode: "POS-01",
          paperWidthMm: 80,
          autoPrintReceipt: false,
          isActive: true,
        },
      });
    }

    // 2. Seed initial Owner & Staff users (from env or local setup defaults)
    const ownerPassword =
      process.env.SEED_OWNER_PASSWORD || "BakeryOwner#2026";
    const staffEmail =
      process.env.SEED_STAFF_EMAIL || "staff@maisondoree.local";
    const staffPassword =
      process.env.SEED_STAFF_PASSWORD || "BakeryStaff#2026";

    const ownerUser = await prisma.user.upsert({
      where: { email: ownerEmail },
      update: { isPlatformAdmin: true },
      create: {
        shopId: DEMO_SHOPS[0].id,
        fullName: "Bakery Owner",
        email: ownerEmail,
        passwordHash: hashPassword(ownerPassword),
        role: "OWNER",
        isPlatformAdmin: true,
        isActive: true,
      },
    });

    // Owner has multi-tenant membership across both shops
    for (const shop of DEMO_SHOPS) {
      await prisma.userShopMembership.upsert({
        where: {
          userId_shopId: { userId: ownerUser.id, shopId: shop.id },
        },
        update: {},
        create: {
          userId: ownerUser.id,
          shopId: shop.id,
          role: "OWNER",
        },
      });
    }

    const staffUser = await prisma.user.upsert({
      where: { email: staffEmail },
      update: {},
      create: {
        shopId: DEMO_SHOPS[0].id,
        fullName: "Kitchen Staff",
        email: staffEmail,
        passwordHash: hashPassword(staffPassword),
        role: "STAFF",
        isActive: true,
      },
    });

    await prisma.userShopMembership.upsert({
      where: {
        userId_shopId: { userId: staffUser.id, shopId: DEMO_SHOPS[0].id },
      },
      update: {},
      create: {
        userId: staffUser.id,
        shopId: DEMO_SHOPS[0].id,
        role: "STAFF",
      },
    });

    // 3. Seed preserved Categories & Products (with existing images & owner prices)
    for (const cat of DEMO_CATEGORIES) {
      await prisma.category.upsert({
        where: { id: cat.id },
        update: {},
        create: {
          id: cat.id,
          shopId: cat.shopId,
          name: cat.name,
          slug: cat.slug,
          description: cat.description,
          sortOrder: cat.sortOrder,
          isActive: cat.isActive,
        },
      });
    }

    for (const prod of DEMO_PRODUCTS) {
      await prisma.product.upsert({
        where: { id: prod.id },
        update: {},
        create: {
          id: prod.id,
          shopId: prod.shopId,
          categoryId: prod.categoryId,
          name: prod.name,
          slug: prod.slug,
          sku: prod.sku,
          description: prod.description,
          price: prod.price,
          unit: prod.unit,
          isAvailable: prod.isAvailable,
          isCustomOnly: prod.isCustomOnly,
          leadTimeHours: prod.leadTimeHours,
        },
      });

      if (prod.images) {
        for (const img of prod.images) {
          await prisma.productImage.upsert({
            where: { id: img.id },
            update: {},
            create: {
              id: img.id,
              shopId: img.shopId,
              productId: prod.id,
              url: img.url,
              altText: img.altText,
              isPrimary: img.isPrimary,
              sortOrder: img.sortOrder,
            },
          });
        }
      }
    }
  })().catch((err) => {
    seedPromise = null;
    throw err;
  });

  return seedPromise;
}
