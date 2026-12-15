"use client";

import React, { useState } from "react";
import {
  ArrowRight,
  FolderTree,
  Package,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { DEFAULT_CURRENCY, formatCurrency } from "@/lib/currency";
import type { Category, Product } from "@/types/database";

export interface CategoryFormValues {
  name: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
}

interface CategoriesViewProps {
  categories: Category[];
  products: Product[];
  currency?: string;
  searchQuery: string;
  onAddCategory: (values: CategoryFormValues) => void;
  onUpdateCategory: (categoryId: string, values: CategoryFormValues) => void;
  onDeleteCategory: (categoryId: string) => void;
  onViewCategoryProducts: (categoryId: string) => void;
  onOpenProductInCatalog: (categoryId: string) => void;
}

export function CategoriesView({
  categories,
  products,
  currency = DEFAULT_CURRENCY,
  searchQuery,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
  onViewCategoryProducts,
  onOpenProductInCatalog,
}: CategoriesViewProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    null
  );
  const [formState, setFormState] = useState<{
    open: boolean;
    mode: "add" | "edit";
    category?: Category | null;
  }>({ open: false, mode: "add", category: null });
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const q = searchQuery.trim().toLowerCase();
  const filtered = [...categories]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        (c.description?.toLowerCase().includes(q) ?? false)
    );

  const activeCategory =
    categories.find((c) => c.id === selectedCategoryId) ?? null;

  const associatedProducts = activeCategory
    ? products.filter((p) => p.categoryId === activeCategory.id)
    : [];

  const handleRequestDelete = (cat: Category) => {
    const count = products.filter((p) => p.categoryId === cat.id).length;
    if (count > 0) {
      setDeleteError(
        `Cannot delete "${cat.name}" while ${count} product(s) are still assigned to it. Reassign or delete those products first.`
      );
      return;
    }
    setDeleteError(null);
    setDeleteTarget(cat);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Categories"
        subtitle="Click any category to inspect its associated products, edit details, or filter your catalog."
        actions={
          <button
            type="button"
            onClick={() =>
              setFormState({ open: true, mode: "add", category: null })
            }
            className="inline-flex items-center gap-2 rounded-xl bg-burgundy px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-burgundy-hover"
          >
            <Plus className="h-4 w-4" />
            New Category
          </button>
        }
      />

      {deleteError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
          <span>{deleteError}</span>
          <button
            type="button"
            onClick={() => setDeleteError(null)}
            className="font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={FolderTree}
          title="No categories found"
          description="Create product categories to structure your bakery menu and group items cleanly."
          actionLabel="Create Category"
          onAction={() =>
            setFormState({ open: true, mode: "add", category: null })
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((category) => {
            const count = products.filter(
              (p) => p.categoryId === category.id
            ).length;

            return (
              <div
                key={category.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedCategoryId(category.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedCategoryId(category.id);
                  }
                }}
                className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-gold/70 hover:shadow-md focus:border-burgundy focus:outline-none"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-gold">
                      Order #{category.sortOrder}
                    </span>
                    <Badge variant={category.isActive ? "success" : "neutral"}>
                      {category.isActive ? "Active" : "Hidden"}
                    </Badge>
                  </div>
                  <h3 className="mt-2 font-serif text-lg font-semibold text-ink transition group-hover:text-burgundy">
                    {category.name}
                  </h3>
                  <p className="mt-1 text-sm text-ink-muted">
                    {category.description ?? "No description provided."}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-border-subtle pt-3 text-xs text-ink-muted">
                  <span className="font-semibold text-ink">
                    {count} {count === 1 ? "product" : "products"}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFormState({
                          open: true,
                          mode: "edit",
                          category,
                        });
                      }}
                      className="rounded-lg border border-border-subtle bg-canvas p-1.5 text-ink-muted transition hover:border-burgundy hover:text-burgundy"
                      aria-label={`Edit ${category.name}`}
                      title="Edit category"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRequestDelete(category);
                      }}
                      className="rounded-lg border border-border-subtle bg-canvas p-1.5 text-ink-muted transition hover:border-rose-400 hover:text-rose-700"
                      aria-label={`Delete ${category.name}`}
                      title="Delete category"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Category Details + Associated Products Modal */}
      <Modal
        open={Boolean(activeCategory)}
        onClose={() => setSelectedCategoryId(null)}
        title={activeCategory?.name ?? "Category"}
        subtitle={
          activeCategory
            ? `Slug: /${activeCategory.slug} · Sort Order #${activeCategory.sortOrder}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {activeCategory && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas p-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant={activeCategory.isActive ? "success" : "neutral"}>
                    {activeCategory.isActive ? "Active" : "Hidden"}
                  </Badge>
                  <span className="text-xs text-ink-muted">
                    {associatedProducts.length} associated{" "}
                    {associatedProducts.length === 1 ? "product" : "products"}
                  </span>
                </div>
                <p className="text-sm text-ink">
                  {activeCategory.description || "No description provided."}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = activeCategory;
                    setSelectedCategoryId(null);
                    setFormState({ open: true, mode: "edit", category: target });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-muted"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Category
                </button>
              </div>
            </div>

            <div>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-serif text-base font-semibold text-ink">
                  Products in {activeCategory.name}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    const catId = activeCategory.id;
                    setSelectedCategoryId(null);
                    onViewCategoryProducts(catId);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-burgundy hover:underline"
                >
                  Open in Products Catalog <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {associatedProducts.length === 0 ? (
                <EmptyState
                  icon={Package}
                  title="No products in this category yet"
                  description="Add a product under this category from the Products Catalog."
                  actionLabel="Go to Products Catalog"
                  onAction={() => {
                    const catId = activeCategory.id;
                    setSelectedCategoryId(null);
                    onOpenProductInCatalog(catId);
                  }}
                />
              ) : (
                <div className="space-y-2.5">
                  {associatedProducts.map((product) => {
                    const thumb =
                      product.images?.find((i) => i.isPrimary) ??
                      product.images?.[0];
                    return (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => {
                          setSelectedCategoryId(null);
                          onViewCategoryProducts(activeCategory.id);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas p-3 text-left transition hover:border-burgundy"
                      >
                        <div className="flex items-center gap-3">
                          {thumb ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={thumb.url}
                              alt={thumb.altText || product.name}
                              className="h-12 w-16 shrink-0 rounded-lg border border-border-subtle object-cover"
                            />
                          ) : (
                            <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface text-ink-muted">
                              <Package className="h-4 w-4" />
                            </div>
                          )}
                          <div>
                            <p className="text-sm font-semibold text-ink">
                              {product.name}
                            </p>
                            <p className="text-xs text-ink-muted">
                              SKU: {product.sku || "—"} · Lead:{" "}
                              {product.leadTimeHours}h
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-serif text-base font-semibold text-burgundy">
                            {formatCurrency(product.price, currency)}
                          </p>
                          <Badge
                            variant={product.isAvailable ? "success" : "danger"}
                          >
                            {product.isAvailable ? "Available" : "Paused"}
                          </Badge>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit Category Modal */}
      {formState.open && (
        <CategoryFormModal
          key={formState.category?.id ?? "new-category"}
          open={formState.open}
          mode={formState.mode}
          initialCategory={formState.category}
          nextSortOrder={categories.length + 1}
          onClose={() =>
            setFormState({ open: false, mode: "add", category: null })
          }
          onSubmit={(values) => {
            if (formState.mode === "edit" && formState.category) {
              onUpdateCategory(formState.category.id, values);
            } else {
              onAddCategory(values);
            }
          }}
        />
      )}

      {/* Delete Category Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeleteCategory(deleteTarget.id);
        }}
        title="Delete Category"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.name}" from your demo categories?`
            : ""
        }
        confirmLabel="Delete Category"
      />
    </div>
  );
}

interface CategoryFormModalProps {
  open: boolean;
  mode: "add" | "edit";
  initialCategory?: Category | null;
  nextSortOrder: number;
  onClose: () => void;
  onSubmit: (values: CategoryFormValues) => void;
}

function CategoryFormModal({
  open,
  mode,
  initialCategory,
  nextSortOrder,
  onClose,
  onSubmit,
}: CategoryFormModalProps) {
  const [name, setName] = useState(initialCategory?.name ?? "");
  const [description, setDescription] = useState(
    initialCategory?.description ?? ""
  );
  const [sortOrder, setSortOrder] = useState(
    String(initialCategory?.sortOrder ?? nextSortOrder)
  );
  const [isActive, setIsActive] = useState(initialCategory?.isActive ?? true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const orderNum = Number.parseInt(sortOrder, 10);
    if (!name.trim()) {
      setErrorMsg("Category name is required.");
      return;
    }
    if (Number.isNaN(orderNum) || orderNum < 1) {
      setErrorMsg("Sort order must be 1 or greater.");
      return;
    }
    onSubmit({
      name: name.trim(),
      description: description.trim(),
      sortOrder: orderNum,
      isActive,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === "add" ? "New Category" : `Edit ${initialCategory?.name}`}
      subtitle="Organize your bakery menu categories (saved in local demo state)."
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
            Category Name *
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Gluten-Free Pastries"
            className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-ink">
            Description
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short summary for customers and staff..."
            className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-ink">
              Display Order *
            </label>
            <input
              type="number"
              min="1"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-burgundy"
              />
              Active in menu
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-border-subtle pt-4">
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
            {mode === "add" ? "Create Category" : "Save Changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
