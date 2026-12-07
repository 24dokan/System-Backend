/** Fields a seller must fill in before they can submit products. The label is what the seller sees. */
export const REQUIRED_FIELDS = [
  ['contactFirstName', 'First name'], ['contactLastName', 'Last name'], ['idNumber', 'I.C./Passport no.'],
  ['contactEmail', 'Contact email'], ['contactPhone', 'Contact phone'],
  ['legalName', 'Company legal name'], ['companyAddress', 'Company address'], ['country', 'Country'], ['city', 'City'],
  ['postcode', 'Postcode'], ['womanOwned', 'Woman-owned business'], ['localOwned', 'Turkish-owned business'],
  ['bankName', 'Bank name'], ['bankAccountName', 'Bank account owner name'], ['bankAccountNumber', 'Bank account number'],
  ['stockedLocally', 'Products stored in Turkey'], ['cartSystem', 'Online shopping system used now'],
] as const;

export type ProfileField = (typeof REQUIRED_FIELDS)[number][0];

/** Labels of required fields that are still empty. Works with a missing profile too. */
export function missingFields(profile: Partial<Record<string, unknown>> | null | undefined): string[] {
  return REQUIRED_FIELDS.filter(([key]) => {
    const v = profile?.[key];
    return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  }).map(([, label]) => label);
}

/** Shows only the last characters, for staff who may not see the full value. */
export function maskTail(value: string | null | undefined, keep = 4): string | null {
  if (!value) return null;
  const shown = Math.min(keep, Math.floor(value.length / 3)); // short values reveal less
  return `${'•'.repeat(Math.max(4, value.length - shown))}${shown ? value.slice(-shown) : ''}`;
}

/** Choices shown in drop-downs. Placeholders until the business confirms the real lists. */
export const PROFILE_OPTIONS = {
  sellerTypes: ['Brand owner', 'Wholesale Seller', 'Retailer', 'Distributor', 'Manufacturer'],
  cartSystems: ['None', 'EasyStore', 'Shopify', 'WooCommerce', 'Wix', 'Other'],
  titles: ['Mr.', 'Mrs.', 'Ms.'],
  productCounts: ['Fewer than 30 products', 'More than 30 products', 'More than 100 products', 'More than 1,000 products'],
  countries: ['Turkey', 'Other'],
  /** The 81 provinces of Turkey. */
  states: [
    'Adana', 'Adıyaman', 'Afyonkarahisar', 'Ağrı', 'Aksaray', 'Amasya', 'Ankara', 'Antalya', 'Ardahan', 'Artvin',
    'Aydın', 'Balıkesir', 'Bartın', 'Batman', 'Bayburt', 'Bilecik', 'Bingöl', 'Bitlis', 'Bolu', 'Burdur', 'Bursa',
    'Çanakkale', 'Çankırı', 'Çorum', 'Denizli', 'Diyarbakır', 'Düzce', 'Edirne', 'Elazığ', 'Erzincan', 'Erzurum',
    'Eskişehir', 'Gaziantep', 'Giresun', 'Gümüşhane', 'Hakkâri', 'Hatay', 'Iğdır', 'Isparta', 'İstanbul', 'İzmir',
    'Kahramanmaraş', 'Karabük', 'Karaman', 'Kars', 'Kastamonu', 'Kayseri', 'Kilis', 'Kırıkkale', 'Kırklareli',
    'Kırşehir', 'Kocaeli', 'Konya', 'Kütahya', 'Malatya', 'Manisa', 'Mardin', 'Mersin', 'Muğla', 'Muş', 'Nevşehir',
    'Niğde', 'Ordu', 'Osmaniye', 'Rize', 'Sakarya', 'Samsun', 'Şanlıurfa', 'Siirt', 'Sinop', 'Sivas', 'Şırnak',
    'Tekirdağ', 'Tokat', 'Trabzon', 'Tunceli', 'Uşak', 'Van', 'Yalova', 'Yozgat', 'Zonguldak',
  ],
};

/**
 * Tidies profile details typed on a form: text is trimmed, blank text becomes "not filled in", and anything that
 * is not a profile field is dropped. Used by the sign-up form and the profile page.
 */
export function cleanProfile(input: object | null | undefined): Record<string, string | boolean | null> {
  const out: Record<string, string | boolean | null> = {};
  const allowed = new Set<string>([...REQUIRED_FIELDS.map(([k]) => k as string), ...OPTIONAL_FIELDS]);
  for (const [k, v] of Object.entries((input ?? {}) as Record<string, unknown>)) {
    if (!allowed.has(k)) continue;
    if (typeof v === 'string') out[k] = v.trim() === '' ? null : v.trim();
    else if (typeof v === 'boolean' || v === null) out[k] = v;
  }
  return out;
}

/** Profile fields that are asked for but not required before a seller can submit products. */
export const OPTIONAL_FIELDS = [
  'sstNumber', 'sellerType', 'state', 'bankAddress', 'storeUrl', 'productCategory', 'productCountRange',
  'techContactTitle', 'techContactName', 'techContactEmail', 'techContactMobile',
] as const;
