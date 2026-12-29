"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  CakeSlice,
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  Globe2,
  Minus,
  Monitor,
  PackageCheck,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Save,
  ScanBarcode,
  Search,
  ShoppingCart,
  Sparkles,
  Tag,
  Trash2,
  UserPlus,
  WifiOff,
} from "lucide-react";
import { InvoicePreviewModal } from "@/components/dashboard/billing/InvoicePreviewModal";
import type { CustomerFormValues } from "@/components/dashboard/CustomersView";
import { BulkImportModal } from "@/components/dashboard/pos/BulkImportModal";
import { ProductLibraryImage } from "@/components/dashboard/pos/ProductLibraryImage";
import { UniversalCatalogModal } from "@/components/dashboard/pos/UniversalCatalogModal";
import {
  ProductFormModal,
  type ProductFormValues,
} from "@/components/dashboard/ProductModals";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { StatCard } from "@/components/ui/StatCard";
import { BarcodeScanBuffer, isEditableElement } from "@/lib/barcodeScanner";
import { formatCurrency, formatDateTimeIN } from "@/lib/currency";
import { calculatePosTotals } from "@/lib/posCalculations";
import { parseNaturalLanguageOrder, type ParsedPosItem } from "@/lib/posParser";
import { smartSearchProducts } from "@/lib/posSearch";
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
  ProductVariant,
  Shop,
  StockMovementView,
  UniversalProductView,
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
}

interface BillDraftLine {
  id: string;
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
    variantId?: string;
    changeQty: number;
    setStockQty?: number;
    reason: "RESTOCK" | "MANUAL_ADJUST";
    note?: string;
    trackStock?: boolean;
    lowStockThreshold?: number;
    costPrice?: number | null;
    price?: number;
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
  onRefreshCatalog?: () => Promise<void>;
  onQuickCreateProduct?: (values: ProductFormValues) => Promise<void>;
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
  onRefreshCatalog,
  onQuickCreateProduct,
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
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [barcodeInput, setBarcodeInput] = useState("");
  const [barcodeFeedback, setBarcodeFeedback] = useState<string | null>(null);
  const [universalOpen, setUniversalOpen] = useState(false);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [nlOpen, setNlOpen] = useState(false);
  const [unknownBarcodeState, setUnknownBarcodeState] = useState<{
    open: boolean;
    code: string;
    universalMatch: UniversalProductView | null;
    externalNote: string | null;
  }>({ open: false, code: "", universalMatch: null, externalNote: null });
  const [quickBarcodeProductOpen, setQuickBarcodeProductOpen] = useState(false);
  const checkoutRef = useRef<HTMLDivElement | null>(null);
  const scannerBufferRef = useRef(new BarcodeScanBuffer({ maxInterKeyMs: 80, minLength: 4 }));
  const [nlInput, setNlInput] = useState("");
  const [pendingParsed, setPendingParsed] = useState<ParsedPosItem[]>([]);
  const [billLines, setBillLines] = useState<BillDraftLine[]>([]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(catalogSearch);
    }, 140);
    return () => window.clearTimeout(t);
  }, [catalogSearch]);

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
  const [invVariantId, setInvVariantId] = useState("");
  const [invMode, setInvMode] = useState<"DELTA" | "SET">("DELTA");
  const [invDelta, setInvDelta] = useState("10");
  const [invReason, setInvReason] = useState<"RESTOCK" | "MANUAL_ADJUST">("RESTOCK");
  const [invCostPrice, setInvCostPrice] = useState("");
  const [invSellingPrice, setInvSellingPrice] = useState("");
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

  // Smart Catalog Search & Category Filtering (Phase 13.3)
  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const posVisibleProducts = useMemo(
    () => products.filter((p) => p.showInPos !== false),
    [products]
  );

  const smartSearch = useMemo(
    () =>
      smartSearchProducts(debouncedSearch, posVisibleProducts, categories, {
        categoryId: selectedCategory,
        limit: 80,
      }),
    [debouncedSearch, posVisibleProducts, categories, selectedCategory]
  );

  const filteredProducts = useMemo(
    () => smartSearch.results.map((r) => r.product),
    [smartSearch]
  );

  const totalBillItemsCount = useMemo(
    () => billLines.reduce((sum, l) => sum + l.quantity, 0),
    [billLines]
  );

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

  const addCatalogProduct = useCallback(
    (product: Product, variant?: ProductVariant, qtyToAdd = 1) => {
      setPosError(null);
      if (!product.isAvailable || (variant && !variant.isAvailable)) {
        setPosError(`"${product.name}" is currently unavailable / paused.`);
        return;
      }
      const effectivePrice = variant ? variant.price : product.price;
      if (product.priceOnRequest || effectivePrice <= 0) {
        setPosError(
          `"${product.name}" has Price on Request. Use "Add Custom Cake / Manual Price" with owner-approved price.`
        );
        return;
      }

      const qtyIncrement = Math.max(1, Math.round(qtyToAdd));
      const useVariantStock = Boolean(variant && variant.trackStock);
      const trackStock = useVariantStock ? true : Boolean(product.trackStock);
      const availableStock = useVariantStock
        ? variant?.stockQty ?? 0
        : product.stockQty ?? 0;

      const currentCartQty = billLines
        .filter((l) =>
          useVariantStock
            ? l.productId === product.id && l.variantId === variant?.id
            : l.productId === product.id
        )
        .reduce((s, l) => s + l.quantity, 0);

      if (trackStock && availableStock < currentCartQty + qtyIncrement) {
        setPosError(
          `Insufficient stock for "${product.name}${variant ? ` (${variant.name})` : ""}" (available: ${availableStock}). Restock in Inventory tab.`
        );
        return;
      }

      const lineTitle = variant
        ? `${product.name} (${variant.name})`
        : product.name;

      setBillLines((prev) => {
        const existing = prev.find(
          (l) =>
            l.productId === product.id &&
            (l.variantId || undefined) === (variant?.id || undefined) &&
            l.unitPrice === effectivePrice
        );
        if (existing) {
          return prev.map((l) =>
            l.id === existing.id
              ? { ...l, quantity: l.quantity + qtyIncrement }
              : l
          );
        }
        return [
          ...prev,
          {
            id: `cat_${product.id}_${variant?.id || "base"}_${Date.now().toString(36)}`,
            productId: product.id,
            variantId: variant?.id,
            variantName: variant?.name,
            title: lineTitle,
            weight: variant?.packSize || product.packSize,
            quantity: qtyIncrement,
            unitPrice: effectivePrice,
            catalogPrice: effectivePrice,
            itemDiscountAmount: 0,
            itemGstRate: product.itemGstRate,
          },
        ];
      });
    },
    [billLines]
  );

  const adjustCatalogProductQty = useCallback(
    (product: Product, variant: ProductVariant | undefined, delta: number) => {
      if (delta > 0) {
        addCatalogProduct(product, variant, delta);
        return;
      }
      setBillLines((prev) => {
        const target = prev.find(
          (l) =>
            l.productId === product.id &&
            (l.variantId || undefined) === (variant?.id || undefined)
        );
        if (!target) return prev;
        const nextQty = target.quantity + delta;
        if (nextQty <= 0) {
          return prev.filter((l) => l.id !== target.id);
        }
        return prev.map((l) =>
          l.id === target.id ? { ...l, quantity: nextQty } : l
        );
      });
    },
    [addCatalogProduct]
  );

  const handleBarcodeLookup = async (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;
    setPosError(null);
    setBarcodeFeedback(null);
    const norm = code.toLowerCase();

    // 1. Instant local match across variants then products
    for (const p of products) {
      for (const v of p.variants || []) {
        if (
          (v.barcode && v.barcode.trim().toLowerCase() === norm) ||
          (v.sku && v.sku.trim().toLowerCase() === norm)
        ) {
          addCatalogProduct(p, v, 1);
          setBarcodeFeedback(`Scanned: ${p.name} (${v.name})`);
          setBarcodeInput("");
          return;
        }
      }
      if (
        (p.barcode && p.barcode.trim().toLowerCase() === norm) ||
        (p.sku && p.sku.trim().toLowerCase() === norm)
      ) {
        addCatalogProduct(p, undefined, 1);
        setBarcodeFeedback(`Scanned: ${p.name}`);
        setBarcodeInput("");
        return;
      }
    }

    // 2. Fallback server lookup (checks shop DB + Universal Catalogue + external adapter)
    try {
      const res = await fetch(
        `/api/products/barcode?code=${encodeURIComponent(code)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        found?: boolean;
        product?: Product;
        variant?: ProductVariant | null;
        universalMatch?: UniversalProductView | null;
        externalLookup?: { message?: string } | null;
        error?: string;
      };
      if (res.ok && data.found && data.product) {
        addCatalogProduct(data.product, data.variant || undefined, 1);
        setBarcodeFeedback(
          `Scanned: ${data.product.name}${data.variant ? ` (${data.variant.name})` : ""}`
        );
        setBarcodeInput("");
        return;
      }
      setBarcodeInput("");
      setUnknownBarcodeState({
        open: true,
        code,
        universalMatch: data.universalMatch ?? null,
        externalNote: data.externalLookup?.message ?? null,
      });
    } catch {
      setPosError(`Failed to look up barcode "${code}".`);
    }
  };

  const barcodeLookupRef = useRef(handleBarcodeLookup);
  useEffect(() => {
    barcodeLookupRef.current = handleBarcodeLookup;
  });

  // Focus-safe global USB keyboard-wedge barcode listener (Phase 13.5)
  useEffect(() => {
    if (
      activeTab !== "pos" ||
      customModalOpen ||
      quickCustOpen ||
      universalOpen ||
      bulkImportOpen ||
      unknownBarcodeState.open ||
      quickBarcodeProductOpen
    ) {
      return;
    }

    const handleKeyDown = (ev: KeyboardEvent) => {
      const targetInfo = isEditableElement(ev.target);
      const completed = scannerBufferRef.current.handleKey({
        key: ev.key,
        timeStamp: ev.timeStamp,
        ctrlKey: ev.ctrlKey,
        altKey: ev.altKey,
        metaKey: ev.metaKey,
        targetTagName: (ev.target as HTMLElement | null)?.tagName,
        isContentEditable:
          targetInfo.isEditable &&
          !targetInfo.isDedicatedBarcodeInput &&
          (ev.target as HTMLElement | null)?.isContentEditable,
        isDedicatedBarcodeInput: targetInfo.isDedicatedBarcodeInput,
      });
      if (completed) {
        ev.preventDefault();
        void barcodeLookupRef.current(completed);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeTab,
    customModalOpen,
    quickCustOpen,
    universalOpen,
    bulkImportOpen,
    unknownBarcodeState.open,
    quickBarcodeProductOpen,
  ]);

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
        variantId: l.variantId,
        variantName: l.variantName,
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
    (p) =>
      (p.trackStock && (p.stockQty ?? 0) <= (p.lowStockThreshold ?? 5)) ||
      (p.variants ?? []).some(
        (v) => v.trackStock && (v.stockQty ?? 0) <= (v.lowStockThreshold ?? 5)
      )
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

      {/* TAB 1: POS REGISTER (Smart POS 2.0) */}
      {activeTab === "pos" && (
        <div className="grid gap-6 pb-20 lg:grid-cols-12 lg:pb-0">
          {/* Left 7/8 Columns: Smart Search + Barcode + Visual Product Library + Cart */}
          <div className="min-w-0 space-y-5 lg:col-span-7 xl:col-span-8">
            {/* Smart Search & Barcode Bar (Always Accessible, Sky-Blue Accents) */}
            <div className="space-y-3 rounded-2xl border border-sky-border bg-surface p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-soft text-sky-text">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="font-serif text-base font-semibold text-ink">
                      Visual Product Library ({filteredProducts.length})
                    </h2>
                    <p className="text-[11px] text-ink-muted">
                      One-click add, USB barcode ready, smart quantity &amp; price search
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {canManageAdmin && onRefreshCatalog && (
                    <>
                      <button
                        type="button"
                        onClick={() => setUniversalOpen(true)}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-sky-border bg-sky-soft px-3 py-1 text-xs font-semibold text-sky-text transition hover:border-burgundy"
                      >
                        <Globe2 className="h-3.5 w-3.5" />
                        Universal Product Catalogue
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkImportOpen(true)}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3 py-1 text-xs font-semibold text-ink transition hover:border-burgundy"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-burgundy" />
                        Import CSV/XLSX
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setCustomModalOpen(true)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-burgundy/40 bg-burgundy-soft px-3 py-1 text-xs font-semibold text-burgundy hover:bg-burgundy hover:text-white"
                  >
                    <CakeSlice className="h-3.5 w-3.5" />
                    Custom Cake / Manual
                  </button>
                </div>
              </div>

              {/* Search + Barcode Row */}
              <div className="grid gap-2.5 md:grid-cols-12">
                <div className="relative md:col-span-7">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-sky-text" />
                  <input
                    type="search"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && smartSearch.results.length > 0) {
                        e.preventDefault();
                        if (!smartSearch.isAmbiguous) {
                          const top = smartSearch.results[0];
                          addCatalogProduct(
                            top.product,
                            top.matchedVariant,
                            smartSearch.suggestedQuantity
                          );
                          setCatalogSearch("");
                        }
                      }
                    }}
                    placeholder="Search name, brand, barcode, SKU, alias, price (20), or qty (5 Dairy Milk)..."
                    className="w-full rounded-xl border border-sky-border bg-canvas py-2 pl-9 pr-3 text-xs text-ink focus:border-burgundy focus:outline-none"
                  />
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleBarcodeLookup(barcodeInput);
                  }}
                  className="flex gap-1.5 md:col-span-5"
                >
                  <div className="relative min-w-0 flex-1">
                    <ScanBarcode className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-sky-text" />
                    <input
                      type="text"
                      data-barcode-input="true"
                      value={barcodeInput}
                      onChange={(e) => setBarcodeInput(e.target.value)}
                      placeholder="Scan or enter barcode..."
                      className="w-full rounded-xl border border-border-subtle bg-canvas py-2 pl-8 pr-2.5 text-xs text-ink focus:border-burgundy focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[36px] shrink-0 rounded-xl bg-burgundy px-3 py-1.5 text-xs font-semibold text-white hover:bg-burgundy-hover"
                  >
                    Scan
                  </button>
                </form>
              </div>

              {barcodeFeedback && (
                <div className="flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900">
                  <span>{barcodeFeedback}</span>
                  <button
                    type="button"
                    onClick={() => setBarcodeFeedback(null)}
                    className="text-[11px] underline"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Smart Search Signals (Qty Parsing / Price Match / Ambiguity Guard) */}
              {debouncedSearch.trim() && (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  {smartSearch.suggestedQuantity > 1 && (
                    <Badge variant="gold">
                      Parsed Qty: {smartSearch.suggestedQuantity}× &quot;{smartSearch.effectiveQuery}&quot;
                    </Badge>
                  )}
                  {smartSearch.isPriceQuery && (
                    <Badge variant="neutral">
                      Price match: {formatCurrency(Number(smartSearch.effectiveQuery), shop.currency)}
                    </Badge>
                  )}
                  {smartSearch.isAmbiguous && smartSearch.results.length > 1 && (
                    <span className="font-medium text-sky-text">
                      Multiple matches found — click the exact product below to add.
                    </span>
                  )}
                </div>
              )}

              {/* Dynamic Horizontal Category Navigation Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategory("ALL")}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    selectedCategory === "ALL"
                      ? "bg-burgundy text-white shadow-xs"
                      : "border border-border-subtle bg-canvas text-ink-muted hover:border-sky-border hover:text-ink"
                  }`}
                >
                  All ({posVisibleProducts.length})
                </button>
                {sortedCategories
                  .filter((c) => c.isActive)
                  .map((c) => {
                    const count = posVisibleProducts.filter((p) => p.categoryId === c.id).length;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCategory(c.id)}
                        className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                          selectedCategory === c.id
                            ? "bg-burgundy text-white shadow-xs"
                            : "border border-border-subtle bg-canvas text-ink-muted hover:border-sky-border hover:text-ink"
                        }`}
                      >
                        {c.name} ({count})
                      </button>
                    );
                  })}
              </div>

              {/* Visual Product Library Cards */}
              {smartSearch.results.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border-subtle py-10 text-center text-xs text-ink-muted">
                  No products matched &quot;{debouncedSearch}&quot;. Try another search or open the Universal Catalogue.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 md:grid-cols-3">
                  {smartSearch.results.map(({ product: prod, matchedVariant }) => {
                    const variants = prod.variants ?? [];
                    const selectedVarId =
                      selectedVariants[prod.id] ||
                      matchedVariant?.id ||
                      variants.find((v) => v.isDefault)?.id ||
                      variants[0]?.id;
                    const activeVariant =
                      variants.find((v) => v.id === selectedVarId) || undefined;

                    const displayPrice = activeVariant ? activeVariant.price : prod.price;
                    const displayMrp = activeVariant?.mrp ?? prod.mrp;
                    const displayPack =
                      activeVariant?.packSize || prod.packSize || prod.unit;
                    const trackStock = activeVariant?.trackStock
                      ? true
                      : Boolean(prod.trackStock);
                    const stockQty = activeVariant?.trackStock
                      ? activeVariant.stockQty
                      : prod.stockQty ?? 0;
                    const lowThreshold = activeVariant?.trackStock
                      ? activeVariant.lowStockThreshold
                      : prod.lowStockThreshold ?? 5;

                    const isUnavailable =
                      !prod.isAvailable ||
                      (activeVariant ? !activeVariant.isAvailable : false);
                    const trackedOut = trackStock && stockQty <= 0;
                    const low =
                      trackStock && stockQty > 0 && stockQty <= lowThreshold;
                    const disabled = isUnavailable || trackedOut;

                    const cartQty = billLines
                      .filter(
                        (l) =>
                          l.productId === prod.id &&
                          (l.variantId || undefined) === (activeVariant?.id || undefined)
                      )
                      .reduce((s, l) => s + l.quantity, 0);

                    const thumb =
                      prod.images?.find((i) => i.isPrimary)?.url ||
                      prod.images?.[0]?.url;
                    const catName = categoryMap.get(prod.categoryId) || "Item";
                    const addQty =
                      debouncedSearch.trim() && smartSearch.suggestedQuantity > 1
                        ? smartSearch.suggestedQuantity
                        : 1;

                    return (
                      <div
                        key={prod.id}
                        className={`group flex flex-col justify-between overflow-hidden rounded-2xl border transition ${
                          cartQty > 0
                            ? "border-burgundy bg-sky-soft/35 shadow-sm"
                            : disabled
                              ? "border-rose-200 bg-rose-50/30 opacity-70"
                              : "border-border-subtle bg-canvas hover:border-sky-strong hover:shadow-sm"
                        }`}
                      >
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => addCatalogProduct(prod, activeVariant, addQty)}
                          className="flex-1 text-left focus:outline-none disabled:cursor-not-allowed"
                        >
                          <div
                            className={`relative aspect-[4/3] w-full overflow-hidden border-b border-border-subtle ${
                              thumb?.startsWith("/images/universal/") ? "bg-white" : "bg-surface"
                            }`}
                          >
                            <ProductLibraryImage
                              src={thumb}
                              alt={prod.name}
                              categoryName={catName}
                              fit={thumb?.startsWith("/images/universal/") ? "contain" : "cover"}
                              className="transition duration-300 group-hover:scale-[1.03]"
                            />
                            <span className="absolute top-2 left-2 rounded-lg bg-surface/90 px-2 py-0.5 text-[10px] font-semibold text-ink shadow-xs">
                              {catName}
                            </span>
                            {cartQty > 0 && (
                              <span className="absolute top-2 right-2 rounded-full bg-burgundy px-2 py-0.5 text-[10px] font-bold text-white shadow-xs">
                                {cartQty} in bill
                              </span>
                            )}
                            <span
                              className={`absolute bottom-2 left-2 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                isUnavailable
                                  ? "bg-rose-600 text-white"
                                  : trackedOut
                                    ? "bg-rose-600 text-white"
                                    : low
                                      ? "bg-amber-100 text-amber-950"
                                      : trackStock
                                        ? "bg-emerald-100 text-emerald-950"
                                        : "bg-surface/90 text-ink-muted"
                              }`}
                            >
                              {isUnavailable
                                ? "Unavailable"
                                : trackedOut
                                  ? "Out of Stock"
                                  : trackStock
                                    ? `Stock: ${stockQty}`
                                    : "Made to order"}
                            </span>
                          </div>

                          <div className="space-y-1 p-3 pb-2">
                            {(prod.brand || displayPack) && (
                              <p className="truncate text-[10px] font-bold uppercase tracking-wider text-sky-text">
                                {prod.brand ? `${prod.brand} · ` : ""}
                                {displayPack}
                              </p>
                            )}
                            <h3 className="line-clamp-2 text-xs font-semibold leading-snug text-ink">
                              {prod.name}
                            </h3>
                            <div className="flex flex-wrap items-baseline gap-1.5 pt-0.5">
                              <span className="font-serif text-base font-bold text-burgundy">
                                {prod.priceOnRequest || displayPrice <= 0
                                  ? "Custom Quote"
                                  : formatCurrency(displayPrice, shop.currency)}
                              </span>
                              {displayMrp !== undefined &&
                                displayMrp > 0 &&
                                displayMrp !== displayPrice && (
                                  <span className="text-[11px] text-ink-muted line-through">
                                    MRP {formatCurrency(displayMrp, shop.currency)}
                                  </span>
                                )}
                              {displayMrp !== undefined &&
                                displayMrp > 0 &&
                                displayMrp === displayPrice && (
                                  <span className="text-[10px] text-ink-muted">
                                    MRP {formatCurrency(displayMrp, shop.currency)}
                                  </span>
                                )}
                            </div>
                          </div>
                        </button>

                        {/* Variant Chips + Inline +/- Stepper */}
                        <div className="space-y-2 px-3 pb-3">
                          {variants.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {variants.map((v) => (
                                <button
                                  key={v.id}
                                  type="button"
                                  onClick={() =>
                                    setSelectedVariants((prev) => ({
                                      ...prev,
                                      [prod.id]: v.id,
                                    }))
                                  }
                                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition ${
                                    activeVariant?.id === v.id
                                      ? "bg-sky-text text-white"
                                      : "border border-border-subtle bg-surface text-ink-muted hover:border-sky-border"
                                  }`}
                                >
                                  {v.packSize || v.name}
                                </button>
                              ))}
                            </div>
                          )}

                          {cartQty > 0 ? (
                            <div className="flex items-center justify-between gap-1 rounded-xl border border-sky-border bg-surface p-1">
                              <button
                                type="button"
                                onClick={() =>
                                  adjustCatalogProductQty(prod, activeVariant, -1)
                                }
                                aria-label={`Decrease ${prod.name}`}
                                className="flex h-7 w-8 items-center justify-center rounded-lg bg-canvas text-ink hover:bg-rose-50 hover:text-rose-700"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="text-xs font-bold text-ink">
                                {cartQty}
                              </span>
                              <button
                                type="button"
                                disabled={disabled}
                                onClick={() =>
                                  adjustCatalogProductQty(prod, activeVariant, 1)
                                }
                                aria-label={`Increase ${prod.name}`}
                                className="flex h-7 w-8 items-center justify-center rounded-lg bg-burgundy text-white hover:bg-burgundy-hover disabled:opacity-40"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => addCatalogProduct(prod, activeVariant, addQty)}
                              className="flex min-h-[32px] w-full items-center justify-center gap-1 rounded-xl border border-sky-border bg-sky-soft py-1 text-xs font-semibold text-sky-text transition hover:bg-burgundy hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              {addQty > 1 ? `Add ${addQty}× to Bill` : "Add to Bill"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Collapsible Natural Language Billing (Preserved) */}
            <div className="rounded-2xl border border-border-subtle bg-surface p-3.5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-gold" />
                  <h2 className="font-serif text-sm font-semibold text-ink">
                    Natural Language Quick Billing
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setNlOpen((prev) => !prev)}
                  className="text-xs font-semibold text-sky-text hover:underline"
                >
                  {nlOpen ? "Hide" : "Open NL Parser"}
                </button>
              </div>
              {nlOpen && (
                <div className="mt-3 space-y-2">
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
                      className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                    />
                    <button
                      type="button"
                      onClick={handleParseNl}
                      className="min-h-[36px] rounded-xl bg-burgundy px-4 py-1.5 text-xs font-semibold text-white hover:bg-burgundy-hover"
                    >
                      Parse Order
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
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
                </div>
              )}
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
          </div>

          {/* Right 5/4 Columns: Current Bill Cart + Checkout & Settlement */}
          <div
            ref={checkoutRef}
            id="pos-checkout-panel"
            className="min-w-0 space-y-4 lg:col-span-5 xl:col-span-4"
          >
            {/* Shopping Cart Lines */}
            <div className="rounded-2xl border border-sky-border bg-surface p-4 shadow-xs">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="inline-flex items-center gap-2 font-serif text-base font-semibold text-ink">
                  <ShoppingCart className="h-4 w-4 text-sky-text" />
                  Current Bill ({totalBillItemsCount})
                </h2>
                {billLines.length > 0 && (
                  <button
                    type="button"
                    onClick={clearRegisterForm}
                    className="text-[11px] font-semibold text-rose-700 hover:underline"
                  >
                    Clear All
                  </button>
                )}
              </div>
              {billLines.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border-subtle py-6 text-center text-xs text-ink-muted">
                  Click any product card, scan a barcode, or add a custom cake item.
                </p>
              ) : (
                <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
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
                            className="w-full rounded-lg border border-border-subtle bg-surface px-2 py-1 font-medium text-ink"
                          />
                        </div>
                        <div className="col-span-5 sm:col-span-3">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setBillLines((prev) =>
                                  prev.flatMap((l) => {
                                    if (l.id !== line.id) return [l];
                                    return l.quantity > 1
                                      ? [{ ...l, quantity: l.quantity - 1 }]
                                      : [];
                                  })
                                )
                              }
                              aria-label="Decrease line qty"
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface text-ink"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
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
                              className="w-11 rounded-lg border border-border-subtle bg-surface px-1 py-1 text-center text-ink"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setBillLines((prev) =>
                                  prev.map((l) =>
                                    l.id === line.id
                                      ? { ...l, quantity: l.quantity + 1 }
                                      : l
                                  )
                                )
                              }
                              aria-label="Increase line qty"
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface text-ink"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        <div className="col-span-4 sm:col-span-2">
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
                        <div className="col-span-2 text-right font-semibold text-burgundy sm:col-span-1">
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
                      <div className="grid gap-1.5 sm:grid-cols-3">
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
                          placeholder="Item note..."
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
                          placeholder="Disc ₹"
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
                          placeholder="GST %"
                          className="rounded-lg border border-border-subtle bg-surface px-2 py-1 text-[11px] text-ink"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Checkout & Settlement Card */}
            <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs text-xs">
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

          {/* Mobile Sticky Current Bill Bar (< lg) */}
          <div className="fixed right-3 bottom-3 left-3 z-30 flex items-center justify-between gap-3 rounded-2xl border border-sky-border bg-surface/95 px-4 py-2.5 shadow-lg backdrop-blur lg:hidden">
            <div>
              <p className="text-[11px] font-semibold text-ink-muted">
                Current Bill ({totalBillItemsCount} item{totalBillItemsCount === 1 ? "" : "s"})
              </p>
              <p className="font-serif text-base font-bold text-burgundy">
                {formatCurrency(calc.grandTotal, shop.currency)}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                checkoutRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-burgundy px-4 py-2 text-xs font-semibold text-white"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              Go to Bill
            </button>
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
          <div className="min-w-0 space-y-4 rounded-2xl border border-border-subtle bg-surface p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-lg font-semibold text-ink">
                Stock Levels &amp; Low-Stock Alerts
              </h2>
              <Badge variant={lowStockProducts.length > 0 ? "warning" : "success"}>
                {lowStockProducts.length} Low / Out
              </Badge>
            </div>

            {canManageAdmin &&
              (() => {
                const selectedInvProd =
                  products.find((p) => p.id === (invProductId || products[0]?.id)) ||
                  products[0];
                const selectedInvVariants = selectedInvProd?.variants ?? [];
                return (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!selectedInvProd) return;
                      const qtyVal = Number.parseInt(invDelta || "0", 10) || 0;
                      await onAdjustInventory({
                        productId: selectedInvProd.id,
                        variantId: invVariantId || undefined,
                        changeQty: invMode === "DELTA" ? qtyVal : 0,
                        setStockQty: invMode === "SET" ? Math.max(0, qtyVal) : undefined,
                        reason: invReason,
                        note: invNote,
                        trackStock: true,
                        ...(invCostPrice.trim()
                          ? { costPrice: Number.parseFloat(invCostPrice) }
                          : {}),
                        ...(invSellingPrice.trim()
                          ? { price: Number.parseFloat(invSellingPrice) }
                          : {}),
                      });
                      setInvNote("");
                      setInvCostPrice("");
                      setInvSellingPrice("");
                    }}
                    className="space-y-2.5 rounded-xl border border-border-subtle bg-canvas p-3.5"
                  >
                    <p className="font-semibold text-ink">
                      Opening Stock, Restock &amp; Purchase Cost Adjustment
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      <select
                        value={selectedInvProd?.id || ""}
                        onChange={(e) => {
                          setInvProductId(e.target.value);
                          setInvVariantId("");
                        }}
                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} {p.trackStock ? `(${p.stockQty ?? 0})` : "(Untracked)"}
                          </option>
                        ))}
                      </select>

                      {selectedInvVariants.length > 0 && (
                        <select
                          aria-label="Select size SKU"
                          value={invVariantId}
                          onChange={(e) => setInvVariantId(e.target.value)}
                          className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                        >
                          <option value="">Base Product ({selectedInvProd?.packSize || selectedInvProd?.unit})</option>
                          {selectedInvVariants.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.packSize || v.name} · {formatCurrency(v.price, shop.currency)} ({v.stockQty ?? 0} in stock)
                            </option>
                          ))}
                        </select>
                      )}

                      <select
                        value={invMode}
                        onChange={(e) => setInvMode(e.target.value as "DELTA" | "SET")}
                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                      >
                        <option value="DELTA">Add / Adjust Qty (+/-)</option>
                        <option value="SET">Set Opening / Exact Stock (=)</option>
                      </select>

                      <select
                        value={invReason}
                        onChange={(e) =>
                          setInvReason(e.target.value as "RESTOCK" | "MANUAL_ADJUST")
                        }
                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                      >
                        <option value="RESTOCK">Restock / Opening</option>
                        <option value="MANUAL_ADJUST">Manual Adjust</option>
                      </select>

                      <input
                        type="number"
                        value={invDelta}
                        onChange={(e) => setInvDelta(e.target.value)}
                        placeholder={invMode === "SET" ? "Exact qty" : "+/- Qty"}
                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                      />

                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={invCostPrice}
                        onChange={(e) => setInvCostPrice(e.target.value)}
                        placeholder="Purchase Price ₹ (optional)"
                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                      />

                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={invSellingPrice}
                        onChange={(e) => setInvSellingPrice(e.target.value)}
                        placeholder="Selling Price ₹ (optional)"
                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                      />
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={invNote}
                        onChange={(e) => setInvNote(e.target.value)}
                        placeholder="Supplier invoice / batch note..."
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
                );
              })()}

            <div className="max-h-[480px] overflow-auto rounded-xl border border-border-subtle">
              <table className="w-full text-left text-[11px]">
                <thead className="sticky top-0 bg-canvas text-ink-muted border-b border-border-subtle">
                  <tr>
                    <th className="p-2">Product / Size SKU</th>
                    <th className="p-2">Purchase Cost</th>
                    <th className="p-2">Selling Price</th>
                    <th className="p-2">Profit</th>
                    <th className="p-2">Stock</th>
                    {canManageAdmin && <th className="p-2 text-right">Quick Adjust</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {products.flatMap((p) => {
                    const variants = p.variants ?? [];
                    const rows =
                      variants.length > 0
                        ? variants.map((v) => ({
                            key: `${p.id}_${v.id}`,
                            productId: p.id,
                            variantId: v.id,
                            title: `${p.name} — ${v.packSize || v.name}`,
                            sub: v.sku || p.sku || "",
                            cost: p.costPrice,
                            sell: v.price,
                            track: v.trackStock,
                            qty: v.stockQty ?? 0,
                            lowThresh: v.lowStockThreshold ?? 5,
                          }))
                        : [
                            {
                              key: p.id,
                              productId: p.id,
                              variantId: undefined as string | undefined,
                              title: p.name,
                              sub: `${p.packSize || p.unit}${p.sku ? ` · ${p.sku}` : ""}`,
                              cost: p.costPrice,
                              sell: p.price,
                              track: p.trackStock,
                              qty: p.stockQty ?? 0,
                              lowThresh: p.lowStockThreshold ?? 5,
                            },
                          ];

                    return rows.map((r) => {
                      const hasCost = r.cost !== undefined && r.cost !== null;
                      const unitProfit = hasCost ? r.sell - r.cost! : null;
                      return (
                        <tr key={r.key} className="hover:bg-canvas/60">
                          <td className="p-2">
                            <p className="font-semibold text-ink">{r.title}</p>
                            {r.sub && (
                              <p className="text-[10px] text-ink-muted">{r.sub}</p>
                            )}
                          </td>
                          <td className="p-2 text-ink-muted">
                            {hasCost ? formatCurrency(r.cost!, shop.currency) : "Not set"}
                          </td>
                          <td className="p-2 font-semibold text-ink">
                            {formatCurrency(r.sell, shop.currency)}
                          </td>
                          <td className="p-2">
                            {unitProfit !== null ? (
                              <span
                                className={
                                  unitProfit >= 0
                                    ? "font-semibold text-emerald-700"
                                    : "font-semibold text-rose-700"
                                }
                              >
                                {formatCurrency(unitProfit, shop.currency)}
                              </span>
                            ) : (
                              <span className="text-[10px] text-ink-muted">
                                Owner cost needed
                              </span>
                            )}
                          </td>
                          <td className="p-2">
                            <Badge
                              variant={
                                !r.track
                                  ? "neutral"
                                  : r.qty <= 0
                                    ? "danger"
                                    : r.qty <= r.lowThresh
                                      ? "warning"
                                      : "success"
                              }
                            >
                              {!r.track
                                ? "Untracked"
                                : r.qty <= 0
                                  ? "Out of Stock"
                                  : `${r.qty} left`}
                            </Badge>
                          </td>
                          {canManageAdmin && (
                            <td className="p-2 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  void onAdjustInventory({
                                    productId: r.productId,
                                    variantId: r.variantId,
                                    changeQty: 10,
                                    reason: "RESTOCK",
                                    trackStock: true,
                                  })
                                }
                                className="mr-1 rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800"
                              >
                                +10
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void onAdjustInventory({
                                    productId: r.productId,
                                    variantId: r.variantId,
                                    changeQty: -1,
                                    reason: "MANUAL_ADJUST",
                                    trackStock: true,
                                  })
                                }
                                className="rounded border border-border-subtle bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-ink"
                              >
                                -1
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    });
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="min-w-0 space-y-3 rounded-2xl border border-border-subtle bg-surface p-4 sm:p-5 shadow-xs">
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

      {/* Unknown Barcode Graceful Modal (Phase 13.5) */}
      <Modal
        open={unknownBarcodeState.open}
        onClose={() =>
          setUnknownBarcodeState({
            open: false,
            code: "",
            universalMatch: null,
            externalNote: null,
          })
        }
        title={`Barcode Not Found: ${unknownBarcodeState.code}`}
        subtitle="No matching product or variant exists in your shop catalog yet."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-3 text-xs">
          {unknownBarcodeState.universalMatch ? (
            <div className="rounded-xl border border-sky-border bg-sky-soft p-3 text-sky-text">
              <p className="font-semibold">
                Found in Universal Catalogue: {unknownBarcodeState.universalMatch.name}
              </p>
              <p className="mt-0.5 text-[11px]">
                {unknownBarcodeState.universalMatch.brand || "Master item"} ·{" "}
                {unknownBarcodeState.universalMatch.packSize ||
                  unknownBarcodeState.universalMatch.unit}
              </p>
            </div>
          ) : (
            <p className="text-ink-muted">
              {unknownBarcodeState.externalNote ||
                "Not found in shop or internal Universal Catalogue."}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() =>
                setUnknownBarcodeState({
                  open: false,
                  code: "",
                  universalMatch: null,
                  externalNote: null,
                })
              }
              className="rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 font-medium text-ink"
            >
              Dismiss
            </button>
            {canManageAdmin && onRefreshCatalog && (
              <button
                type="button"
                onClick={() => {
                  setUnknownBarcodeState((prev) => ({ ...prev, open: false }));
                  setUniversalOpen(true);
                }}
                className="rounded-xl border border-sky-border bg-sky-soft px-3.5 py-2 font-semibold text-sky-text"
              >
                Browse Universal Catalogue
              </button>
            )}
            {canManageAdmin && onQuickCreateProduct && (
              <button
                type="button"
                onClick={() => {
                  setUnknownBarcodeState((prev) => ({ ...prev, open: false }));
                  setQuickBarcodeProductOpen(true);
                }}
                className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white"
              >
                Add Product Manually
              </button>
            )}
          </div>
        </div>
      </Modal>

      {onRefreshCatalog && universalOpen && (
        <UniversalCatalogModal
          key={unknownBarcodeState.code || "universal"}
          open={universalOpen}
          onClose={() => setUniversalOpen(false)}
          currency={shop.currency}
          categories={categories}
          initialSearch={unknownBarcodeState.code || ""}
          onAdopted={onRefreshCatalog}
        />
      )}
      {onRefreshCatalog && bulkImportOpen && (
        <BulkImportModal
          open={bulkImportOpen}
          onClose={() => setBulkImportOpen(false)}
          onImported={onRefreshCatalog}
        />
      )}

      {quickBarcodeProductOpen && onQuickCreateProduct && (
        <ProductFormModal
          open={quickBarcodeProductOpen}
          mode="add"
          initialProduct={
            {
              id: "",
              shopId: shop.id,
              categoryId: categories[0]?.id ?? "",
              name: unknownBarcodeState.universalMatch?.name ?? "",
              slug: "",
              brand: unknownBarcodeState.universalMatch?.brand,
              barcode: unknownBarcodeState.code,
              packSize: unknownBarcodeState.universalMatch?.packSize,
              mrp: unknownBarcodeState.universalMatch?.mrp,
              price: 0,
              unit: unknownBarcodeState.universalMatch?.unit ?? "item",
              isAvailable: true,
              isCustomOnly: false,
              leadTimeHours: 0,
            } as Product
          }
          categories={categories}
          currency={shop.currency}
          onClose={() => setQuickBarcodeProductOpen(false)}
          onSubmit={(values) => {
            void onQuickCreateProduct(values);
          }}
        />
      )}
    </div>
  );
}
