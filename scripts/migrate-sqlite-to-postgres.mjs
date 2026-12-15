import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Prisma, PrismaClient } = require("@prisma/client");

/**
 * Non-Destructive SQLite -> PostgreSQL Data Export & Import Utility (Phase 12)
 *
 * Step 1 (while running on local SQLite):
 *   node scripts/migrate-sqlite-to-postgres.mjs --export backups/sqlite_export.json
 *
 * Step 2 (against target PostgreSQL after `prisma generate --schema=prisma/schema.postgres.prisma`
 *         and `prisma migrate deploy` / schema push on clean Postgres):
 *   DATABASE_URL="postgresql://..." node scripts/migrate-sqlite-to-postgres.mjs --import backups/sqlite_export.json --dry-run
 *   DATABASE_URL="postgresql://..." node scripts/migrate-sqlite-to-postgres.mjs --import backups/sqlite_export.json
 *
 * Step 3 (verify parity):
 *   DATABASE_URL="postgresql://..." node scripts/verify-postgres-parity.mjs --export-file backups/sqlite_export.json
 */

function toDelegateName(modelName) {
  return modelName.charAt(0).toLowerCase() + modelName.slice(1);
}

function getTopologicalModelOrder() {
  const models = Prisma.dmmf.datamodel.models;
  const deps = new Map();

  for (const m of models) {
    const parentSet = new Set();
    for (const f of m.fields) {
      if (f.kind === "object" && Array.isArray(f.relationFromFields) && f.relationFromFields.length > 0) {
        if (f.type !== m.name) {
          parentSet.add(f.type);
        }
      }
    }
    deps.set(m.name, parentSet);
  }

  const ordered = [];
  const remaining = new Set(models.map((m) => m.name));

  while (remaining.size > 0) {
    const ready = [...remaining].filter((name) => {
      const pSet = deps.get(name);
      for (const p of pSet) {
        if (remaining.has(p)) return false;
      }
      return true;
    });

    if (ready.length === 0) {
      // Break any rare circular optional dependency deterministically
      const next = [...remaining].sort()[0];
      ordered.push(next);
      remaining.delete(next);
    } else {
      ready.sort();
      for (const r of ready) {
        ordered.push(r);
        remaining.delete(r);
      }
    }
  }

  return ordered;
}

function getDateFieldNames(modelName) {
  const model = Prisma.dmmf.datamodel.models.find((m) => m.name === modelName);
  if (!model) return new Set();
  return new Set(
    model.fields.filter((f) => f.type === "DateTime").map((f) => f.name)
  );
}

async function runExport(outFile) {
  const prisma = new PrismaClient();
  try {
    const modelOrder = getTopologicalModelOrder();
    const tables = {};
    const counts = {};
    let totalRows = 0;

    for (const modelName of modelOrder) {
      const delegate = toDelegateName(modelName);
      const rows = await prisma[delegate].findMany();
      tables[modelName] = rows;
      counts[modelName] = rows.length;
      totalRows += rows.length;
    }

    const shops = (tables.Shop || []).map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
    }));

    const payload = {
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      sourceEngine: (process.env.DATABASE_URL || "file:./dev.db").startsWith("postgres")
        ? "postgresql"
        : "sqlite",
      modelOrder,
      counts,
      totalRows,
      shops,
      tables,
    };

    const json = JSON.stringify(payload, null, 2);
    const sha256 = crypto.createHash("sha256").update(json, "utf8").digest("hex");
    const absOut = path.resolve(process.cwd(), outFile);
    fs.mkdirSync(path.dirname(absOut), { recursive: true });
    fs.writeFileSync(absOut, json, "utf8");

    console.log(
      JSON.stringify({
        ok: true,
        action: "export",
        file: absOut,
        models: modelOrder.length,
        totalRows,
        shops: shops.length,
        sha256,
      })
    );
  } finally {
    await prisma.$disconnect();
  }
}

async function runImport(inFile, options) {
  const dbUrl = (process.env.DATABASE_URL || "").trim();
  if (!/^postgres(ql)?:\/\//i.test(dbUrl)) {
    throw new Error(
      "Import requires TARGET PostgreSQL DATABASE_URL (postgresql://...). Aborting so local SQLite DB is never overwritten."
    );
  }

  const absIn = path.resolve(process.cwd(), inFile);
  if (!fs.existsSync(absIn)) {
    throw new Error(`Export file not found: ${absIn}`);
  }
  const snapshot = JSON.parse(fs.readFileSync(absIn, "utf8"));
  const modelOrder = snapshot.modelOrder || getTopologicalModelOrder();

  if (options.dryRun) {
    console.log(
      JSON.stringify({
        ok: true,
        action: "import-dry-run",
        file: absIn,
        totalRowsPlanned: snapshot.totalRows,
        modelsPlanned: modelOrder.length,
        shopsPlanned: snapshot.shops?.length ?? 0,
      })
    );
    return;
  }

  const prisma = new PrismaClient();
  try {
    const existingShops = await prisma.shop.count();
    if (existingShops > 0 && !options.skipDuplicates) {
      throw new Error(
        `Target PostgreSQL database already has ${existingShops} shops. Re-run with --skip-existing only on an idempotent retry, or use a clean staging DB.`
      );
    }

    const insertedCounts = {};
    await prisma.$transaction(
      async (tx) => {
        for (const modelName of modelOrder) {
          const rows = snapshot.tables?.[modelName] || [];
          if (rows.length === 0) {
            insertedCounts[modelName] = 0;
            continue;
          }
          const delegate = toDelegateName(modelName);
          const dateFields = getDateFieldNames(modelName);
          const normalizedRows = rows.map((r) => {
            const copy = { ...r };
            for (const df of dateFields) {
              if (copy[df] !== null && copy[df] !== undefined) {
                copy[df] = new Date(copy[df]);
              }
            }
            return copy;
          });

          const res = await tx[delegate].createMany({
            data: normalizedRows,
            skipDuplicates: options.skipDuplicates,
          });
          insertedCounts[modelName] = res.count;
        }
      },
      { timeout: 60000 }
    );

    console.log(
      JSON.stringify({
        ok: true,
        action: "import",
        insertedCounts,
      })
    );
  } finally {
    await prisma.$disconnect();
  }
}

const args = process.argv.slice(2);
const exportIdx = args.indexOf("--export");
const importIdx = args.indexOf("--import");

if (exportIdx !== -1) {
  const out = args[exportIdx + 1] || `backups/sqlite_export_${Date.now()}.json`;
  runExport(out).catch((e) => {
    console.error("EXPORT FAILED:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
} else if (importIdx !== -1) {
  const inp = args[importIdx + 1];
  if (!inp) {
    console.error("Usage: --import <path-to-export.json> [--dry-run] [--skip-existing]");
    process.exit(1);
  }
  runImport(inp, {
    dryRun: args.includes("--dry-run"),
    skipDuplicates: args.includes("--skip-existing"),
  }).catch((e) => {
    console.error("IMPORT FAILED:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
} else {
  console.log(
    JSON.stringify({
      usage: [
        "node scripts/migrate-sqlite-to-postgres.mjs --export backups/sqlite_export.json",
        "DATABASE_URL=postgresql://... node scripts/migrate-sqlite-to-postgres.mjs --import backups/sqlite_export.json --dry-run",
        "DATABASE_URL=postgresql://... node scripts/migrate-sqlite-to-postgres.mjs --import backups/sqlite_export.json",
      ],
      topologicalModelCount: getTopologicalModelOrder().length,
    })
  );
}
