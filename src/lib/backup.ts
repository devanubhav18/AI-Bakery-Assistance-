import crypto from "node:crypto";
import fs from "node:fs";
import { mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { getDatabaseEngineFromUrl } from "@/lib/envValidation";
import { recordSystemEvent } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

const SQLITE_HEADER = Buffer.from("SQLite format 3\0", "ascii");

export function getDatabaseEngine(): "postgresql" | "sqlite" {
  return getDatabaseEngineFromUrl() === "postgresql" ? "postgresql" : "sqlite";
}

export function getBackupDirectory(): string {
  return path.join(process.cwd(), "backups");
}

function getLiveSqlitePath(): string {
  const url = process.env.DATABASE_URL || "file:./dev.db";
  const rel = url.replace(/^file:/, "");
  // Prisma resolves SQLite relative paths relative to prisma/
  if (path.isAbsolute(rel)) return rel;
  const candidatePrisma = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "prisma", rel);
  if (fs.existsSync(/*turbopackIgnore: true*/ candidatePrisma)) return candidatePrisma;
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), rel);
}

function deriveBackupKey(): Buffer | null {
  const raw = process.env.BACKUP_ENCRYPTION_KEY?.trim();
  if (!raw || raw.length < 16) return null;
  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

function encryptBackupBuffer(plain: Buffer, key: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from("ABPENC1\0", "ascii"), iv, tag, encrypted]);
}

function decryptBackupBuffer(payload: Buffer, key: Buffer): Buffer {
  const magic = payload.subarray(0, 8).toString("ascii");
  if (magic !== "ABPENC1\0") {
    throw new Error("Invalid encrypted backup container header.");
  }
  const iv = payload.subarray(8, 20);
  const tag = payload.subarray(20, 36);
  const ciphertext = payload.subarray(36);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export async function createDatabaseBackup(opts?: {
  triggeredByUserId?: string;
  triggeredByName?: string;
  notes?: string;
}) {
  if (getDatabaseEngine() === "postgresql") {
    throw new Error(
      "Live database uses PostgreSQL. Use managed PostgreSQL automated snapshots / PITR or run `node scripts/backup-db.mjs` with pg_dump."
    );
  }
  const backupDir = getBackupDirectory();
  await mkdir(backupDir, { recursive: true });
  const liveDbPath = getLiveSqlitePath();

  if (!fs.existsSync(/*turbopackIgnore: true*/ liveDbPath)) {
    throw new Error(`Live SQLite database file not found at ${liveDbPath}`);
  }

  // Flush SQLite WAL before snapshotting to guarantee self-contained backup bytes
  await prisma.$queryRawUnsafe("PRAGMA wal_checkpoint(TRUNCATE)").catch(() => {});

  const plainBytes = await readFile(/*turbopackIgnore: true*/ liveDbPath);
  if (
    plainBytes.length < 16 ||
    !plainBytes.subarray(0, 16).equals(SQLITE_HEADER)
  ) {
    throw new Error("Source database file lacks valid SQLite header.");
  }

  const encKey = deriveBackupKey();
  const isEncrypted = Boolean(encKey);
  const outBytes = encKey ? encryptBackupBuffer(plainBytes, encKey) : plainBytes;
  const checksumSha256 = crypto
    .createHash("sha256")
    .update(outBytes)
    .digest("hex");

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `bakery_backup_${stamp}${isEncrypted ? ".db.enc" : ".db"}`;
  const targetPath = path.join(backupDir, filename);

  await writeFile(targetPath, outBytes);

  const rec = await prisma.databaseBackupRecord.create({
    data: {
      filename,
      checksumSha256,
      sizeBytes: outBytes.length,
      isEncrypted,
      status: "SUCCESS",
      triggeredByUserId: opts?.triggeredByUserId ?? null,
      triggeredByName: opts?.triggeredByName ?? "Automated Backup",
      notes: opts?.notes?.trim() || null,
    },
  });

  // Retention cleanup (default keep 15 automated snapshots, never touching manual pre_* files without DB record)
  const retentionCount = Math.max(
    3,
    Number(process.env.BACKUP_RETENTION_COUNT || 15)
  );
  const allRecs = await prisma.databaseBackupRecord.findMany({
    orderBy: { createdAt: "desc" },
  });
  if (allRecs.length > retentionCount) {
    const stale = allRecs.slice(retentionCount);
    for (const s of stale) {
      await unlink(path.join(backupDir, path.basename(s.filename))).catch(
        () => {}
      );
      await prisma.databaseBackupRecord
        .delete({ where: { id: s.id } })
        .catch(() => {});
    }
  }

  await recordSystemEvent({
    level: "INFO",
    category: "BACKUP",
    summary: `Database backup created: ${filename} (${outBytes.length} bytes, encrypted=${isEncrypted})`,
  });

  return rec;
}

/**
 * Verifies a backup by restoring it to an ISOLATED temporary DB file, checking
 * SHA-256, decrypting if encrypted, running SQLite PRAGMA integrity_check,
 * counting core tables, and deleting the temp file — NEVER overwriting live DB.
 */
export async function verifyBackupRestoreIsolated(backupId: string) {
  if (getDatabaseEngine() === "postgresql") {
    throw new Error(
      "Isolated SQLite PRAGMA restore check applies only to .db/.db.enc snapshots. For PostgreSQL backups, verify with `pg_restore --list <dump>` against a temporary staging database."
    );
  }
  const record = await prisma.databaseBackupRecord.findUnique({
    where: { id: backupId },
  });
  if (!record) {
    throw new Error("Backup record not found.");
  }

  const backupDir = getBackupDirectory();
  const safeName = path.basename(record.filename);
  const fullPath = path.join(backupDir, safeName);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Backup file missing on disk: ${safeName}`);
  }

  const rawBytes = await readFile(fullPath);
  const actualSha = crypto.createHash("sha256").update(rawBytes).digest("hex");
  if (actualSha !== record.checksumSha256) {
    await prisma.databaseBackupRecord.update({
      where: { id: record.id },
      data: {
        restoreTestedAt: new Date(),
        restoreTestStatus: "FAILED",
        restoreTestNote: "SHA-256 checksum mismatch.",
      },
    });
    throw new Error("Backup integrity check failed: SHA-256 checksum mismatch.");
  }

  let sqliteBytes: Buffer = rawBytes;
  if (record.isEncrypted) {
    const encKey = deriveBackupKey();
    if (!encKey) {
      throw new Error(
        "BACKUP_ENCRYPTION_KEY missing; cannot decrypt backup for restore test."
      );
    }
    sqliteBytes = decryptBackupBuffer(rawBytes, encKey);
  }

  if (
    sqliteBytes.length < 16 ||
    !sqliteBytes.subarray(0, 16).equals(SQLITE_HEADER)
  ) {
    throw new Error("Restored bytes are not a valid SQLite database.");
  }

  const tmpPath = path.join(
    backupDir,
    `.restore_verify_${Date.now()}_${crypto.randomBytes(4).toString("hex")}.db`
  );

  let tempPrisma: PrismaClient | null = null;
  try {
    await writeFile(tmpPath, sqliteBytes);
    tempPrisma = new PrismaClient({
      datasources: { db: { url: `file:${tmpPath}` } },
    });
    const integrity = (await tempPrisma.$queryRawUnsafe(
      "PRAGMA integrity_check"
    )) as { integrity_check: string }[];
    const integrityOk = integrity?.[0]?.integrity_check === "ok";
    const [shopCount, planCount] = await Promise.all([
      tempPrisma.shop.count(),
      tempPrisma.saasPlan.count(),
    ]);

    if (!integrityOk) {
      throw new Error(`SQLite PRAGMA integrity_check returned non-ok.`);
    }

    const note = `Isolated restore verified: PRAGMA integrity_check=ok, Shops=${shopCount}, Plans=${planCount}`;
    const updated = await prisma.databaseBackupRecord.update({
      where: { id: record.id },
      data: {
        restoreTestedAt: new Date(),
        restoreTestStatus: "PASSED",
        restoreTestNote: note,
      },
    });

    await recordSystemEvent({
      level: "INFO",
      category: "BACKUP",
      summary: `Isolated restore verification PASSED for ${safeName}: ${note}`,
    });

    return { passed: true, note, record: updated };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Restore test error";
    await prisma.databaseBackupRecord
      .update({
        where: { id: record.id },
        data: {
          restoreTestedAt: new Date(),
          restoreTestStatus: "FAILED",
          restoreTestNote: msg.slice(0, 240),
        },
      })
      .catch(() => {});
    await recordSystemEvent({
      level: "ERROR",
      category: "BACKUP",
      summary: `Isolated restore test FAILED for ${safeName}: ${msg}`,
    });
    throw err;
  } finally {
    if (tempPrisma) {
      await tempPrisma.$disconnect().catch(() => {});
    }
    await unlink(tmpPath).catch(() => {});
  }
}

export async function listBackupDiskFiles() {
  const dir = getBackupDirectory();
  if (!fs.existsSync(dir)) return [];
  const entries = await readdir(dir);
  const out: { name: string; sizeBytes: number }[] = [];
  for (const name of entries) {
    if (name.startsWith(".")) continue;
    const st = await stat(path.join(dir, name)).catch(() => null);
    if (st?.isFile()) out.push({ name, sizeBytes: st.size });
  }
  return out;
}
