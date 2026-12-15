export type DashboardSectionId =
  | "overview"
  | "unified-inbox"
  | "orders"
  | "custom-cakes"
  | "billing"
  | "printers"
  | "products"
  | "categories"
  | "customers"
  | "assistant"
  | "integrations"
  | "settings"
  | "subscription"
  | "support"
  // Legacy compatibility aliases mapped to unified sections cleanly
  | "website"
  | "instagram"
  | "whatsapp-inbox";

export interface NavItem {
  id: DashboardSectionId;
  label: string;
  badgeCount?: number;
}
