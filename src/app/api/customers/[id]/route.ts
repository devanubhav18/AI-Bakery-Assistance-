import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeCustomer } from "@/lib/serializers";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await params;
  const existing = await prisma.customer.findFirst({
    where: { id, shopId: auth.session.activeShopId },
  });
  if (!existing) {
    return Response.json({ error: "Customer not found." }, { status: 404 });
  }

  const body = (await request.json()) as {
    fullName?: string;
    phone?: string;
    email?: string;
    notes?: string;
  };

  const updated = await prisma.customer.update({
    where: { id: existing.id },
    data: {
      fullName: body.fullName?.trim() || existing.fullName,
      phone: body.phone?.trim() || existing.phone,
      email: body.email !== undefined ? body.email.trim() || null : existing.email,
      notes: body.notes !== undefined ? body.notes.trim() || null : existing.notes,
    },
  });

  return Response.json({ customer: serializeCustomer(updated) });
}
