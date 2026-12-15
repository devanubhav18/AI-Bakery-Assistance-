import { requireApiSession } from "@/lib/auth";
import { parsePagination } from "@/lib/pagination";
import { prisma } from "@/lib/prisma";
import { serializeCustomer } from "@/lib/serializers";

export async function GET(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const { take, skip, limit, offset } = parsePagination(request);
  const customers = await prisma.customer.findMany({
    where: { shopId: auth.session.activeShopId },
    orderBy: { createdAt: "desc" },
    take,
    skip,
  });

  return Response.json({
    customers: customers.map(serializeCustomer),
    pagination: { limit, offset, count: customers.length },
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as {
    fullName?: string;
    phone?: string;
    email?: string;
    notes?: string;
  };

  const fullName = body.fullName?.trim();
  const phone = body.phone?.trim();
  if (!fullName || !phone) {
    return Response.json(
      { error: "Customer full name and phone are required." },
      { status: 400 }
    );
  }

  const duplicate = await prisma.customer.findUnique({
    where: { shopId_phone: { shopId, phone } },
  });
  if (duplicate) {
    return Response.json(
      { error: "A customer with this phone number already exists in this shop." },
      { status: 409 }
    );
  }

  const created = await prisma.customer.create({
    data: {
      shopId,
      fullName,
      phone,
      email: body.email?.trim() || null,
      notes: body.notes?.trim() || null,
    },
  });

  return Response.json(
    { customer: serializeCustomer(created) },
    { status: 201 }
  );
}
