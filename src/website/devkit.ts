// The reference shown on the admin "Dev kit" page. Keep it in step with the controllers when routes change.

type Endpoint = { method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; path: string; auth: 'public' | 'shopper'; summary: string; params?: string; example?: unknown };

export const STORE_API: Endpoint[] = [
  { method: 'GET', path: '/api/store/pages/:slug', auth: 'public', summary: 'A published page with every block and its data. Use "home" for the home page.', example: { slug: 'home', title: 'Home page', blocks: [{ id: '…', type: 'PRODUCTS', title: 'New arrivals', config: { source: 'NEW', limit: 10 }, data: ['…product cards…'] }] } },
  { method: 'GET', path: '/api/store/categories', auth: 'public', summary: 'Category tree with live product counts. Empty branches are left out.', example: [{ id: '…', name: 'Beauty', productCount: 42, children: [] }] },
  { method: 'GET', path: '/api/store/products', auth: 'public', summary: 'Product cards with filters and paging.', params: 'search, categoryId, sellerSlug, minPriceMinor, maxPriceMinor, inStock=1, onSale=1, sort=newest|price_asc|price_desc|name, filters (JSON), page, pageSize (max 48)', example: { total: 120, page: 1, pageSize: 24, rows: [{ id: '…', slug: 'linen-shirt', name: 'Linen shirt', priceMinor: 5990, compareAtMinor: 7990, mediaId: '…', seller: { name: 'Urban Threads', slug: 'urban-threads' }, inStock: true }] } },
  { method: 'GET', path: '/api/store/products/:idOrSlug', auth: 'public', summary: 'One product: photos, options, variations with live price and stock, details, related products.' },
  { method: 'GET', path: '/api/store/filters', auth: 'public', summary: 'The filters for a category, with the choices that exist inside it.', params: 'categoryId' },
  { method: 'GET', path: '/api/store/sellers', auth: 'public', summary: 'Stores that have products for sale.' },
  { method: 'GET', path: '/api/store/sellers/:slug', auth: 'public', summary: 'One store: name, logo, banner picture, about text, location, product count.' },
  { method: 'GET', path: '/api/store/campaigns', auth: 'public', summary: 'Campaigns that are running now, with their banner.' },
  { method: 'GET', path: '/api/store/campaigns/:id', auth: 'public', summary: 'One running campaign with its banner and the products on sale.' },
  { method: 'GET', path: '/api/store/media/:id/url', auth: 'public', summary: 'A short-lived link to a picture. Only pictures of products for sale and approved stores.', example: { url: 'https://…signed…' } },
  { method: 'POST', path: '/api/store/banners/:id/click', auth: 'public', summary: 'Counts a click on a banner.' },
  { method: 'POST', path: '/api/store/cart/quote', auth: 'public', summary: 'Prices a basket that is kept in the browser.', params: 'body: { items: [{ skuId, qty }] }' },
  { method: 'POST', path: '/api/store/auth/register', auth: 'public', summary: 'Creates a shopper account and logs in.', params: 'body: { name, email, password (10+), phone?, marketingOptIn? }', example: { accessToken: '…', refreshToken: '…' } },
  { method: 'POST', path: '/api/store/auth/login', auth: 'public', summary: 'Logs a shopper in.', params: 'body: { email, password }' },
  { method: 'POST', path: '/api/store/auth/refresh', auth: 'public', summary: 'Swaps a refresh token for new tokens.', params: 'body: { refreshToken }' },
  { method: 'GET', path: '/api/store/me', auth: 'shopper', summary: 'The logged-in shopper and their addresses.' },
  { method: 'GET', path: '/api/store/cart', auth: 'shopper', summary: 'The saved basket, priced now.' },
  { method: 'PUT', path: '/api/store/cart/items', auth: 'shopper', summary: 'Sets the quantity of one variation (0 removes it).', params: 'body: { skuId, qty }' },
  { method: 'POST', path: '/api/store/checkout', auth: 'shopper', summary: 'Places the order(s), one per seller.', params: 'body: { addressId, paymentMethod: COD|BANK_TRANSFER, note?, affiliateCode? }' },
  { method: 'GET', path: '/api/store/orders', auth: 'shopper', summary: 'The shopper\'s orders.' },
  { method: 'GET', path: '/api/store/orders/:number', auth: 'shopper', summary: 'One order, with bank details when a transfer is still due.' },
];

export const BLOCK_DOCS = [
  { type: 'BANNERS', summary: 'Banners from the Marketing > Banners screen.', config: { mode: 'PLACEMENT | PICK', placement: 'HOME_TOP | HOME_MIDDLE | CATEGORY | SIDEBAR (when PLACEMENT)', bannerIds: '[uuid] (when PICK, up to 12)', layout: 'SLIDER | TILES' } },
  { type: 'PRODUCTS', summary: 'A list of products.', config: { source: 'NEW | SALE | BEST | CATEGORY | SELLER | HAND', categoryId: 'uuid (CATEGORY)', sellerId: 'uuid (SELLER)', productIds: '[uuid] in the order shown (HAND, up to 24)', limit: '1 to 24', layout: 'GRID | ROW', seeAllUrl: 'optional link starting with /' } },
  { type: 'CATEGORIES', summary: 'Category shortcuts. An empty list shows every top-level category.', config: { ids: '[uuid] up to 24', style: 'TILES | CHIPS' } },
  { type: 'STORES', summary: 'Featured stores.', config: { sellerIds: '[uuid] up to 12' } },
  { type: 'TEXT', summary: 'A heading and plain text.', config: { heading: 'string', body: 'string', align: 'LEFT | CENTER' } },
  { type: 'WIDGET', summary: 'A custom widget written by a developer.', config: { widgetId: 'uuid' } },
];

export const WIDGET_DOCS = [
  'A widget is HTML, CSS and JavaScript that you write in Website > Widgets. It is shown on the shop inside a sandboxed frame of a fixed height.',
  'The frame has no access to the shop page, the shopper\'s login or cookies. This is on purpose, so a mistake in a widget cannot leak anything.',
  'Inside the frame, call `await dokan.get("/api/store/products?onSale=1&pageSize=4")` to read any public GET endpoint above. It returns the parsed JSON.',
  'Call `dokan.go("/shop?categoryId=…")` to send the shopper to another shop page. Only addresses on this shop are allowed.',
  'Call `dokan.resize(600)` to change the frame height in pixels (40 to 1600).',
  'Picture links are signed and expire. Fetch `/api/store/media/:id/url` when you need one.',
];
