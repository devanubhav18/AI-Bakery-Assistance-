import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PrismaClient } = require("@prisma/client");

/**
 * Standalone CLI Backup Script for cron / CI / operations:
 * - SQLite: checkpoints WAL and creates `backups/cli_backup_<ts>.db`
 * - PostgreSQL: executes `pg_dump --format=custom` into `backups/pg_backup_<ts>.dump`
 * Usage: node scripts/backup-db.mjs
 */
async function main() {
  const prisma = new PrismaClient();
  const backupDir = path.join(process.cwd(), "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const dbUrl = process.env.DATABASE_URL?.trim() || "file:./dev.db";
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");

  if (/^postgres(ql)?:\/\//i.test(dbUrl)) {
    const filename = `pg_backup_${stamp}.dump`;
    const targetPath = path.join(backupDir, filename);
    try {
      execFileSync("pg_dump", ["--format=custom", "--no-owner", `--file=${targetPath}`, dbUrl], {
        stdio: "pipe",
      });
    } catch (err) {
      throw new Error(
        `pg_dump failed or is not installed on PATH. Configure managed PostgreSQL daily backups + PITR or install postgresql-client. (${err instanceof Error ? err.message : "unknown"})`
      );
    }
    const data = fs.readFileSync(targetPath);
    const sha = crypto.createHash("sha256").update(data).digest("hex");
    await prisma.databaseBackupRecord.create({
      data: {
        filename,
        checksumSha256: sha,
        sizeBytes: data.length,
        isEncrypted: false,
        status: "SUCCESS",
        triggeredByName: "CLI Script (pg_dump)",
      },
    });
    console.log(JSON.stringify({ ok: true, engine: "postgresql", filename, sizeBytes: data.length, sha256: sha }));
    await prisma.$disconnect();
    return;
  }

  const rel = dbUrl.replace(/^file:/, "");
  const liveDb = path.isAbsolute(rel)
    ? rel
    : fs.existsSync(path.resolve(process.cwd(), "prisma", rel))
      ? path.resolve(process.cwd(), "prisma", rel)
      : path.resolve(process.cwd(), rel);
  if (!fs.existsSync(liveDb)) {
    throw new Error("Database not found at " + liveDb);
  }
  await prisma.$queryRawUnsafe("PRAGMA wal_checkpoint(TRUNCATE)").catch(() => {});
  const data = fs.readFileSync(liveDb);
  const sha = crypto.createHash("sha256").update(data).digest("hex");
  const filename = `cli_backup_${stamp}.db`;
  fs.writeFileSync(path.join(backupDir, filename), data);
  await prisma.databaseBackupRecord.create({
    data: {
      filename,
      checksumSha256: sha,
      sizeBytes: data.length,
      isEncrypted: false,
      status: "SUCCESS",
      triggeredByName: "CLI Script (scripts/backup-db.mjs)",
    },
  });
  console.log(JSON.stringify({ ok: true, engine: "sqlite", filename, sizeBytes: data.length, sha256: sha }));
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
