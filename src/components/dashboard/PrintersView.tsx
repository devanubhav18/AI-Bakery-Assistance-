"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Bluetooth,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Laptop,
  Network,
  Plus,
  Printer,
  RefreshCw,
  Router,
  Settings2,
  Smartphone,
  Star,
  Trash2,
  Usb,
  Wifi,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { formatDateTimeIN } from "@/lib/currency";
import {
  buildKitchenTicketPayload,
  buildPackingSlipPayload,
  buildReceiptPrintPayload,
} from "@/lib/printTemplates";
import {
  type BleSessionHandle,
  type UsbSessionHandle,
  detectPrinterCapabilities,
  explainConnectionRequirements,
  triggerBrowserHtmlPrint,
} from "@/lib/printerDispatch";
import { DEFAULT_PRINT_TEMPLATES } from "@/lib/serializers";
import type {
  Category,
  PosPrintMode,
  PrintDocumentType,
  PrintJobStatus,
  PrintJobView,
  PrintTemplateOption,
  PrintTemplatesSettings,
  PrinterBridgeDeviceView,
  PrinterConnectionType,
  PrinterPaperSize,
  PrinterProfileView,
  PrinterRoleType,
  PrinterRoutingRuleView,
  Shop,
  UserRole,
} from "@/types/database";

interface PrintersViewProps {
  shop: Shop;
  userRole: UserRole;
  categories: Category[];
  printers: PrinterProfileView[];
  routes: PrinterRoutingRuleView[];
  bridges: PrinterBridgeDeviceView[];
  printJobs: PrintJobView[];
  usbHandles: Record<string, UsbSessionHandle>;
  bleHandles: Record<string, BleSessionHandle>;
  onPairWebUsb: (printerId: string) => Promise<void>;
  onPairBle: (printerId: string) => Promise<void>;
  onAddPrinter: (values: {
    name: string;
    printerRole: PrinterRoleType;
    connectionType: PrinterConnectionType;
    paperSize: PrinterPaperSize;
    ipAddress?: string;
    port?: number;
    driverOrAppNote?: string;
    isDefault?: boolean;
    copies?: number;
  }) => Promise<void>;
  onUpdatePrinter: (
    id: string,
    updates: Partial<{
      name: string;
      printerRole: PrinterRoleType;
      connectionType: PrinterConnectionType;
      paperSize: PrinterPaperSize;
      ipAddress: string;
      port: number;
      driverOrAppNote: string;
      isDefault: boolean;
      isActive: boolean;
      copies: number;
    }>
  ) => Promise<void>;
  onDeletePrinter: (id: string) => Promise<void>;
  onTestPrint: (printer: PrinterProfileView) => Promise<void>;
  onAddRoute: (values: {
    printerId: string;
    documentType: Exclude<PrintDocumentType, "TEST_PAGE">;
    orderSource: "ALL" | "POS" | "WEBSITE" | "WHATSAPP" | "INSTAGRAM";
    categoryId?: string;
    priority: number;
    copies: number;
  }) => Promise<void>;
  onDeleteRoute: (id: string) => Promise<void>;
  onSavePrintPrefs: (updates: {
    posPrintMode: PosPrintMode;
    autoPrintKitchenTicket: boolean;
    autoPrintPackingSlip: boolean;
    printTemplates: PrintTemplatesSettings;
  }) => Promise<void>;
  onPairBridge: (name: string) => Promise<{ pairingSecret?: string }>;
  onDeleteBridge: (id: string) => Promise<void>;
  onRetryJob: (job: PrintJobView) => Promise<void>;
  onCancelJob: (jobId: string) => Promise<void>;
}

const CONNECTION_LABELS: Record<PrinterConnectionType, string> = {
  BROWSER: "Browser Print Dialog (window.print)",
  OS_SYSTEM: "OS System Printer (Windows/macOS/AirPrint/Mopria)",
  USB: "USB Printer (WebUSB or Local Bridge)",
  LAN_ETHERNET: "LAN / Ethernet Thermal (IP:9100 / Bridge or OS IPP)",
  WIFI: "Wi-Fi Network Printer (AirPrint / Bridge)",
  BLUETOOTH: "Bluetooth Thermal Printer (BLE GATT or Vendor App)",
};

const BRIDGE_AGENT_SCRIPT = `// Lightweight Optional Bakery Local Print Bridge (Node.js >= 18)
// Usage: BRIDGE_URL="http://localhost:3000" BRIDGE_TOKEN="<YOUR_SECRET>" node bakery-print-bridge.mjs
import net from "node:net";

const BRIDGE_URL = process.env.BRIDGE_URL || "http://localhost:3000";
const BRIDGE_TOKEN = process.env.BRIDGE_TOKEN || "";
if (!BRIDGE_TOKEN) {
  console.error("BRIDGE_TOKEN env var is required.");
  process.exit(1);
}

// Map Bakery printer names to LAN thermal IP:Port (or customize serial/USB spooling)
const TCP_TARGETS = JSON.parse(process.env.PRINTER_TCP_MAP || "{}");

function sendTcp9100(host, port, buffer) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(5000);
    socket.on("connect", () => {
      socket.write(buffer, () => {
        socket.end();
        resolve();
      });
    });
    socket.on("timeout", () => { socket.destroy(); reject(new Error("Printer TCP timeout")); });
    socket.on("error", reject);
  });
}

async function pollOnce() {
  const res = await fetch(BRIDGE_URL + "/api/printers/bridge/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + BRIDGE_TOKEN },
    body: JSON.stringify({
      hostPlatform: process.platform + " (" + process.arch + ")",
      reportedPrinters: Object.keys(TCP_TARGETS).map((name) => ({ name, connection: "LAN_9100", status: "ONLINE" })),
    }),
  });
  if (!res.ok) return;
  const { jobs = [] } = await res.json();
  for (const job of jobs) {
    try {
      const target = TCP_TARGETS[job.printerName];
      if (!target || !job.escPosBase64) {
        throw new Error("No TCP target configured in PRINTER_TCP_MAP for " + job.printerName);
      }
      const [host, portStr] = String(target).split(":");
      await sendTcp9100(host, Number(portStr || 9100), Buffer.from(job.escPosBase64, "base64"));
      await fetch(BRIDGE_URL + "/api/printers/bridge/agent", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + BRIDGE_TOKEN },
        body: JSON.stringify({ jobId: job.id, status: "COMPLETED" }),
      });
      console.log("Printed job:", job.id, job.title);
    } catch (err) {
      await fetch(BRIDGE_URL + "/api/printers/bridge/agent", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + BRIDGE_TOKEN },
        body: JSON.stringify({ jobId: job.id, status: "FAILED", errorMessage: String(err.message || err) }),
      });
    }
  }
}

setInterval(() => { pollOnce().catch(console.error); }, 3500);
pollOnce().catch(console.error);
`;

export function PrintersView({
  shop,
  userRole,
  categories,
  printers,
  routes,
  bridges,
  printJobs,
  usbHandles,
  bleHandles,
  onPairWebUsb,
  onPairBle,
  onAddPrinter,
  onUpdatePrinter,
  onDeletePrinter,
  onTestPrint,
  onAddRoute,
  onDeleteRoute,
  onSavePrintPrefs,
  onPairBridge,
  onDeleteBridge,
  onRetryJob,
  onCancelJob,
}: PrintersViewProps) {
  const canConfigure = userRole === "OWNER" || userRole === "MANAGER";
  const caps = useMemo(() => detectPrinterCapabilities(), []);

  const [subTab, setSubTab] = useState<
    "printers" | "routing" | "templates" | "queue" | "bridge"
  >("printers");

  // Add/Edit Printer modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingPrinter, setEditingPrinter] = useState<PrinterProfileView | null>(
    null
  );
  const [pName, setPName] = useState("");
  const [pRole, setPRole] = useState<PrinterRoleType>("COUNTER");
  const [pConn, setPConn] = useState<PrinterConnectionType>("BROWSER");
  const [pPaper, setPPaper] = useState<PrinterPaperSize>("80MM");
  const [pIp, setPIp] = useState("");
  const [pPort, setPPort] = useState("9100");
  const [pNote, setPNote] = useState("");
  const [pCopies, setPCopies] = useState("1");
  const [pDefault, setPDefault] = useState(false);

  // Routing form state
  const [rPrinterId, setRPrinterId] = useState(printers[0]?.id || "");
  const [rDocType, setRDocType] =
    useState<Exclude<PrintDocumentType, "TEST_PAGE">>("INVOICE_RECEIPT");
  const [rSource, setRSource] = useState<
    "ALL" | "POS" | "WEBSITE" | "WHATSAPP" | "INSTAGRAM"
  >("ALL");
  const [rCatId, setRCatId] = useState("");
  const [rPriority, setRPriority] = useState("10");
  const [rCopies, setRCopies] = useState("1");

  // Automation & template preferences state
  const [posPrintMode, setPosPrintMode] = useState<PosPrintMode>(
    shop.posPrintMode || "ASK_BEFORE_PRINT"
  );
  const [autoKot, setAutoKot] = useState(Boolean(shop.autoPrintKitchenTicket));
  const [autoPacking, setAutoPacking] = useState(Boolean(shop.autoPrintPackingSlip));
  const [templates, setTemplates] = useState<PrintTemplatesSettings>(
    shop.printTemplates || DEFAULT_PRINT_TEMPLATES
  );
  const [previewTmplKey, setPreviewTmplKey] =
    useState<keyof PrintTemplatesSettings>("RECEIPT_80MM");
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Queue state
  const [jobFilter, setJobFilter] = useState<"ALL" | PrintJobStatus>("ALL");
  const [previewJob, setPreviewJob] = useState<PrintJobView | null>(null);

  // Bridge state
  const [bridgeName, setBridgeName] = useState("");
  const [newBridgeSecret, setNewBridgeSecret] = useState<string | null>(null);

  const openAddModal = () => {
    setEditingPrinter(null);
    setPName("");
    setPRole("COUNTER");
    setPConn("BROWSER");
    setPPaper("80MM");
    setPIp("");
    setPPort("9100");
    setPNote("");
    setPCopies("1");
    setPDefault(printers.length === 0);
    setFormOpen(true);
  };

  const openEditModal = (p: PrinterProfileView) => {
    setEditingPrinter(p);
    setPName(p.name);
    setPRole(p.printerRole);
    setPConn(p.connectionType);
    setPPaper(p.paperSize);
    setPIp(p.ipAddress || "");
    setPPort(String(p.port || 9100));
    setPNote(p.driverOrAppNote || "");
    setPCopies(String(p.copies || 1));
    setPDefault(p.isDefault);
    setFormOpen(true);
  };

  const handleSavePrinter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim()) return;
    if (editingPrinter) {
      await onUpdatePrinter(editingPrinter.id, {
        name: pName.trim(),
        printerRole: pRole,
        connectionType: pConn,
        paperSize: pPaper,
        ipAddress: pIp.trim(),
        port: Number(pPort) || 9100,
        driverOrAppNote: pNote.trim(),
        copies: Math.max(1, Math.min(5, Number(pCopies) || 1)),
        isDefault: pDefault,
      });
    } else {
      await onAddPrinter({
        name: pName.trim(),
        printerRole: pRole,
        connectionType: pConn,
        paperSize: pPaper,
        ipAddress: pIp.trim() || undefined,
        port: Number(pPort) || 9100,
        driverOrAppNote: pNote.trim() || undefined,
        copies: Math.max(1, Math.min(5, Number(pCopies) || 1)),
        isDefault: pDefault,
      });
    }
    setFormOpen(false);
  };

  const connReq = explainConnectionRequirements(pConn, caps);

  // Connected / Ready in current session vs Configured
  const activeSessionConnections = useMemo(() => {
    const list: {
      id: string;
      label: string;
      channel: string;
      detail: string;
    }[] = [];
    if (caps.supportsBrowserPrint) {
      list.push({
        id: "browser_print",
        label: caps.isIOS
          ? "iOS AirPrint / Share Print Sheet"
          : caps.isAndroid
            ? "Android System Print / Mopria"
            : "Operating System Print Dialog",
        channel: "BROWSER / OS_SYSTEM",
        detail: "Available in current browser session.",
      });
    }
    for (const [pid, handle] of Object.entries(usbHandles)) {
      const matched = printers.find((p) => p.id === pid);
      list.push({
        id: `usb_${pid}`,
        label: handle.productName || matched?.name || "Paired WebUSB Device",
        channel: "USB (WebUSB Active Session)",
        detail: `VID ${handle.vendorId} · PID ${handle.productId}`,
      });
    }
    for (const [pid, handle] of Object.entries(bleHandles)) {
      const matched = printers.find((p) => p.id === pid);
      list.push({
        id: `ble_${pid}`,
        label: handle.name || matched?.name || "Paired BLE Printer",
        channel: "BLUETOOTH (BLE GATT Session)",
        detail: `Device ID: ${handle.id}`,
      });
    }
    for (const br of bridges.filter((b) => b.status === "ONLINE")) {
      list.push({
        id: `bridge_${br.id}`,
        label: `${br.name} (Local Bridge)`,
        channel: "BRIDGE ONLINE",
        detail: `${br.reportedPrinters.length} local printer(s) reported`,
      });
    }
    return list;
  }, [caps, usbHandles, bleHandles, printers, bridges]);

  const filteredJobs = useMemo(() => {
    if (jobFilter === "ALL") return printJobs;
    return printJobs.filter((j) => j.status === jobFilter);
  }, [printJobs, jobFilter]);

  const queueCounts = useMemo(() => {
    return {
      pending: printJobs.filter(
        (j) => j.status === "PENDING" || j.status === "QUEUED_FOR_BRIDGE"
      ).length,
      completed: printJobs.filter((j) => j.status === "COMPLETED").length,
      failed: printJobs.filter((j) => j.status === "FAILED").length,
      cancelled: printJobs.filter((j) => j.status === "CANCELLED").length,
    };
  }, [printJobs]);

  // Sample Preview HTML for Templates tab (reflects live Shop toggles!)
  const templateSamplePreview = useMemo(() => {
    const previewShop: Shop = { ...shop, printTemplates: templates };
    if (previewTmplKey === "KITCHEN_TICKET") {
      return buildKitchenTicketPayload({
        shop: previewShop,
        orderNumber: "ORD-SAMPLE-104",
        customerName: "Ananya Sharma",
        fulfillmentType: "PICKUP",
        scheduledFor: "Today 06:30 PM",
        specialInstructions: "Eggless sponge, pack cake knife & candles separately.",
        source: "WHATSAPP",
        items: [
          {
            title: "Belgian Truffle Celebration Cake",
            quantity: 1,
            flavor: "Dark Chocolate Truffle",
            weight: "1 Kg",
            customNotes: "Write: Happy Birthday Aarav",
            unitPrice: 1450,
          },
          { title: "Butter Croissant Box (4 pcs)", quantity: 1, unitPrice: 360 },
        ],
        paperSize: "80MM",
        printerName: "Kitchen Thermal",
      });
    }
    if (previewTmplKey === "PACKING_SLIP") {
      return buildPackingSlipPayload({
        shop: previewShop,
        refNumber: "INV-2026-00042",
        customerName: "Ananya Sharma",
        customerPhone: "+91 98765 43210",
        fulfillmentType: "DELIVERY",
        deliveryAddress: "Flat 402, Rose Residency, Bandra West, Mumbai",
        scheduledFor: "Today 06:30 PM",
        specialInstructions: "Fragile tiered box — keep upright.",
        items: [
          { title: "Belgian Truffle Celebration Cake", quantity: 1, weight: "1 Kg" },
          { title: "Butter Croissant Box (4 pcs)", quantity: 1 },
        ],
        paperSize: "80MM",
      });
    }
    const pSize: PrinterPaperSize =
      previewTmplKey === "RECEIPT_58MM"
        ? "58MM"
        : previewTmplKey === "INVOICE_A4"
          ? "A4"
          : "80MM";
    return buildReceiptPrintPayload({
      shop: previewShop,
      paperSize: pSize,
      invoice: {
        id: "sample_inv",
        shopId: shop.id,
        invoiceNumber: `${shop.invoicePrefix}-2026-00042`,
        invoiceType: "POS_BILL",
        orderSource: "POS",
        customerName: "Ananya Sharma",
        customerPhone: "+91 98765 43210",
        cashierName: "Counter Staff",
        counterName: "Main Counter #1",
        title: "Sample POS Receipt",
        subtotal: 1810,
        discountAmount: 110,
        gstRate: 5,
        cgstAmount: 42.5,
        sgstAmount: 42.5,
        taxAmount: 85,
        totalAmount: 1785,
        paidAmount: 1785,
        balanceDue: 0,
        currency: shop.currency || "INR",
        paymentMethod: "SPLIT",
        status: "PAID",
        items: [
          {
            id: "si1",
            shopId: shop.id,
            invoiceId: "sample_inv",
            title: "Belgian Truffle Cake",
            weight: "1 Kg",
            notes: "Happy Birthday Aarav",
            quantity: 1,
            unitPrice: 1450,
            lineTotal: 1450,
          },
          {
            id: "si2",
            shopId: shop.id,
            invoiceId: "sample_inv",
            title: "Butter Croissant",
            quantity: 4,
            unitPrice: 90,
            lineTotal: 360,
          },
        ],
        createdAt: new Date().toISOString(),
      },
    });
  }, [shop, templates, previewTmplKey]);

  const activeTmplCfg = templates[previewTmplKey];
  const updateActiveTmpl = (patch: Partial<PrintTemplateOption>) => {
    setTemplates((prev) => ({
      ...prev,
      [previewTmplKey]: { ...prev[previewTmplKey], ...patch },
    }));
  };

  const handleDownloadBridgeScript = () => {
    const blob = new Blob([BRIDGE_AGENT_SCRIPT], { type: "text/javascript" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "bakery-print-bridge.mjs";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Universal Printer Integration & Print Queue"
        subtitle={`Manage counter, kitchen, packing, and office printers for ${shop.name} with honest hardware & browser support.`}
        actions={
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-border-subtle bg-surface p-1">
            {(
              [
                { id: "printers", label: `Printers (${printers.length})`, icon: Printer },
                { id: "routing", label: `Routing (${routes.length})`, icon: Router },
                { id: "templates", label: "Templates & Auto-Print", icon: Settings2 },
                { id: "queue", label: `Print Queue (${queueCounts.pending})`, icon: FileText },
                { id: "bridge", label: `Local Bridge (${bridges.length})`, icon: Laptop },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    subTab === t.id
                      ? "bg-burgundy text-white"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        }
      />

      {/* TAB 1: PRINTERS (Connected Session Hardware vs Configured Profiles) */}
      {subTab === "printers" && (
        <div className="space-y-6">
          {/* Honest Environment & Capability Notice */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-serif text-base font-semibold text-ink">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Connected in Current Session ({activeSessionConnections.length})
                </h3>
                <Badge variant={caps.isMobile ? "gold" : "neutral"}>
                  {caps.isIOS
                    ? "iOS Browser"
                    : caps.isAndroid
                      ? "Android Browser"
                      : "Desktop Browser"}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                Only genuine active print channels verified in this browser/session are shown here — never fake hardware discovery.
              </p>
              <div className="mt-3 space-y-2">
                {activeSessionConnections.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    No active session printer channels detected.
                  </p>
                ) : (
                  activeSessionConnections.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30"
                    >
                      <div>
                        <p className="font-semibold text-ink">{c.label}</p>
                        <p className="text-[11px] text-ink-muted">{c.detail}</p>
                      </div>
                      <Badge variant="success">{c.channel}</Badge>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs">
              <h3 className="flex items-center gap-2 font-serif text-base font-semibold text-ink">
                <Smartphone className="h-4 w-4 text-burgundy" />
                Browser & Mobile Hardware Reality Check
              </h3>
              <ul className="mt-2.5 space-y-1.5 text-xs text-ink-muted">
                <li>
                  • <strong>Browser / OS Print:</strong>{" "}
                  {caps.supportsBrowserPrint
                    ? "Ready on Desktop, Android Mopria, & iOS AirPrint."
                    : "Unavailable."}
                </li>
                <li>
                  • <strong>WebUSB Direct ESC/POS:</strong>{" "}
                  {caps.supportsWebUsb
                    ? "Supported in this browser (requires pairing click + USB permission)."
                    : "Not supported on this browser/OS — use OS Print Dialog or Local Bridge."}
                </li>
                <li>
                  • <strong>Web Bluetooth (BLE):</strong>{" "}
                  {caps.supportsWebBluetooth && !caps.isIOS
                    ? "BLE GATT supported in Chromium; classic Bluetooth SPP requires vendor driver / bridge."
                    : "Not supported directly here (iOS Safari blocks Web Bluetooth) — use manufacturer app, AirPrint, or Local Bridge."}
                </li>
                <li>
                  • <strong>LAN Ethernet / Wi-Fi TCP 9100:</strong> Browsers block raw TCP sockets — use{" "}
                  <strong>Local Print Bridge</strong> or install as an OS network printer.
                </li>
              </ul>
            </div>
          </div>

          {/* Configured Printers Header & List */}
          <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-lg font-semibold text-ink">
                  Configured Bakery Printers ({printers.length})
                </h3>
                <p className="text-xs text-ink-muted">
                  Separate printer profiles per station (Counter, Kitchen KOT, Packing Desk, Office A4).
                </p>
              </div>
              {canConfigure && (
                <button
                  type="button"
                  onClick={openAddModal}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-burgundy px-4 py-2 text-xs font-semibold text-white hover:bg-burgundy-hover"
                >
                  <Plus className="h-4 w-4" />
                  Add Printer
                </button>
              )}
            </div>

            {printers.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  icon={Printer}
                  title="No configured printer profiles yet"
                  description="Add your Counter thermal printer, Kitchen KOT printer, or standard Browser/OS A4 printer."
                  actionLabel={canConfigure ? "Add First Printer" : undefined}
                  onAction={canConfigure ? openAddModal : undefined}
                />
              </div>
            ) : (
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {printers.map((p) => {
                  const hasUsbPaired = Boolean(usbHandles[p.id]);
                  const hasBlePaired = Boolean(bleHandles[p.id]);
                  const statusBadge =
                    p.status === "READY" || hasUsbPaired || hasBlePaired
                      ? { label: hasUsbPaired || hasBlePaired ? "PAIRED IN SESSION" : "READY", variant: "success" as const }
                      : p.status === "ERROR" || p.status === "OFFLINE"
                        ? { label: p.status, variant: "danger" as const }
                        : p.status === "BRIDGE_REQUIRED"
                          ? { label: "BRIDGE REQUIRED", variant: "gold" as const }
                          : { label: "UNVERIFIED", variant: "neutral" as const };

                  return (
                    <div
                      key={p.id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-border-subtle bg-canvas p-4"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-serif text-base font-semibold text-ink">
                              {p.name}
                            </span>
                            {p.isDefault && <Badge variant="burgundy">Default</Badge>}
                            <Badge variant="neutral">{p.printerRole}</Badge>
                            <Badge variant="neutral">{p.paperSize}</Badge>
                          </div>
                          <Badge variant={statusBadge.variant}>
                            {statusBadge.label}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                          <span className="inline-flex items-center gap-1 font-medium text-ink">
                            {p.connectionType === "USB" ? (
                              <Usb className="h-3.5 w-3.5" />
                            ) : p.connectionType === "BLUETOOTH" ? (
                              <Bluetooth className="h-3.5 w-3.5" />
                            ) : p.connectionType === "WIFI" ? (
                              <Wifi className="h-3.5 w-3.5" />
                            ) : p.connectionType === "LAN_ETHERNET" ? (
                              <Network className="h-3.5 w-3.5" />
                            ) : (
                              <Printer className="h-3.5 w-3.5" />
                            )}
                            {p.connectionType}
                          </span>
                          {p.ipAddress && (
                            <span>
                              · {p.ipAddress}:{p.port || 9100}
                            </span>
                          )}
                          <span>· {p.copies} cop{p.copies === 1 ? "y" : "ies"}</span>
                        </div>

                        {p.driverOrAppNote && (
                          <p className="text-[11px] text-ink-muted">
                            Driver/Note: {p.driverOrAppNote}
                          </p>
                        )}
                        {p.lastTestedAt && (
                          <p className="text-[11px] text-ink-muted">
                            Last print/test: {formatDateTimeIN(p.lastTestedAt, shop.timezone)}
                          </p>
                        )}
                        {p.lastError && (
                          <p className="rounded-lg bg-rose-50 px-2.5 py-1 text-[11px] text-rose-800">
                            Last Error: {p.lastError}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 border-t border-border-subtle pt-2.5">
                        <button
                          type="button"
                          onClick={() => void onTestPrint(p)}
                          className="rounded-xl bg-burgundy px-3 py-1.5 text-xs font-semibold text-white hover:bg-burgundy-hover"
                        >
                          Test Print
                        </button>
                        {p.connectionType === "USB" && caps.supportsWebUsb && (
                          <button
                            type="button"
                            onClick={() => void onPairWebUsb(p.id)}
                            className="rounded-xl border border-border-subtle bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-burgundy"
                          >
                            {hasUsbPaired ? "Re-pair USB" : "Pair WebUSB"}
                          </button>
                        )}
                        {p.connectionType === "BLUETOOTH" &&
                          caps.supportsWebBluetooth &&
                          !caps.isIOS && (
                            <button
                              type="button"
                              onClick={() => void onPairBle(p.id)}
                              className="rounded-xl border border-border-subtle bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-burgundy"
                            >
                              {hasBlePaired ? "Re-pair BLE" : "Pair BLE"}
                            </button>
                          )}
                        {canConfigure && !p.isDefault && (
                          <button
                            type="button"
                            onClick={() =>
                              void onUpdatePrinter(p.id, { isDefault: true })
                            }
                            className="inline-flex items-center gap-1 rounded-xl border border-border-subtle bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-burgundy"
                          >
                            <Star className="h-3 w-3" />
                            Set Default
                          </button>
                        )}
                        {canConfigure && (
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="rounded-xl border border-border-subtle bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-burgundy"
                          >
                            Edit
                          </button>
                        )}
                        {canConfigure && (
                          <button
                            type="button"
                            onClick={() => void onDeletePrinter(p.id)}
                            className="ml-auto rounded-xl border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MULTI-PRINTER ROUTING RULES */}
      {subTab === "routing" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs">
            <h3 className="font-serif text-lg font-semibold text-ink">
              Multi-Printer Routing Rules
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              Route invoices, kitchen tickets, and packing slips automatically by document type, order channel, or product category.
            </p>
            {!canConfigure ? (
              <p className="mt-4 text-xs text-ink-muted">
                Only Owners & Managers can modify routing rules.
              </p>
            ) : printers.length === 0 ? (
              <p className="mt-4 text-xs text-amber-800">
                Add at least one printer profile before adding routing rules.
              </p>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const pid = rPrinterId || printers[0]?.id;
                  if (!pid) return;
                  await onAddRoute({
                    printerId: pid,
                    documentType: rDocType,
                    orderSource: rSource,
                    categoryId: rCatId || undefined,
                    priority: Number(rPriority) || 10,
                    copies: Number(rCopies) || 1,
                  });
                }}
                className="mt-4 space-y-3 text-xs"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="font-semibold text-ink">Document Type</span>
                    <select
                      value={rDocType}
                      onChange={(e) =>
                        setRDocType(
                          e.target.value as Exclude<PrintDocumentType, "TEST_PAGE">
                        )
                      }
                      className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                    >
                      <option value="INVOICE_RECEIPT">Customer Invoice / Receipt</option>
                      <option value="KITCHEN_TICKET">Kitchen Order Ticket (KOT)</option>
                      <option value="PACKING_SLIP">Packing / Dispatch Slip</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-ink">Target Printer</span>
                    <select
                      value={rPrinterId || printers[0]?.id || ""}
                      onChange={(e) => setRPrinterId(e.target.value)}
                      className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                    >
                      {printers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.printerRole} · {p.paperSize})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="font-semibold text-ink">Order Source</span>
                    <select
                      value={rSource}
                      onChange={(e) =>
                        setRSource(
                          e.target.value as
                            | "ALL"
                            | "POS"
                            | "WEBSITE"
                            | "WHATSAPP"
                            | "INSTAGRAM"
                        )
                      }
                      className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                    >
                      <option value="ALL">All Order Channels</option>
                      <option value="POS">POS Counter</option>
                      <option value="WEBSITE">Website Orders</option>
                      <option value="WHATSAPP">WhatsApp Orders</option>
                      <option value="INSTAGRAM">Instagram Orders</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-ink">
                      Product Category (Optional)
                    </span>
                    <select
                      value={rCatId}
                      onChange={(e) => setRCatId(e.target.value)}
                      className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                    >
                      <option value="">All Categories</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="font-semibold text-ink">Priority (lower runs first)</span>
                    <input
                      type="number"
                      min={1}
                      value={rPriority}
                      onChange={(e) => setRPriority(e.target.value)}
                      className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-ink">Copies</span>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={rCopies}
                      onChange={(e) => setRCopies(e.target.value)}
                      className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white hover:bg-burgundy-hover"
                >
                  Save Routing Rule
                </button>
              </form>
            )}
          </div>

          <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs">
            <h3 className="font-serif text-lg font-semibold text-ink">
              Active Rules ({routes.length})
            </h3>
            <div className="mt-3 space-y-2.5 text-xs">
              {routes.length === 0 ? (
                <p className="text-ink-muted">
                  No custom routing rules configured. Default fallback sends Invoices → Counter printer, Kitchen Tickets → Kitchen printer, and Packing Slips → Packing printer.
                </p>
              ) : (
                routes.map((r) => {
                  const catName =
                    categories.find((c) => c.id === r.categoryId)?.name ||
                    "All Categories";
                  return (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas p-3"
                    >
                      <div>
                        <p className="font-semibold text-ink">
                          {r.documentType} → {r.printerName || r.printerId}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          Source: {r.orderSource} · Category: {catName} · Priority {r.priority} · {r.copies} copy
                        </p>
                      </div>
                      {canConfigure && (
                        <button
                          type="button"
                          onClick={() => void onDeleteRoute(r.id)}
                          className="rounded-lg border border-rose-200 px-2.5 py-1 text-rose-700 hover:bg-rose-50"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PRINT PREFERENCES & TEMPLATES */}
      {subTab === "templates" && (
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs text-xs">
            <h3 className="font-serif text-lg font-semibold text-ink">
              Automation & Template Configuration
            </h3>

            <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3">
              <p className="font-semibold text-ink">
                POS Automatic Printing Behavior
              </p>
              <select
                disabled={!canConfigure}
                value={posPrintMode}
                onChange={(e) => setPosPrintMode(e.target.value as PosPrintMode)}
                className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-ink"
              >
                <option value="AUTO_PRINT">
                  Automatically print receipt after invoice is finalized
                </option>
                <option value="ASK_BEFORE_PRINT">
                  Ask / open print preview modal before printing
                </option>
                <option value="MANUAL_ONLY">
                  Manual printing only (click Print / Reprint anytime)
                </option>
              </select>
              <label className="flex items-center gap-2 pt-1 text-ink">
                <input
                  type="checkbox"
                  disabled={!canConfigure}
                  checked={autoKot}
                  onChange={(e) => setAutoKot(e.target.checked)}
                  className="accent-burgundy"
                />
                Automatically print Kitchen Order Ticket (KOT) when bill/order is confirmed
              </label>
              <label className="flex items-center gap-2 text-ink">
                <input
                  type="checkbox"
                  disabled={!canConfigure}
                  checked={autoPacking}
                  onChange={(e) => setAutoPacking(e.target.checked)}
                  className="accent-burgundy"
                />
                Automatically generate Packing Slip on delivery/takeaway checkout
              </label>
              <p className="text-[11px] text-ink-muted">
                Automatic print runs ONLY after server invoice confirmation (`PAID` / `ISSUED`) with per-invoice `dedupeKey` protection so retries or webhook repeats never double-print.
              </p>
            </div>

            <div className="space-y-3 rounded-xl border border-border-subtle bg-canvas p-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { key: "RECEIPT_58MM", label: "58mm Receipt" },
                    { key: "RECEIPT_80MM", label: "80mm Receipt" },
                    { key: "INVOICE_A4", label: "A4 Invoice" },
                    { key: "KITCHEN_TICKET", label: "Kitchen Ticket" },
                    { key: "PACKING_SLIP", label: "Packing Slip" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setPreviewTmplKey(t.key)}
                    className={`rounded-lg px-2.5 py-1.5 font-semibold ${
                      previewTmplKey === t.key
                        ? "bg-burgundy text-white"
                        : "border border-border-subtle bg-surface text-ink"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-ink">
                  <input
                    type="checkbox"
                    checked={activeTmplCfg.showLogo}
                    onChange={(e) =>
                      updateActiveTmpl({ showLogo: e.target.checked })
                    }
                    className="accent-burgundy"
                  />
                  Show Bakery Logo
                </label>
                <label className="flex items-center gap-2 text-ink">
                  <input
                    type="checkbox"
                    checked={activeTmplCfg.showContact}
                    onChange={(e) =>
                      updateActiveTmpl({ showContact: e.target.checked })
                    }
                    className="accent-burgundy"
                  />
                  Show Contact & Address
                </label>
                {previewTmplKey !== "KITCHEN_TICKET" &&
                  previewTmplKey !== "PACKING_SLIP" && (
                    <>
                      <label className="flex items-center gap-2 text-ink">
                        <input
                          type="checkbox"
                          checked={activeTmplCfg.showGstBreakdown}
                          onChange={(e) =>
                            updateActiveTmpl({
                              showGstBreakdown: e.target.checked,
                            })
                          }
                          className="accent-burgundy"
                        />
                        Show GST (CGST/SGST/IGST)
                      </label>
                      <label className="flex items-center gap-2 text-ink">
                        <input
                          type="checkbox"
                          checked={activeTmplCfg.showPaymentMethod}
                          onChange={(e) =>
                            updateActiveTmpl({
                              showPaymentMethod: e.target.checked,
                            })
                          }
                          className="accent-burgundy"
                        />
                        Show Payment Details
                      </label>
                    </>
                  )}
                {previewTmplKey === "KITCHEN_TICKET" && (
                  <>
                    <label className="flex items-center gap-2 text-ink">
                      <input
                        type="checkbox"
                        checked={activeTmplCfg.showPricesOnKitchenTicket}
                        onChange={(e) =>
                          updateActiveTmpl({
                            showPricesOnKitchenTicket: e.target.checked,
                          })
                        }
                        className="accent-burgundy"
                      />
                      Include Item Prices on KOT (Off by default)
                    </label>
                    <label className="flex items-center gap-2 text-ink">
                      <input
                        type="checkbox"
                        checked={activeTmplCfg.showPaymentsOnKitchenTicket}
                        onChange={(e) =>
                          updateActiveTmpl({
                            showPaymentsOnKitchenTicket: e.target.checked,
                          })
                        }
                        className="accent-burgundy"
                      />
                      Show Payment Info on KOT (Hidden by default)
                    </label>
                  </>
                )}
              </div>

              <label className="block space-y-1">
                <span className="font-semibold text-ink">Template Footer Note</span>
                <input
                  value={activeTmplCfg.footerMessage || ""}
                  onChange={(e) =>
                    updateActiveTmpl({ footerMessage: e.target.value })
                  }
                  placeholder={shop.invoiceFooterNote || "Thank you for visiting!"}
                  className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-ink"
                />
              </label>
            </div>

            {canConfigure && (
              <button
                type="button"
                disabled={savingPrefs}
                onClick={async () => {
                  setSavingPrefs(true);
                  await onSavePrintPrefs({
                    posPrintMode,
                    autoPrintKitchenTicket: autoKot,
                    autoPrintPackingSlip: autoPacking,
                    printTemplates: templates,
                  });
                  setSavingPrefs(false);
                }}
                className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white hover:bg-burgundy-hover disabled:opacity-50"
              >
                {savingPrefs ? "Saving..." : "Save Print Preferences & Templates"}
              </button>
            )}
          </div>

          {/* Live Formatted Template Output Preview */}
          <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h4 className="font-serif text-base font-semibold text-ink">
                Live Format Preview ({previewTmplKey.replaceAll("_", " ")})
              </h4>
              <button
                type="button"
                onClick={() =>
                  triggerBrowserHtmlPrint({
                    html: templateSamplePreview.html,
                    paperSize:
                      previewTmplKey === "RECEIPT_58MM"
                        ? "58MM"
                        : previewTmplKey === "INVOICE_A4"
                          ? "A4"
                          : "80MM",
                    title: templateSamplePreview.title,
                  })
                }
                className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-xs font-semibold text-ink hover:border-burgundy"
              >
                Print Sample Dialog
              </button>
            </div>
            <div className="space-y-2 rounded-xl border border-border-subtle bg-[#F5F2EB] p-3">
              <iframe
                title={`Template preview ${previewTmplKey}`}
                srcDoc={templateSamplePreview.html}
                sandbox=""
                className="h-[340px] w-full rounded-lg border-0 bg-white"
              />
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-border-subtle bg-white p-2.5 font-mono text-[11px] text-[#23181A]">
                {templateSamplePreview.escPosText}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PRINT JOB QUEUE & ERROR HANDLING */}
      {subTab === "queue" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-surface p-3 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "ALL", label: `All (${printJobs.length})` },
                  { id: "PENDING", label: "Pending" },
                  { id: "QUEUED_FOR_BRIDGE", label: "Bridge Queue" },
                  { id: "COMPLETED", label: `Completed (${queueCounts.completed})` },
                  { id: "FAILED", label: `Failed (${queueCounts.failed})` },
                  { id: "CANCELLED", label: `Cancelled (${queueCounts.cancelled})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setJobFilter(f.id)}
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    jobFilter === f.id
                      ? "bg-burgundy text-white"
                      : "border border-border-subtle bg-canvas text-ink"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-ink-muted">
              Print failures NEVER reverse completed invoices, payments, or stock.
            </span>
          </div>

          {filteredJobs.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No print jobs in this filter"
              description="Submitted receipts, kitchen tickets, test prints, and reprints appear here."
            />
          ) : (
            <div className="space-y-2.5">
              {filteredJobs.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border-subtle bg-surface p-3.5 text-xs sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-ink">{job.title}</span>
                      <Badge
                        variant={
                          job.status === "COMPLETED"
                            ? "success"
                            : job.status === "FAILED" || job.status === "CANCELLED"
                              ? "danger"
                              : "gold"
                        }
                      >
                        {job.status}
                      </Badge>
                      <Badge variant="neutral">{job.paperSize}</Badge>
                      <Badge variant="neutral">{job.documentType}</Badge>
                      {job.isReprint && <Badge variant="gold">Reprint</Badge>}
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      Printer: {job.printerName} ({job.connectionType}) · Attempts:{" "}
                      {job.attempts} · {formatDateTimeIN(job.createdAt, shop.timezone)}
                      {job.createdByName ? ` · By ${job.createdByName}` : ""}
                    </p>
                    {job.errorMessage && (
                      <p className="text-[11px] text-rose-700">
                        <XCircle className="mr-1 inline h-3 w-3" />
                        {job.errorMessage}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {job.printableHtml && (
                      <button
                        type="button"
                        onClick={() => setPreviewJob(job)}
                        className="rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5 font-semibold text-ink hover:border-burgundy"
                      >
                        View Slip
                      </button>
                    )}
                    {job.status !== "CANCELLED" && (
                      <button
                        type="button"
                        onClick={() => void onRetryJob(job)}
                        className="inline-flex items-center gap-1 rounded-xl bg-burgundy px-3 py-1.5 font-semibold text-white hover:bg-burgundy-hover"
                      >
                        <RefreshCw className="h-3 w-3" />
                        {job.status === "COMPLETED" ? "Print Again" : "Retry"}
                      </button>
                    )}
                    {(job.status === "PENDING" ||
                      job.status === "QUEUED_FOR_BRIDGE" ||
                      job.status === "FAILED") && (
                      <button
                        type="button"
                        onClick={() => void onCancelJob(job.id)}
                        className="rounded-xl border border-rose-200 px-2.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: OPTIONAL SECURE LOCAL PRINT BRIDGE */}
      {subTab === "bridge" && (
        <div className="grid gap-6 lg:grid-cols-2 text-xs">
          <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs">
            <h3 className="font-serif text-lg font-semibold text-ink">
              Optional Local Print Bridge
            </h3>
            <p className="text-ink-muted">
              Only required for <strong>silent background raw LAN/Ethernet (port 9100)</strong> or{" "}
              <strong>unattended USB/KOT thermal printing</strong> without browser dialogs. Standard Browser, OS System Print, AirPrint, Mopria, and Desktop WebUSB work without installing any bridge.
            </p>

            {canConfigure && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!bridgeName.trim()) return;
                  const res = await onPairBridge(bridgeName.trim());
                  if (res.pairingSecret) setNewBridgeSecret(res.pairingSecret);
                  setBridgeName("");
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  value={bridgeName}
                  onChange={(e) => setBridgeName(e.target.value)}
                  placeholder="Bridge PC / Raspberry Pi name (e.g. Front Counter PC)"
                  className="min-w-[220px] flex-1 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white hover:bg-burgundy-hover"
                >
                  Generate Pairing Token
                </button>
              </form>
            )}

            {newBridgeSecret && (
              <div className="space-y-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-emerald-950">
                <p className="font-semibold">
                  One-Time Bridge Pairing Secret (copy now — shown once only, stored hashed):
                </p>
                <div className="flex items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 font-mono text-[11px]">
                  <span className="truncate">{newBridgeSecret}</span>
                  <button
                    type="button"
                    onClick={() => void navigator.clipboard?.writeText(newBridgeSecret)}
                    className="ml-auto inline-flex items-center gap-1 font-sans font-semibold text-burgundy"
                  >
                    <Copy className="h-3 w-3" />
                    Copy
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadBridgeScript}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-burgundy px-3 py-1.5 font-semibold text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Lightweight Node Bridge (bakery-print-bridge.mjs)
                </button>
              </div>
            )}

            {!newBridgeSecret && (
              <button
                type="button"
                onClick={handleDownloadBridgeScript}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3 py-2 font-semibold text-ink hover:border-burgundy"
              >
                <Download className="h-3.5 w-3.5 text-burgundy" />
                Download Bridge Script (bakery-print-bridge.mjs)
              </button>
            )}
          </div>

          <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs">
            <h3 className="font-serif text-lg font-semibold text-ink">
              Paired Bridge Devices ({bridges.length})
            </h3>
            <div className="mt-3 space-y-2.5">
              {bridges.length === 0 ? (
                <p className="text-ink-muted">
                  No bridge devices paired for {shop.name}.
                </p>
              ) : (
                bridges.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas p-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-ink">{b.name}</span>
                        <Badge
                          variant={b.status === "ONLINE" ? "success" : "neutral"}
                        >
                          {b.status}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-ink-muted">
                        Token prefix: {b.tokenPrefix}... ·{" "}
                        {b.lastSeenAt
                          ? `Last heartbeat ${formatDateTimeIN(b.lastSeenAt, shop.timezone)}`
                          : "Awaiting first heartbeat"}
                      </p>
                    </div>
                    {canConfigure && (
                      <button
                        type="button"
                        onClick={() => void onDeleteBridge(b.id)}
                        className="rounded-lg border border-rose-200 px-2.5 py-1 text-rose-700 hover:bg-rose-50"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT PRINTER MODAL */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingPrinter ? "Edit Printer Profile" : "Add Bakery Printer"}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSavePrinter} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="font-semibold text-ink">Printer Name *</span>
            <input
              required
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              placeholder="e.g. Front Counter 80mm Thermal"
              className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-semibold text-ink">Printer Role</span>
              <select
                value={pRole}
                onChange={(e) => setPRole(e.target.value as PrinterRoleType)}
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              >
                <option value="COUNTER">Counter Receipt Printer</option>
                <option value="KITCHEN">Kitchen Order Ticket (KOT)</option>
                <option value="PACKING">Packing Desk Printer</option>
                <option value="OFFICE">Office A4 Invoice Printer</option>
                <option value="GENERAL">General Purpose</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-ink">Paper Size</span>
              <select
                value={pPaper}
                onChange={(e) => setPPaper(e.target.value as PrinterPaperSize)}
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              >
                <option value="80MM">80mm Thermal Receipt</option>
                <option value="58MM">58mm Thermal Receipt</option>
                <option value="A4">Standard A4 Sheet</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-semibold text-ink">Connection Type</span>
            <select
              value={pConn}
              onChange={(e) => setPConn(e.target.value as PrinterConnectionType)}
              className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
            >
              {(Object.keys(CONNECTION_LABELS) as PrinterConnectionType[]).map(
                (key) => (
                  <option key={key} value={key}>
                    {CONNECTION_LABELS[key]}
                  </option>
                )
              )}
            </select>
          </label>

          <div
            className={`rounded-xl border p-2.5 text-[11px] ${
              connReq.supportedDirectlyInBrowser
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />
            {connReq.note}
          </div>

          {(pConn === "LAN_ETHERNET" || pConn === "WIFI") && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="font-semibold text-ink">Printer IP / Host</span>
                <input
                  value={pIp}
                  onChange={(e) => setPIp(e.target.value)}
                  placeholder="192.168.1.120"
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-ink">Port</span>
                <input
                  type="number"
                  value={pPort}
                  onChange={(e) => setPPort(e.target.value)}
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                />
              </label>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-semibold text-ink">Copies per Job</span>
              <input
                type="number"
                min={1}
                max={5}
                value={pCopies}
                onChange={(e) => setPCopies(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-ink">Driver / Vendor App Note</span>
              <input
                value={pNote}
                onChange={(e) => setPNote(e.target.value)}
                placeholder="e.g. Epson TM-T82X / RawBT"
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-ink">
            <input
              type="checkbox"
              checked={pDefault}
              onChange={(e) => setPDefault(e.target.checked)}
              className="accent-burgundy"
            />
            Set as Default Printer for {shop.name}
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xl border border-border-subtle px-3 py-2 font-semibold text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white hover:bg-burgundy-hover"
            >
              {editingPrinter ? "Save Changes" : "Add Printer"}
            </button>
          </div>
        </form>
      </Modal>

      {/* PRINT JOB HTML SLIP MODAL */}
      <Modal
        open={Boolean(previewJob)}
        onClose={() => setPreviewJob(null)}
        title={previewJob?.title || "Print Slip"}
        maxWidthClass="max-w-md"
      >
        {previewJob?.printableHtml && (
          <div className="space-y-3">
            <div className="rounded-xl border border-border-subtle bg-surface-muted p-3">
              <iframe
                title={previewJob.title}
                srcDoc={previewJob.printableHtml}
                sandbox=""
                className="h-[380px] w-full rounded-lg border-0 bg-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() =>
                  triggerBrowserHtmlPrint({
                    html: previewJob.printableHtml!,
                    paperSize: previewJob.paperSize,
                    title: previewJob.title,
                  })
                }
                className="rounded-xl bg-burgundy px-4 py-2 text-xs font-semibold text-white"
              >
                Print via Browser Dialog
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
