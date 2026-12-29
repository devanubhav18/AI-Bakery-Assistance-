/**
 * Keyboard-wedge USB Barcode Scanner utilities.
 *
 * Most retail USB barcode scanners emulate a keyboard and send characters rapidly
 * (< 80 ms between keys) followed by an Enter terminator.
 *
 * Focus-safety rule:
 * Never hijack normal search/form/text inputs. Global capture skips events whose
 * target is an input/textarea/select/contentEditable element unless the element
 * opts in with `data-barcode-input="true"`.
 */

export interface BarcodeKeyEventLike {
  key: string;
  timeStamp: number;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  targetTagName?: string;
  isContentEditable?: boolean;
  isDedicatedBarcodeInput?: boolean;
}

export interface BarcodeBufferOptions {
  maxInterKeyMs?: number;
  minLength?: number;
}

export function isEditableElement(target: EventTarget | null): {
  isEditable: boolean;
  isDedicatedBarcodeInput: boolean;
} {
  if (!target || typeof target !== "object") {
    return { isEditable: false, isDedicatedBarcodeInput: false };
  }
  const el = target as HTMLElement;
  const tag = (el.tagName || "").toUpperCase();
  const isDedicated = el.getAttribute?.("data-barcode-input") === "true";
  const editable =
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    Boolean(el.isContentEditable);
  return { isEditable: editable, isDedicatedBarcodeInput: isDedicated };
}

export class BarcodeScanBuffer {
  private buffer = "";
  private lastKeyAt = 0;
  private readonly maxInterKeyMs: number;
  private readonly minLength: number;

  constructor(options?: BarcodeBufferOptions) {
    this.maxInterKeyMs = options?.maxInterKeyMs ?? 80;
    this.minLength = options?.minLength ?? 4;
  }

  reset(): void {
    this.buffer = "";
    this.lastKeyAt = 0;
  }

  /**
   * Processes one key event. Returns the completed scanned barcode string when an
   * Enter terminator arrives for a valid rapid scan sequence, otherwise null.
   */
  handleKey(ev: BarcodeKeyEventLike): string | null {
    if (ev.ctrlKey || ev.altKey || ev.metaKey) {
      return null;
    }

    const tag = (ev.targetTagName || "").toUpperCase();
    const editable =
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      Boolean(ev.isContentEditable);

    // Do not interfere with normal text/search inputs
    if (editable && !ev.isDedicatedBarcodeInput) {
      this.reset();
      return null;
    }

    // Dedicated input field handles typing + Enter directly via React onChange/onKeyDown
    if (ev.isDedicatedBarcodeInput) {
      return null;
    }

    const now = ev.timeStamp;

    if (ev.key === "Enter" || ev.key === "Tab") {
      const candidate = this.buffer.trim();
      const withinWindow =
        this.lastKeyAt > 0 && now - this.lastKeyAt <= this.maxInterKeyMs * 2;
      this.reset();
      if (candidate.length >= this.minLength && withinWindow) {
        return candidate;
      }
      return null;
    }

    if (ev.key.length === 1) {
      if (this.lastKeyAt > 0 && now - this.lastKeyAt > this.maxInterKeyMs) {
        // Too slow for hardware scanner — reset and treat as start of potential scan
        this.buffer = ev.key;
      } else {
        this.buffer += ev.key;
      }
      this.lastKeyAt = now;
    }

    return null;
  }
}
