// The choices in the seller sign-up drop-downs. Kept in step with PROFILE_OPTIONS in src/sellers/profile.rules.ts on the server,
// which rejects a value that is not in its list.
export const PROFILE_OPTIONS = {
  sellerTypes: ['Brand owner', 'Wholesale Seller', 'Retailer', 'Distributor', 'Manufacturer'],
  cartSystems: ['None', 'EasyStore', 'Shopify', 'WooCommerce', 'Wix', 'Other'],
  titles: ['Mr.', 'Mrs.', 'Ms.'],
  productCounts: ['Fewer than 30 products', 'More than 30 products', 'More than 100 products', 'More than 1,000 products'],
  countries: ['Malaysia', 'Singapore', 'Other'],
  states: [
    'Johor', 'Kedah', 'Kelantan', 'Melaka', 'Negeri Sembilan', 'Pahang', 'Perak', 'Perlis', 'Pulau Pinang', 'Sabah', 'Sarawak',
    'Selangor', 'Terengganu', 'Wilayah Persekutuan Kuala Lumpur', 'Wilayah Persekutuan Labuan', 'Wilayah Persekutuan Putrajaya',
  ],
};
