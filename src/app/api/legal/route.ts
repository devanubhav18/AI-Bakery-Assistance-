import { ensureLegalDocsSeeded } from "@/lib/legal";
import { prisma } from "@/lib/prisma";

export async function GET() {
  await ensureLegalDocsSeeded();
  const docs = await prisma.legalPolicyDoc.findMany({
    orderBy: { slug: "asc" },
  });
  return Response.json({ docs });
}
