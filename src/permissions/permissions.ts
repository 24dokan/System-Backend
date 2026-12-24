/**
 * Every action an administrator or staff member can be allowed to do.
 * A role is a named set of these keys. Add new keys here when a new admin feature is built.
 */
export const PERMISSIONS = [
  { key: 'sellers.view', group: 'Sellers', label: 'View sellers' },
  { key: 'sellers.create', group: 'Sellers', label: 'Create vendor accounts directly' },
  { key: 'sellers.approve', group: 'Sellers', label: 'Approve seller accounts' },
  { key: 'sellers.suspend', group: 'Sellers', label: 'Suspend sellers' },
  { key: 'sellers.act_as', group: 'Sellers', label: 'Work inside a seller account (add products, orders and stock for them)' },
  { key: 'sellers.view_sensitive', group: 'Sellers', label: 'See full ID and bank details of sellers' },
  { key: 'payments.view', group: 'Payments', label: 'View subscriptions and payments' },
  { key: 'payments.confirm', group: 'Payments', label: 'Confirm payments and assign packages' },
  { key: 'products.view', group: 'Products', label: 'View all products' },
  { key: 'products.review', group: 'Products', label: 'Approve or reject products and edits' },
  { key: 'products.manage', group: 'Products', label: "Add and edit products on a seller's behalf" },
  { key: 'categories.manage', group: 'Catalogue', label: 'Manage categories' },
  { key: 'features.manage', group: 'Catalogue', label: 'Manage product features' },
  { key: 'options.manage', group: 'Catalogue', label: 'Manage the option library and approve seller requests' },
  { key: 'packages.manage', group: 'Catalogue', label: 'Manage seller packages' },
  { key: 'bank.manage', group: 'Settings', label: 'Change bank transfer details' },
  { key: 'inventory.view', group: 'Inventory', label: 'View stock, shipments and movements' },
  { key: 'inventory.manage', group: 'Inventory', label: 'Receive stock, expect shipments and adjust stock' },
  { key: 'warehouses.manage', group: 'Inventory', label: 'Manage warehouses' },
  { key: 'orders.view', group: 'Orders', label: 'View orders' },
  { key: 'orders.manage', group: 'Orders', label: 'Create orders, import orders, pack and ship' },
  { key: 'orders.cancel', group: 'Orders', label: 'Cancel orders' },
  { key: 'returns.manage', group: 'Orders', label: 'Record and inspect returns' },
  { key: 'reports.view', group: 'Reports', label: 'View sales reports' },
  { key: 'accounting.view', group: 'Accounting', label: 'View seller balances, commission and payouts' },
  { key: 'accounting.manage', group: 'Accounting', label: 'Create payouts to sellers and record the bank transfer' },
  { key: 'customers.view', group: 'Customers', label: 'View customers, groups and abandoned carts' },
  { key: 'customers.manage', group: 'Customers', label: 'Add and edit customers and groups, send cart reminders' },
  { key: 'marketing.view', group: 'Marketing', label: 'View banners, filters, newsletters, campaigns and ad bookings' },
  { key: 'marketing.manage', group: 'Marketing', label: 'Manage banners, filters, newsletters, campaigns and ad bookings' },
  { key: 'website.view', group: 'Website', label: 'View website pages, widgets and the dev kit' },
  { key: 'website.manage', group: 'Website', label: 'Edit the home page and other pages, and place banners, products and categories' },
  { key: 'website.code', group: 'Website', label: 'Write custom widgets (HTML, CSS and JavaScript)' },
  { key: 'affiliates.view', group: 'Marketing', label: 'View affiliates and their earnings' },
  { key: 'affiliates.manage', group: 'Marketing', label: 'Add affiliates, record referrals and pay affiliate commission' },
  { key: 'promotions.review', group: 'Products', label: 'Approve or reject seller promotions' },
  { key: 'seo.manage', group: 'Products', label: 'Edit search and sharing details of any product or seller' },
  { key: 'currency.manage', group: 'Settings', label: 'Manage currencies and exchange rates' },
  { key: 'translations.manage', group: 'Settings', label: 'Manage translations' },
  { key: 'email.manage', group: 'Settings', label: 'See sent emails, check the email connection and send a test email' },
  { key: 'staff.manage', group: 'Staff', label: 'Add and manage staff accounts' },
  { key: 'audit.view', group: 'Staff', label: 'Read the audit log of staff actions' },
  { key: 'roles.manage', group: 'Staff', label: 'Create and edit roles' },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]['key'];
export const ALL_PERMISSION_KEYS: string[] = PERMISSIONS.map((p) => p.key);

/** Keeps only keys that exist, without duplicates. */
export const isValidPermission = (key: string) => ALL_PERMISSION_KEYS.includes(key);
