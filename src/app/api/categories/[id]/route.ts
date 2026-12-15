import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeCategory, slugify } from "@/lib/serializers";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await params;
  const existing = await prisma.category.findFirst({
    where: { id, shopId: auth.session.activeShopId },
  });
  if (!existing) {
    return Response.json({ error: "Category not found." }, { status: 404 });
  }

  const body = (await request.json()) as {
    name?: string;
    description?: string;
    sortOrder?: number;
    isActive?: boolean;
  };

  const name = body.name?.trim();
  if (!name) {
    return Response.json(
      { error: "Category name is required." },
      { status: 400 }
    );
  }

  const updated = await prisma.category.update({
    where: { id: existing.id },
    data: {
      name,
      slug:
        name === existing.name
          ? existing.slug
          : `${slugify(name) || "category"}-${Date.now().toString(36).slice(-4)}`,
      description: body.description?.trim() || null,
      sortOrder: Number(body.sortOrder ?? existing.sortOrder),
      isActive: body.isActive ?? existing.isActive,
    },
    include: { _count: { select: { products: true } } },
  });

  return Response.json({ category: serializeCategory(updated) });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await params;
  const existing = await prisma.category.findFirst({
    where: { id, shopId: auth.session.activeShopId },
    include: { _count: { select: { products: true } } },
  });
  if (!existing) {
    return Response.json({ error: "Category not found." }, { status: 404 });
  }
  if (existing._count.products > 0) {
    return Response.json(
      {
        error: `Cannot delete "${existing.name}" while ${existing._count.products} product(s) are assigned to it.`,
      },
      { status: 409 }
    );
  }

  await prisma.category.delete({ where: { id: existing.id } });
  return Response.json({ ok: true });
}
