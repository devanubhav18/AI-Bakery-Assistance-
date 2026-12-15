import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ChefHat, ShieldCheck } from "lucide-react";
import { ensureLegalDocsSeeded } from "@/lib/legal";
import { prisma } from "@/lib/prisma";

async function LegalDocumentsContent() {
  await connection();
  await ensureLegalDocsSeeded();
  const docs = await prisma.legalPolicyDoc.findMany({
    orderBy: { slug: "asc" },
  });

  return (
    <>
      <nav
        aria-label="Legal sections"
        className="flex flex-wrap gap-2 rounded-2xl border border-[#E6DDD0] bg-white p-3 text-xs"
      >
        {docs.map((d) => (
          <a
            key={d.id}
            href={`#${d.slug}`}
            className="rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-1.5 font-semibold text-[#5B1A2B] hover:border-[#5B1A2B]"
          >
            {d.title}
          </a>
        ))}
      </nav>

      <main className="space-y-4">
        {docs.map((doc) => (
          <section
            key={doc.id}
            id={doc.slug}
            className="rounded-2xl border border-[#E6DDD0] bg-white p-6 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-2">
              <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-burgundy">
                <ShieldCheck className="h-4 w-4" />
                {doc.title}
              </h2>
              <span className="text-[11px] text-ink-muted">
                Updated {doc.updatedAt.toISOString().slice(0, 10)}
              </span>
            </div>
            <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink">
              {doc.content}
            </div>
          </section>
        ))}
      </main>
    </>
  );
}

export default function LegalPoliciesPage() {
  return (
    <div className="min-h-screen bg-canvas px-4 py-8 text-ink sm:px-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-burgundy text-white">
              <ChefHat className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-serif text-xl font-bold text-ink">
                AI Bakery Assistant Pro — Legal, Privacy &amp; Trust Center
              </h1>
              <p className="text-xs text-ink-muted">
                Transparent SaaS policies, AI data processing disclosure, and
                account data deletion procedures.
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="rounded-xl bg-burgundy px-4 py-2 text-xs font-semibold text-white hover:bg-burgundy-hover"
          >
            Back to Dashboard
          </Link>
        </header>

        <Suspense
          fallback={
            <div className="rounded-2xl border border-border-subtle bg-surface p-6 text-xs text-ink-muted">
              Loading current platform policies...
            </div>
          }
        >
          <LegalDocumentsContent />
        </Suspense>
      </div>
    </div>
  );
}
