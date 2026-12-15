"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  CakeSlice,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  Monitor,
  PackageCheck,
  Printer,
  Receipt,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Tag,
  Trash2,
  UserPlus,
  WifiOff,
} from "lucide-react";
import { InvoicePreviewModal } from "@/components/dashboard/billing/InvoicePreviewModal";
import type { CustomerFormValues } from "@/components/dashboard/CustomersView";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { StatCard } from "@/components/ui/StatCard";
import { formatCurrency, formatDateTimeIN } from "@/lib/currency";
import { calculatePosTotals } from "@/lib/posCalculations";
import { parseNaturalLanguageOrder, type ParsedPosItem } from "@/lib/posParser";
import type {
  BillingCounter,
  Category,
  CouponOfferView,
  Customer,
  DiscountKind,
  GstTaxType,
  Invoice,
  InvoiceStatus,
  Order,
  PosAuditLogView,
  PosPaymentMethod,
  PrinterPaperSize,
  PrinterProfileView,
  Product,
  Shop,
  StockMovementView,
  UserRole,
} from "@/types/database";

export interface PosBillSubmitPayload {
  mode: "DRAFT" | "COMPLETE";
  connectOrderId?: string;
  orderSource?: "POS" | "WEBSITE" | "WHATSAPP" | "INSTAGRAM" | "MANUAL";
  counterId?: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  discountType?: DiscountKind;
  discountValue?: number;
  discountAmount: number;
  couponCode?: string;
  taxType?: GstTaxType;
  taxInclusive?: boolean;
  gstEnabled?: boolean;
  gstRate: number;
  paymentMethod: PosPaymentMethod;
  paymentReference?: string;
  payments?: {
    method: "CASH" | "UPI" | "CARD" | "BANK_TRANSFER" | "OTHER" | "STRIPE";
    amount: number;
    reference?: string;
    markPaid?: boolean;
  }[];
  idempotencyKey?: string;
  notes?: string;
  items: {
    productId?: string;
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
}

interface BillDraftLine {
  id: string;
  productId?: string;
  title: string;
  description?: string;
  weight?: string;
  notes?: string;
  isCustomCake?: boolean;
  quantity: number;
  unitPrice: number;
  catalogPrice?: number;
  itemDiscountAmount: number;
  itemGstRate?: number;
}

interface PaymentSplitDraft {
  id: string;
  method: "CASH" | "UPI" | "CARD" | "BANK_TRANSFER" | "OTHER";
  amount: string;
  reference: string;
}

interface OfflineQueuedBill {
  idempotencyKey: string;
  queuedAt: string;
  grandTotal: number;
  payload: PosBillSubmitPayload;
}

interface PosBillingViewProps {
  shop: Shop;
  userRole: UserRole;
  products: Product[];
  categories: Category[];
  customers: Customer[];
  orders: Order[];
  invoices: Invoice[];
  counters: BillingCounter[];
  couponOffers: CouponOfferView[];
  stockMovements: StockMovementView[];
  posAuditLogs: PosAuditLogView[];
  todayIso: string;
  onCreatePosBill: (payload: PosBillSubmitPayload) => Promise<Invoice>;
  onRecordInvoicePayment: (
    invoiceId: string,
    payload: {
      paymentMethod: "CASH" | "UPI" | "CARD" | "BANK_TRANSFER" | "OTHER";
      paymentAmount: number;
      paymentReference?: string;
    }
  ) => Promise<void>;
  onUpdateInvoiceStatus: (
    invoiceId: string,
    status: InvoiceStatus,
    extra?: { refundReason?: string; paymentMethod?: PosPaymentMethod }
  ) => Promise<void>;
  onDeleteDraftInvoice: (invoiceId: string) => Promise<void>;
  onShareInvoiceWhatsApp: (
    invoiceId: string,
    phone?: string
  ) => Promise<{ sent: boolean; error?: string; waMeUrl?: string }>;
  onStartStripeCheckout: (orderId: string) => Promise<{
    checkoutUrl?: string;
    error?: string;
  }>;
  onAddCounter: (values: {
    name: string;
    registerCode: string;
    printerName: string;
    paperWidthMm: number;
    autoPrintReceipt: boolean;
  }) => Promise<void>;
  onToggleCounterActive: (counterId: string, isActive: boolean) => Promise<void>;
  onDeleteCounter: (counterId: string) => Promise<void>;
  onAdjustInventory: (payload: {
    productId: string;
    changeQty: number;
    reason: "RESTOCK" | "MANUAL_ADJUST";
    note?: string;
    trackStock?: boolean;
    lowStockThreshold?: number;
  }) => Promise<void>;
  onSaveCouponOffer: (payload: {
    code: string;
    description?: string;
    discountType: "PERCENT" | "FIXED";
    discountValue: number;
    maxDiscountInr?: number;
    minOrderInr?: number;
  }) => Promise<void>;
  onDeleteCouponOffer: (id: string) => Promise<void>;
  onAddCustomer: (values: CustomerFormValues) => Promise<Customer | void>;
  printers?: PrinterProfileView[];
  onNavigatePrinters?: () => void;
  onDispatchInvoicePrint?: (
    invoice: Invoice,
    opts?: {
      paperSize?: PrinterPaperSize;
      isReprint?: boolean;
      dedupeKey?: string;
    }
  ) => Promise<void>;
  onPrintKitchenForInvoice?: (invoice: Invoice) => Promise<void>;
  onPrintPackingForInvoice?: (invoice: Invoice) => Promise<void>;
}

const NL_EXAMPLES = [
  "250 rupees pineapple cake",
  "2 chocolate cakes at 500 rupees each",
  "1 black forest cake 750 rupees",
  "3 pastries at 60 rupees each",
];

function makeIdemKey(): string {
  return `pos_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function PosBillingView({
  shop,
  userRole,
  products,
  categories,
  customers,
  orders,
  invoices,
  counters,
  couponOffers,
  stockMovements,
  posAuditLogs,
  todayIso,
  onCreatePosBill,
  onRecordInvoicePayment,
  onUpdateInvoiceStatus,
  onDeleteDraftInvoice,
  onShareInvoiceWhatsApp,
  onStartStripeCheckout,
  onAddCounter,
  onToggleCounterActive,
  onDeleteCounter,
  onAdjustInventory,
  onSaveCouponOffer,
  onDeleteCouponOffer,
  onAddCustomer,
  printers = [],
  onNavigatePrinters,
  onDispatchInvoicePrint,
  onPrintKitchenForInvoice,
  onPrintPackingForInvoice,
}: PosBillingViewProps) {
  const [activeTab, setActiveTab] = useState<
    "pos" | "history" | "inventory" | "counters" | "reports"
  >("pos");

  const offlineKey = `bakery_pos_offline_${shop.id}`;
  const [isOnline, setIsOnline] = useState(() =>
    typeof window !== "undefined" ? navigator.onLine : true
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedBill[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(offlineKey);
      return raw ? (JSON.parse(raw) as OfflineQueuedBill[]) : [];
    } catch {
      return [];
    }
  });
  const [syncingOffline, setSyncingOffline] = useState(false);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const persistOfflineQueue = (next: OfflineQueuedBill[]) => {
    setOfflineQueue(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(offlineKey, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
    }
  };

  // POS Register State
  const activeCounters = counters.filter((c) => c.isActive);
  const [selectedCounterId, setSelectedCounterId] = useState<string>(
    activeCounters[0]?.id ?? ""
  );
  const [catalogSearch, setCatalogSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [nlInput, setNlInput] = useState("");
  const [pendingParsed, setPendingParsed] = useState<ParsedPosItem[]>([]);
  const [billLines, setBillLines] = useState<BillDraftLine[]>([]);

  // Order link, source & Customer selection
  const [connectOrderId, setConnectOrderId] = useState("");
  const [orderSource, setOrderSource] = useState<
    "POS" | "WEBSITE" | "WHATSAPP" | "INSTAGRAM" | "MANUAL"
  >("POS");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [billNotes, setBillNotes] = useState("");

  // Discount & Offer State
  const [discountType, setDiscountType] = useState<DiscountKind>("FIXED");
  const [discountInput, setDiscountInput] = useState("0");
  const [selectedCouponCode, setSelectedCouponCode] = useState("");

  // Indian GST Configuration for current bill
  const [gstEnabled, setGstEnabled] = useState(shop.gstEnabled ?? true);
  const [taxType, setTaxType] = useState<GstTaxType>(
    shop.gstEnabled === false
      ? "NONE"
      : (shop.defaultTaxType as GstTaxType) || "CGST_SGST"
  );
  const [taxInclusive, setTaxInclusive] = useState(
    shop.gstInclusivePricing ?? false
  );
  const [gstRateInput, setGstRateInput] = useState(
    String(shop.defaultGstRate ?? 5)
  );

  // Split & Partial Payment State
  const [useSplitPayment, setUseSplitPayment] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PosPaymentMethod>("CASH");
  const [paymentReference, setPaymentReference] = useState("");
  const [partialCashAmount, setPartialCashAmount] = useState("");
  const [splitRows, setSplitRows] = useState<PaymentSplitDraft[]>([
    { id: "sp1", method: "CASH", amount: "", reference: "" },
    { id: "sp2", method: "UPI", amount: "", reference: "" },
  ]);

  const [posError, setPosError] = useState<string | null>(null);
  const [posStatus, setPosStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Modals: Custom Cake / Quick Customer / Collect Partial Payment / Refund
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [ccName, setCcName] = useState("Custom Celebration Cake");
  const [ccDesc, setCcDesc] = useState("");
  const [ccWeight, setCcWeight] = useState("1kg");
  const [ccQty, setCcQty] = useState("1");
  const [ccPrice, setCcPrice] = useState("");
  const [ccNotes, setCcNotes] = useState("");

  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [qcName, setQcName] = useState("");
  const [qcPhone, setQcPhone] = useState("");
  const [qcEmail, setQcEmail] = useState("");

  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [collectTarget, setCollectTarget] = useState<Invoice | null>(null);
  const [collectMethod, setCollectMethod] = useState<
    "CASH" | "UPI" | "BANK_TRANSFER" | "OTHER"
  >("UPI");
  const [collectAmount, setCollectAmount] = useState("");
  const [collectRef, setCollectRef] = useState("");

  const [refundTarget, setRefundTarget] = useState<{
    invoice: Invoice;
    targetStatus: "REFUNDED" | "CANCELLED";
  } | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [stripeResult, setStripeResult] = useState<string | null>(null);

  // History filters
  const [historyFilter, setHistoryFilter] = useState<
    "ALL" | "PAID" | "PARTIALLY_PAID" | "ISSUED" | "DRAFT" | "REFUND_CANCEL"
  >("ALL");
  const [dateFilter, setDateFilter] = useState<
    "ALL" | "TODAY" | "YESTERDAY" | "WEEK" | "MONTH" | "CUSTOM"
  >("ALL");
  const [customFrom, setCustomFrom] = useState(todayIso);
  const [customTo, setCustomTo] = useState(todayIso);
  const [methodFilter, setMethodFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");

  // Report Period
  const [reportPeriod, setReportPeriod] = useState<
    "DAILY" | "WEEKLY" | "MONTHLY" | "ALL"
  >("MONTHLY");

  // Counter & Offer & Inventory forms
  const [counterName, setCounterName] = useState("");
  const [registerCode, setRegisterCode] = useState("");
  const [printerName, setPrinterName] = useState("");
  const [paperWidthMm, setPaperWidthMm] = useState<58 | 80>(80);
  const [autoPrintReceipt, setAutoPrintReceipt] = useState(false);
  const [counterError, setCounterError] = useState<string | null>(null);

  const [offerCode, setOfferCode] = useState("");
  const [offerDesc, setOfferDesc] = useState("");
  const [offerType, setOfferType] = useState<"PERCENT" | "FIXED">("PERCENT");
  const [offerValue, setOfferValue] = useState("10");
  const [offerMinOrder, setOfferMinOrder] = useState("0");

  const [invProductId, setInvProductId] = useState(products[0]?.id ?? "");
  const [invDelta, setInvDelta] = useState("10");
  const [invReason, setInvReason] = useState<"RESTOCK" | "MANUAL_ADJUST">("RESTOCK");
  const [invNote, setInvNote] = useState("");

  const canManageAdmin = userRole === "OWNER" || userRole === "MANAGER";

  const selectedCustomerObj = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId]
  );

  const customerOutstanding = useMemo(() => {
    if (!selectedCustomerObj) return 0;
    return invoices
      .filter(
        (i) =>
          (i.customerId === selectedCustomerObj.id ||
            (selectedCustomerObj.phone &&
              i.customerPhone === selectedCustomerObj.phone)) &&
          i.status !== "CANCELLED" &&
          i.status !== "REFUNDED" &&
          i.status !== "VOID" &&
          (i.balanceDue ?? 0) > 0
      )
      .reduce((s, i) => s + (i.balanceDue ?? 0), 0);
  }, [invoices, selectedCustomerObj]);

  // Coupon Preview Value
  const appliedCoupon = useMemo(
    () =>
      selectedCouponCode
        ? couponOffers.find((o) => o.code === selectedCouponCode && o.isActive)
        : undefined,
    [couponOffers, selectedCouponCode]
  );

  const calc = useMemo(() => {
    const rawGst = Math.max(0, Number.parseFloat(gstRateInput || "0") || 0);
    let effectiveDiscType: DiscountKind = discountType;
    let effectiveDiscVal = Math.max(
      0,
      Number.parseFloat(discountInput || "0") || 0
    );

    if (appliedCoupon) {
      const grossEst = billLines.reduce(
        (s, l) => s + l.quantity * l.unitPrice,
        0
      );
      effectiveDiscType = "FIXED";
      if (appliedCoupon.discountType === "PERCENT") {
        let amt = (grossEst * appliedCoupon.discountValue) / 100;
        if (appliedCoupon.maxDiscountInr && amt > appliedCoupon.maxDiscountInr) {
          amt = appliedCoupon.maxDiscountInr;
        }
        effectiveDiscVal = Number(amt.toFixed(2));
      } else {
        effectiveDiscVal = appliedCoupon.discountValue;
      }
    }

    return calculatePosTotals({
      items: billLines.map((l) => ({
        productId: l.productId,
        title: l.title,
        description: l.description,
        weight: l.weight,
        notes: l.notes,
        isCustomCake: l.isCustomCake,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        catalogPrice: l.catalogPrice,
        itemDiscountAmount: l.itemDiscountAmount,
        itemGstRate: l.itemGstRate,
      })),
      gstEnabled,
      taxType: gstEnabled ? (taxType === "NONE" ? "CGST_SGST" : taxType) : "NONE",
      taxInclusive,
      defaultGstRate: rawGst,
      discountType: effectiveDiscType,
      discountValue: effectiveDiscVal,
    });
  }, [
    billLines,
    gstEnabled,
    taxType,
    taxInclusive,
    gstRateInput,
    discountType,
    discountInput,
    appliedCoupon,
  ]);

  const splitSum = useMemo(
    () =>
      Number(
        splitRows
          .reduce(
            (s, r) => s + Math.max(0, Number.parseFloat(r.amount || "0") || 0),
            0
          )
          .toFixed(2)
      ),
    [splitRows]
  );

  // Catalog filtering
  const filteredProducts = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== "ALL" && p.categoryId !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.sku || "").toLowerCase().includes(q) ||
        (p.flavors || "").toLowerCase().includes(q)
      );
    });
  }, [products, catalogSearch, selectedCategory]);

  // Connect existing Website / WhatsApp / Instagram Order into Register without creating duplicate sale
  const handleSelectOnlineOrder = (oid: string) => {
    setConnectOrderId(oid);
    if (!oid) return;
    const ord = orders.find((o) => o.id === oid);
    if (!ord) return;
    setSelectedCustomerId(ord.customerId);
    const linkedCust = customers.find((c) => c.id === ord.customerId);
    setCustomerName(ord.customerName);
    setCustomerPhone(linkedCust?.phone || "");
    setCustomerEmail(linkedCust?.email || "");
    const mappedSrc: "POS" | "WEBSITE" | "WHATSAPP" | "INSTAGRAM" | "MANUAL" =
      ord.source === "WHATSAPP" || ord.source === "INSTAGRAM"
        ? (ord.source as "WHATSAPP" | "INSTAGRAM")
        : ord.source === "MINI_WEBSITE" ||
            ord.source === "WOOCOMMERCE" ||
            ord.source === "SHOPIFY" ||
            ord.source === "CUSTOM_WEBSITE"
          ? "WEBSITE"
          : "POS";
    setOrderSource(mappedSrc);
    if (ord.items.length > 0) {
      setBillLines(
        ord.items.map((it, idx) => ({
          id: `ord_${ord.id}_${idx}`,
          productId: it.productId,
          title: it.title,
          notes: it.customNotes,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          catalogPrice: it.unitPrice,
          itemDiscountAmount: 0,
        }))
      );
    }
    setPosStatus(
      `Loaded online order ${ord.orderNumber} (${mappedSrc}) without duplicating order record.`
    );
  };

  // Natural Language Quick Billing
  const handleParseNl = () => {
    setPosError(null);
    if (!nlInput.trim()) {
      setPosError(
        "Type an order phrase to parse (e.g., 2 chocolate cakes at 500 rupees each)."
      );
      return;
    }
    const parsed = parseNaturalLanguageOrder(nlInput, products);
    if (parsed.length === 0) {
      setPosError(
        "Could not detect products. Try formats like '2 chocolate cakes at 500 rupees each'."
      );
      return;
    }
    const needingConfirm = parsed.filter((p) => p.priceMismatch);
    const readyItems = parsed.filter((p) => !p.priceMismatch);
    if (readyItems.length > 0) {
      setBillLines((prev) => [
        ...prev,
        ...readyItems.map((item, idx) => ({
          id: `${item.id}_${idx}`,
          productId: item.matchedProduct?.id,
          title: item.title,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          catalogPrice: item.catalogPrice,
          itemDiscountAmount: 0,
        })),
      ]);
    }
    if (needingConfirm.length > 0) setPendingParsed(needingConfirm);
    else setNlInput("");
  };

  const resolvePriceMismatch = (
    item: ParsedPosItem,
    choice: "CATALOG" | "ENTERED"
  ) => {
    const unitPrice =
      choice === "CATALOG"
        ? item.priceMismatch!.catalogPrice
        : item.priceMismatch!.enteredPrice;
    setBillLines((prev) => [
      ...prev,
      {
        id: `${item.id}_resolved`,
        productId: item.matchedProduct?.id,
        title: item.title,
        quantity: item.quantity,
        unitPrice,
        catalogPrice: item.catalogPrice,
        itemDiscountAmount: 0,
      },
    ]);
    setPendingParsed((prev) => prev.filter((p) => p.id !== item.id));
    if (pendingParsed.length <= 1) setNlInput("");
  };

  const addCatalogProduct = (product: Product) => {
    setPosError(null);
    if (product.priceOnRequest || product.price <= 0) {
      setPosError(
        `"${product.name}" has Price on Request. Use "Add Custom Cake / Manual Price" with owner-approved price.`
      );
      return;
    }
    const currentCartQty = billLines
      .filter((l) => l.productId === product.id)
      .reduce((s, l) => s + l.quantity, 0);
    if (product.trackStock && (product.stockQty ?? 0) <= currentCartQty) {
      setPosError(
        `Out of stock for "${product.name}" (available: ${product.stockQty ?? 0}). Restock in Inventory tab.`
      );
      return;
    }
    setBillLines((prev) => {
      const existing = prev.find(
        (l) => l.productId === product.id && l.unitPrice === product.price
      );
      if (existing) {
        return prev.map((l) =>
          l.id === existing.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [
        ...prev,
        {
          id: `cat_${product.id}_${Date.now().toString(36)}`,
          productId: product.id,
          title: product.name,
          quantity: 1,
          unitPrice: product.price,
          catalogPrice: product.price,
          itemDiscountAmount: 0,
          itemGstRate: product.itemGstRate,
        },
      ];
    });
  };

  const handleAddCustomCakeItem = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = Number.parseFloat(ccPrice);
    const parsedQty = Math.max(1, Number.parseInt(ccQty || "1", 10) || 1);
    if (!ccName.trim() || Number.isNaN(parsedPrice) || parsedPrice <= 0) {
      setPosError("Custom cake / manual item requires name and owner-approved price > 0.");
      return;
    }
    setBillLines((prev) => [
      ...prev,
      {
        id: `cc_${Date.now().toString(36)}`,
        title: ccName.trim(),
        description: ccDesc.trim() || undefined,
        weight: ccWeight.trim() || undefined,
        notes: ccNotes.trim() || undefined,
        isCustomCake: true,
        quantity: parsedQty,
        unitPrice: parsedPrice,
        itemDiscountAmount: 0,
      },
    ]);
    setCustomModalOpen(false);
    setCcPrice("");
    setCcNotes("");
    setCcDesc("");
  };

  const buildCurrentSubmitPayload = (
    mode: "DRAFT" | "COMPLETE"
  ): PosBillSubmitPayload => {
    const rawGst = Math.max(0, Number.parseFloat(gstRateInput || "0") || 0);
    let payments: PosBillSubmitPayload["payments"] = undefined;
    let effectiveMethod = paymentMethod;

    if (mode === "COMPLETE") {
      if (useSplitPayment) {
        const nonZero = splitRows
          .map((r) => ({
            method: r.method,
            amount: Math.max(0, Number.parseFloat(r.amount || "0") || 0),
            reference: r.reference.trim() || undefined,
            markPaid: r.method !== "CARD",
          }))
          .filter((p) => p.amount > 0);
        if (nonZero.length > 0) {
          payments = nonZero;
          effectiveMethod = nonZero.length > 1 ? "SPLIT" : nonZero[0].method;
        }
      } else if (
        paymentMethod === "CASH" ||
        paymentMethod === "UPI" ||
        paymentMethod === "BANK_TRANSFER" ||
        paymentMethod === "OTHER"
      ) {
        const enteredAmt = partialCashAmount.trim()
          ? Math.max(0, Number.parseFloat(partialCashAmount) || 0)
          : calc.grandTotal;
        if (enteredAmt > 0) {
          payments = [
            {
              method: paymentMethod,
              amount: Math.min(calc.grandTotal, enteredAmt),
              reference: paymentReference.trim() || undefined,
              markPaid: true,
            },
          ];
        }
      }
    }

    return {
      mode,
      connectOrderId: connectOrderId || undefined,
      orderSource,
      counterId: selectedCounterId || undefined,
      customerId: selectedCustomerId || undefined,
      customerName: customerName.trim() || "Walk-in Customer",
      customerPhone: customerPhone.trim() || undefined,
      customerEmail: customerEmail.trim() || undefined,
      discountType: selectedCouponCode ? "COUPON" : discountType,
      discountValue: Math.max(0, Number.parseFloat(discountInput || "0") || 0),
      discountAmount: calc.totalDiscountAmount,
      couponCode: selectedCouponCode || undefined,
      taxType: gstEnabled ? taxType : "NONE",
      taxInclusive,
      gstEnabled,
      gstRate: rawGst,
      paymentMethod: effectiveMethod,
      paymentReference: paymentReference.trim() || undefined,
      payments,
      idempotencyKey: makeIdemKey(),
      notes: billNotes.trim() || undefined,
      items: billLines.map((l) => ({
        productId: l.productId,
        title: l.title.trim(),
        description: l.description,
        weight: l.weight,
        notes: l.notes,
        isCustomCake: l.isCustomCake,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        catalogPrice: l.catalogPrice,
        itemDiscountAmount: l.itemDiscountAmount,
        itemGstRate: l.itemGstRate,
      })),
    };
  };

  const clearRegisterForm = () => {
    setBillLines([]);
    setConnectOrderId("");
    setOrderSource("POS");
    setSelectedCustomerId("");
    setCustomerName("");
    setCustomerPhone("");
    setCustomerEmail("");
    setBillNotes("");
    setDiscountInput("0");
    setSelectedCouponCode("");
    setPaymentReference("");
    setPartialCashAmount("");
    setUseSplitPayment(false);
    setSplitRows([
      { id: "sp1", method: "CASH", amount: "", reference: "" },
      { id: "sp2", method: "UPI", amount: "", reference: "" },
    ]);
  };

  const handleSubmitBill = async (mode: "DRAFT" | "COMPLETE") => {
    setPosError(null);
    setPosStatus(null);
    if (billLines.length === 0) {
      setPosError("Add at least one item to the bill.");
      return;
    }
    if (
      billLines.some((l) => !l.title.trim() || l.unitPrice <= 0 || l.quantity < 1)
    ) {
      setPosError("All line items require name, qty >= 1, and price > 0.");
      return;
    }

    const payload = buildCurrentSubmitPayload(mode);

    if (!isOnline) {
      const entry: OfflineQueuedBill = {
        idempotencyKey: payload.idempotencyKey!,
        queuedAt: new Date().toISOString(),
        grandTotal: calc.grandTotal,
        payload,
      };
      persistOfflineQueue([entry, ...offlineQueue]);
      clearRegisterForm();
      setPosStatus(
        "Offline mode: Bill saved to local pending queue (PENDING SYNC — not finalized or numbered until synced to server)."
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await onCreatePosBill(payload);
      clearRegisterForm();
      if (mode === "COMPLETE") {
        const modePref = shop.posPrintMode || "ASK_BEFORE_PRINT";
        if (modePref === "AUTO_PRINT" && onDispatchInvoicePrint) {
          void onDispatchInvoicePrint(created, {
            dedupeKey: `AUTO_RECEIPT:${created.id}`,
          });
          if (shop.autoPrintKitchenTicket && onPrintKitchenForInvoice) {
            void onPrintKitchenForInvoice(created);
          }
          if (shop.autoPrintPackingSlip && onPrintPackingForInvoice) {
            void onPrintPackingForInvoice(created);
          }
          setPosStatus(
            `Bill ${created.invoiceNumber} finalized & auto-dispatched to configured printer(s).`
          );
        } else if (modePref === "MANUAL_ONLY") {
          setPosStatus(
            `Bill ${created.invoiceNumber} finalized. Manual print mode is active — click Receipt / Reprint anytime.`
          );
        } else {
          setPreviewInvoice(created);
        }
      } else {
        setPreviewInvoice(created);
      }
    } catch (err) {
      setPosError(
        err instanceof Error ? err.message : "Failed to complete POS bill."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncOfflineQueue = async () => {
    if (!isOnline || offlineQueue.length === 0) return;
    setSyncingOffline(true);
    setPosError(null);
    const remaining: OfflineQueuedBill[] = [];
    let syncedCount = 0;

    for (const q of offlineQueue) {
      try {
        await onCreatePosBill(q.payload);
        syncedCount += 1;
      } catch {
        remaining.push(q);
      }
    }
    persistOfflineQueue(remaining);
    setSyncingOffline(false);
    setPosStatus(
      `Synced ${syncedCount} offline bill(s) with server sequential numbers.${
        remaining.length > 0 ? ` ${remaining.length} still pending.` : ""
      }`
    );
  };

  // Sales History Filtering
  const filteredInvoices = useMemo(() => {
    const anchorMs = new Date(`${todayIso}T00:00:00Z`).getTime();
    const yesterdayIso = new Date(anchorMs - 86400000).toISOString().slice(0, 10);
    const weekStartIso = new Date(anchorMs - 6 * 86400000)
      .toISOString()
      .slice(0, 10);
    const monthStartIso = `${todayIso.slice(0, 7)}-01`;

    return invoices.filter((inv) => {
      if (historyFilter === "REFUND_CANCEL") {
        if (
          inv.status !== "REFUNDED" &&
          inv.status !== "CANCELLED" &&
          inv.status !== "VOID"
        ) {
          return false;
        }
      } else if (historyFilter !== "ALL" && inv.status !== historyFilter) {
        return false;
      }

      if (methodFilter !== "ALL" && inv.paymentMethod !== methodFilter) {
        return false;
      }
      if (
        sourceFilter !== "ALL" &&
        (inv.orderSource || "POS") !== sourceFilter
      ) {
        return false;
      }

      const d = inv.createdAt.slice(0, 10);
      if (dateFilter === "TODAY" && d !== todayIso) return false;
      if (dateFilter === "YESTERDAY" && d !== yesterdayIso) return false;
      if (dateFilter === "WEEK" && d < weekStartIso) return false;
      if (dateFilter === "MONTH" && d < monthStartIso) return false;
      if (dateFilter === "CUSTOM") {
        if (customFrom && d < customFrom) return false;
        if (customTo && d > customTo) return false;
      }
      return true;
    });
  }, [
    invoices,
    historyFilter,
    methodFilter,
    sourceFilter,
    dateFilter,
    customFrom,
    customTo,
    todayIso,
  ]);

  // POS Analytics & Profit (strictly guarded when costPrice is missing)
  const reports = useMemo(() => {
    const anchorMs = new Date(`${todayIso}T00:00:00Z`).getTime();
    const weekStart = new Date(anchorMs - 6 * 86400000)
      .toISOString()
      .slice(0, 10);
    const monthStart = new Date(anchorMs - 29 * 86400000)
      .toISOString()
      .slice(0, 10);

    const periodInvoices = invoices.filter((i) => {
      const d = i.createdAt.slice(0, 10);
      if (reportPeriod === "DAILY") return d === todayIso;
      if (reportPeriod === "WEEKLY") return d >= weekStart;
      if (reportPeriod === "MONTHLY") return d >= monthStart;
      return true;
    });

    const settled = periodInvoices.filter(
      (i) => i.status === "PAID" || i.status === "PARTIALLY_PAID"
    );
    const activeNonCancelled = periodInvoices.filter(
      (i) =>
        i.status !== "DRAFT" &&
        i.status !== "CANCELLED" &&
        i.status !== "REFUNDED" &&
        i.status !== "VOID"
    );
    const refunded = periodInvoices.filter(
      (i) =>
        i.status === "REFUNDED" ||
        i.status === "CANCELLED" ||
        i.status === "VOID"
    );

    const totalSales = settled.reduce(
      (s, i) => s + (i.paidAmount ?? (i.status === "PAID" ? i.totalAmount : 0)),
      0
    );
    const billCount = activeNonCancelled.length;
    const avgBill = billCount > 0 ? totalSales / billCount : 0;
    const outstandingPayments = activeNonCancelled.reduce(
      (s, i) => s + (i.balanceDue ?? 0),
      0
    );
    const refundTotal = refunded.reduce((s, i) => s + i.totalAmount, 0);
    const totalDiscounts = activeNonCancelled.reduce(
      (s, i) => s + i.discountAmount,
      0
    );
    const totalTaxCollected = activeNonCancelled.reduce(
      (s, i) => s + i.taxAmount,
      0
    );

    let cashTotal = 0;
    let upiTotal = 0;
    let cardTotal = 0;
    let bankTotal = 0;
    for (const inv of activeNonCancelled) {
      if (inv.payments && inv.payments.length > 0) {
        for (const p of inv.payments) {
          if (p.status !== "PAID") continue;
          if (p.method === "CASH") cashTotal += p.amount;
          else if (p.method === "UPI") upiTotal += p.amount;
          else if (p.method === "CARD" || p.method === "STRIPE") cardTotal += p.amount;
          else if (p.method === "BANK_TRANSFER") bankTotal += p.amount;
        }
      } else if (inv.status === "PAID") {
        if (inv.paymentMethod === "CASH") cashTotal += inv.totalAmount;
        else if (inv.paymentMethod === "UPI") upiTotal += inv.totalAmount;
        else if (inv.paymentMethod === "CARD" || inv.paymentMethod === "PAYMENT_LINK")
          cardTotal += inv.totalAmount;
        else if (inv.paymentMethod === "BANK_TRANSFER") bankTotal += inv.totalAmount;
      }
    }

    // Only compute profit if actual item unitCostSnapshot exists on items!
    let hasCostData = false;
    let trackedCostRevenue = 0;
    let trackedCostExpense = 0;
    const byProduct = new Map<
      string,
      { title: string; units: number; revenue: number }
    >();
    for (const inv of activeNonCancelled) {
      for (const it of inv.items) {
        const key = it.productId || it.title.toLowerCase();
        const curr = byProduct.get(key) ?? {
          title: it.title,
          units: 0,
          revenue: 0,
        };
        byProduct.set(key, {
          title: curr.title,
          units: curr.units + it.quantity,
          revenue: curr.revenue + it.lineTotal,
        });
        if (it.unitCostSnapshot !== undefined && it.unitCostSnapshot > 0) {
          hasCostData = true;
          trackedCostRevenue += it.lineTotal - (it.taxAmount ?? 0);
          trackedCostExpense += it.unitCostSnapshot * it.quantity;
        }
      }
    }

    return {
      totalSales,
      billCount,
      avgBill,
      cashTotal,
      upiTotal,
      cardTotal,
      bankTotal,
      outstandingPayments,
      refundTotal,
      totalDiscounts,
      totalTaxCollected,
      hasCostData,
      estimatedGrossProfit: hasCostData
        ? trackedCostRevenue - trackedCostExpense
        : null,
      refunded,
      salesByProduct: Array.from(byProduct.values()).sort(
        (a, b) => b.revenue - a.revenue
      ),
    };
  }, [invoices, todayIso, reportPeriod]);

  const handleExportCsv = () => {
    const header = [
      "Invoice Number",
      "Date",
      "Source",
      "Customer",
      "Cashier",
      "Method",
      "Status",
      "Subtotal",
      "Discount",
      "CGST",
      "SGST",
      "IGST",
      "Tax Total",
      "Grand Total",
      "Paid",
      "Balance Due",
      "Credit Note",
    ];
    const rows = filteredInvoices.map((i) => [
      i.invoiceNumber,
      i.createdAt,
      i.orderSource || "POS",
      `"${(i.customerName || "Walk-in").replace(/"/g, '""')}"`,
      `"${(i.cashierName || "").replace(/"/g, '""')}"`,
      i.paymentMethod,
      i.status,
      i.subtotal.toFixed(2),
      i.discountAmount.toFixed(2),
      (i.cgstAmount ?? 0).toFixed(2),
      (i.sgstAmount ?? 0).toFixed(2),
      (i.igstAmount ?? 0).toFixed(2),
      i.taxAmount.toFixed(2),
      i.totalAmount.toFixed(2),
      (i.paidAmount ?? 0).toFixed(2),
      (i.balanceDue ?? 0).toFixed(2),
      i.creditNoteNumber || "",
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pos-sales-${shop.slug}-${todayIso}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const lowStockProducts = products.filter(
    (p) => p.trackStock && (p.stockQty ?? 0) <= (p.lowStockThreshold ?? 5)
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="POS Billing, Inventory & Invoices"
        subtitle={`Fast counter billing, Indian GST, split payments, thermal/A4 receipts, stock tracking, and sales analytics for ${shop.name}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {onNavigatePrinters && (
              <button
                type="button"
                onClick={onNavigatePrinters}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-burgundy"
              >
                <Printer className="h-3.5 w-3.5 text-burgundy" />
                {printers.find((p) => p.isDefault)?.name || "Printers & Queue"}
              </button>
            )}
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-border-subtle bg-surface p-1">
            {(
              [
                { id: "pos", label: "POS Register", icon: Receipt },
                { id: "history", label: `History (${invoices.length})`, icon: FileText },
                {
                  id: "inventory",
                  label: `Stock (${lowStockProducts.length} low)`,
                  icon: Boxes,
                },
                {
                  id: "counters",
                  label: `Counters & Offers`,
                  icon: Monitor,
                },
                { id: "reports", label: "Reports & Audit", icon: BarChart3 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    activeTab === tab.id
                      ? "bg-burgundy text-white"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
          </div>
        }
      />

      {/* Offline Status / Pending Queue Banner */}
      {(!isOnline || offlineQueue.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <strong>
                {!isOnline ? "OFFLINE MODE:" : "Pending Offline Bills:"}
              </strong>{" "}
              {!isOnline
                ? "New POS bills are saved locally as PENDING SYNC until connection returns."
                : `${offlineQueue.length} local offline bill(s) awaiting server confirmation & sequential numbering.`}
            </div>
          </div>
          {isOnline && offlineQueue.length > 0 && (
            <button
              type="button"
              disabled={syncingOffline}
              onClick={() => void handleSyncOfflineQueue()}
              className="rounded-xl bg-burgundy px-3 py-1.5 font-semibold text-white"
            >
              {syncingOffline ? "Syncing..." : `Sync ${offlineQueue.length} Bill(s)`}
            </button>
          )}
        </div>
      )}

      {posStatus && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-950">
          {posStatus}
        </div>
      )}

      {/* TAB 1: POS REGISTER */}
      {activeTab === "pos" && (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Left 2 Columns: Natural Language + Fast Catalog Browser + Cart */}
          <div className="min-w-0 space-y-5 lg:col-span-2">
            {/* Natural Language Billing */}
            <div className="rounded-2xl border border-gold/40 bg-surface p-4 shadow-xs">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-gold" />
                  <h2 className="font-serif text-base font-semibold text-ink">
                    Natural Language Quick Billing
                  </h2>
                </div>
                <Badge variant="gold">Smart Catalog Matcher</Badge>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={nlInput}
                  onChange={(e) => setNlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleParseNl();
                    }
                  }}
                  placeholder="e.g. 2 chocolate cakes at 500 rupees each, 3 pastries at 60 rupees each"
                  className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                />
                <button
                  type="button"
                  onClick={handleParseNl}
                  className="min-h-[38px] rounded-xl bg-burgundy px-4 py-2 text-xs font-semibold text-white hover:bg-burgundy-hover"
                >
                  Parse Order
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {NL_EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => setNlInput(ex)}
                    className="rounded-lg border border-border-subtle bg-canvas px-2 py-1 text-[11px] text-ink-muted hover:border-burgundy"
                  >
                    {ex}
                  </button>
                ))}
              </div>
              {pendingParsed.length > 0 && (
                <div className="mt-3 space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4" />
                    Entered price differs from catalog — confirm price:
                  </p>
                  {pendingParsed.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white/80 p-2"
                    >
                      <span>
                        <strong>
                          {item.quantity}× {item.title}
                        </strong>{" "}
                        (Catalog: {formatCurrency(item.priceMismatch!.catalogPrice, shop.currency)} vs{" "}
                        {formatCurrency(item.priceMismatch!.enteredPrice, shop.currency)})
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => resolvePriceMismatch(item, "CATALOG")}
                          className="rounded-lg bg-burgundy px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          Use Catalog
                        </button>
                        <button
                          type="button"
                          onClick={() => resolvePriceMismatch(item, "ENTERED")}
                          className="rounded-lg border border-amber-400 bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-950"
                        >
                          Use Entered
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Catalog Search, Category Filters & Product Grid */}
            <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-base font-semibold text-ink">
                  Bakery Product Catalog ({filteredProducts.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setCustomModalOpen(true)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-burgundy bg-burgundy/5 px-3 py-1 text-xs font-semibold text-burgundy hover:bg-burgundy hover:text-white"
                >
                  <CakeSlice className="h-3.5 w-3.5" />
                  Add Custom Cake / Manual Item
                </button>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-ink-muted" />
                  <input
                    type="search"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Search cakes, pastries, SKU, flavor..."
                    className="w-full rounded-xl border border-border-subtle bg-canvas py-2 pl-8 pr-3 text-xs text-ink"
                  />
                </div>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                >
                  <option value="ALL">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-3">
                {filteredProducts.map((prod) => {
                  const thumb = prod.images?.[0]?.url;
                  const trackedOut =
                    prod.trackStock && (prod.stockQty ?? 0) <= 0;
                  const low =
                    prod.trackStock &&
                    (prod.stockQty ?? 0) > 0 &&
                    (prod.stockQty ?? 0) <= (prod.lowStockThreshold ?? 5);
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      disabled={trackedOut}
                      onClick={() => addCatalogProduct(prod)}
                      className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                        trackedOut
                          ? "cursor-not-allowed border-rose-200 bg-rose-50/40 opacity-60"
                          : "border-border-subtle bg-canvas hover:border-burgundy"
                      }`}
                    >
                      {thumb ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={thumb}
                          alt={prod.name}
                          className="h-11 w-11 shrink-0 rounded-lg border border-border-subtle object-cover"
                        />
                      ) : (
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-burgundy/10 text-burgundy">
                          <CakeSlice className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-ink">
                          {prod.name}
                        </p>
                        <p className="font-serif text-sm font-semibold text-burgundy">
                          {prod.priceOnRequest || prod.price <= 0
                            ? "Custom Quote"
                            : formatCurrency(prod.price, shop.currency)}
                          <span className="font-sans text-[10px] font-normal text-ink-muted">
                            {" "}
                            / {prod.unit}
                          </span>
                        </p>
                        {prod.trackStock ? (
                          <span
                            className={`text-[10px] font-semibold ${
                              trackedOut
                                ? "text-rose-700"
                                : low
                                  ? "text-amber-700"
                                  : "text-emerald-700"
                            }`}
                          >
                            {trackedOut
                              ? "Out of Stock"
                              : low
                                ? `Low Stock: ${prod.stockQty}`
                                : `In Stock: ${prod.stockQty}`}
                          </span>
                        ) : (
                          <span className="text-[10px] text-ink-muted">
                            Made to order
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Shopping Cart Lines */}
            <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs">
              <h2 className="mb-3 font-serif text-base font-semibold text-ink">
                Current Bill Cart ({billLines.length})
              </h2>
              {billLines.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border-subtle py-6 text-center text-xs text-ink-muted">
                  Select products above, parse natural-language text, or add a
                  manual custom cake item.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {billLines.map((line) => (
                    <div
                      key={line.id}
                      className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3 text-xs"
                    >
                      <div className="grid grid-cols-12 items-center gap-2">
                        <div className="col-span-12 sm:col-span-5">
                          <input
                            type="text"
                            value={line.title}
                            onChange={(e) =>
                              setBillLines((prev) =>
                                prev.map((l) =>
                                  l.id === line.id ? { ...l, title: e.target.value } : l
                                )
                              )
                            }
                            className="w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 font-medium text-ink"
                          />
                        </div>
                        <div className="col-span-4 sm:col-span-2">
                          <label className="block text-[10px] text-ink-muted">Qty</label>
                          <input
                            type="number"
                            min="1"
                            value={line.quantity}
                            onChange={(e) =>
                              setBillLines((prev) =>
                                prev.map((l) =>
                                  l.id === line.id
                                    ? {
                                        ...l,
                                        quantity: Math.max(
                                          1,
                                          Number.parseInt(e.target.value || "1", 10)
                                        ),
                                      }
                                    : l
                                )
                              )
                            }
                            className="w-full rounded-lg border border-border-subtle bg-surface px-2 py-1 text-ink"
                          />
                        </div>
                        <div className="col-span-4 sm:col-span-2">
                          <label className="block text-[10px] text-ink-muted">
                            Price ({shop.currency})
                          </label>
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={line.unitPrice}
                            onChange={(e) =>
                              setBillLines((prev) =>
                                prev.map((l) =>
                                  l.id === line.id
                                    ? {
                                        ...l,
                                        unitPrice: Number.parseFloat(e.target.value) || 0,
                                      }
                                    : l
                                )
                              )
                            }
                            className="w-full rounded-lg border border-border-subtle bg-surface px-2 py-1 text-ink"
                          />
                        </div>
                        <div className="col-span-3 text-right font-semibold text-burgundy sm:col-span-2">
                          {formatCurrency(
                            line.quantity * line.unitPrice - line.itemDiscountAmount,
                            shop.currency
                          )}
                        </div>
                        <div className="col-span-1 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setBillLines((prev) => prev.filter((l) => l.id !== line.id))
                            }
                            className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                            aria-label="Remove item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-3">
                        <input
                          type="text"
                          value={line.notes || ""}
                          onChange={(e) =>
                            setBillLines((prev) =>
                              prev.map((l) =>
                                l.id === line.id ? { ...l, notes: e.target.value } : l
                              )
                            )
                          }
                          placeholder="Item / cake message note..."
                          className="rounded-lg border border-border-subtle bg-surface px-2 py-1 text-[11px] text-ink"
                        />
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={line.itemDiscountAmount || ""}
                          onChange={(e) =>
                            setBillLines((prev) =>
                              prev.map((l) =>
                                l.id === line.id
                                  ? {
                                      ...l,
                                      itemDiscountAmount: Math.max(
                                        0,
                                        Number.parseFloat(e.target.value || "0") || 0
                                      ),
                                    }
                                  : l
                              )
                            )
                          }
                          placeholder="Item Disc ₹"
                          className="rounded-lg border border-border-subtle bg-surface px-2 py-1 text-[11px] text-ink"
                        />
                        <input
                          type="number"
                          min="0"
                          max="50"
                          step="0.5"
                          value={line.itemGstRate ?? ""}
                          onChange={(e) =>
                            setBillLines((prev) =>
                              prev.map((l) =>
                                l.id === line.id
                                  ? {
                                      ...l,
                                      itemGstRate: e.target.value
                                        ? Number.parseFloat(e.target.value)
                                        : undefined,
                                    }
                                  : l
                              )
                            )
                          }
                          placeholder="Item GST % (override)"
                          className="rounded-lg border border-border-subtle bg-surface px-2 py-1 text-[11px] text-ink"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Customer, Order Link, Discounts, Indian GST & Split Payment */}
          <div className="min-w-0 space-y-4 rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs text-xs">
            <h2 className="font-serif text-lg font-semibold text-ink">
              Checkout &amp; Settlement
            </h2>

            {posError && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-medium text-rose-900">
                {posError}
              </div>
            )}

            {/* Counter & Order Source / Connect Online Order */}
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
              <div>
                <label className="block font-semibold text-ink">
                  Connect Existing Online Order (Optional)
                </label>
                <select
                  value={connectOrderId}
                  onChange={(e) => handleSelectOnlineOrder(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                >
                  <option value="">New Walk-in / Manual POS Sale</option>
                  {orders
                    .filter((o) => o.status !== "CANCELLED")
                    .slice(0, 25)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.orderNumber} ({o.source}) · {o.customerName} (
                        {formatCurrency(o.totalAmount, shop.currency)})
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-ink">Order Source</label>
                  <select
                    value={orderSource}
                    onChange={(e) =>
                      setOrderSource(
                        e.target.value as
                          | "POS"
                          | "WEBSITE"
                          | "WHATSAPP"
                          | "INSTAGRAM"
                          | "MANUAL"
                      )
                    }
                    className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-2.5 py-2 text-ink"
                  >
                    <option value="POS">Physical Shop</option>
                    <option value="WEBSITE">Website</option>
                    <option value="WHATSAPP">WhatsApp</option>
                    <option value="INSTAGRAM">Instagram</option>
                    <option value="MANUAL">Manual</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-ink">Counter</label>
                  <select
                    value={selectedCounterId}
                    onChange={(e) => setSelectedCounterId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-2.5 py-2 text-ink"
                  >
                    <option value="">Default</option>
                    {activeCounters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Customer / Guest Checkout */}
            <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3">
              <div className="flex items-center justify-between gap-2">
                <label className="font-semibold text-ink">
                  Customer (or Guest Walk-in)
                </label>
                <button
                  type="button"
                  onClick={() => setQuickCustOpen(true)}
                  className="inline-flex items-center gap-1 font-semibold text-burgundy hover:underline"
                >
                  <UserPlus className="h-3 w-3" />
                  New Customer
                </button>
              </div>
              <select
                value={selectedCustomerId}
                onChange={(e) => {
                  const cid = e.target.value;
                  setSelectedCustomerId(cid);
                  const found = customers.find((c) => c.id === cid);
                  if (found) {
                    setCustomerName(found.fullName);
                    setCustomerPhone(found.phone);
                    setCustomerEmail(found.email || "");
                  }
                }}
                className="w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
              >
                <option value="">Guest Walk-in (No Registration Needed)</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.phone})
                  </option>
                ))}
              </select>
              {selectedCustomerObj && (
                <p className="text-[11px] text-ink-muted">
                  Orders: {selectedCustomerObj.totalOrders} · Spend:{" "}
                  {formatCurrency(selectedCustomerObj.lifetimeSpend, shop.currency)} ·{" "}
                  <strong
                    className={
                      customerOutstanding > 0 ? "text-rose-700" : "text-emerald-700"
                    }
                  >
                    Outstanding: {formatCurrency(customerOutstanding, shop.currency)}
                  </strong>
                </p>
              )}
              {!selectedCustomerId && (
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Guest Name (Optional)"
                    className="rounded-lg border border-border-subtle bg-surface px-2 py-1.5 text-ink"
                  />
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Phone (Optional)"
                    className="rounded-lg border border-border-subtle bg-surface px-2 py-1.5 text-ink"
                  />
                </div>
              )}
            </div>

            {/* Discounts & Offers */}
            <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink">Discounts &amp; Offers</span>
                {userRole === "STAFF" && (
                  <span className="text-[10px] text-ink-muted">
                    Cashier cap: {shop.staffMaxDiscountPct ?? 10}%
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={discountType}
                  onChange={(e) => {
                    setSelectedCouponCode("");
                    setDiscountType(e.target.value as DiscountKind);
                  }}
                  className="rounded-lg border border-border-subtle bg-surface px-2 py-1.5 text-ink"
                >
                  <option value="FIXED">Flat Amount (₹)</option>
                  <option value="PERCENT">Percentage (%)</option>
                </select>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  disabled={Boolean(selectedCouponCode)}
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  className="rounded-lg border border-border-subtle bg-surface px-2 py-1.5 text-ink"
                />
              </div>
              {couponOffers.length > 0 && (
                <select
                  value={selectedCouponCode}
                  onChange={(e) => setSelectedCouponCode(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle bg-surface px-2 py-1.5 text-ink"
                >
                  <option value="">No Coupon / Offer Applied</option>
                  {couponOffers
                    .filter((o) => o.isActive)
                    .map((o) => (
                      <option key={o.id} value={o.code}>
                        {o.code} ({o.discountType === "PERCENT" ? `${o.discountValue}%` : `₹${o.discountValue}`} off)
                      </option>
                    ))}
                </select>
              )}
            </div>

            {/* Indian GST Settings */}
            <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 font-semibold text-ink">
                  <input
                    type="checkbox"
                    checked={gstEnabled}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setGstEnabled(on);
                      setTaxType(on ? shop.defaultTaxType || "CGST_SGST" : "NONE");
                    }}
                  />
                  Apply GST {shop.taxId ? `(${shop.taxId})` : "(Non-GST Optional)"}
                </label>
                {gstEnabled && (
                  <label className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                    <input
                      type="checkbox"
                      checked={taxInclusive}
                      onChange={(e) => setTaxInclusive(e.target.checked)}
                    />
                    Inclusive
                  </label>
                )}
              </div>
              {gstEnabled && (
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={taxType}
                    onChange={(e) => setTaxType(e.target.value as GstTaxType)}
                    className="rounded-lg border border-border-subtle bg-surface px-2 py-1.5 text-ink"
                  >
                    <option value="CGST_SGST">CGST + SGST</option>
                    <option value="IGST">IGST (Inter-State)</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    step="0.5"
                    value={gstRateInput}
                    onChange={(e) => setGstRateInput(e.target.value)}
                    placeholder="GST %"
                    className="rounded-lg border border-border-subtle bg-surface px-2 py-1.5 text-ink"
                  />
                </div>
              )}
            </div>

            {/* Payment Method / Split & Partial Payments */}
            <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink">Payment Collection</span>
                <label className="inline-flex items-center gap-1 text-[11px] font-medium text-burgundy">
                  <input
                    type="checkbox"
                    checked={useSplitPayment}
                    onChange={(e) => setUseSplitPayment(e.target.checked)}
                  />
                  Split Payments
                </label>
              </div>

              {!useSplitPayment ? (
                <>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      ["CASH", "UPI", "CARD", "BANK_TRANSFER", "OTHER"] as const
                    ).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPaymentMethod(m)}
                        className={`rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                          paymentMethod === m
                            ? "border-burgundy bg-burgundy text-white"
                            : "border-border-subtle bg-surface text-ink-muted"
                        }`}
                      >
                        {m.replace("_", " ")}
                      </button>
                    ))}
                  </div>
                  {(paymentMethod === "CASH" ||
                    paymentMethod === "UPI" ||
                    paymentMethod === "BANK_TRANSFER" ||
                    paymentMethod === "OTHER") && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={partialCashAmount}
                        onChange={(e) => setPartialCashAmount(e.target.value)}
                        placeholder={`Amount (${calc.grandTotal})`}
                        className="rounded-lg border border-border-subtle bg-surface px-2 py-1.5 text-ink"
                      />
                      <input
                        type="text"
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                        placeholder="UPI / Txn Ref"
                        className="rounded-lg border border-border-subtle bg-surface px-2 py-1.5 text-ink"
                      />
                    </div>
                  )}
                  {paymentMethod === "CARD" && (
                    <p className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                      Card / Gateway bills issue as <strong>ISSUED</strong> until
                      gateway response verifies settlement.
                    </p>
                  )}
                </>
              ) : (
                <div className="space-y-1.5">
                  {splitRows.map((row) => (
                    <div key={row.id} className="grid grid-cols-12 gap-1.5">
                      <select
                        value={row.method}
                        onChange={(e) =>
                          setSplitRows((prev) =>
                            prev.map((r) =>
                              r.id === row.id
                                ? {
                                    ...r,
                                    method: e.target.value as PaymentSplitDraft["method"],
                                  }
                                : r
                            )
                          )
                        }
                        className="col-span-5 rounded-lg border border-border-subtle bg-surface px-2 py-1 text-[11px] text-ink"
                      >
                        <option value="CASH">CASH</option>
                        <option value="UPI">UPI</option>
                        <option value="BANK_TRANSFER">BANK</option>
                        <option value="CARD">CARD</option>
                        <option value="OTHER">OTHER</option>
                      </select>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.amount}
                        onChange={(e) =>
                          setSplitRows((prev) =>
                            prev.map((r) =>
                              r.id === row.id ? { ...r, amount: e.target.value } : r
                            )
                          )
                        }
                        placeholder="₹ Amt"
                        className="col-span-4 rounded-lg border border-border-subtle bg-surface px-2 py-1 text-[11px] text-ink"
                      />
                      <input
                        type="text"
                        value={row.reference}
                        onChange={(e) =>
                          setSplitRows((prev) =>
                            prev.map((r) =>
                              r.id === row.id ? { ...r, reference: e.target.value } : r
                            )
                          )
                        }
                        placeholder="Ref"
                        className="col-span-3 rounded-lg border border-border-subtle bg-surface px-1.5 py-1 text-[11px] text-ink"
                      />
                    </div>
                  ))}
                  <p className="text-[11px] text-ink-muted">
                    Split Paid: <strong>{formatCurrency(splitSum, shop.currency)}</strong> /{" "}
                    {formatCurrency(calc.grandTotal, shop.currency)}
                  </p>
                </div>
              )}
            </div>

            {/* Live Totals Breakdown */}
            <div className="space-y-1 border-t border-border-subtle pt-3">
              <div className="flex justify-between text-ink-muted">
                <span>Subtotal</span>
                <span>{formatCurrency(calc.grossSubtotal, shop.currency)}</span>
              </div>
              {calc.totalDiscountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({calc.discountPercentOfGross}%)</span>
                  <span>-{formatCurrency(calc.totalDiscountAmount, shop.currency)}</span>
                </div>
              )}
              {gstEnabled && (
                <>
                  <div className="flex justify-between text-ink-muted">
                    <span>Taxable Value</span>
                    <span>{formatCurrency(calc.taxableAmount, shop.currency)}</span>
                  </div>
                  {taxType === "CGST_SGST" ? (
                    <div className="flex justify-between text-ink-muted">
                      <span>CGST + SGST ({calc.effectiveGstRate}%)</span>
                      <span>
                        {formatCurrency(calc.cgstAmount, shop.currency)} +{" "}
                        {formatCurrency(calc.sgstAmount, shop.currency)}
                      </span>
                    </div>
                  ) : (
                    <div className="flex justify-between text-ink-muted">
                      <span>IGST ({calc.effectiveGstRate}%)</span>
                      <span>{formatCurrency(calc.igstAmount, shop.currency)}</span>
                    </div>
                  )}
                </>
              )}
              <div className="flex justify-between border-t border-border-subtle pt-2 font-serif text-lg font-bold text-burgundy">
                <span>Grand Total</span>
                <span>{formatCurrency(calc.grandTotal, shop.currency)}</span>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitBill("COMPLETE")}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-burgundy px-4 py-2 text-sm font-semibold text-white hover:bg-burgundy-hover disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                {submitting
                  ? "Finalizing..."
                  : isOnline
                    ? "Complete Sale & Issue Invoice"
                    : "Save Offline (Pending Sync)"}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSubmitBill("DRAFT")}
                  className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 font-semibold text-ink hover:border-burgundy"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Draft
                </button>
                <button
                  type="button"
                  onClick={clearRegisterForm}
                  className="min-h-[36px] rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 font-medium text-ink-muted hover:text-ink"
                >
                  Clear Cart
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SALES HISTORY */}
      {activeTab === "history" && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-surface p-3.5">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "ALL", label: "All" },
                  { id: "PAID", label: "Paid" },
                  { id: "PARTIALLY_PAID", label: "Partial" },
                  { id: "ISSUED", label: "Unpaid" },
                  { id: "DRAFT", label: "Drafts" },
                  { id: "REFUND_CANCEL", label: "Refunds/Cancelled" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHistoryFilter(f.id)}
                  className={`rounded-full px-3 py-1 font-semibold transition ${
                    historyFilter === f.id
                      ? "bg-burgundy text-white"
                      : "bg-canvas text-ink-muted hover:text-ink"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value={dateFilter}
                onChange={(e) =>
                  setDateFilter(
                    e.target.value as
                      | "ALL"
                      | "TODAY"
                      | "YESTERDAY"
                      | "WEEK"
                      | "MONTH"
                      | "CUSTOM"
                  )
                }
                className="rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5 text-ink"
              >
                <option value="ALL">All Dates</option>
                <option value="TODAY">Today</option>
                <option value="YESTERDAY">Yesterday</option>
                <option value="WEEK">This Week</option>
                <option value="MONTH">This Month</option>
                <option value="CUSTOM">Custom Range</option>
              </select>
              <select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value)}
                className="rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5 text-ink"
              >
                <option value="ALL">All Methods</option>
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Card</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="SPLIT">Split</option>
              </select>
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5 text-ink"
              >
                <option value="ALL">All Sources</option>
                <option value="POS">Physical Shop</option>
                <option value="WEBSITE">Website</option>
                <option value="WHATSAPP">WhatsApp</option>
                <option value="INSTAGRAM">Instagram</option>
              </select>
            </div>
          </div>

          {dateFilter === "CUSTOM" && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border-subtle bg-surface p-3">
              <span>From:</span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-ink"
              />
              <span>To:</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-ink"
              />
            </div>
          )}

          {stripeResult && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-amber-900">
              {stripeResult}
            </div>
          )}

          {filteredInvoices.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No matching invoices"
              description="Adjust filters or create a bill on the POS Register."
              actionLabel="Open POS Register"
              onAction={() => setActiveTab("pos")}
            />
          ) : (
            <div className="space-y-3">
              {filteredInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-serif text-base font-semibold text-burgundy">
                        {inv.invoiceNumber}
                      </span>
                      <Badge
                        variant={
                          inv.status === "PAID"
                            ? "success"
                            : inv.status === "REFUNDED" || inv.status === "CANCELLED"
                              ? "danger"
                              : "gold"
                        }
                      >
                        {inv.status}
                      </Badge>
                      <Badge variant="neutral">{inv.paymentMethod}</Badge>
                      <Badge variant="neutral">{inv.orderSource || "POS"}</Badge>
                      {inv.creditNoteNumber && (
                        <Badge variant="danger">{inv.creditNoteNumber}</Badge>
                      )}
                    </div>
                    <p className="text-ink">
                      <strong>{inv.customerName || "Walk-in Customer"}</strong>
                      {inv.customerPhone ? ` (${inv.customerPhone})` : ""} ·{" "}
                      {inv.title}
                      {inv.cashierName ? ` · Cashier: ${inv.cashierName}` : ""}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {formatDateTimeIN(inv.createdAt, shop.timezone)} · Paid{" "}
                      {formatCurrency(
                        inv.paidAmount ?? (inv.status === "PAID" ? inv.totalAmount : 0),
                        inv.currency
                      )}
                      {(inv.balanceDue ?? 0) > 0
                        ? ` · Balance Due: ${formatCurrency(inv.balanceDue ?? 0, inv.currency)}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mr-1 font-serif text-lg font-bold text-ink">
                      {formatCurrency(inv.totalAmount, inv.currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewInvoice(inv)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-border-subtle bg-canvas px-3 py-1 font-semibold text-ink hover:border-burgundy"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Receipt / PDF
                    </button>
                    {onDispatchInvoicePrint && (
                      <button
                        type="button"
                        onClick={() =>
                          void onDispatchInvoicePrint(inv, { isReprint: true })
                        }
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-border-subtle bg-canvas px-2.5 py-1 font-semibold text-ink hover:border-burgundy"
                      >
                        Reprint
                      </button>
                    )}
                    {onPrintKitchenForInvoice && (
                      <button
                        type="button"
                        onClick={() => void onPrintKitchenForInvoice(inv)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-border-subtle bg-canvas px-2.5 py-1 font-semibold text-ink hover:border-burgundy"
                      >
                        KOT
                      </button>
                    )}
                    {(inv.status === "ISSUED" || inv.status === "PARTIALLY_PAID") && (
                      <button
                        type="button"
                        onClick={() => {
                          setCollectTarget(inv);
                          setCollectAmount(String(inv.balanceDue ?? inv.totalAmount));
                        }}
                        className="min-h-[34px] rounded-xl bg-burgundy px-3 py-1 font-semibold text-white"
                      >
                        Collect Payment
                      </button>
                    )}
                    {inv.status === "ISSUED" &&
                      inv.paymentMethod === "CARD" &&
                      inv.orderId && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await onStartStripeCheckout(inv.orderId!);
                            setStripeResult(
                              res.checkoutUrl
                                ? `Stripe Checkout ready: ${res.checkoutUrl}`
                                : res.error || "Stripe not configured."
                            );
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-burgundy/40 bg-burgundy-soft px-3 py-1 font-semibold text-burgundy"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          Stripe Link
                        </button>
                      )}
                    {canManageAdmin &&
                      (inv.status === "PAID" ||
                        inv.status === "PARTIALLY_PAID" ||
                        inv.status === "ISSUED") && (
                        <button
                          type="button"
                          onClick={() =>
                            setRefundTarget({
                              invoice: inv,
                              targetStatus:
                                inv.status === "PAID" ||
                                inv.status === "PARTIALLY_PAID"
                                  ? "REFUNDED"
                                  : "CANCELLED",
                            })
                          }
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1 font-semibold text-rose-800"
                        >
                          <RefreshCw className="h-3 w-3" />
                          {inv.status === "ISSUED" ? "Cancel" : "Refund"}
                        </button>
                      )}
                    {canManageAdmin && inv.status === "DRAFT" && (
                      <button
                        type="button"
                        onClick={() => void onDeleteDraftInvoice(inv.id)}
                        className="min-h-[34px] rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1 font-semibold text-rose-800"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: INVENTORY MANAGEMENT */}
      {activeTab === "inventory" && (
        <div className="grid gap-6 lg:grid-cols-2 text-xs">
          <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-lg font-semibold text-ink">
                Stock Levels &amp; Low-Stock Alerts
              </h2>
              <Badge variant={lowStockProducts.length > 0 ? "warning" : "success"}>
                {lowStockProducts.length} Low / Out
              </Badge>
            </div>

            {canManageAdmin && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await onAdjustInventory({
                    productId: invProductId || products[0]?.id,
                    changeQty: Number.parseInt(invDelta || "0", 10) || 0,
                    reason: invReason,
                    note: invNote,
                    trackStock: true,
                  });
                  setInvNote("");
                }}
                className="space-y-2.5 rounded-xl border border-border-subtle bg-canvas p-3.5"
              >
                <p className="font-semibold text-ink">
                  Manual Stock Adjustment / Restock
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  <select
                    value={invProductId || products[0]?.id || ""}
                    onChange={(e) => setInvProductId(e.target.value)}
                    className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} {p.trackStock ? `(${p.stockQty ?? 0})` : "(Untracked)"}
                      </option>
                    ))}
                  </select>
                  <select
                    value={invReason}
                    onChange={(e) =>
                      setInvReason(e.target.value as "RESTOCK" | "MANUAL_ADJUST")
                    }
                    className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                  >
                    <option value="RESTOCK">Restock (+)</option>
                    <option value="MANUAL_ADJUST">Manual Adjust (+/-)</option>
                  </select>
                  <input
                    type="number"
                    value={invDelta}
                    onChange={(e) => setInvDelta(e.target.value)}
                    placeholder="+/- Qty"
                    className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={invNote}
                    onChange={(e) => setInvNote(e.target.value)}
                    placeholder="Optional supplier / reason note..."
                    className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-burgundy px-4 py-1.5 font-semibold text-white"
                  >
                    Apply Stock
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-border-subtle">
              {products.map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2">
                  <div>
                    <p className="font-semibold text-ink">{p.name}</p>
                    <p className="text-[11px] text-ink-muted">
                      {p.trackStock
                        ? `Low alert <= ${p.lowStockThreshold ?? 5}`
                        : "No stock tracking enabled (made-to-order)"}
                    </p>
                  </div>
                  <Badge
                    variant={
                      !p.trackStock
                        ? "neutral"
                        : (p.stockQty ?? 0) <= 0
                          ? "danger"
                          : (p.stockQty ?? 0) <= (p.lowStockThreshold ?? 5)
                            ? "warning"
                            : "success"
                    }
                  >
                    {!p.trackStock
                      ? "Untracked"
                      : (p.stockQty ?? 0) <= 0
                        ? "Out of Stock"
                        : `${p.stockQty} in stock`}
                  </Badge>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
            <h2 className="inline-flex items-center gap-2 font-serif text-lg font-semibold text-ink">
              <PackageCheck className="h-4 w-4 text-burgundy" />
              Inventory Movement Ledger ({stockMovements.length})
            </h2>
            {stockMovements.length === 0 ? (
              <p className="py-6 text-center text-ink-muted">
                No tracked stock movements recorded yet.
              </p>
            ) : (
              <div className="max-h-96 space-y-2 overflow-y-auto">
                {stockMovements.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas px-3 py-2"
                  >
                    <div>
                      <p className="font-semibold text-ink">
                        {m.productName || m.productId} · {m.reason}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {m.note || ""} · Balance: {m.balanceAfter}
                      </p>
                    </div>
                    <Badge variant={m.changeQty >= 0 ? "success" : "warning"}>
                      {m.changeQty >= 0 ? `+${m.changeQty}` : m.changeQty}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: COUNTERS & OFFERS */}
      {activeTab === "counters" && (
        <div className="grid gap-6 lg:grid-cols-2 text-xs">
          {/* Counters */}
          <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
            <h2 className="font-serif text-lg font-semibold text-ink">
              POS Billing Counters ({counters.length})
            </h2>
            {counters.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas p-3"
              >
                <div>
                  <p className="font-semibold text-ink">
                    {c.name} [{c.registerCode}]
                  </p>
                  <p className="text-ink-muted">
                    {c.paperWidthMm}mm · {c.printerName || "Browser Print / PDF"}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge variant={c.isActive ? "success" : "neutral"}>
                    {c.isActive ? "Active" : "Paused"}
                  </Badge>
                  {canManageAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => void onToggleCounterActive(c.id, !c.isActive)}
                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1 font-semibold"
                      >
                        {c.isActive ? "Pause" : "Activate"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteCounter(c.id)}
                        className="rounded-lg p-1 text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}

            {canManageAdmin && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setCounterError(null);
                  try {
                    await onAddCounter({
                      name: counterName.trim(),
                      registerCode: registerCode.trim().toUpperCase(),
                      printerName: printerName.trim(),
                      paperWidthMm,
                      autoPrintReceipt,
                    });
                    setCounterName("");
                    setRegisterCode("");
                  } catch (err) {
                    setCounterError(
                      err instanceof Error ? err.message : "Failed to add counter."
                    );
                  }
                }}
                className="space-y-2.5 border-t border-border-subtle pt-3"
              >
                <p className="font-semibold text-ink">Add Counter</p>
                {counterError && <p className="text-rose-700">{counterError}</p>}
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={counterName}
                    onChange={(e) => setCounterName(e.target.value)}
                    placeholder="Counter Name"
                    className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                  />
                  <input
                    type="text"
                    required
                    value={registerCode}
                    onChange={(e) => setRegisterCode(e.target.value)}
                    placeholder="Code (POS-02)"
                    className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                  />
                  <input
                    type="text"
                    value={printerName}
                    onChange={(e) => setPrinterName(e.target.value)}
                    placeholder="Printer Label"
                    className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                  />
                  <select
                    value={paperWidthMm}
                    onChange={(e) =>
                      setPaperWidthMm(e.target.value === "58" ? 58 : 80)
                    }
                    className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                  >
                    <option value={80}>80mm Thermal</option>
                    <option value={58}>58mm Thermal</option>
                  </select>
                </div>
                <label className="inline-flex items-center gap-1.5 text-ink-muted">
                  <input
                    type="checkbox"
                    checked={autoPrintReceipt}
                    onChange={(e) => setAutoPrintReceipt(e.target.checked)}
                  />
                  Auto-print receipt flag
                </label>
                <div>
                  <button
                    type="submit"
                    className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white"
                  >
                    Add Counter
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Owner-Defined Coupon Offers */}
          <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
            <h2 className="inline-flex items-center gap-2 font-serif text-lg font-semibold text-ink">
              <Tag className="h-4 w-4 text-gold" />
              Owner Offers &amp; Coupon Codes ({couponOffers.length})
            </h2>
            {canManageAdmin && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await onSaveCouponOffer({
                    code: offerCode,
                    description: offerDesc,
                    discountType: offerType,
                    discountValue: Number.parseFloat(offerValue || "10") || 10,
                    minOrderInr: Number.parseFloat(offerMinOrder || "0") || 0,
                  });
                  setOfferCode("");
                  setOfferDesc("");
                }}
                className="space-y-2.5 rounded-xl border border-border-subtle bg-canvas p-3.5"
              >
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={offerCode}
                    onChange={(e) => setOfferCode(e.target.value)}
                    placeholder="Code (e.g. SWEET10)"
                    className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 uppercase text-ink"
                  />
                  <select
                    value={offerType}
                    onChange={(e) =>
                      setOfferType(e.target.value as "PERCENT" | "FIXED")
                    }
                    className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                  >
                    <option value="PERCENT">Percentage (%)</option>
                    <option value="FIXED">Flat (₹)</option>
                  </select>
                  <input
                    type="number"
                    min="1"
                    step="0.5"
                    value={offerValue}
                    onChange={(e) => setOfferValue(e.target.value)}
                    placeholder="Value"
                    className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                  />
                  <input
                    type="number"
                    min="0"
                    value={offerMinOrder}
                    onChange={(e) => setOfferMinOrder(e.target.value)}
                    placeholder="Min Order ₹"
                    className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={offerDesc}
                    onChange={(e) => setOfferDesc(e.target.value)}
                    placeholder="Description (Optional)"
                    className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-burgundy px-4 py-1.5 font-semibold text-white"
                  >
                    Save Offer
                  </button>
                </div>
              </form>
            )}
            <div className="space-y-2">
              {couponOffers.map((o) => (
                <div
                  key={o.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas p-3"
                >
                  <div>
                    <p className="font-semibold text-ink">
                      {o.code} —{" "}
                      {o.discountType === "PERCENT"
                        ? `${o.discountValue}% off`
                        : `${formatCurrency(o.discountValue, shop.currency)} off`}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      Min order {formatCurrency(o.minOrderInr, shop.currency)}
                      {o.description ? ` · ${o.description}` : ""}
                    </p>
                  </div>
                  {canManageAdmin && (
                    <button
                      type="button"
                      onClick={() => void onDeleteCouponOffer(o.id)}
                      className="rounded-lg p-1 text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: SALES REPORTS & AUDIT */}
      {activeTab === "reports" && (
        <div className="space-y-6 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(["DAILY", "WEEKLY", "MONTHLY", "ALL"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setReportPeriod(p)}
                  className={`rounded-xl px-3 py-1.5 font-semibold transition ${
                    reportPeriod === p
                      ? "bg-burgundy text-white"
                      : "border border-border-subtle bg-surface text-ink-muted"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 font-semibold text-ink hover:border-burgundy"
            >
              <Download className="h-3.5 w-3.5 text-burgundy" />
              Export CSV Report
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Sales Collected"
              value={formatCurrency(reports.totalSales, shop.currency)}
              hint={`${reports.billCount} bills · Avg ${formatCurrency(reports.avgBill, shop.currency)}`}
              icon={Receipt}
              accent="gold"
            />
            <StatCard
              label="Payment Mix"
              value={formatCurrency(reports.cashTotal + reports.upiTotal, shop.currency)}
              hint={`Cash ${formatCurrency(reports.cashTotal, shop.currency)} · UPI ${formatCurrency(reports.upiTotal, shop.currency)}`}
              icon={CreditCard}
              accent="burgundy"
            />
            <StatCard
              label="Tax & Discounts"
              value={formatCurrency(reports.totalTaxCollected, shop.currency)}
              hint={`Discounts: ${formatCurrency(reports.totalDiscounts, shop.currency)}`}
              icon={BarChart3}
              accent="gold"
            />
            <StatCard
              label="Gross Profit / Dues"
              value={
                reports.hasCostData && reports.estimatedGrossProfit !== null
                  ? formatCurrency(reports.estimatedGrossProfit, shop.currency)
                  : "N/A (No cost data)"
              }
              hint={`Outstanding: ${formatCurrency(reports.outstandingPayments, shop.currency)} · Refunds: ${formatCurrency(reports.refundTotal, shop.currency)}`}
              icon={FileText}
              accent="burgundy"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
              <h3 className="mb-3 font-serif text-base font-semibold text-ink">
                Collection Breakdown by Method
              </h3>
              <div className="space-y-2">
                {[
                  { label: "Cash", value: reports.cashTotal },
                  { label: "UPI", value: reports.upiTotal },
                  { label: "Card / Gateway", value: reports.cardTotal },
                  { label: "Bank Transfer", value: reports.bankTotal },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="flex justify-between rounded-xl bg-canvas px-3 py-2"
                  >
                    <span className="font-semibold text-ink">{m.label}</span>
                    <span className="font-semibold text-burgundy">
                      {formatCurrency(m.value, shop.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
              <h3 className="mb-3 font-serif text-base font-semibold text-ink">
                POS Payment, Refund &amp; Stock Audit Log ({posAuditLogs.length})
              </h3>
              <div className="max-h-56 space-y-2 overflow-y-auto">
                {posAuditLogs.length === 0 ? (
                  <p className="text-ink-muted">No audit logs recorded yet.</p>
                ) : (
                  posAuditLogs.map((l) => (
                    <div
                      key={l.id}
                      className="rounded-xl border border-border-subtle bg-canvas px-3 py-2"
                    >
                      <p className="font-semibold text-ink">
                        {l.action} · {l.actorRole}
                      </p>
                      <p className="text-[11px] text-ink-muted">{l.summary}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Invoice Preview / PDF / Print Modal */}
      <InvoicePreviewModal
        invoice={previewInvoice}
        shop={shop}
        onClose={() => setPreviewInvoice(null)}
        onShareWhatsApp={onShareInvoiceWhatsApp}
        onDispatchPrint={
          onDispatchInvoicePrint
            ? (inv, paperSize, isReprint) =>
                onDispatchInvoicePrint(inv, { paperSize, isReprint })
            : undefined
        }
        onPrintKitchenTicket={onPrintKitchenForInvoice}
        onPrintPackingSlip={onPrintPackingForInvoice}
      />

      {/* Custom Cake / Manual Price Item Modal */}
      <Modal
        open={customModalOpen}
        onClose={() => setCustomModalOpen(false)}
        title="Add Custom Cake / Manual Price Item"
        subtitle="AI never suggests or calculates custom cake prices. Enter the owner-approved price for this bill."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleAddCustomCakeItem} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-ink">Item Name *</label>
            <input
              type="text"
              required
              value={ccName}
              onChange={(e) => setCcName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-semibold text-ink">Weight</label>
              <input
                type="text"
                value={ccWeight}
                onChange={(e) => setCcWeight(e.target.value)}
                placeholder="1.5kg"
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              />
            </div>
            <div>
              <label className="block font-semibold text-ink">Qty *</label>
              <input
                type="number"
                min="1"
                required
                value={ccQty}
                onChange={(e) => setCcQty(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              />
            </div>
            <div>
              <label className="block font-semibold text-ink">
                Approved Price ({shop.currency}) *
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={ccPrice}
                onChange={(e) => setCcPrice(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-ink">Description</label>
            <input
              type="text"
              value={ccDesc}
              onChange={(e) => setCcDesc(e.target.value)}
              placeholder="Theme, tiers, fondant, flavor..."
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
            />
          </div>
          <div>
            <label className="block font-semibold text-ink">Customer Notes</label>
            <input
              type="text"
              value={ccNotes}
              onChange={(e) => setCcNotes(e.target.value)}
              placeholder="Happy Birthday message, delivery slot..."
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCustomModalOpen(false)}
              className="rounded-xl border border-border-subtle bg-canvas px-4 py-2 font-medium text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white"
            >
              Add to Bill
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick Create Customer Modal */}
      <Modal
        open={quickCustOpen}
        onClose={() => setQuickCustOpen(false)}
        title="Quick Add Customer"
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const created = await onAddCustomer({
              fullName: qcName.trim(),
              phone: qcPhone.trim(),
              email: qcEmail.trim(),
              notes: "",
            });
            if (created) {
              setSelectedCustomerId(created.id);
              setCustomerName(created.fullName);
              setCustomerPhone(created.phone);
              setCustomerEmail(created.email || "");
            }
            setQuickCustOpen(false);
            setQcName("");
            setQcPhone("");
            setQcEmail("");
          }}
          className="space-y-3 text-xs"
        >
          <input
            type="text"
            required
            value={qcName}
            onChange={(e) => setQcName(e.target.value)}
            placeholder="Full Name *"
            className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
          />
          <input
            type="text"
            required
            value={qcPhone}
            onChange={(e) => setQcPhone(e.target.value)}
            placeholder="Phone Number *"
            className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
          />
          <input
            type="email"
            value={qcEmail}
            onChange={(e) => setQcEmail(e.target.value)}
            placeholder="Email (Optional)"
            className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setQuickCustOpen(false)}
              className="rounded-xl border border-border-subtle bg-canvas px-4 py-2 font-medium text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white"
            >
              Save Customer
            </button>
          </div>
        </form>
      </Modal>

      {/* Collect Partial / Remaining Payment Modal */}
      <Modal
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        title={`Collect Payment · ${collectTarget?.invoiceNumber}`}
        maxWidthClass="max-w-md"
      >
        {collectTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onRecordInvoicePayment(collectTarget.id, {
                paymentMethod: collectMethod,
                paymentAmount: Number.parseFloat(collectAmount || "0") || 0,
                paymentReference: collectRef.trim() || undefined,
              });
              setCollectTarget(null);
              setCollectRef("");
            }}
            className="space-y-3 text-xs"
          >
            <p className="text-ink-muted">
              Balance due:{" "}
              <strong>
                {formatCurrency(
                  collectTarget.balanceDue ?? collectTarget.totalAmount,
                  collectTarget.currency
                )}
              </strong>
            </p>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={collectMethod}
                onChange={(e) =>
                  setCollectMethod(
                    e.target.value as "CASH" | "UPI" | "BANK_TRANSFER" | "OTHER"
                  )
                }
                className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="OTHER">Other</option>
              </select>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={collectAmount}
                onChange={(e) => setCollectAmount(e.target.value)}
                className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              />
            </div>
            <input
              type="text"
              value={collectRef}
              onChange={(e) => setCollectRef(e.target.value)}
              placeholder="Transaction / Receipt Ref (Optional)"
              className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCollectTarget(null)}
                className="rounded-xl border border-border-subtle bg-canvas px-4 py-2 text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white"
              >
                Record Payment
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Refund / Cancel Confirmation Modal */}
      <Modal
        open={Boolean(refundTarget)}
        onClose={() => {
          setRefundTarget(null);
          setRefundReason("");
        }}
        title={
          refundTarget
            ? `${refundTarget.targetStatus === "REFUNDED" ? "Refund" : "Cancel"} ${refundTarget.invoice.invoiceNumber}`
            : "Update Invoice"
        }
        maxWidthClass="max-w-md"
      >
        {refundTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onUpdateInvoiceStatus(
                refundTarget.invoice.id,
                refundTarget.targetStatus,
                { refundReason: refundReason.trim() || "Owner action" }
              );
              setRefundTarget(null);
              setRefundReason("");
            }}
            className="space-y-4 text-xs"
          >
            <p className="text-ink-muted">
              Original invoice remains immutable; Credit Note{" "}
              <strong>CN-{refundTarget.invoice.invoiceNumber}</strong> will be issued
              and tracked stock will restore automatically.
            </p>
            <div>
              <label className="block font-semibold text-ink">Reason *</label>
              <input
                type="text"
                required
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Customer cancelled, wrong order..."
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="rounded-xl border border-border-subtle bg-canvas px-4 py-2 font-medium text-ink"
              >
                Back
              </button>
              <button
                type="submit"
                className="rounded-xl bg-rose-700 px-4 py-2 font-semibold text-white"
              >
                Confirm {refundTarget.targetStatus}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
