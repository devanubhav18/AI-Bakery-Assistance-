import { invalidateStaleAiDraftsForShop } from "@/lib/ai/catalogSync";
import { requireApiSession } from "@/lib/auth";
import { checkBackendFeatureAccess } from "@/lib/membership";
import { parsePagination } from "@/lib/pagination";
import { calculatePosTotals } from "@/lib/posCalculations";
import { prisma } from "@/lib/prisma";
import { serializeBillingCounter, serializeInvoice } from "@/lib/serializers";
import type { DiscountKind, GstTaxType } from "@/types/database";

class InsufficientStockError extends Error {}

export async function GET(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const { take, skip, limit, offset } = parsePagination(request);

  const [invoices, counters] = await Promise.all([
    prisma.invoice.findMany({
      where: { shopId },
      include: {
        counter: true,
        items: true,
        payments: { orderBy: { paidAt: "asc" } },
      },
      orderBy: { createdAt: "desc" },
      take,
      skip,
    }),
    prisma.billingCounter.findMany({
      where: { shopId },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  return Response.json({
    invoices: invoices.map(serializeInvoice),
    counters: counters.map(serializeBillingCounter),
    pagination: { limit, offset, count: invoices.length },
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as {
    orderId?: string;
    connectOrderId?: string;
    title?: string;
    customerId?: string;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    subtotal?: number;
    taxAmount?: number;
    dueDate?: string;
    invoiceType?: "POS_BILL" | "ORDER_INVOICE" | "SUBSCRIPTION_INVOICE";
    orderSource?: "POS" | "WEBSITE" | "WHATSAPP" | "INSTAGRAM" | "MANUAL";
    mode?: "DRAFT" | "COMPLETE";
    counterId?: string;
    discountType?: DiscountKind;
    discountValue?: number;
    discountAmount?: number;
    couponCode?: string;
    taxType?: GstTaxType;
    taxInclusive?: boolean;
    gstEnabled?: boolean;
    gstRate?: number;
    paymentMethod?:
      | "CASH"
      | "UPI"
      | "CARD"
      | "BANK_TRANSFER"
      | "OTHER"
      | "SPLIT"
      | "PAYMENT_LINK";
    paymentReference?: string;
    payments?: {
      method: "CASH" | "UPI" | "CARD" | "BANK_TRANSFER" | "OTHER" | "STRIPE";
      amount: number;
      reference?: string;
      markPaid?: boolean;
    }[];
    idempotencyKey?: string;
    notes?: string;
    items?: {
      productId?: string;
      variantId?: string;
      variantName?: string;
      title: string;
      description?: string;
      weight?: string;
      notes?: string;
      isCustomCake?: boolean;
      quantity: number;
      unitPrice: number;
      catalogPrice?: number;
      itemDiscountAmount?: number;
      itemGstRate?: number;
    }[];
  };

  // Duplicate / offline sync idempotency guard
  const idemKey = body.idempotencyKey?.trim();
  if (idemKey) {
    const existingDup = await prisma.invoice.findFirst({
      where: { shopId, idempotencyKey: idemKey },
      include: { counter: true, items: true, payments: true },
    });
    if (existingDup) {
      return Response.json({
        invoice: serializeInvoice(existingDup),
        deduplicated: true,
      });
    }
  }

  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) {
    return Response.json({ error: "Shop not found." }, { status: 404 });
  }

  if (body.invoiceType !== "SUBSCRIPTION_INVOICE") {
    const posAccess = await checkBackendFeatureAccess(shopId, "posBilling");
    if (!posAccess.allowed) {
      return Response.json(
        { error: posAccess.reason, upgradeRequired: true },
        { status: 403 }
      );
    }
  }

  // Verify counter ownership
  let validCounterId: string | null = null;
  if (body.counterId) {
    const counter = await prisma.billingCounter.findFirst({
      where: { id: body.counterId, shopId, isActive: true },
    });
    if (!counter) {
      return Response.json(
        { error: "Selected billing counter does not belong to this bakery." },
        { status: 400 }
      );
    }
    validCounterId = counter.id;
  }

  // Path 1: Full Itemized POS Billing
  if (Array.isArray(body.items) && body.items.length > 0) {
    const productIds = body.items
      .map((i) => i.productId)
      .filter((id): id is string => Boolean(id));

    const productMap = new Map<
      string,
      {
        id: string;
        name: string;
        price: number;
        trackStock: boolean;
        stockQty: number;
        costPrice: number | null;
        itemGstRate: number | null;
      }
    >();

    if (productIds.length > 0) {
      const foundProducts = await prisma.product.findMany({
        where: { id: { in: productIds }, shopId },
        select: {
          id: true,
          name: true,
          price: true,
          trackStock: true,
          stockQty: true,
          costPrice: true,
          itemGstRate: true,
        },
      });
      for (const p of foundProducts) productMap.set(p.id, p);
      for (const pid of productIds) {
        if (!productMap.has(pid)) {
          return Response.json(
            {
              error:
                "One or more selected products do not belong to this bakery.",
            },
            { status: 400 }
          );
        }
      }
    }

    const variantIds = body.items
      .map((i) => i.variantId)
      .filter((id): id is string => Boolean(id));

    const variantMap = new Map<
      string,
      {
        id: string;
        productId: string;
        name: string;
        price: number;
        trackStock: boolean;
        stockQty: number;
      }
    >();

    if (variantIds.length > 0) {
      const foundVariants = await prisma.productVariant.findMany({
        where: { id: { in: variantIds }, shopId },
        select: {
          id: true,
          productId: true,
          name: true,
          price: true,
          trackStock: true,
          stockQty: true,
        },
      });
      for (const v of foundVariants) variantMap.set(v.id, v);
      for (const vid of variantIds) {
        if (!variantMap.has(vid)) {
          return Response.json(
            { error: "One or more selected product variants do not belong to this bakery." },
            { status: 400 }
          );
        }
      }
    }

    const isDraft = body.mode === "DRAFT";

    // Check price integrity & stock quantities before transaction
    const qtyByProduct = new Map<string, number>();
    const qtyByVariant = new Map<string, number>();
    for (const item of body.items) {
      const qty = Math.max(1, Math.round(Number(item.quantity) || 1));
      const unitPrice = Number(item.unitPrice);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        return Response.json(
          { error: "All bill items must have a unit price greater than 0." },
          { status: 400 }
        );
      }

      const dbVar = item.variantId ? variantMap.get(item.variantId) : undefined;
      if (item.productId) {
        const dbProd = productMap.get(item.productId)!;
        if (dbVar && dbVar.productId !== dbProd.id) {
          return Response.json(
            { error: `Variant "${dbVar.name}" does not belong to "${dbProd.name}".` },
            { status: 400 }
          );
        }
        const refPrice = dbVar ? dbVar.price : dbProd.price;
        // Staff cannot slash catalog price downward below allowed discount cap unless Owner/Manager
        if (
          auth.session.role === "STAFF" &&
          refPrice > 0 &&
          unitPrice < refPrice * (1 - (shop.staffMaxDiscountPct ?? 10) / 100)
        ) {
          return Response.json(
            {
              error: `Cashier/Staff manual price override exceeds permitted ${shop.staffMaxDiscountPct ?? 10}% limit on "${dbProd.name}". Manager/Owner authorization required.`,
            },
            { status: 403 }
          );
        }
        if (dbVar && dbVar.trackStock) {
          qtyByVariant.set(dbVar.id, (qtyByVariant.get(dbVar.id) ?? 0) + qty);
        } else {
          qtyByProduct.set(
            dbProd.id,
            (qtyByProduct.get(dbProd.id) ?? 0) + qty
          );
        }
      }
    }

    if (!isDraft) {
      for (const [vid, reqQty] of qtyByVariant.entries()) {
        const v = variantMap.get(vid)!;
        if (v.trackStock && v.stockQty < reqQty) {
          return Response.json(
            {
              error: `Insufficient stock for variant "${v.name}": available ${v.stockQty}, requested ${reqQty}.`,
            },
            { status: 409 }
          );
        }
      }
      for (const [pid, reqQty] of qtyByProduct.entries()) {
        const p = productMap.get(pid)!;
        if (p.trackStock && p.stockQty < reqQty) {
          return Response.json(
            {
              error: `Insufficient stock for "${p.name}": available ${p.stockQty}, requested ${reqQty}.`,
            },
            { status: 409 }
          );
        }
      }
    }

    // Resolve coupon offer if supplied
    let discountType: DiscountKind = body.discountType || "FIXED";
    let discountValue = Number(body.discountValue ?? body.discountAmount ?? 0) || 0;
    let couponCode: string | null = null;

    if (body.couponCode?.trim()) {
      const codeNorm = body.couponCode.trim().toUpperCase();
      const offer = await prisma.couponOffer.findFirst({
        where: { shopId, code: codeNorm, isActive: true },
      });
      if (!offer) {
        return Response.json(
          { error: `Offer/coupon code "${codeNorm}" is invalid or inactive.` },
          { status: 400 }
        );
      }
      const rawGross = body.items.reduce(
        (s, it) =>
          s +
          Math.max(1, Math.round(Number(it.quantity) || 1)) *
            Number(it.unitPrice),
        0
      );
      if (rawGross < offer.minOrderInr) {
        return Response.json(
          {
            error: `Coupon ${offer.code} requires minimum order of ₹${offer.minOrderInr}.`,
          },
          { status: 400 }
        );
      }
      couponCode = offer.code;
      discountType = offer.discountType as DiscountKind;
      if (offer.discountType === "PERCENT") {
        const calcDisc = (rawGross * offer.discountValue) / 100;
        if (offer.maxDiscountInr && calcDisc > offer.maxDiscountInr) {
          discountType = "FIXED";
          discountValue = offer.maxDiscountInr;
        } else {
          discountValue = offer.discountValue;
        }
      } else {
        discountValue = offer.discountValue;
      }
    }

    // Only Owner/Manager may change tax mode away from shop defaults cleanly if permitted
    const gstEnabled =
      body.gstEnabled !== undefined ? Boolean(body.gstEnabled) : shop.gstEnabled;
    const taxType: GstTaxType = !gstEnabled
      ? "NONE"
      : body.taxType === "IGST" || body.taxType === "CGST_SGST"
        ? body.taxType
        : ((shop.defaultTaxType as GstTaxType) || "CGST_SGST");
    const taxInclusive =
      body.taxInclusive !== undefined
        ? Boolean(body.taxInclusive)
        : shop.gstInclusivePricing;
    const defaultGstRate = gstEnabled
      ? Math.max(0, Number(body.gstRate ?? shop.defaultGstRate ?? 5) || 0)
      : 0;

    const lineInputs = body.items.map((item) => {
      const dbProd = item.productId ? productMap.get(item.productId) : undefined;
      const dbVar = item.variantId ? variantMap.get(item.variantId) : undefined;
      return {
        productId: item.productId || undefined,
        variantId: item.variantId || undefined,
        variantName: item.variantName?.trim() || dbVar?.name || undefined,
        title: item.title.trim() || dbProd?.name || "Bakery Item",
        description: item.description?.trim() || undefined,
        weight: item.weight?.trim() || undefined,
        notes: item.notes?.trim() || undefined,
        isCustomCake: Boolean(item.isCustomCake),
        quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
        unitPrice: Number(item.unitPrice),
        catalogPrice:
          item.catalogPrice !== undefined
            ? Number(item.catalogPrice)
            : dbVar?.price ?? dbProd?.price,
        unitCostSnapshot: dbProd?.costPrice ?? undefined,
        itemDiscountAmount: Math.max(0, Number(item.itemDiscountAmount ?? 0) || 0),
        itemGstRate:
          item.itemGstRate !== undefined
            ? Number(item.itemGstRate)
            : dbProd?.itemGstRate ?? undefined,
      };
    });

    const calc = calculatePosTotals({
      items: lineInputs,
      gstEnabled,
      taxType,
      taxInclusive,
      defaultGstRate,
      discountType: couponCode ? "FIXED" : discountType,
      discountValue:
        couponCode && discountType === "PERCENT"
          ? Math.round(
              ((lineInputs.reduce((s, l) => s + l.quantity * l.unitPrice, 0) *
                discountValue) /
                100) *
                100
            ) / 100
          : discountValue,
    });

    // Backend Role Cap Enforcement on Staff/Cashier Discounts (unless verified Owner Coupon)
    const maxStaffPct = shop.staffMaxDiscountPct ?? 10;
    if (
      auth.session.role === "STAFF" &&
      !couponCode &&
      calc.discountPercentOfGross > maxStaffPct
    ) {
      return Response.json(
        {
          error: `Discount of ${calc.discountPercentOfGross}% exceeds cashier limit of ${maxStaffPct}%. Manager/Owner approval required.`,
        },
        { status: 403 }
      );
    }

    // Build Payment Records (Split & Partial Payments supported; Gateway payments NEVER faked!)
    type IncomingPay = {
      method: "CASH" | "UPI" | "CARD" | "BANK_TRANSFER" | "OTHER" | "STRIPE";
      amount: number;
      reference?: string;
      markPaid?: boolean;
    };
    const requestedPayments: IncomingPay[] =
      Array.isArray(body.payments) && body.payments.length > 0
        ? body.payments.filter((p) => Number(p.amount) > 0)
        : !isDraft &&
            (body.paymentMethod === "CASH" ||
              body.paymentMethod === "UPI" ||
              body.paymentMethod === "BANK_TRANSFER" ||
              body.paymentMethod === "OTHER")
          ? [
              {
                method: body.paymentMethod,
                amount: calc.grandTotal,
                reference: body.paymentReference,
                markPaid: true,
              },
            ]
          : [];

    const normalizedPayments = requestedPayments.map((p) => {
      // Honest gateway rule: Stripe / Card gateway cannot be auto-marked PAID without verified webhook;
      // manual cash/UPI/bank transfer collected at counter is confirmed by cashier.
      const isGateway = p.method === "STRIPE" || (p.method === "CARD" && !p.markPaid);
      const isPaid = !isDraft && !isGateway && p.markPaid !== false;
      return {
        method: p.method,
        amount: Math.round(Number(p.amount) * 100) / 100,
        reference: p.reference?.trim() || null,
        status: isPaid ? "PAID" : "PENDING",
      };
    });

    const totalCollected = Math.min(
      calc.grandTotal,
      Math.round(
        normalizedPayments
          .filter((p) => p.status === "PAID")
          .reduce((s, p) => s + p.amount, 0) * 100
      ) / 100
    );
    const balanceDue = Math.max(
      0,
      Math.round((calc.grandTotal - totalCollected) * 100) / 100
    );

    const nextStatus = isDraft
      ? "DRAFT"
      : totalCollected >= calc.grandTotal && calc.grandTotal > 0
        ? "PAID"
        : totalCollected > 0
          ? "PARTIALLY_PAID"
          : "ISSUED";

    const primaryMethod =
      normalizedPayments.length > 1
        ? "SPLIT"
        : normalizedPayments[0]?.method || body.paymentMethod || "CASH";

    const prefix = (shop.invoicePrefix || "INV").replace(/[^A-Z0-9-]/gi, "");
    const yearStr = new Date().getFullYear();

    const customerName = body.customerName?.trim() || "Walk-in Customer";
    const customerPhone = body.customerPhone?.trim() || null;
    const customerEmail = body.customerEmail?.trim() || null;
    const title =
      body.title?.trim() ||
      `POS Sale (${calc.lines.length} item${calc.lines.length === 1 ? "" : "s"})`;

    // Verify optional connectOrderId belongs to shop (prevents duplicate order creation)
    let connectOrder: { id: string; customerId: string; source: string } | null =
      null;
    if (body.connectOrderId) {
      connectOrder = await prisma.order.findFirst({
        where: { id: body.connectOrderId, shopId },
        select: { id: true, customerId: true, source: true },
      });
      if (!connectOrder) {
        return Response.json(
          { error: "Referenced online order not found in this bakery." },
          { status: 404 }
        );
      }
    }

    const orderSource =
      body.orderSource ||
      (connectOrder?.source === "WHATSAPP" ||
      connectOrder?.source === "INSTAGRAM"
        ? (connectOrder.source as "WHATSAPP" | "INSTAGRAM")
        : connectOrder?.source === "MINI_WEBSITE" ||
            connectOrder?.source === "WOOCOMMERCE" ||
            connectOrder?.source === "SHOPIFY" ||
            connectOrder?.source === "CUSTOM_WEBSITE"
          ? "WEBSITE"
          : "POS");

    let created;
    try {
      created = await prisma.$transaction(async (tx) => {
      // Atomic gap-free sequential numbering per bakery, skipping any legacy seed collisions
      let updatedShopSeq = await tx.shop.update({
        where: { id: shopId },
        data: { nextInvoiceSeq: { increment: 1 } },
        select: { nextInvoiceSeq: true },
      });
      let seqNum = Math.max(1, updatedShopSeq.nextInvoiceSeq - 1);
      let invoiceNumber = `${prefix}-${yearStr}-${String(seqNum).padStart(5, "0")}`;
      for (let attempt = 0; attempt < 25; attempt++) {
        const collision = await tx.invoice.findFirst({
          where: { shopId, invoiceNumber },
          select: { id: true },
        });
        if (!collision) break;
        updatedShopSeq = await tx.shop.update({
          where: { id: shopId },
          data: { nextInvoiceSeq: { increment: 1 } },
          select: { nextInvoiceSeq: true },
        });
        seqNum = Math.max(1, updatedShopSeq.nextInvoiceSeq - 1);
        invoiceNumber = `${prefix}-${yearStr}-${String(seqNum).padStart(5, "0")}`;
      }

      // Resolve or reuse customer (no forced registration for walk-in guests)
      let customerId: string | null = body.customerId?.trim() || connectOrder?.customerId || null;
      if (customerId) {
        const custCheck = await tx.customer.findFirst({
          where: { id: customerId, shopId },
          select: { id: true },
        });
        if (!custCheck) customerId = null;
      }
      if (!customerId && customerPhone) {
        const cust = await tx.customer.upsert({
          where: { shopId_phone: { shopId, phone: customerPhone } },
          update: {
            fullName: customerName,
            ...(customerEmail ? { email: customerEmail } : {}),
            ...(nextStatus === "PAID"
              ? {
                  totalOrders: { increment: 1 },
                  lifetimeSpend: { increment: calc.grandTotal },
                  lastOrderDate: new Date().toISOString().slice(0, 10),
                }
              : {}),
          },
          create: {
            shopId,
            fullName: customerName,
            phone: customerPhone,
            email: customerEmail,
            totalOrders: nextStatus === "PAID" ? 1 : 0,
            lifetimeSpend: nextStatus === "PAID" ? calc.grandTotal : 0,
            lastOrderDate:
              nextStatus === "PAID"
                ? new Date().toISOString().slice(0, 10)
                : null,
          },
        });
        customerId = cust.id;
      } else if (customerId && nextStatus === "PAID") {
        await tx.customer.update({
          where: { id: customerId },
          data: {
            totalOrders: { increment: 1 },
            lifetimeSpend: { increment: calc.grandTotal },
            lastOrderDate: new Date().toISOString().slice(0, 10),
          },
        });
      }

      // Connect existing online order OR create POS Order when non-draft & customer linked
      let linkedOrderId: string | null = connectOrder?.id ?? null;
      if (connectOrder && !isDraft) {
        await tx.order.update({
          where: { id: connectOrder.id },
          data: {
            paymentStatus:
              nextStatus === "PAID"
                ? "PAID"
                : nextStatus === "PARTIALLY_PAID"
                  ? "PARTIALLY_PAID"
                  : "PENDING",
          },
        });
      } else if (!linkedOrderId && !isDraft && customerId) {
        let orderNumber = `POS-${yearStr}-${String(seqNum).padStart(5, "0")}`;
        const existingOrd = await tx.order.findFirst({
          where: { orderNumber },
          select: { id: true },
        });
        if (existingOrd) {
          orderNumber = `POS-${shopId.slice(-6).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
        }
        const order = await tx.order.create({
          data: {
            shopId,
            customerId,
            orderNumber,
            source: orderSource === "POS" ? "POS" : orderSource,
            status: nextStatus === "PAID" ? "COMPLETED" : "CONFIRMED",
            fulfillmentType: "PICKUP",
            scheduledFor: new Date().toISOString().slice(0, 16).replace("T", " "),
            subtotal: calc.grossSubtotal,
            discountAmount: calc.totalDiscountAmount,
            totalAmount: calc.grandTotal,
            paymentStatus:
              nextStatus === "PAID"
                ? "PAID"
                : nextStatus === "PARTIALLY_PAID"
                  ? "PARTIALLY_PAID"
                  : "PENDING",
            items: {
              create: calc.lines.map((it) => ({
                shopId,
                productId: it.productId ?? null,
                title: it.title,
                quantity: it.quantity,
                unitPrice: it.unitPrice,
                lineTotal: it.lineTotal,
                customNotes: it.notes ?? null,
              })),
            },
          },
        });
        linkedOrderId = order.id;

        if (totalCollected > 0) {
          await tx.payment.create({
            data: {
              shopId,
              orderId: order.id,
              amount: totalCollected,
              currency: shop.currency || "INR",
              method: primaryMethod,
              status: nextStatus === "PAID" ? "PAID" : "PARTIALLY_PAID",
              providerReference: body.paymentReference?.trim() || null,
              paidAt: new Date(),
            },
          });
        }
      }

      const createdInv = await tx.invoice.create({
        data: {
          shopId,
          orderId: linkedOrderId,
          counterId: validCounterId,
          customerId,
          cashierUserId: auth.session.userId,
          cashierName: auth.session.fullName,
          invoiceNumber,
          invoiceType: "POS_BILL",
          orderSource,
          customerName,
          customerPhone,
          customerEmail,
          title,
          subtotal: calc.grossSubtotal,
          discountType: couponCode ? "COUPON" : discountType,
          discountValue,
          discountAmount: calc.totalDiscountAmount,
          couponCode,
          taxType,
          taxInclusive,
          gstRate: calc.effectiveGstRate,
          cgstAmount: calc.cgstAmount,
          sgstAmount: calc.sgstAmount,
          igstAmount: calc.igstAmount,
          taxAmount: calc.taxAmount,
          totalAmount: calc.grandTotal,
          paidAmount: totalCollected,
          balanceDue,
          currency: shop.currency || "INR",
          paymentMethod: primaryMethod,
          paymentReference: body.paymentReference?.trim() || null,
          status: nextStatus,
          paidAt: nextStatus === "PAID" ? new Date() : null,
          idempotencyKey: idemKey ?? null,
          notes: body.notes?.trim() || null,
          items: {
            create: calc.lines.map((l) => ({
              shopId,
              productId: l.productId ?? null,
              variantId: l.variantId ?? null,
              variantName: l.variantName ?? null,
              title: l.title,
              description: l.description ?? null,
              weight: l.weight ?? null,
              notes: l.notes ?? null,
              isCustomCake: Boolean(l.isCustomCake),
              quantity: l.quantity,
              unitPrice: l.unitPrice,
              catalogPrice: l.catalogPrice ?? null,
              unitCostSnapshot: l.unitCostSnapshot ?? null,
              discountAmount: l.itemDiscount,
              gstRate: l.gstRateApplied,
              taxAmount: l.lineTaxAmount,
              lineTotal: l.lineTotal,
            })),
          },
          payments: {
            create: normalizedPayments.map((p) => ({
              shopId,
              method: p.method,
              amount: p.amount,
              reference: p.reference,
              status: p.status,
              collectedByUserId: auth.session.userId,
              collectedByName: auth.session.fullName,
            })),
          },
        },
        include: { counter: true, items: true, payments: true },
      });

      // Atomic concurrency-safe stock deduction + movement log inside the ACID transaction
      if (!isDraft) {
        for (const [vid, reqQty] of qtyByVariant.entries()) {
          const v = variantMap.get(vid)!;
          if (!v.trackStock) continue;
          const decVar = await tx.productVariant.updateMany({
            where: { id: vid, shopId, trackStock: true, stockQty: { gte: reqQty } },
            data: { stockQty: { decrement: reqQty } },
          });
          if (decVar.count === 0) {
            const latestVar = await tx.productVariant.findFirst({
              where: { id: vid, shopId },
              select: { name: true, stockQty: true },
            });
            throw new InsufficientStockError(
              `Insufficient stock for variant "${latestVar?.name ?? v.name}": available ${latestVar?.stockQty ?? 0}, requested ${reqQty}.`
            );
          }
          const updatedVar = await tx.productVariant.findUnique({
            where: { id: vid },
            select: { stockQty: true },
          });
          await tx.stockMovement.create({
            data: {
              shopId,
              productId: v.productId,
              variantId: vid,
              invoiceId: createdInv.id,
              changeQty: -reqQty,
              reason: "POS_SALE",
              balanceAfter: updatedVar?.stockQty ?? 0,
              actorUserId: auth.session.userId,
              actorName: auth.session.fullName,
              note: `Deducted (${v.name}) for ${invoiceNumber}`,
            },
          });
        }
        for (const [pid, reqQty] of qtyByProduct.entries()) {
          const p = productMap.get(pid)!;
          if (!p.trackStock) continue;
          const decProd = await tx.product.updateMany({
            where: { id: pid, shopId, trackStock: true, stockQty: { gte: reqQty } },
            data: { stockQty: { decrement: reqQty } },
          });
          if (decProd.count === 0) {
            const latestProd = await tx.product.findFirst({
              where: { id: pid, shopId },
              select: { name: true, stockQty: true },
            });
            throw new InsufficientStockError(
              `Insufficient stock for "${latestProd?.name ?? p.name}": available ${latestProd?.stockQty ?? 0}, requested ${reqQty}.`
            );
          }
          const updatedProd = await tx.product.findUnique({
            where: { id: pid },
            select: { stockQty: true },
          });
          await tx.stockMovement.create({
            data: {
              shopId,
              productId: pid,
              invoiceId: createdInv.id,
              changeQty: -reqQty,
              reason: "POS_SALE",
              balanceAfter: updatedProd?.stockQty ?? 0,
              actorUserId: auth.session.userId,
              actorName: auth.session.fullName,
              note: `Deducted for ${invoiceNumber}`,
            },
          });
        }
      }

      await tx.posAuditLog.create({
        data: {
          shopId,
          invoiceId: createdInv.id,
          actorUserId: auth.session.userId,
          actorName: auth.session.fullName,
          actorRole: auth.session.role,
          action: isDraft ? "BILL_CREATED" : "PAYMENT_RECORDED",
          summary: `${invoiceNumber} (${nextStatus}) · Total ₹${calc.grandTotal}, Paid ₹${totalCollected}, Discount ₹${calc.totalDiscountAmount}, Tax ₹${calc.taxAmount}.`,
        },
      });

      return createdInv;
    });
    } catch (err) {
      if (err instanceof InsufficientStockError) {
        return Response.json({ error: err.message }, { status: 409 });
      }
      throw err;
    }

    if (!isDraft && (qtyByProduct.size > 0 || qtyByVariant.size > 0)) {
      await invalidateStaleAiDraftsForShop(shopId);
    }

    return Response.json({ invoice: serializeInvoice(created) }, { status: 201 });
  }

  // Path 2: Legacy Order Invoice / Manual Subscription Invoice (preserved cleanly)
  if (auth.session.role !== "OWNER" && auth.session.role !== "MANAGER") {
    return Response.json(
      { error: "Access denied. Required role: OWNER or MANAGER." },
      { status: 403 }
    );
  }

  let subtotal = Number(body.subtotal ?? 0);
  const taxAmount = Math.max(0, Number(body.taxAmount ?? 0));
  let title = body.title?.trim() || "";
  let customerName = body.customerName?.trim() || null;
  let customerPhone = body.customerPhone?.trim() || null;
  let linkedOrderId: string | null = null;
  let orderSource = body.orderSource || "MANUAL";

  if (body.orderId) {
    const order = await prisma.order.findFirst({
      where: { id: body.orderId, shopId },
      include: { customer: true },
    });
    if (!order) {
      return Response.json(
        { error: "Order not found in your bakery tenant." },
        { status: 404 }
      );
    }
    linkedOrderId = order.id;
    subtotal = order.totalAmount;
    customerName = order.customer.fullName;
    customerPhone = order.customer.phone;
    orderSource =
      order.source === "WHATSAPP" || order.source === "INSTAGRAM"
        ? order.source
        : order.source === "MINI_WEBSITE" ||
            order.source === "WOOCOMMERCE" ||
            order.source === "SHOPIFY"
          ? "WEBSITE"
          : "POS";
    title = title || `Order ${order.orderNumber} Invoice`;
  }

  if (!title || !Number.isFinite(subtotal) || subtotal <= 0) {
    return Response.json(
      {
        error:
          "Invoice title and a positive subtotal (or valid orderId / items) are required.",
      },
      { status: 400 }
    );
  }

  const prefix = (shop.invoicePrefix || "INV").replace(/[^A-Z0-9-]/gi, "");
  const yearStr = new Date().getFullYear();
  const totalAmount = Number((subtotal + taxAmount).toFixed(2));

  const created = await prisma.$transaction(async (tx) => {
    const updatedShopSeq = await tx.shop.update({
      where: { id: shopId },
      data: { nextInvoiceSeq: { increment: 1 } },
      select: { nextInvoiceSeq: true },
    });
    const seqNum = Math.max(1, updatedShopSeq.nextInvoiceSeq - 1);
    const invoiceNumber = `${prefix}-${yearStr}-${String(seqNum).padStart(5, "0")}`;

    return tx.invoice.create({
      data: {
        shopId,
        orderId: linkedOrderId,
        counterId: validCounterId,
        cashierUserId: auth.session.userId,
        cashierName: auth.session.fullName,
        invoiceNumber,
        invoiceType:
          body.invoiceType === "SUBSCRIPTION_INVOICE"
            ? "SUBSCRIPTION_INVOICE"
            : "ORDER_INVOICE",
        orderSource,
        customerName,
        customerPhone,
        title,
        subtotal,
        taxAmount,
        totalAmount,
        paidAmount: 0,
        balanceDue: totalAmount,
        currency: shop.currency || "INR",
        status: "ISSUED",
        dueDate: body.dueDate?.trim() || null,
      },
      include: { counter: true, items: true, payments: true },
    });
  });

  return Response.json({ invoice: serializeInvoice(created) }, { status: 201 });
}
