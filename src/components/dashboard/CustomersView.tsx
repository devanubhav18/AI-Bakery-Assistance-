"use client";

import React, { useState } from "react";
import { Mail, Phone, Plus, Users } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { DEFAULT_CURRENCY, formatCurrency } from "@/lib/currency";
import type { CustomCakeRequest, Customer, Order } from "@/types/database";

export interface CustomerFormValues {
  fullName: string;
  phone: string;
  email: string;
  notes: string;
}

interface CustomersViewProps {
  customers: Customer[];
  orders: Order[];
  customCakes: CustomCakeRequest[];
  currency?: string;
  searchQuery: string;
  onAddCustomer: (values: CustomerFormValues) => void;
  onUpdateCustomerNotes: (customerId: string, notes: string) => void;
}

export function CustomersView({
  customers,
  orders,
  customCakes,
  currency = DEFAULT_CURRENCY,
  searchQuery,
  onAddCustomer,
  onUpdateCustomerNotes,
}: CustomersViewProps) {
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    null
  );
  const [addOpen, setAddOpen] = useState(false);

  const q = searchQuery.trim().toLowerCase();
  const filtered = customers.filter(
    (c) =>
      !q ||
      c.fullName.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      (c.email?.toLowerCase().includes(q) ?? false)
  );

  const selectedCustomer =
    customers.find((c) => c.id === selectedCustomerId) ?? null;

  const customerOrders = selectedCustomer
    ? orders.filter((o) => o.customerId === selectedCustomer.id)
    : [];
  const customerCakes = selectedCustomer
    ? customCakes.filter((c) => c.customerId === selectedCustomer.id)
    : [];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Customers"
        subtitle="Click any customer card to inspect order history, custom cake requests, and owner notes."
        actions={
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-burgundy px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-burgundy-hover"
          >
            <Plus className="h-4 w-4" />
            Add Customer
          </button>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No customers found"
          description="Add a customer profile manually or wait for Phase 2 WhatsApp & order sync."
          actionLabel="Add Customer"
          onAction={() => setAddOpen(true)}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((customer) => (
            <div
              key={customer.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelectedCustomerId(customer.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setSelectedCustomerId(customer.id);
                }
              }}
              className="cursor-pointer rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-gold/70 hover:shadow-md focus:border-burgundy focus:outline-none"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-burgundy-soft font-serif text-base font-semibold text-burgundy">
                    {customer.fullName
                      .split(" ")
                      .map((n) => n[0])
                      .join("")}
                  </div>
                  <div>
                    <h3 className="font-serif text-lg font-semibold text-ink">
                      {customer.fullName}
                    </h3>
                    <p className="text-xs text-ink-muted">
                      Last order: {customer.lastOrderDate ?? "—"}
                    </p>
                  </div>
                </div>
                <Badge variant="gold">
                  {customer.totalOrders} orders ·{" "}
                  {formatCurrency(customer.lifetimeSpend, currency)}
                </Badge>
              </div>

              <div className="mt-4 flex flex-wrap gap-4 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-burgundy" />
                  {customer.phone}
                </span>
                {customer.email && (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-burgundy" />
                    {customer.email}
                  </span>
                )}
              </div>

              {customer.notes && (
                <p className="mt-3 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink-muted">
                  <strong className="text-ink">Notes:</strong> {customer.notes}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Customer Detail Modal */}
      {selectedCustomer && (
        <CustomerDetailModal
          key={selectedCustomer.id}
          customer={selectedCustomer}
          orders={customerOrders}
          customCakes={customerCakes}
          currency={currency}
          onClose={() => setSelectedCustomerId(null)}
          onSaveNotes={(notes) =>
            onUpdateCustomerNotes(selectedCustomer.id, notes)
          }
        />
      )}

      {/* Add Customer Modal */}
      {addOpen && (
        <AddCustomerModal
          open={addOpen}
          onClose={() => setAddOpen(false)}
          onSubmit={onAddCustomer}
        />
      )}
    </div>
  );
}

function CustomerDetailModal({
  customer,
  orders,
  customCakes,
  currency,
  onClose,
  onSaveNotes,
}: {
  customer: Customer;
  orders: Order[];
  customCakes: CustomCakeRequest[];
  currency: string;
  onClose: () => void;
  onSaveNotes: (notes: string) => void;
}) {
  const [notes, setNotes] = useState(customer.notes ?? "");
  const [savedBanner, setSavedBanner] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveNotes(notes.trim());
    setSavedBanner(true);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={customer.fullName}
      subtitle={`${customer.phone}${customer.email ? ` · ${customer.email}` : ""}`}
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-border-subtle bg-canvas p-3">
            <span className="text-ink-muted">Total Orders</span>
            <p className="mt-1 font-serif text-xl font-semibold text-ink">
              {customer.totalOrders}
            </p>
          </div>
          <div className="rounded-xl border border-border-subtle bg-canvas p-3">
            <span className="text-ink-muted">Lifetime Spend</span>
            <p className="mt-1 font-serif text-xl font-semibold text-burgundy">
              {formatCurrency(customer.lifetimeSpend, currency)}
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-2">
          <label className="block text-xs font-semibold text-ink">
            Owner Notes & Preferences
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setSavedBanner(false);
            }}
            placeholder="Allergies, preferred flavors, delivery notes..."
            className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
          />
          <div className="flex items-center justify-between">
            {savedBanner ? (
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                Notes updated in demo state.
              </span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              className="rounded-xl bg-burgundy px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-burgundy-hover"
            >
              Save Notes
            </button>
          </div>
        </form>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Linked Orders ({orders.length}) & Custom Cakes ({customCakes.length})
          </p>
          {orders.length === 0 && customCakes.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border-subtle bg-canvas p-4 text-center text-xs text-ink-muted">
              No linked orders or custom cake inquiries recorded yet.
            </p>
          ) : (
            <div className="space-y-2">
              {orders.map((o) => (
                <div
                  key={o.id}
                  className="flex items-center justify-between rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-xs"
                >
                  <span className="font-medium text-ink">
                    Order {o.orderNumber} · {o.scheduledFor}
                  </span>
                  <span className="font-semibold text-burgundy">
                    {formatCurrency(o.totalAmount, currency)}
                  </span>
                </div>
              ))}
              {customCakes.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-xs"
                >
                  <span className="font-medium text-ink">
                    {c.requestNumber} · {c.occasion}
                  </span>
                  <Badge variant="gold">{c.status.replaceAll("_", " ")}</Badge>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

function AddCustomerModal({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (values: CustomerFormValues) => void;
}) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setErrorMsg("Customer full name is required.");
      return;
    }
    if (!phone.trim()) {
      setErrorMsg("Phone number is required.");
      return;
    }
    onSubmit({
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email.trim(),
      notes: notes.trim(),
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Customer"
      subtitle="Add a customer profile to the current bakery tenant (demo state)."
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
            {errorMsg}
          </div>
        )}
        <div>
          <label className="block text-xs font-semibold text-ink">
            Full Name *
          </label>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. Sophia Bennett"
            className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-ink">
            Phone / WhatsApp *
          </label>
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+1 (555) 123-4567"
            className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-ink">Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="sophia@example.com"
            className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-ink">Notes</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Dietary preferences, event dates..."
            className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
          />
        </div>
        <div className="flex justify-end gap-2.5 border-t border-border-subtle pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border-subtle bg-canvas px-4 py-2 text-sm font-medium text-ink transition hover:bg-surface-muted"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-xl bg-burgundy px-5 py-2 text-sm font-semibold text-white transition hover:bg-burgundy-hover"
          >
            Create Customer
          </button>
        </div>
      </form>
    </Modal>
  );
}
