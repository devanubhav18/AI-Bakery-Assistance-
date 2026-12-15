import { getSeparatedCostBreakdown } from "@/lib/ai/cost-analytics";
import { requireApiSession } from "@/lib/auth";

export async function GET() {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const costBreakdown = await getSeparatedCostBreakdown(
    auth.session.activeShopId
  );
  return Response.json({ costBreakdown });
}
