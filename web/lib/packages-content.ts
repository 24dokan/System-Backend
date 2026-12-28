/**
 * What the "Packages and prices" section says. Edit the words and numbers here; nothing else on the page needs to change.
 * Items marked PENDING in the brief are switched by the flags at the bottom.
 */
export type PackageInfo = {
  id: 'silver' | 'gold' | 'platinum' | 'enterprise';
  name: string;
  tagline: string;
  priceMyr: number | null;
  /** Fixed lira price from the brief. Used only when the admin currency list has no lira rate. */
  priceTry: number | null;
  cta: string;
  popular: boolean;
  bestFor: string;
  storesLabel: string;
  features: string[];
};

export const FX = { MYR_TRY: 12.34, source: 'European Central Bank reference rate', date: '23 Dec 2026' };

export const PACKAGES: PackageInfo[] = [
  {
    id: 'silver', name: 'Silver', tagline: 'Your own brand store', priceMyr: 1290, priceTry: 15900, cta: 'Pick Silver', popular: false,
    bestFor: 'Brands starting with their own store on 24Dokan.',
    storesLabel: '1 store: your 24Dokan store',
    features: [
      'Up to 100 products',
      'Listings written in English and Malay',
      'Basic photo clean-up (white background)',
      'Orders packed and shipped from our KL warehouse',
      'Customer chat and returns handled for you',
      'Monthly sales and stock report',
    ],
  },
  {
    id: 'gold', name: 'Gold', tagline: 'Sell on the marketplaces', priceMyr: 3290, priceTry: 40600, cta: 'Pick Gold', popular: true,
    bestFor: 'Brands ready to sell on the big Malaysian marketplaces.',
    storesLabel: '2 stores, including your 24Dokan store',
    features: [
      'Up to 1,000 products',
      'Everything in Silver',
      'Store page design on each marketplace',
      'Listings in English, Malay and Chinese',
      'Marketing on request: campaigns, affiliate creators and ads, agreed with you first',
      'Monthly competitor price check',
      'Report every 2 weeks, WhatsApp support',
    ],
  },
  {
    id: 'platinum', name: 'Platinum', tagline: 'Official brand flagship', priceMyr: null, priceTry: null, cta: 'Talk to us', popular: false,
    bestFor: 'Brands that want the widest reach, with a team running it.',
    storesLabel: '3 stores, including your 24Dokan store',
    features: [
      'Unlimited products, up to 3 brands',
      'Everything in Gold',
      'Dedicated account manager',
      'Official brand stores where the marketplace allows (needs your brand authorisation letter)',
      'Full marketing on request: campaigns, ads, TikTok live selling, creator seeding',
      'NPRA filing handled first',
      'Weekly sales and stock report, quarterly review call',
    ],
  },
  {
    id: 'enterprise', name: 'Enterprise', tagline: 'Gulf and beyond', priceMyr: null, priceTry: null, cta: 'Talk to us', popular: false,
    bestFor: 'Brands with bulk stock for B2B consignment and new regions.',
    storesLabel: 'Custom number of stores, online and offline',
    features: [
      'Everything in Platinum',
      'Stock held in our KSA and UAE warehouses',
      'Sold online and to retail, pharmacy and distributors from one stock',
      'No marketplace commission on consignment sales',
      'Monthly sales and stock report, monthly payment',
      'Freight terms set in the contract',
    ],
  },
];

export const MARKETPLACES: { name: string; live: boolean }[] = [
  { name: 'Shopee', live: true },
  { name: 'Lazada', live: true },
  { name: 'TikTok Shop', live: true },
  { name: 'PG Mall', live: false },
  { name: 'Zalora', live: false },
  { name: 'Amazon', live: false },
];

/** Rows of the compare table. A string is shown as it is; true is a tick and false a dash. */
export const COMPARE: { group: string; rows: { label: string; v: (string | boolean)[] }[] }[] = [
  { group: 'Stores', rows: [
    { label: 'Number of stores (24Dokan store included)', v: ['1', '2', '3', 'Custom'] },
    { label: 'Brands per package', v: ['1', '1', '3', 'Custom'] },
    { label: 'Products', v: ['100', '1,000', 'Unlimited', 'Unlimited'] },
  ] },
  { group: 'Operations', rows: [
    { label: 'Fulfilment, customer chat, returns', v: [true, true, true, true] },
    { label: 'Listings in English and Malay', v: [true, true, true, true] },
    { label: 'Chinese listings and store page design', v: [false, true, true, true] },
    { label: 'Competitor price check', v: [false, true, true, true] },
    { label: 'Dedicated account manager', v: [false, false, true, true] },
    { label: 'Official brand stores', v: [false, false, true, true] },
    { label: 'Gulf warehouses and offline retail', v: [false, false, false, true] },
  ] },
  { group: 'Marketing (on request)', rows: [
    { label: 'Marketplace campaigns (9.9, 11.11, 12.12)', v: [false, true, true, true] },
    { label: 'Affiliate creators and ads', v: [false, true, true, true] },
    { label: 'TikTok live selling, creator seeding', v: [false, false, true, true] },
  ] },
  { group: 'Reporting', rows: [
    { label: 'Sales and stock report', v: ['Monthly', 'Every 2 weeks', 'Weekly', 'Monthly'] },
  ] },
];

/** PENDING items: change here once confirmed. */
export const FLAGS = {
  /** Shown in the note under the cards. Leave empty until the invoice currency is confirmed. */
  invoiceCurrency: '' as '' | 'RM' | 'USD',
  /** Show PG Mall, Zalora and Amazon greyed out as "coming soon". Set false to hide them. */
  showComingSoonMarketplaces: true,
};

// ---------- what the admin can edit ----------
// Each built-in part of the become-a-seller page starts from the text above. Admin > Website > Pages can override it;
// an override is saved on the block as `config.content`. These are the shapes that are saved.
/** How big a marketplace logo is drawn: its height in pixels. */
export const LOGO_SIZES: Record<string, { label: string; px: number }> = { S: { label: 'Small', px: 28 }, M: { label: 'Medium', px: 48 }, L: { label: 'Large', px: 72 }, XL: { label: 'Extra large', px: 104 } };
export type MarketItem = { name: string; live: boolean; logoMediaId?: string; size?: string };
export type MarketplacesContent = { title: string; text: string; items: MarketItem[] };
export type BenefitsContent = { items: { h: string; p: string }[] };
export type PackagesContent = { title: string; subtitle: string; cards: PackageInfo[] };
export type CompareContent = { title: string; cols: string[]; groups: { group: string; rows: { label: string; v: string[] }[] }[] };

const cell = (v: string | boolean) => (v === true ? '✓' : v === false ? '–' : v);

export const DEFAULT_CONTENT = {
  marketplaces: {
    title: 'Choose your marketplaces',
    text: 'Your 24Dokan store always counts as one of your stores. You choose the others with us from the marketplaces below.',
    items: MARKETPLACES.map((m) => ({ ...m })),
  } as MarketplacesContent,
  benefits: {
    items: [
      { h: 'Your own store page', p: 'A page with your banner, your logo and everything you sell, at its own address shoppers can share.' },
      { h: 'One basket, many sellers', p: 'Shoppers buy from you and from other sellers in one go. You only ever handle your own orders.' },
      { h: 'Stock that adds up', p: 'Products, variations, warehouses and stock movements, so what the shop shows is what you actually have.' },
      { h: 'Paid out on a schedule', p: 'We collect the money, take the agreed fee and settle the rest to your bank account.' },
    ],
  } as BenefitsContent,
  packages: {
    title: 'Packages and prices',
    subtitle: 'Every package works the same way: you send stock to our Kuala Lumpur warehouse, we list it and sell it, and we pay you every week. Each step up adds more marketplace stores and more of our team working on your brand.',
    cards: PACKAGES,
  } as PackagesContent,
  compare: {
    title: 'Compare packages',
    cols: PACKAGES.map((p) => p.name),
    groups: COMPARE.map((g) => ({ group: g.group, rows: g.rows.map((r) => ({ label: r.label, v: r.v.map(cell) })) })),
  } as CompareContent,
};
export type PartKey = keyof typeof DEFAULT_CONTENT;
