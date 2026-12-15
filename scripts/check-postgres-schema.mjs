import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * Verifies that prisma/schema.postgres.prisma matches prisma/schema.prisma
 * (differing strictly on datasource provider "sqlite" vs "postgresql") and
 * passes `prisma validate` for PostgreSQL compatibility.
 */
const sqlitePath = path.resolve(process.cwd(), "prisma", "schema.prisma");
const pgPath = path.resolve(process.cwd(), "prisma", "schema.postgres.prisma");

if (!fs.existsSync(sqlitePath) || !fs.existsSync(pgPath)) {
  console.error("Missing prisma/schema.prisma or prisma/schema.postgres.prisma");
  process.exit(1);
}

const sqliteNorm = fs
  .readFileSync(sqlitePath, "utf8")
  .replace(/\r\n/g, "\n")
  .replace(/datasource db \{\s*provider\s*=\s*"sqlite"/, 'datasource db {\n  provider = "__DB_PROVIDER__"');
const pgNorm = fs
  .readFileSync(pgPath, "utf8")
  .replace(/\r\n/g, "\n")
  .replace(/datasource db \{\s*provider\s*=\s*"postgresql"/, 'datasource db {\n  provider = "__DB_PROVIDER__"');

if (sqliteNorm !== pgNorm) {
  console.error(
    "Schema drift detected between prisma/schema.prisma and prisma/schema.postgres.prisma!"
  );
  process.exit(1);
}

// Validate PostgreSQL schema with a dummy syntax-valid postgresql URL (does not connect to DB)
const env = {
  ...process.env,
  DATABASE_URL:
    process.env.DATABASE_URL?.startsWith("postgres")
      ? process.env.DATABASE_URL
      : "postgresql://validator:validator@localhost:5432/validator?schema=public",
};

execFileSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["prisma", "validate", "--schema=prisma/schema.postgres.prisma"],
  {
    env,
    stdio: "inherit",
    shell: process.platform === "win32",
  }
);

console.log(
  JSON.stringify({
    ok: true,
    parity: "exact",
    validated: "prisma/schema.postgres.prisma",
  })
);
