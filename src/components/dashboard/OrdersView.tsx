"use client";

import React, { useState } from "react";
import { CreditCard, Plus, Printer, ShoppingBag, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { DEFAULT_CURRENCY, formatCurrency } from "@/lib/currency";
import type {
  Customer,
  FulfillmentType,
  Order,
  OrderStatus,
  PaymentStatus,
  Product,
} from "@/types/database";

export interface CreateOrderValues {
  customerId: string;
  fulfillmentType: FulfillmentType;
  scheduledFor: string;
  deliveryFee: number;
  customerNotes: string;
  items: { productId: string; quantity: number }[];
}

interface OrdersViewProps {
  orders: Order[];
  customers: Customer[];
  products: Product[];
  currency?: string;
  searchQuery: string;
  selectedOrderId?: string | null;
  onSelectOrderId?: (orderId: string | null) => void;
  onCreateOrder: (values: CreateOrderValues) => Promise<void>;
  onUpdateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    notifyCustomer: boolean
  ) => Promise<void>;
  onUpdatePaymentStatus: (
    orderId: string,
    status: PaymentStatus
  ) => Promise<void>;
  onStartStripeCheckout: (orderId: string) => Promise<{
    checkoutUrl?: string;
    error?: string;
  }>;
  onPrintOrderDocument?: (
    order: Order,
    documentType: "KITCHEN_TICKET" | "PACKING_SLIP"
  ) => Promise<void>;
}

const STATUS_FILTERS: { label: string; value: "ALL" | OrderStatus }[] = [
  { label: "All", value: "ALL" },
  { label: "Pending", value: "PENDING" },
  { label: "Confirmed", value: "CONFIRMED" },
  { label: "Preparing", value: "IN_BAKING" },
  { label: "Ready", value: "READY_FOR_PICKUP" },
  { label: "Completed", value: "COMPLETED" },
  { label: "Cancelled", value: "CANCELLED" },
];

const ORDER_STATUS_OPTIONS: { value: OrderStatus; label: string }[] = [
  { value: "PENDING", label: "Pending" },
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "IN_BAKING", label: "Preparing / In Baking" },
  { value: "READY_FOR_PICKUP", label: "Ready for Pickup" },
  { value: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
];

function formatStatusLabel(status: OrderStatus): string {
  if (status === "IN_BAKING") return "Preparing";
  return status.replaceAll("_", " ");
}

export function OrdersView({
  orders,
  customers,
  products,
  currency = DEFAULT_CURRENCY,
  searchQuery,
  selectedOrderId: controlledOrderId,
  onSelectOrderId,
  onCreateOrder,
  onUpdateOrderStatus,
  onUpdatePaymentStatus,
  onStartStripeCheckout,
  onPrintOrderDocument,
}: OrdersViewProps) {
  const [statusFilter, setStatusFilter] = useState<"ALL" | OrderStatus>("ALL");
  const [localOrderId, setLocalOrderId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [notifyCustomer, setNotifyCustomer] = useState(true);
  const [checkoutMessage, setCheckoutMessage] = useState<{
    type: "error" | "url";
    text: string;
  } | null>(null);
  const [checkoutLoading, setCheckoutLoading] = useState(false);

  const selectedOrderId =
    controlledOrderId !== undefined ? controlledOrderId : localOrderId;
  const setSelectedOrderId = (id: string | null) => {
    setCheckoutMessage(null);
    if (onSelectOrderId) {
      onSelectOrderId(id);
    } else {
      setLocalOrderId(id);
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const filtered = orders.filter((o) => {
    const matchesStatus = statusFilter === "ALL" || o.status === statusFilter;
    const matchesSearch =
      !q ||
      o.orderNumber.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const selectedOrder =
    orders.find((o) => o.id === selectedOrderId) ?? null;

  const handleCheckout = async (orderId: string) => {
    setCheckoutLoading(true);
    setCheckoutMessage(null);
    const res = await onStartStripeCheckout(orderId);
    setCheckoutLoading(false);
    if (res.checkoutUrl) {
      setCheckoutMessage({ type: "url", text: res.checkoutUrl });
    } else if (res.error) {
      setCheckoutMessage({ type: "error", text: res.error });
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Orders"
        subtitle="Create real customer orders from catalog items, update kitchen stages, and manage Stripe payment links."
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-burgundy px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-burgundy-hover"
          >
            <Plus className="h-4 w-4" />
            New Order
          </button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setStatusFilter(f.value)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
              statusFilter === f.value
                ? "bg-burgundy text-white"
                : "border border-border-subtle bg-surface text-ink-muted hover:text-ink"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="No orders in this view"
          description="Create your first real bakery order from your catalog products or switch your status filter."
          actionLabel={
            statusFilter !== "ALL" ? "Show all orders" : "Create First Order"
          }
          onAction={
            statusFilter !== "ALL"
              ? () => setStatusFilter("ALL")
              : () => setCreateOpen(true)
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border-subtle bg-canvas text-xs uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Order</th>
                  <th className="px-5 py-3.5 font-semibold">Customer</th>
                  <th className="px-5 py-3.5 font-semibold">Items</th>
                  <th className="px-5 py-3.5 font-semibold">Fulfillment</th>
                  <th className="px-5 py-3.5 font-semibold">Status</th>
                  <th className="px-5 py-3.5 font-semibold">Payment</th>
                  <th className="px-5 py-3.5 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {filtered.map((order) => (
                  <tr
                    key={order.id}
                    onClick={() => setSelectedOrderId(order.id)}
                    className="cursor-pointer transition hover:bg-surface-muted/50"
                  >
                    <td className="px-5 py-4 font-semibold text-burgundy">
                      <div>{order.orderNumber}</div>
                      <div className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                        {order.source === "MINI_WEBSITE" ||
                        order.source === "CUSTOM_WEBSITE"
                          ? "Website"
                          : order.source
                            ? order.source.replace(/_/g, " ")
                            : "Dashboard"}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-ink">{order.customerName}</td>
                    <td className="px-5 py-4 text-xs text-ink-muted">
                      {order.items
                        .map((i) => `${i.quantity}x ${i.title}`)
                        .join(", ")}
                    </td>
                    <td className="px-5 py-4 text-xs text-ink-muted">
                      <span className="font-medium text-ink">
                        {order.fulfillmentType}
                      </span>
                      <div>{order.scheduledFor}</div>
                    </td>
                    <td className="px-5 py-4">
                      <Badge
                        variant={
                          order.status === "COMPLETED"
                            ? "success"
                            : order.status === "CANCELLED"
                              ? "danger"
                              : order.status === "IN_BAKING"
                                ? "burgundy"
                                : "gold"
                        }
                      >
                        {formatStatusLabel(order.status)}
                      </Badge>
                    </td>
                    <td className="px-5 py-4">
                      <Badge
                        variant={
                          order.paymentStatus === "PAID" ? "success" : "warning"
                        }
                      >
                        {order.paymentStatus}
                      </Badge>
                    </td>
                    <td className="px-5 py-4 text-right font-serif text-base font-semibold text-ink">
                      {formatCurrency(order.totalAmount, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Order Details Modal */}
      <Modal
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrderId(null)}
        title={
          selectedOrder ? `Order ${selectedOrder.orderNumber}` : "Order Details"
        }
        subtitle={
          selectedOrder
            ? `${selectedOrder.customerName} · ${selectedOrder.fulfillmentType} · ${selectedOrder.scheduledFor}`
            : undefined
        }
      >
        {selectedOrder && (
          <div className="space-y-5">
            {onPrintOrderDocument && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void onPrintOrderDocument(selectedOrder, "KITCHEN_TICKET")
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-burgundy px-3.5 py-2 text-xs font-semibold text-white hover:bg-burgundy-hover"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Kitchen Ticket (KOT)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void onPrintOrderDocument(selectedOrder, "PACKING_SLIP")
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-xs font-semibold text-ink hover:border-burgundy"
                >
                  <Printer className="h-3.5 w-3.5 text-burgundy" />
                  Print Packing Slip
                </button>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-ink">
                  Kitchen Status
                </label>
                <select
                  value={selectedOrder.status}
                  onChange={(e) =>
                    onUpdateOrderStatus(
                      selectedOrder.id,
                      e.target.value as OrderStatus,
                      notifyCustomer
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
                >
                  {ORDER_STATUS_OPTIONS.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">
                  Payment Status
                </label>
                <select
                  value={selectedOrder.paymentStatus}
                  onChange={(e) =>
                    onUpdatePaymentStatus(
                      selectedOrder.id,
                      e.target.value as PaymentStatus
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
                >
                  <option value="PENDING">PENDING</option>
                  <option value="PARTIALLY_PAID">PARTIALLY PAID</option>
                  <option value="PAID">PAID (Cash / Manual)</option>
                  <option value="FAILED">FAILED</option>
                  <option value="REFUNDED">REFUNDED</option>
                </select>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={notifyCustomer}
                onChange={(e) => setNotifyCustomer(e.target.checked)}
                className="h-4 w-4 accent-burgundy"
              />
              Send WhatsApp status notification on status change (when
              configured)
            </label>

            <div className="rounded-xl border border-border-subtle bg-canvas p-4">
              <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Order Items
              </p>
              <div className="divide-y divide-border-subtle">
                {selectedOrder.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between py-2 text-sm"
                  >
                    <div>
                      <span className="font-medium text-ink">
                        {item.quantity}× {item.title}
                      </span>
                      <p className="text-xs text-ink-muted">
                        {formatCurrency(item.unitPrice, currency)} each
                      </p>
                    </div>
                    <span className="font-semibold text-ink">
                      {formatCurrency(item.lineTotal, currency)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-border-subtle pt-3 font-serif text-base font-semibold text-burgundy">
                <span>
                  Total (incl. delivery{" "}
                  {formatCurrency(selectedOrder.deliveryFee, currency)})
                </span>
                <span>{formatCurrency(selectedOrder.totalAmount, currency)}</span>
              </div>
            </div>

            {/* Stripe Payment Link Action (Never simulated) */}
            {selectedOrder.paymentStatus !== "PAID" && (
              <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-ink">
                      Stripe Card Checkout
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      Generates a real Stripe Checkout session; raw card data is
                      never stored.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={checkoutLoading}
                    onClick={() => handleCheckout(selectedOrder.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-burgundy px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-burgundy-hover disabled:opacity-60"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    {checkoutLoading
                      ? "Creating..."
                      : "Create Stripe Payment Link"}
                  </button>
                </div>

                {checkoutMessage && (
                  <div
                    className={`rounded-lg px-3 py-2 text-xs ${
                      checkoutMessage.type === "url"
                        ? "border border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                        : "border border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                    }`}
                  >
                    {checkoutMessage.type === "url" ? (
                      <a
                        href={checkoutMessage.text}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold underline"
                      >
                        Open Stripe Checkout Link →
                      </a>
                    ) : (
                      checkoutMessage.text
                    )}
                  </div>
                )}
              </div>
            )}

            {selectedOrder.customerNotes && (
              <div className="rounded-xl border border-gold/30 bg-gold-soft px-4 py-3 text-xs text-ink">
                <strong>Customer Notes:</strong> {selectedOrder.customerNotes}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Create Real Order Modal */}
      {createOpen && (
        <CreateOrderModal
          open={createOpen}
          customers={customers}
          products={products}
          currency={currency}
          onClose={() => setCreateOpen(false)}
          onSubmit={onCreateOrder}
        />
      )}
    </div>
  );
}

function CreateOrderModal({
  open,
  customers,
  products,
  currency,
  onClose,
  onSubmit,
}: {
  open: boolean;
  customers: Customer[];
  products: Product[];
  currency: string;
  onClose: () => void;
  onSubmit: (values: CreateOrderValues) => Promise<void>;
}) {
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const [fulfillmentType, setFulfillmentType] =
    useState<FulfillmentType>("PICKUP");
  const [scheduledFor, setScheduledFor] = useState("");
  const [deliveryFee, setDeliveryFee] = useState("0");
  const [customerNotes, setCustomerNotes] = useState("");
  const [lines, setLines] = useState<{ productId: string; quantity: number }[]>(
    products[0] ? [{ productId: products[0].id, quantity: 1 }] : []
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const productMap = new Map(products.map((p) => [p.id, p]));
  const subtotal = lines.reduce((sum, l) => {
    const p = productMap.get(l.productId);
    return sum + (p ? p.price * l.quantity : 0);
  }, 0);
  const parsedDelivery =
    fulfillmentType === "DELIVERY"
      ? Math.max(0, Number.parseFloat(deliveryFee || "0") || 0)
      : 0;
  const total = subtotal + parsedDelivery;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId) {
      setErrorMsg("Select a customer (add one in Customers first if empty).");
      return;
    }
    if (lines.length === 0) {
      setErrorMsg("Add at least one catalog product to the order.");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onSubmit({
        customerId,
        fulfillmentType,
        scheduledFor: scheduledFor.replace("T", " "),
        deliveryFee: parsedDelivery,
        customerNotes: customerNotes.trim(),
        items: lines,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create order.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Bakery Order"
      subtitle="Uses verified owner catalog prices from the database."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
            {errorMsg}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-ink">
              Customer *
            </label>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
            >
              {customers.length === 0 && (
                <option value="">No customers yet — add in Customers</option>
              )}
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName} ({c.phone})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink">
              Scheduled Date &amp; Time *
            </label>
            <input
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink">
              Fulfillment
            </label>
            <select
              value={fulfillmentType}
              onChange={(e) =>
                setFulfillmentType(e.target.value as FulfillmentType)
              }
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
            >
              <option value="PICKUP">PICKUP</option>
              <option value="DELIVERY">DELIVERY</option>
            </select>
          </div>
          {fulfillmentType === "DELIVERY" && (
            <div>
              <label className="block text-xs font-semibold text-ink">
                Delivery Fee ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="space-y-2.5 rounded-xl border border-border-subtle bg-canvas p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-ink">Order Line Items</p>
            {products.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    { productId: products[0].id, quantity: 1 },
                  ])
                }
                className="inline-flex min-h-[32px] items-center rounded-lg px-2 py-1 text-xs font-semibold text-burgundy hover:underline"
              >
                + Add Line Item
              </button>
            )}
          </div>

          {lines.map((line, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <select
                value={line.productId}
                onChange={(e) =>
                  setLines((prev) =>
                    prev.map((item, i) =>
                      i === idx ? { ...item, productId: e.target.value } : item
                    )
                  )
                }
                className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatCurrency(p.price, currency)})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min="1"
                value={line.quantity}
                onChange={(e) =>
                  setLines((prev) =>
                    prev.map((item, i) =>
                      i === idx
                        ? {
                            ...item,
                            quantity: Math.max(
                              1,
                              Number.parseInt(e.target.value || "1", 10)
                            ),
                          }
                        : item
                    )
                  )
                }
                className="w-16 rounded-lg border border-border-subtle bg-surface px-2 py-1.5 text-xs text-ink"
              />
              {lines.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLines((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                  aria-label="Remove item"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}

          <div className="flex justify-between border-t border-border-subtle pt-2 text-sm font-semibold text-burgundy">
            <span>Calculated Order Total</span>
            <span>{formatCurrency(total, currency)}</span>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-ink">
            Customer Notes
          </label>
          <textarea
            rows={2}
            value={customerNotes}
            onChange={(e) => setCustomerNotes(e.target.value)}
            placeholder="Gift message, candle, allergies..."
            className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
          />
        </div>

        <div className="flex justify-end gap-2.5 border-t border-border-subtle pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border-subtle bg-canvas px-4 py-2 text-sm font-medium text-ink"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-burgundy px-5 py-2 text-sm font-semibold text-white transition hover:bg-burgundy-hover disabled:opacity-60"
          >
            {submitting ? "Saving Order..." : "Create Order"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
