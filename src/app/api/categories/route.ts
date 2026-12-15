import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeCategory, slugify } from "@/lib/serializers";

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const categories = await prisma.category.findMany({
    where: { shopId: auth.session.activeShopId },
    include: { _count: { select: { products: true } } },
    orderBy: { sortOrder: "asc" },
  });

  return Response.json({ categories: categories.map(serializeCategory) });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await request.json()) as {
    name?: string;
    description?: string;
    sortOrder?: number;
    isActive?: boolean;
  };

  const name = body.name?.trim();
  const sortOrder = Number(body.sortOrder ?? 1);
  if (!name) {
    return Response.json(
      { error: "Category name is required." },
      { status: 400 }
    );
  }
  if (!Number.isFinite(sortOrder) || sortOrder < 1) {
    return Response.json(
      { error: "Sort order must be 1 or greater." },
      { status: 400 }
    );
  }

  const baseSlug = slugify(name) || "category";
  const uniqueSlug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;

  const created = await prisma.category.create({
    data: {
      shopId: auth.session.activeShopId,
      name,
      slug: uniqueSlug,
      description: body.description?.trim() || null,
      sortOrder,
      isActive: body.isActive ?? true,
    },
    include: { _count: { select: { products: true } } },
  });

  return Response.json(
    { category: serializeCategory(created) },
    { status: 201 }
  );
}
