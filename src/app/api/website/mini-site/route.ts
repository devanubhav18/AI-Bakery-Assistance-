import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeShop, slugify } from "@/lib/serializers";
import type { MiniSiteTheme, WebsiteLayout } from "@/types/database";

const VALID_THEMES: MiniSiteTheme[] = [
  "VELVET_ROSE",
  "WARM_ARTISAN",
  "MIDNIGHT_GOLD",
  "SAGE_PATISSERIE",
];

const VALID_LAYOUTS: WebsiteLayout[] = [
  "CLASSIC_GRID",
  "EDITORIAL_SHOWCASE",
  "BOUTIQUE_CARDS",
];

export async function PATCH(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const existing = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!existing) {
    return Response.json({ error: "Shop not found." }, { status: 404 });
  }

  const body = (await request.json()) as {
    name?: string;
    slug?: string;
    phone?: string;
    whatsappPhoneNumber?: string;
    email?: string;
    address?: string;
    logoUrl?: string;
    instagramHandle?: string;
    facebookUrl?: string;
    youtubeUrl?: string;
    openingHours?: string;
    websiteLayout?: WebsiteLayout;
    footerText?: string;
    miniSiteEnabled?: boolean;
    miniSiteHeadline?: string;
    miniSiteAbout?: string;
    miniSiteHeroImageUrl?: string;
    miniSiteTheme?: MiniSiteTheme;
    miniSitePrimaryColor?: string;
    miniSiteAccentColor?: string;
    miniSiteShowPrices?: boolean;
    miniSiteAllowOrders?: boolean;
  };

  const nextName =
    body.name !== undefined ? body.name.trim() || existing.name : existing.name;
  const nextEmail =
    body.email !== undefined
      ? body.email.trim() || existing.email
      : existing.email;

  let nextSlug = existing.slug;
  if (body.slug !== undefined && body.slug.trim()) {
    const cleanedSlug = slugify(body.slug);
    if (!cleanedSlug || cleanedSlug.length < 3) {
      return Response.json(
        { error: "Website URL slug must be at least 3 URL-safe characters." },
        { status: 400 }
      );
    }
    const conflict = await prisma.shop.findFirst({
      where: { slug: cleanedSlug, id: { not: shopId } },
      select: { id: true },
    });
    if (conflict) {
      return Response.json(
        {
          error: `The URL slug "${cleanedSlug}" is already taken by another bakery.`,
        },
        { status: 409 }
      );
    }
    nextSlug = cleanedSlug;
  }

  const nextTheme =
    body.miniSiteTheme && VALID_THEMES.includes(body.miniSiteTheme)
      ? body.miniSiteTheme
      : existing.miniSiteTheme;

  const nextLayout =
    body.websiteLayout && VALID_LAYOUTS.includes(body.websiteLayout)
      ? body.websiteLayout
      : existing.websiteLayout;

  const updated = await prisma.shop.update({
    where: { id: shopId },
    data: {
      name: nextName,
      slug: nextSlug,
      email: nextEmail,
      phone:
        body.phone !== undefined ? body.phone.trim() || null : existing.phone,
      whatsappPhoneNumber:
        body.whatsappPhoneNumber !== undefined
          ? body.whatsappPhoneNumber.trim() || null
          : existing.whatsappPhoneNumber,
      address:
        body.address !== undefined
          ? body.address.trim() || null
          : existing.address,
      logoUrl:
        body.logoUrl !== undefined
          ? body.logoUrl.trim() || null
          : existing.logoUrl,
      instagramHandle:
        body.instagramHandle !== undefined
          ? body.instagramHandle.trim() || null
          : existing.instagramHandle,
      facebookUrl:
        body.facebookUrl !== undefined
          ? body.facebookUrl.trim() || null
          : existing.facebookUrl,
      youtubeUrl:
        body.youtubeUrl !== undefined
          ? body.youtubeUrl.trim() || null
          : existing.youtubeUrl,
      openingHours:
        body.openingHours !== undefined
          ? body.openingHours.trim() || null
          : existing.openingHours,
      websiteLayout: nextLayout,
      footerText:
        body.footerText !== undefined
          ? body.footerText.trim() || null
          : existing.footerText,
      miniSiteEnabled: body.miniSiteEnabled ?? existing.miniSiteEnabled,
      miniSiteHeadline:
        body.miniSiteHeadline !== undefined
          ? body.miniSiteHeadline.trim() || null
          : existing.miniSiteHeadline,
      miniSiteAbout:
        body.miniSiteAbout !== undefined
          ? body.miniSiteAbout.trim() || null
          : existing.miniSiteAbout,
      miniSiteHeroImageUrl:
        body.miniSiteHeroImageUrl !== undefined
          ? body.miniSiteHeroImageUrl.trim() || null
          : existing.miniSiteHeroImageUrl,
      miniSiteTheme: nextTheme,
      miniSitePrimaryColor:
        body.miniSitePrimaryColor?.trim() || existing.miniSitePrimaryColor,
      miniSiteAccentColor:
        body.miniSiteAccentColor?.trim() || existing.miniSiteAccentColor,
      miniSiteShowPrices:
        body.miniSiteShowPrices ?? existing.miniSiteShowPrices,
      miniSiteAllowOrders:
        body.miniSiteAllowOrders ?? existing.miniSiteAllowOrders,
    },
  });

  return Response.json({ shop: serializeShop(updated) });
}
