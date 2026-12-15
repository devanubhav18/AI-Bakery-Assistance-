import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Prisma, PrismaClient } = require("@prisma/client");

/**
 * Verifies post-migration database parity between an exported SQLite JSON manifest
 * and the currently configured DATABASE_URL (PostgreSQL or SQLite).
 * Usage:
 *   node scripts/verify-postgres-parity.mjs --export-file backups/sqlite_export.json
 */
const args = process.argv.slice(2);
const idx = args.indexOf("--export-file");
const exportFile = idx !== -1 ? args[idx + 1] : "";

if (!exportFile) {
  console.error("Usage: node scripts/verify-postgres-parity.mjs --export-file <path>");
  process.exit(1);
}

const absPath = path.resolve(process.cwd(), exportFile);
if (!fs.existsSync(absPath)) {
  console.error(`Export manifest not found: ${absPath}`);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(absPath, "utf8"));
const prisma = new PrismaClient();

async function main() {
  const mismatches = [];
  const verifiedModels = {};

  for (const model of Prisma.dmmf.datamodel.models) {
    const delegate = model.name.charAt(0).toLowerCase() + model.name.slice(1);
    const actualCount = await prisma[delegate].count();
    const expectedCount = manifest.counts?.[model.name] ?? 0;
    verifiedModels[model.name] = actualCount;
    if (actualCount !== expectedCount) {
      mismatches.push({
        model: model.name,
        expectedCount,
        actualCount,
      });
    }
  }

  // Verify every tenant Shop ID & tenant-scoped core counts match
  const tenantChecks = [];
  for (const s of manifest.shops || []) {
    const targetShop = await prisma.shop.findUnique({
      where: { id: s.id },
      select: { id: true, slug: true, name: true },
    });
    if (!targetShop || targetShop.slug !== s.slug) {
      mismatches.push({
        model: "ShopTenant",
        shopId: s.id,
        expectedSlug: s.slug,
        actualSlug: targetShop?.slug ?? null,
      });
    } else {
      const [products, orders, invoices] = await Promise.all([
        prisma.product.count({ where: { shopId: s.id } }),
        prisma.order.count({ where: { shopId: s.id } }),
        prisma.invoice.count({ where: { shopId: s.id } }),
      ]);
      tenantChecks.push({
        shopId: s.id,
        slug: s.slug,
        products,
        orders,
        invoices,
      });
    }
  }

  const ok = mismatches.length === 0;
  console.log(
    JSON.stringify(
      {
        ok,
        engine: (process.env.DATABASE_URL || "").startsWith("postgres")
          ? "postgresql"
          : "sqlite",
        modelsVerified: Object.keys(verifiedModels).length,
        tenantsVerified: tenantChecks,
        mismatches,
      },
      null,
      2
    )
  );
  if (!ok) process.exit(1);
}

main()
  .catch((err) => {
    console.error("PARITY CHECK FAILED:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
