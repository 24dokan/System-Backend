# System-Backend: Architecture (Phase 1, Area 1A)

Status: **DRAFT for review.** No feature code is written until this is approved.

## 1. Scope

Area 1A of the Phase 1 use-case diagram: products, categories, brands and features,
the product approval workflow, CSV import/export, and seller packages.
Areas 1B (order entry), 1C (fulfilment/returns) and 1D (inventory) come later, but the
schema leaves room for them (SKU is the unit of stock).

## 2. Decisions so far

| Topic | Decision |
|---|---|
| Language / framework | TypeScript, NestJS |
| Database | PostgreSQL, Prisma (schema and migrations) |
| Structure | Modular monolith, one deployable app, strict module boundaries |
| API | REST, documented with OpenAPI (Swagger) |
| Auth | Email and password, JWT. Designed so 2FA can be added later |
| Roles | `ADMIN`, `SELLER` (brand = seller), `WAREHOUSE_STAFF` |
| Tenancy | A seller sees only its own data. Admin sees everything |
| Media | S3-compatible object storage. Originals kept, derived sizes generated. Images and other file types (video etc.) |
| Background jobs | BullMQ + Redis (CSV import/export, media processing) |
| Payments | Manual for now: bank account details shown to the seller, Admin confirms receipt. Real payment gateway later |
| Repo layout | Single NestJS app at repo root (`src/`, `prisma/`, `docs/`, `test/`) |

## 3. Modules

```
src/
  identity/       users, roles, login, JWT, password reset (2FA hook later)
  sellers/        seller (brand) accounts, profile, admin approval of the account
  packages/       packages, features, subscriptions, bank details, limit enforcement
  catalog/        brands, features, categories (tree + commission)
  products/       products, options, SKU variants, generation
  approval/       review queue, approve/reject, edit re-approval, history
  media/          uploads, storage, derived sizes
  import-export/  CSV template, import with row validation, export
  common/         guards, pipes, pagination, errors, audit helpers
```

Rules: modules talk through exported services only, never through each other's tables.
`products` asks `packages` "may this seller add one more product?" and never reads
subscription tables directly.

## 4. Product model

```
Product ──< ProductOption ──< ProductOptionValue      (e.g. Size: S, M, L)
   │
   └──< Sku  (one per combination of option values; stock lives here, never on Product)
```

- A product with no options gets exactly one default SKU.
- "Generate variations" builds the cartesian product of option values and creates the
  missing SKUs. Existing SKUs are never deleted or recreated, so stock is not lost.
- Stock (1D) attaches to `Sku`.

## 5. Approval workflow

```
DRAFT --submit--> PENDING --approve--> APPROVED
                     └-----reject----> REJECTED --edit & resubmit--> PENDING
APPROVED --edit--> (live version stays visible) + pending revision --> PENDING_REVISION
```

- Imported products always start `PENDING`.
- Rejecting requires a reason.
- Editing an approved product creates a `ProductRevision` (a JSON snapshot of the proposed
  changes). The live product is untouched until an Admin approves the revision,
  then the changes are applied in one transaction.
- Every decision is appended to `ApprovalEvent` (who, when, action, reason). Never updated or deleted.
- `receivable` is set when a product is approved. Only approved products can be received
  into stock (consumed by 1D).

## 6. Packages and subscriptions

Admin-editable data, modelled on a tiered yearly plan page.

- `Package`: name, tagline, price, currency, billing period, `isContactUs` (custom
  pricing), `isPopular`, display order, active flag.
- Limits are typed columns, not free text: `maxProducts` (null = unlimited),
  `maxSkus` (default 10 x `maxProducts`, null = unlimited), `maxMicroStores`,
  `transactionFeePercent`, `pickupFeeAmount`.
- `PackageFeature` / `PackageFeatureLink`: a list of feature labels, grouped, each marked
  included or not per package. The comparison page renders from data.
- `Subscription`: seller + package + status + dates.
  `PENDING_APPROVAL -> AWAITING_PAYMENT -> ACTIVE -> EXPIRED / CANCELLED`.
  Billing starts only after the Admin approves the seller account.
- `PaymentInstruction`: bank name, account name, account number, reference format.
  Shown to the seller. Admin marks a payment received, which activates the subscription
  (`SubscriptionPayment` records who confirmed it and when).
- **Enforcement:** products counted = status in (`PENDING`, `APPROVED`, `PENDING_REVISION`).
  Drafts and rejected products do not count. SKUs counted the same way. Over the limit,
  submit/import is refused with a clear error. Import checks the whole file first and
  refuses rows past the limit.
- Names, prices and features are seed data, not code, and are editable by Admin.

## 7. Import / export

- Template download, upload, background validation, per-row result report (created / rejected + reason).
- Imported products go to `PENDING` and count toward limits.
- Brand and category are matched by name or code. Variations are described per row
  (one row per SKU, grouped by a product key).
- Export streams CSV for the seller's own products. Admin can export all.

## 8. Security and cross-cutting

- Passwords hashed with argon2. Short-lived access token plus refresh token.
- Role guard on every route. Tenant guard scopes every seller query by `sellerId`.
- Audit log for admin actions. Uploads validated by type and size.
- Money stored as integer minor units (sen / cents), never floats.

## 9. Open items

- 2FA method (TOTP vs SMS vs email). Later.
- Real payment gateway. Later. Manual bank transfer for now.
- Storefront (phase 6/7) will read approved products and media from this API.
- Category commission rules: percentage only for now.

## 10. Build order after approval

1. Project scaffold, config, Docker Compose (Postgres, Redis), CI
2. identity + sellers
3. catalog (brands, features, categories)
4. packages and subscriptions
5. products, options, SKUs, media
6. approval workflow
7. import / export

## File storage

All uploads go through one `StorageService` contract with two drivers, chosen by `STORAGE_DRIVER`:

- `local` (default): files are saved in `STORAGE_LOCAL_DIR` (default `./storage`, git-ignored). Upload and download links are signed and expire, exactly like cloud links, so the rest of the app is identical.
- `s3`: any S3-compatible service (AWS S3, Cloudflare R2, Backblaze B2). Set `S3_ENDPOINT` (not needed for AWS), `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION`.

Moving to the cloud is a configuration change. Files already saved locally must be copied to the bucket under the same keys (the `Media.storageKey` column). The bucket also needs a CORS rule allowing `PUT` and `GET` from the web app's address.

## Staff, roles and permissions

- Every admin action has a permission key, listed in one place: `src/permissions/permissions.ts`. Routes declare what they need with `@Permission('key')` (admin-only routes) or `@AdminPermission('key')` (routes shared with sellers, where the check applies to administrators only).
- A **role** is a named set of keys (table `StaffRole`). A staff member is an `ADMIN` user with a role. An `ADMIN` user with **no role is a super admin** and may do everything, so the seeded admin keeps full access.
- Permissions are read from the database on every guarded request, so removing a permission or switching an account off takes effect immediately, even while a login token is still valid.
- Nobody can hand out a permission they do not hold themselves, and only a super admin can change another super admin. This stops staff from promoting themselves.
- `GET /api/auth/me` returns `permissions` and `superAdmin` so the web app can hide screens. The backend enforces the same rules regardless.
- Planned: a seller's ID number and bank details are only shown in full to roles with `sellers.view_sensitive` (arrives with the store profile).

## Seller store profile

- Sellers register with just brand name, email and password. After an administrator approves the account, a **Store profile** page opens with contact, company, bank, store, technical contact and e-invoicing details (table `SellerProfile`).
- A seller cannot submit products for review until every required field is filled in (`src/sellers/profile.rules.ts` lists them). Products already approved are not affected.
- ID number and bank account number are shown masked to staff unless their role has `sellers.view_sensitive`. Each full view is recorded in `SellerProfileView`.
- The drop-down choices (seller types, shopping systems, product counts) are placeholders in `profile.rules.ts` until the business confirms the lists.
- Not yet built: supporting documents (e.g. company registration certificate), social links, and encrypting these two fields in the database.

## Option library

- Option names (Size, Colour) and values (S, M, Red) live in a shared library (`OptionDefinition`, `OptionDefinitionValue`). Admins with `options.manage` add entries and approve or decline seller requests.
- When a seller saves product options, what they typed is matched (ignoring case and spaces) against the library and saved with the library's spelling. Anything not in the library becomes a PENDING request from that seller; options or values the team declined are refused with the reason.
- A product can be saved and edited while its options are pending, but it cannot be **submitted for review** until every option and value on it is approved. CSV imports follow the same rule: products with unapproved options are saved as drafts, not sent for review.
- Products keep their own copy of option names and values, so renaming a library entry later does not change existing products.
- `prisma/seed.ts` adds a starter library (Size, Colour, Material). The lists are placeholders.

## Inventory (Phase 1D)
- Stock lives per variation, warehouse and shelf (`StockLevel`): `onHand`, `reserved`, `quarantine`, `inspection`. Sellable = onHand - reserved. Quarantine and inspection are never sellable.
- `StockService` is the only code that changes stock. Each change runs inside the caller's transaction, is re-checked afterwards (nothing negative, reserved never above on hand) and writes an append-only `StockMovement`.
- Warehouse staff and admins do the work. Sellers see their own stock read-only (`GET /stock/mine`).
- Inbound shipments (`IN-0001`) are expected first, then counted on arrival: good units go on the shelf, damaged units to quarantine.
- Marketplace updates: `MarketplaceSync` remembers the last quantity sent per variation. The pending list and CSV file are what staff upload to Shopee/Lazada/TikTok. Direct connections are a later phase.

## Orders, fulfilment and returns (Phase 1B/1C)
- An order reserves stock when it is created (one transaction per order, so a shortage on one bulk-imported order does not block the others). `StockAllocation` records which shelf each unit was set aside from; the pick list is built from it.
- Statuses: TO_PACK, PACKED, WAITING_PICKUP, SHIPPED, CANCELLED. Every step is a guarded update so two people cannot move the same order twice.
- Shipping removes the units from on hand and reserved. Cancelling before packing releases the reservation. Cancelling after packing puts the units in inspection and opens a return record per shelf. Shipped orders cannot be cancelled; use a return.
- Returns (`R-2001`...) wait in inspection until staff choose: restock, damaged (quarantine) or seller check.
- Bulk import has a "check" run and a "create" run. Rows with the same source and order_ref form one order. The same source + order number cannot be entered twice.
- Sales reports use Malaysian days (UTC+8), ignore cancelled orders and can be exported as CSV.

## Promotions, SEO, currency and language
- Promotions: sellers create, staff with `promotions.review` approve. Percent (1-90) or fixed amount, on a product or one variation, with dates. The original price is never changed; `salePrice()` computes the discounted price. Overlapping promotions on the same product are refused.
- SEO: slug, page title, page description and share image on products and sellers. Data and edit screens only; public pages come with the storefront phase. Suggestions are generated from the name and description.
- Currency: each product has a `currency` (MYR now). `ExchangeRate` keeps a history of rates to MYR. No conversion is shown anywhere yet.
- Language: web text sits in `web/lib/i18n/*.json` behind `t()`, not yet used by screens. Translated catalogue text (product, category, package names and descriptions) is stored in `Translation`. No language switcher yet.

## Seller money, shipments, team and discrepancies
- **Commission.** Each category has a commission percent. When an order is created the percent is copied onto every order line and the total goes on the order (`commissionMinor`), so later category changes never alter old orders. Maths is integer basis points, rounded half up (`accounting/commission.rules.ts`). Commission is on the items value only; shipping and discounts are excluded.
- **Payouts (settlements).** Admin groups a seller's SHIPPED orders (not yet in a payout, shipped up to a cut-off day, Malaysian time) into a `Settlement` (`S-0001`). Status goes PENDING, then PAID (bank reference and date recorded) or CANCELLED (orders are released). Seller balances = unsettled orders + pending + paid payouts. Permissions: `accounting.view`, `accounting.manage`.
- **Shipments.** `Order.courier` and `trackingNo` are set when handing parcels to a courier or later from the Shipments screen. Packing slips print from `/admin/shipments/print`.
- **Seller team.** A seller can have up to 20 logins; the oldest login is the owner and the only one who can add, switch off or reset others. Switching a login off takes effect within the access-token lifetime (about 15 minutes).
- **Discrepancies.** `GET /api/discrepancies` runs read-only SQL checks (stock reservations, order totals, late or stuck orders, forgotten returns, payout totals and overdue payouts, missing couriers, stock on items not for sale). It never changes data.
- Not handled yet: refunds or returns adjusting a payout that is already paid.

## Customers, marketing and affiliates
- **Customers and groups.** `Customer` (no login yet; the storefront adds sign-up later) and `UserGroup` (VIP, Wholesale…). Deleting a group leaves its customers ungrouped. Permissions: `customers.view`, `customers.manage`.
- **Abandoned carts.** `Cart` and `CartItem` are written by the future storefront. A basket is abandoned when it is ACTIVE, has items and has not changed for 24 hours (adjustable on the screen). "Remind" only records the reminder (max 3, at least a day apart); the email goes out once an email service exists.
- **Filters.** `ProductFilter` defines storefront filters by feature, option (Size, Colour), price band or stock, optionally per category. Choices and counts are computed from approved products (`GET /filters/:id/values`).
- **Newsletters.** `Subscriber`, `Newsletter`. Queueing fixes the audience (subscribed, optionally limited to a customer group) and counts recipients. No email is sent yet.
- **Banners, campaigns, ad bookings.** Banners show between their dates. A campaign tracks budget against spend. An ad booking reserves a placement for a seller or 24Dokan; overlapping bookings for the same placement are refused (back to back is fine). Permissions: `marketing.view`, `marketing.manage`.
- **Affiliates.** `Affiliate` with a referral code and a percent; `AffiliateReferral` credits one order (at most once per order) with a percent of the items value, then PENDING → APPROVED → PAID (or REJECTED). Permissions: `affiliates.view`, `affiliates.manage`.
- Not built: Amazon (or other marketplace) integration, real email delivery, customer-facing sign-up and checkout.

## Storefront (shop for customers)

The shop lives in the same Next.js app as the back office. Public pages are at the root (`/`, `/shop`, `/p/[id]`, `/stores/[slug]`, `/cart`, `/checkout`, `/account/*`); the back office stays under `/admin` and `/seller`, and staff log in at `/login` (linked from the shop footer).

**API.** Everything is under `/api/store/*`. Browsing (home, categories, products, filters, sellers, picture links, guest basket quote) and `auth/register|login|refresh` are `@Public`. Account, basket, checkout and orders use `@CustomerArea()`.

**Customer login is separate from staff login.** A customer token carries `role: 'CUSTOMER'`, which is not a value of the Prisma `Role` enum. `JwtAuthGuard` enforces one rule: a route marked `@CustomerArea()` accepts only customer tokens, and every other route rejects them. So a shopper token can never open a staff screen, and a staff token can never open a shopper screen. The browser keeps the two sets of tokens under different keys (`dokan_ctokens` and `sb_tokens`). Login, register and refresh are rate limited (10 attempts per 15 minutes, in memory, per email and per IP), and every login failure gives the same message. A customer added by staff has no password and cannot be claimed by someone registering with that email, because we do not verify email addresses yet.

**What is for sale.** Only products that are approved (or approved with a pending revision) from approved sellers, with at least one active variation. Picture links for the shop are issued by `store/media/:id/url`, which only signs pictures of products that are for sale, and seller logos.

**Prices and stock are decided by the server.** The browser sends only variation and quantity. `PricingService` applies live promotions (`priceNow`), counts sellable stock (on hand minus reserved, over active warehouses) and works out shipping. Shipping is RM8 per seller, free from RM80 per seller (`storefront.rules.ts`). A line is capped at 20 units.

**Checkout.** A basket can hold several sellers. Checkout re-prices everything, then creates one order per seller in a single transaction through `OrdersService.createIn`, so stock reservation, commission and numbering are exactly the same as for imported orders. The order is `source = STOREFRONT`, with `customerId`, `paymentMethod` (`COD` or `BANK_TRANSFER`) and the delivery address copied onto the order. An affiliate code remembered from a `?ref=CODE` link creates the affiliate referral. Bank transfer orders show the active payment instruction; staff press "Mark as paid" on the order (`POST /api/orders/:id/payment`), which sets `paidAt`/`paymentRef` and writes a `PAID` event. Customers can cancel their own order until it is packed.

**Basket.** Guests keep the basket in the browser (`dokan_cart`); it is priced by `store/cart/quote`. After login it is merged into the saved basket (`Cart`/`CartItem`), whose `updatedAt` is what the marketing "abandoned baskets" screen measures.

**Known limits.** No online payment gateway. No emails are sent (no order confirmation, no password reset, no email verification). Product price filtering and stock filtering run in the application on up to 3000 candidate products, which is fine for a launch catalogue but should move into SQL for a large one. Page titles are set in the browser, so search engines may not see them until server rendering is added.

## Website builder and dev kit

**Pages.** The shop's pages are rows in `SitePage`; each holds ordered `SiteBlock`s. The home page has slug `home` (created with default blocks the first time it is needed, and cannot be deleted or unpublished). Other pages are served at `/pages/<slug>`; their addresses cannot collide with the shop's own (`website.rules.ts` lists the reserved ones). New pages are drafts until published.

**Blocks.** `BANNERS` (a placement or hand-picked banners, as slider or tiles), `PRODUCTS` (newest, on sale, best sellers of the last 30 days, a category, one store, or hand-picked products in a chosen order), `CATEGORIES`, `STORES`, `TEXT` (plain text only) and `WIDGET`. Each block's settings are checked and trimmed by `cleanConfig` on every save and on JSON import, so the shop never has to trust what is stored. Product lists and banners are resolved fresh on every visit (`PageRenderService`), so a banner's dates, stock and promotions always apply; one broken block shows nothing instead of breaking the page.

**Admin.** Website > Pages (reorder by drag or arrows, hide/show, edit, live preview, SEO title and description, publish), Widgets, Shop preview (banners, campaigns and store pages as shoppers see them, including ones not live yet, flagged) and Dev kit. Permissions: `website.view`, `website.manage` (pages and blocks), `website.code` (widgets and replacing a page layout from JSON).

**Widgets and the sandbox.** A widget is HTML, CSS and JavaScript stored in `SiteWidget`. It runs in an `<iframe sandbox="allow-scripts">` with no `allow-same-origin`: it cannot read the shop page, cookies, or the shopper's login token. A small `window.dokan` helper lets it ask the parent page for public read-only data (`dokan.get`, limited to `/api/store/{pages,categories,products,filters,sellers,campaigns,media}`), navigate inside the shop (`dokan.go`) and resize itself (`dokan.resize`).

**Dev kit.** `GET /api/website/devkit` returns the shop API reference, block settings and widget notes, shown at Admin > Website > Dev kit next to the Swagger page (`/docs`). The reference is hand-written in `src/website/devkit.ts` and must be updated when routes change. Any page's layout can be read, copied and (with `website.code`) replaced as JSON.

**Store pages and campaigns.** Sellers set a banner picture, logo and about text in Store profile (`Seller.bannerMediaId`, `Seller.about`; pictures must be the seller's own uploads). `/stores` and `/stores/<slug>` show them. `/campaigns` lists campaigns that are Active and inside their dates; a campaign page shows its banner and the products on sale. The category bar in the header shows all top-level categories with sub-categories in a drop-down.

## Category tree and demo catalogue

Categories are three levels deep: main category, sub-category, leaf category. Products are listed in leaf categories. The tree lives in `prisma/catalogue.ts` (Electronics, Women's Fashion, Men's Fashion, Beauty & Health, Baby & Toys, Sports & Outdoors) and the normal seed (`npx prisma db seed`) creates it; it is safe to run again. Admin can add, rename or switch off categories in Admin → Categories.

`npm run seed:demo` also adds two demo-only mains (Food & Drink, Home & Living), 16 extra sellers, and 20 products in every leaf category (about 2,080 products, with variations, stock and a matching stock ledger). Product pictures are plain placeholder tiles.
