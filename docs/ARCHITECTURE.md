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

**Store pages and campaigns.** Sellers set a banner picture, logo and about text in Store profile (`Seller.bannerMediaId`, `Seller.about`; pictures must be the seller's own uploads). `/stores` and `/stores/<slug>` show them. `/campaigns` lists campaigns that are Active and inside their dates; a campaign page shows its banner and the products staff chose for it (`CampaignProduct`, set from Campaigns > Products, ordered, approved products only). With none chosen it shows the products on sale. The category bar in the header shows all top-level categories with sub-categories in a drop-down.

## Category tree and demo catalogue

Categories are three levels deep: main category, sub-category, leaf category. Products are listed in leaf categories. The tree lives in `prisma/catalogue.ts` (Electronics, Women's Fashion, Men's Fashion, Beauty & Health, Baby & Toys, Sports & Outdoors) and the normal seed (`npx prisma db seed`) creates it; it is safe to run again. Admin can add, rename or switch off categories in Admin → Categories.

`npm run seed:demo` also adds two demo-only mains (Food & Drink, Home & Living), 16 extra sellers, and 20 products in every leaf category (about 2,080 products, with variations, stock and a matching stock ledger). Product pictures are plain placeholder tiles.

## Become a seller page

`/become-a-seller` on the storefront is the public page a prospective seller reads before signing up.
It shows the packages and their prices, read live from `GET /api/store/packages` (public, no login, since
the visitor has no account yet). Admin > Packages is the only place prices are set: changing one there
changes this page with no code change. A package marked "contact us" shows "Let's talk" instead of a
price, and one marked popular gets the highlighted card. `packageCard` in `src/storefront/storefront.rules.ts`
turns the stored caps into the sentences the page shows, so "no maximum" reads as "Unlimited products".

### Signing up as a seller

Picking a package on `/become-a-seller` leads to `/register?package=<id>`, which is a three step form:
the seller's details, how they will pay, then what happens next. The account is created only when the
last step is submitted, because the bank details come from `GET /api/payment-instruction`, which needs
a seller login to read.

Two payment methods are offered. Bank transfer is the working one: the details and the amount are shown,
and an administrator confirms the payment in Admin > Subscriptions, which switches the package on. Paying
online by card or FPX is shown as "coming soon" and cannot be chosen.

`POST /api/auth/register-seller` also takes the contact person's name and phone now, and saves them to
`SellerProfile`, so the seller does not type them again on the profile screen. The rest of the profile
(company, bank, e-invoicing) is still filled in at `/seller/profile`, and is needed before an
administrator approves the account.

## Security

A review in December 2026 found a set of weaknesses; this is what was put in place.

**Signing in.** Staff, seller and shopper sign-in are all rate limited: 10 tries per email address and 20 per network address in 15 minutes (`src/common/attempt-limiter.ts`). Passwords must be at least 10 characters and are checked against the ones that get guessed first and against the person's own email address (`src/common/password.rules.ts`). Administrators and sellers can switch on two-step login, which is TOTP, the kind Google Authenticator shows; the code is written with Node's own crypto and checked against the RFC 4226 and RFC 6238 test vectors (`src/common/totp.ts`). Setting it up hands over eight printed recovery codes, stored as hashes, each usable once.

**Sessions.** Every token carries the account's `tokenVersion`. Signing out, changing a password and turning two-step login on or off all raise it, so every refresh token issued earlier stops working. Access tokens are short-lived but would otherwise outlive a sign-out by up to 15 minutes, so the moment is also noted in `RevokedSessions` (`src/common/revoked-sessions.ts`) and the guard turns away older access tokens at once. That list is in memory, so after a restart, or behind more than one server, an access token can still live out its remaining minutes; `tokenVersion` is the part that always holds.

**Where tokens live.** The refresh token is set as an httpOnly, SameSite=Strict cookie on the `/api` path, so a cross-site scripting bug cannot read it. The access token is kept in a variable in memory and never in `localStorage`. The only thing stored in the browser is a flag saying a sign-in cookie may exist, so a reload knows whether to ask for a new access token.

**Links typed into the admin.** Banner and block links are checked on the way in (`src/common/safe-url.ts`) and again when the page draws them (`web/lib/safe-link.ts`). Only a path on this site or a full http(s) address is allowed; `javascript:` and the like are refused, including when written with tabs, control characters or odd capitals.

**Uploads.** The first bytes of every uploaded file are checked against the type the browser declared (`src/media/image-sniff.ts`). A file that is not a JPEG, PNG, GIF or WebP is deleted and refused. Links that serve files are signed with their own key: `MEDIA_SIGNING_SECRET` if set, otherwise one worked out from `JWT_ACCESS_SECRET`, so file links never share a key with login tokens.

**Headers and limits.** `src/common/security-headers.ts` sets a content security policy, `nosniff`, frame and referrer rules on every API response, and HSTS when the connection is HTTPS in production. The Next.js app sets its own in `web/next.config.mjs`; its script policy is deliberately permissive, because Next draws pages with inline scripts and the builder runs widgets from inline scripts, so the frame sandbox is what keeps widget code out of the page. Request bodies are capped at 256kb (`MAX_BODY_SIZE`). Every route is throttled, 600 requests a minute per caller by default and much tighter on the sign-in routes (`src/common/throttle.ts`).

**Widgets.** A custom widget runs in an iframe with `sandbox="allow-scripts"` and no `allow-same-origin`, so its code sits in its own origin and cannot read the page, its cookies or the shopper's login. Its requests go out with `credentials: 'omit'`, so even if the address allow-list were got round, a widget can only read what a passer-by could.

**The audit log.** Every request that changes something and comes from a logged-in person writes a row (`src/audit/`), with passwords, tokens and bank numbers removed from the body first. Admin → Audit log reads it, behind the `audit.view` permission. There is no route that edits or deletes a row.

**Secrets.** The app checks `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` at startup: they must be set, at least 32 characters, different from each other and not the example values. In production a problem stops the server; elsewhere it prints a warning. The API reference at `/docs` is off in production unless `ENABLE_API_DOCS=true`. `npm run seed:demo` refuses to run with `NODE_ENV=production` unless `ALLOW_DEMO_SEED=true`, because it creates 25 accounts sharing one published password.

**Known limits.** Rate limits and the sign-out list are per server and in memory; a shared store such as Redis would be needed for a hard guarantee across several servers. Registration still says when an email is already in use, which is a deliberate trade for a usable message, held back by the rate limit on that route.

## Payouts, currencies, notifications and working as a seller

- **Payout stages** (`src/accounting/payout.rules.ts`): an order becomes payable 21 days after shipping. Stages: Holding, Coming soon (7 days or less), Due (through a 3 day grace), Late, In payout (settlement pending), Paid. Colours: gray, blue, amber, red, purple, green. Admin sees payouts by stage or by vendor (a vendor opens to their own stages) and can pay chosen orders or everything shipped / everything due. One settlement is made per vendor and currency.
- **Currencies**: admin manages the list (`/admin/currencies`); each order and settlement stores its `currency`. Sellers/admin pick a default currency; accounting views filter by currency (default MYR).
- **Notifications**: `NotificationsService.notify(sellerId, {kind, title, body, link})` never throws. Sellers read them at `/seller/notifications`.
- **Working as a seller**: an admin with `sellers.act_as` sends `X-Acting-Seller` (only on `/seller*` pages); `ActingAsGuard` then treats the request as that seller and keeps `actingAdminId` for the audit log.
- **Sorting**: `?sort=field:asc|desc`; server `orderFor` / `sortRows`, web `useSort()` with sortable `Table` heads. Click cycles high-low, low-high, normal.
- **Named variations**: products can name each variation instead of only splitting by price.
- **Seller sign-up**: 4 steps (Individual, Store company, Store, E-invoicing) plus package, mapped onto profile fields.

## Back office changes (December 2026)

- **Sign-up form**: the password is typed twice, and pressing Next marks every field that is wrong instead of only greying the button. Shared pieces: `Field`'s `error` slot, the `Problems` list and the `.input-bad` class.
- **Approving a seller**: the seller's own profile page carries Approve / Decline, so the list page is no longer the only place.
- **Admin products**: the whole product editor lives in `components/ProductEditor.tsx` and is used by the seller portal and by the back office. On the back office side `lib/as.tsx` supplies a caller that adds the `X-Acting-Seller` header, so staff with `products.manage` add and edit products on a seller's behalf without leaving the admin screens. "Work as seller" is gone.
- **Payout lifecycle**: the screen opens on *All payouts* (`stage=ALL`, every shipped order) and narrows when a stage tile is picked.
- **Review queue**: opens on the vendors who have something waiting; a vendor opens to their own products and changes.
- **Currencies**: the page explains the model and marks a switched-on currency with no rate as unusable.
- **Packages**: Subscriptions & payments can put a seller on a package (the `subscriptions/assign` endpoint), which is the only way onto a "contact us" package. Sellers with no package see why they cannot submit products.

## Currency: a way of looking, not a way of storing

Every amount in the system is kept in ringgit (sen). A currency is a view:

- `lib/format.ts` holds the viewer's choice and the rates in `localStorage`, and `money()` converts as it formats, so no call site changed. `chooseCurrency()` reloads the page so nothing is left in the old currency.
- `CurrencySwitch` sits in the back-office top bar and the shop header. `/api/currencies/active` is public and carries `rateToBase`.
- Nothing is saved in another currency. Payout screens dropped their currency pickers; `Lifecycle` and `VendorStages` take no currency.
- The two places a currency is *typed*: order entry and bulk import. `CreateOrderDto.priceCurrency` and `ImportQuery.priceCurrency` say what the typed prices are in; the service converts them to ringgit once, as the order is created, and the order is stored as `MYR`. The form shows the ringgit equivalent before saving (`InBase`).
- At checkout the shopper is told they will be charged the ringgit amount (`PayInRinggit`).

Payout stages read: in the 21-day hold → ready next week → ready to pay → overdue → awaiting transfer → paid out.

## Banners: an uploaded picture, and a link to a store or a campaign

- The picture is uploaded like a product photo (signed link straight to storage) and the banner keeps
  the `mediaId`. `imageUrl` stays only for banners made before this. Staff uploads belong to no seller,
  so they are stored under `house/` and `marketing.manage` is what allows them.
- The click target is `linkSellerId` or `linkCampaignId`, never both; `bannerHref()` turns it into
  `/stores/<slug>` or `/campaigns/<id>`. The storefront is sent the resolved link as `linkUrl`, so the
  page builder and the shop blocks did not change. Typed addresses survive on old banners.
- `/api/banners/media/:id/url` previews a picture before the banner is saved, and reaches only house
  uploads and pictures already on a banner, never a seller's own files.

## Product import: currencies, Turkish spreadsheets and pictures

- **Currency.** Prices are stored in ringgit like everything else. The file says what it was typed in: the page's currency picker is the default for every row, and an optional `currency` column overrides it per row (`TRY`, `MYR`, …). Each price is converted once, at the current rate, as the product is created (`import-export.service.ts`). A code that is switched off or has no rate rejects that product with the list of usable codes. Export does the reverse, writing prices in the chosen currency with the `currency` column filled in, so an export can be re-imported unchanged.
- **How people write numbers.** `parsePrice` reads `349.90`, `349,90`, `1.299,90` and `1,299.90`. A single mark followed by exactly three digits (`1.299`) is refused, because it is either a thousand or 1.299 and a wrong guess is a hundredfold price error.
- **Turkish Excel.** Excel set to Turkish writes and expects `;` between columns, and saves "CSV" in Windows-1254. The importer picks the separator from the header line and decodes Windows-1254 when the bytes are not valid UTF-8. Template and export can be downloaded with semicolons (`?semicolons=true`) and always start with a UTF-8 mark so Excel shows ş, ğ, İ correctly.
- **Pictures.** Imported products wait for review and cannot be edited, so pictures cannot be added afterwards. They are uploaded first (step 2 on the page, through the normal signed-upload flow, three at a time), and `Media.filename` remembers each file's own name. The `images` column lists names separated by `|`; the import matches them to the seller's confirmed pictures case-insensitively (newest wins) and creates the `ProductMedia` rows in the same transaction as the product. A name with no matching upload rejects that product only. Limit: 10 pictures per product.
- **Product codes and bulk pictures.** Every product has a `code` (`Product.code`, unique per seller, capitals, digits and hyphens, 2-30 characters, no underscore). It is typed on the create/edit form, or the next `P0001`-style number is chosen. On import, the `product_key` becomes the code when it is a valid free code (a valid code the seller already has rejects that product); otherwise the next automatic code is used. Export writes the code as `product_key`. Pictures are attached by file name, `imageName_productCode_position.ext`, read from the right (position 1-10, then the code, the rest is a free label that may contain underscores). The page `/seller/pictures` calls `POST /api/products/pictures/check` (names only, nothing saved) to show which product each file will reach, uploads the good ones through the normal signed-upload flow, then calls `POST /api/products/pictures/assign` with the media ids. `assign` re-reads `Media.filename`, so the server never trusts the page. Rules (`product-code.rules.ts`, unit tested): position N replaces the picture in slot N, pictures beyond the end are appended in order, other slots stay; two files claiming one slot of one product are both refused; only DRAFT, REJECTED and PENDING products are changed (live products have pictures outside the revision flow); each product is merged in its own transaction after re-checking its status.
- **Import (CSV or zip)** (`/seller/import`, one page: the file type decides; a CSV imports products alone, a zip adds the pictures folders). The browser opens the zip itself (`web/lib/zip.ts`: central directory, stored and deflate via `DecompressionStream`, no library, nothing larger than the one file in memory), so the 12 MB proxy limit does not apply. Layout (`web/lib/zip-layout.ts`): `products.csv` at the top next to `pictures/<product name>/<files>`; a single wrapping folder is looked through. Steps: import the CSV through the normal import endpoint (the result now carries each created product's `name` and `code`); match each folder to a created product by name (case, spacing and characters a folder cannot hold are ignored); upload each picture as `imageName_<real code>_position.ext` (the folder decides the product, so the code in the file name is replaced; only the trailing position matters); call `pictures/assign`. Pictures loose in `pictures/` use the old rule (code in the file name). No pictures folder: products only. Folders that match no created product are listed in the result.
- **Bulk approval.** `POST /api/approval/bulk-approve {productIds[], revisionIds[]}` (permission `products.review`, at most 300 each). Each item is approved on its own, failures are returned with a reason and do not stop the rest, and each seller gets one summary notification instead of one per product. The review queue has a checkbox per item, select all per vendor, and "Approve everything" on the vendor list, each with a confirmation.

## Platform income (package fees and commission)

Money moves in two opposite directions and the system keeps them apart. A **payout** (settlement) is what the marketplace owes a seller for shipped orders, less commission. A **package fee** (`SubscriptionPayment`, recorded when an admin confirms the seller's bank transfer) is what a seller paid the marketplace for their plan. Package fees are never part of a payout and nothing is netted between the two.

`GET /api/accounting/income` (`accounting.view`) and the admin page **Platform income** show what the marketplace itself earns, by Malaysian calendar month: package fees plus the commission fixed on orders that have shipped. Package payments are converted to ringgit at today's rate (they are recorded in the package's own currency); one in a currency with no rate is left out of the totals and flagged, not guessed. The month arithmetic is in `income.rules.ts`.


## Email and email verification

`src/mail` is a global module. `MailService.send()` hands one message to any SMTP account (own small client in `smtp.ts`: implicit TLS on 465, STARTTLS otherwise, never sends a password unencrypted). It is configured with `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS`, `MAIL_FROM` and `PUBLIC_WEB_URL` in `.env.production`. With no `MAIL_HOST` nothing is sent and each message is recorded as `LOGGED`, so sign-up and checkout work unchanged. Every attempt is a row in `EmailLog` (status SENT, FAILED or LOGGED; the body is not kept because it can hold a link). Admin > Settings > Email (`email.manage`) shows the connection, the log and a test-email button.

Verification: `EmailVerificationService` creates a random token (only its SHA-256 is stored in `EmailToken`, valid 48 hours, one live link per address, at most 3 emails an hour), and emails `PUBLIC_WEB_URL/verify-email?token=...`. `POST /api/email/verify` marks `User.emailVerifiedAt` or `Customer.emailVerifiedAt` (only if the email is unchanged since the link was sent). Shoppers and sellers get the email at sign-up; `POST /api/auth/resend-verification` and `POST /api/store/auth/resend-verification` send another. Existing accounts stay unverified until they use a link. `REQUIRE_VERIFIED_EMAIL=true` makes checkout need a verified shopper; it is off by default because nobody could order while email is not connected.


## Seller team permissions

The store owner (the oldest login of a seller) can do everything. Every other login has `User.sellerPermissions`, a list of ticks from `src/team/seller-permissions.ts` (products, orders, stock, promotions: view and edit; reports, earnings: view; store profile: edit; "edit" always includes "view"). `SellerAccessGuard` (after the role and staff-permission guards) maps each request path and method to the tick it needs (`neededSellerPermission`) and reads the login's ticks fresh from the database, so a change by the owner works at once. Routes not listed (notifications, media upload, team, sign-in) are open to every login; the team routes remain owner-only in `TeamService`. `GET /api/auth/me` returns `sellerPermissions` and the seller menu hides what a login cannot use. The migration gave all existing seller logins every tick, so nothing changed for them. Administrators acting inside a store are limited by their own staff role, not by these ticks.

## Stock location, password confirmation, bulk reject, compulsory two-step login

- **Stock location.** `Product.stockLocation` is PLATFORM (24Dokan warehouse, the default), OWN (the seller keeps it) or BOTH. The seller's own count is `Sku.ownStock`, edited on the seller's My stock page (`PATCH /api/stock/mine/sku/:id/own`, `PATCH /api/stock/mine/product/:id/location`, both need `stock.edit`). Shoppers see `availableAt(place, warehouse, own)`. An order draws from the warehouse first and only the rest from the seller's own units (`splitDraw`); the units taken from the seller are stored on `OrderItem.ownQty` and returned to `ownStock` when the order is cancelled. Checkout only asks a warehouse for what the seller's own units cannot cover. Import and export have a `stock_location` column (24dokan, own, both).
- **Password change** is confirmed by an emailed link (60 minutes) when email is configured; the new password hash waits in `EmailToken.payload` until the link is used. Without email it applies at once, as before.
- **Bulk reject** (`POST /api/approval/bulk-reject`) rejects ticked products and changes with one reason; each seller gets one notification.
- **Two-step login** can be made compulsory per role with `REQUIRE_2FA=ADMIN` (or `ADMIN,SELLER`). Those people can still sign in but only reach the security page until it is on (`TwoFactorPolicyGuard`).

- **Import updates.** A `product_key` that matches one of the seller's own product codes updates that product instead of creating one: name, description, category, `stock_location` (only when the cell is filled) and the price of each variation. Variations are matched by `sku_code`, or by their option values. A draft or rejected product changes directly; an approved one gets a revision for the team to approve (`ApprovalService.createRevision`); a product waiting for review is refused. Pictures and new variations are never touched by an update, and unmatched variations are reported as notes.
- Migration `20261222120000_fill_home_blocks` raises product blocks showing 12 or fewer products to 28 so the home page is filled.

- **Applying to sell** starts from a shopper account. `POST /api/store/become-seller` (shopper token only) needs a confirmed email once email is working on the server (`MAIL_HOST` and `PUBLIC_WEB_URL` set), then creates the seller, its profile and a seller login that reuses the shopper's email and password hash, and answers with a seller session. The old public `register-seller` route is gone. The /register page shows a gate (create account or sign in, confirm email) before its form.

- **Store profile at any stage.** `GET/PUT /api/sellers/me/profile` no longer wait for approval, so a vendor can fill in company, bank and e-invoicing details while pending.
- **Admin-created vendors.** `POST /api/sellers` (`sellers.create`) opens a seller, its profile and an owner login directly: the email counts as confirmed, no shopper account is needed, and the server makes a 16 character temporary password that is returned once. `POST /api/sellers/:id/new-password` makes another for the owner login and signs out their other sessions. Both are on Admin → Sellers ("Add vendor", "New password").

- **Become-a-seller page.** Package text, store counts, compare table and "included" items live in `web/lib/packages-content.ts`. Lira prices use the TRY rate from Admin > Currencies when one exists (rounded to the nearest 100), otherwise the brief fixed prices. Pending items are switched by `FLAGS` in that file.
  Stores step up 1, 2, 3 (Silver, Gold, Platinum); Platinum and Enterprise show "Let's talk".

- **Editable main pages.** Home, become-a-seller, stores, campaigns and shop are all pages in Website > Pages (`MAIN_PAGES` in `website.rules.ts`, created on first use). Pieces the site draws itself are `BUILTIN` blocks (migration `20261225120000_builtin_block`): movable and hideable, never removable; text, banners, products and widgets can be added around them. Pages render through `web/components/MainPage.tsx`, which falls back to the built-in layout if the page cannot be loaded.

- **Editing the built-in parts.** On the become-a-seller page the marketplaces, packages, compare table and benefit boxes can be edited under Website > Pages (Edit on the part). The text is saved as `config.content` on the BUILTIN block and checked by `cleanBuiltinContent`; "Back to the original" removes it. Marketplace logos are uploaded there; `MediaService.publicDownloadUrl` also serves a picture used inside an active page block.

- **Shopify import.** Sellers: Import from Shopify (`web/app/seller/shopify`). `POST shopify/preview` and `POST shopify/import` read either a public shop (`/products.json`, fetched with an SSRF guard in `ShopifyService.safeGet`) or the CSV from Shopify admin, turn the products into our own import rows (`shopify.rules.ts`) and run `ImportExportService.importRows`, so the usual checks apply. Product code = the Shopify handle, so importing again updates. Pictures are fetched only for new products, only from Shopify servers, and stored with `MediaService.storeFromServer`. Stock is not imported (Shopify does not publish it).

- **Shopify stock link.** A seller can connect a Shopify store (custom app token, read_products and read_inventory) on Seller > Shopify. `ShopifyStockService` reads `/admin/api/2024-10/products.json` every few minutes (in-process timer, `SHOPIFY_SYNC=off` disables it) and copies `inventory_quantity` minus a hold-back buffer to `Sku.ownStock`, matching by variation code or by product code (the Shopify handle) plus option values (`planStockUpdates`). Tokens are AES-256-GCM encrypted in `ShopifyConnection` (migration `20261230120000_shopify_connection`). It is one-way: Shopify is the master. The earlier public-feed and CSV import stays as it was.

- **Bare domain.** `24dokan.com` serves the company front page, a plain HTML folder `landing/` (English and Arabic, with the choice between the app site and the exporter site), straight from Caddy; `www` redirects to it and old `/exporters` links redirect to the shop. The DNS A record for `@` must point at this server.
