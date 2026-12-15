"use client";

import { base64ToUint8 } from "@/lib/printTemplates";
import type {
  PrinterConnectionType,
  PrinterPaperSize,
  PrinterProfileView,
} from "@/types/database";

export interface BrowserPrinterCapabilities {
  isSecureContext: boolean;
  isMobile: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  supportsWebUsb: boolean;
  supportsWebBluetooth: boolean;
  supportsBrowserPrint: boolean;
}

export function detectPrinterCapabilities(): BrowserPrinterCapabilities {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      isSecureContext: false,
      isMobile: false,
      isIOS: false,
      isAndroid: false,
      supportsWebUsb: false,
      supportsWebBluetooth: false,
      supportsBrowserPrint: false,
    };
  }
  const ua = navigator.userAgent || "";
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid || /Mobile/i.test(ua);
  const nav = navigator as Navigator & {
    usb?: { requestDevice: (opts: unknown) => Promise<unknown> };
    bluetooth?: { requestDevice: (opts: unknown) => Promise<unknown> };
  };
  return {
    isSecureContext: Boolean(window.isSecureContext),
    isMobile,
    isIOS,
    isAndroid,
    supportsWebUsb: typeof nav.usb?.requestDevice === "function" && window.isSecureContext,
    supportsWebBluetooth:
      typeof nav.bluetooth?.requestDevice === "function" && window.isSecureContext,
    supportsBrowserPrint: typeof window.print === "function",
  };
}

export function explainConnectionRequirements(
  connectionType: PrinterConnectionType,
  caps: BrowserPrinterCapabilities
): {
  supportedDirectlyInBrowser: boolean;
  note: string;
} {
  switch (connectionType) {
    case "BROWSER":
    case "OS_SYSTEM":
      return {
        supportedDirectlyInBrowser: caps.supportsBrowserPrint,
        note: caps.isIOS
          ? "Uses iOS AirPrint / system print sheet. Requires an AirPrint-compatible printer or manufacturer print utility."
          : caps.isAndroid
            ? "Uses Android System Print / Mopria or manufacturer thermal print service."
            : "Uses standard Operating System print dialog (Windows/macOS drivers).",
      };
    case "USB":
      return {
        supportedDirectlyInBrowser: caps.supportsWebUsb,
        note: caps.supportsWebUsb
          ? "Desktop/Android Chromium supports WebUSB (requires manual device permission & WinUSB driver on Windows). Otherwise use OS Print Dialog or Local Print Bridge."
          : "WebUSB is unavailable in this browser (e.g. Safari/iOS). Use OS/Browser Print Dialog or the optional Local Print Bridge.",
      };
    case "BLUETOOTH":
      return {
        supportedDirectlyInBrowser: caps.supportsWebBluetooth && !caps.isIOS,
        note:
          caps.isIOS
            ? "Direct Web Bluetooth printing is NOT supported on iOS Safari. Use the thermal printer manufacturer's iOS app, AirPrint, or Local Print Bridge."
            : caps.supportsWebBluetooth
              ? "Supports BLE GATT thermal printers in Chromium. Classic Bluetooth SPP printers require vendor driver + OS Print Dialog or Local Print Bridge."
              : "Web Bluetooth unavailable in this browser. Use vendor app, OS Print Dialog, or Local Print Bridge.",
      };
    case "LAN_ETHERNET":
    case "WIFI":
      return {
        supportedDirectlyInBrowser: false,
        note: "Browsers cannot open raw TCP port 9100 sockets directly. For silent thermal LAN/Wi-Fi printing use the optional Local Print Bridge, OR install as an OS/AirPrint/Mopria network printer and use Browser/OS Print.",
      };
  }
}

export interface UsbSessionHandle {
  productName?: string;
  vendorId: number;
  productId: number;
  sendBytes: (data: Uint8Array) => Promise<void>;
}

export interface BleSessionHandle {
  name?: string;
  id: string;
  sendBytes: (data: Uint8Array) => Promise<void>;
}

export async function pairWebUsbThermalPrinter(): Promise<UsbSessionHandle> {
  const nav = navigator as Navigator & {
    usb?: {
      requestDevice: (opts: { filters: unknown[] }) => Promise<{
        productName?: string;
        vendorId: number;
        productId: number;
        opened: boolean;
        open: () => Promise<void>;
        configuration: {
          interfaces: {
            interfaceNumber: number;
            alternate: {
              endpoints: { direction: string; endpointNumber: number }[];
            };
          }[];
        } | null;
        selectConfiguration: (n: number) => Promise<void>;
        claimInterface: (n: number) => Promise<void>;
        transferOut: (endpointNumber: number, data: BufferSource) => Promise<unknown>;
      }>;
    };
  };
  if (!nav.usb?.requestDevice) {
    throw new Error(
      "WebUSB is not supported in this browser. Use OS Print Dialog or Local Print Bridge."
    );
  }
  const device = await nav.usb.requestDevice({ filters: [] });
  if (!device.opened) await device.open();
  if (!device.configuration) await device.selectConfiguration(1);
  const iface = device.configuration?.interfaces[0];
  if (!iface) throw new Error("No USB interface found on selected device.");
  await device.claimInterface(iface.interfaceNumber);
  const outEp = iface.alternate.endpoints.find((e) => e.direction === "out");
  if (!outEp) throw new Error("USB device does not expose a bulk OUT endpoint.");

  return {
    productName: device.productName,
    vendorId: device.vendorId,
    productId: device.productId,
    sendBytes: async (data: Uint8Array) => {
      const copy = new Uint8Array(data.length);
      copy.set(data);
      await device.transferOut(outEp.endpointNumber, copy);
    },
  };
}

export async function pairBleThermalPrinter(): Promise<BleSessionHandle> {
  const nav = navigator as Navigator & {
    bluetooth?: {
      requestDevice: (opts: unknown) => Promise<{
        id: string;
        name?: string;
        gatt?: {
          connect: () => Promise<{
            getPrimaryServices: () => Promise<
              {
                getCharacteristics: () => Promise<
                  {
                    properties: { write?: boolean; writeWithoutResponse?: boolean };
                    writeValue: (v: BufferSource) => Promise<void>;
                  }[]
                >;
              }[]
            >;
          }>;
        };
      }>;
    };
  };
  if (!nav.bluetooth?.requestDevice) {
    throw new Error(
      "Web Bluetooth is not supported in this browser. Use manufacturer app or OS Print Dialog."
    );
  }
  const device = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [
      "000018f0-0000-1000-8000-00805f9b34fb",
      "49535343-fe7d-4ae5-8fa9-9fafd205e455",
      "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
    ],
  });
  const server = await device.gatt?.connect();
  if (!server) throw new Error("Failed to open BLE GATT connection.");
  const services = await server.getPrimaryServices();
  for (const svc of services) {
    const chars = await svc.getCharacteristics();
    const writable = chars.find(
      (c) => c.properties.write || c.properties.writeWithoutResponse
    );
    if (writable) {
      return {
        id: device.id,
        name: device.name,
        sendBytes: async (data: Uint8Array) => {
          const chunkSize = 100;
          for (let i = 0; i < data.length; i += chunkSize) {
            const slice = new Uint8Array(data.slice(i, i + chunkSize));
            await writable.writeValue(slice);
          }
        },
      };
    }
  }
  throw new Error(
    "Paired BLE device did not expose a writable GATT thermal characteristic (classic SPP devices require vendor driver / Local Bridge)."
  );
}

/**
 * Triggers clean browser print dialog using an isolated hidden iframe sized
 * exactly to 58mm, 80mm, or A4 so thermal paper never stretches to full screen.
 */
export function triggerBrowserHtmlPrint(opts: {
  html: string;
  paperSize: PrinterPaperSize;
  title: string;
  copies?: number;
}): { ok: boolean; error?: string } {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return { ok: false, error: "Browser window unavailable." };
  }

  const widthCss =
    opts.paperSize === "58MM"
      ? "58mm"
      : opts.paperSize === "80MM"
        ? "80mm"
        : "210mm";

  const copyBlocks = Array.from({ length: Math.max(1, opts.copies || 1) })
    .map(
      (_, idx) =>
        `<div style="${idx > 0 ? "page-break-before:always;" : ""}">${opts.html}</div>`
    )
    .join("");

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    iframe.remove();
    return { ok: false, error: "Could not initialize browser print frame." };
  }

  doc.open();
  doc.write(`<!doctype html><html><head><title>${opts.title}</title><style>
    @page { size: ${opts.paperSize === "A4" ? "A4" : `${widthCss} auto`}; margin: ${opts.paperSize === "A4" ? "10mm" : "2mm"}; }
    body { margin: 0; padding: 0; background: #fff; }
  </style></head><body>${copyBlocks}</body></html>`);
  doc.close();

  try {
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
    setTimeout(() => iframe.remove(), 2500);
    return { ok: true };
  } catch (err) {
    iframe.remove();
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Browser print dialog failed.",
    };
  }
}

export async function dispatchPrintToTarget(opts: {
  printer: PrinterProfileView | null;
  paperSize: PrinterPaperSize;
  title: string;
  html: string;
  escPosBase64?: string;
  copies?: number;
  hasOnlineBridge?: boolean;
  usbHandle?: UsbSessionHandle;
  bleHandle?: BleSessionHandle;
}): Promise<{
  finalStatus: "COMPLETED" | "QUEUED_FOR_BRIDGE" | "FAILED";
  errorMessage?: string;
}> {
  const conn = opts.printer?.connectionType || "BROWSER";
  const copies = Math.max(1, opts.copies || opts.printer?.copies || 1);

  if (conn === "USB" && opts.usbHandle && opts.escPosBase64) {
    try {
      const bytes = base64ToUint8(opts.escPosBase64);
      for (let i = 0; i < copies; i++) await opts.usbHandle.sendBytes(bytes);
      return { finalStatus: "COMPLETED" };
    } catch (err) {
      return {
        finalStatus: "FAILED",
        errorMessage: err instanceof Error ? err.message : "WebUSB write failed.",
      };
    }
  }

  if (conn === "BLUETOOTH" && opts.bleHandle && opts.escPosBase64) {
    try {
      const bytes = base64ToUint8(opts.escPosBase64);
      for (let i = 0; i < copies; i++) await opts.bleHandle.sendBytes(bytes);
      return { finalStatus: "COMPLETED" };
    } catch (err) {
      return {
        finalStatus: "FAILED",
        errorMessage:
          err instanceof Error ? err.message : "BLE thermal write failed.",
      };
    }
  }

  if (
    opts.printer?.requiresBridge ||
    conn === "LAN_ETHERNET" ||
    conn === "WIFI"
  ) {
    if (opts.hasOnlineBridge) {
      return { finalStatus: "QUEUED_FOR_BRIDGE" };
    }
    return {
      finalStatus: "FAILED",
      errorMessage: `${conn === "LAN_ETHERNET" ? "LAN/Ethernet" : conn === "WIFI" ? "Wi-Fi" : "Direct"} printer requires an ONLINE Local Print Bridge (or switch printer connection to Browser / OS System Print to print via AirPrint/Mopria/Windows).`,
    };
  }

  if (conn === "USB" || conn === "BLUETOOTH") {
    return {
      finalStatus: "FAILED",
      errorMessage: `${conn} printer is not currently paired in this browser session (or pair an Online Local Print Bridge / switch connection to Browser Print Dialog).`,
    };
  }

  // BROWSER or OS_SYSTEM
  const res = triggerBrowserHtmlPrint({
    html: opts.html,
    paperSize: opts.paperSize,
    title: opts.title,
    copies,
  });
  return res.ok
    ? { finalStatus: "COMPLETED" }
    : { finalStatus: "FAILED", errorMessage: res.error };
}
