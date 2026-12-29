import packageJSON from '../package.json';
export const { version } = packageJSON;
import { featureFlags, generateCookieString } from './utils';
import { v4 as uuidv4 } from 'uuid';
import {
	Context,
	AutocompleteApi,
	AutocompleteClickthroughRequest,
	AutocompleteImpressionRequest,
	CartApi,
	CartSchemaData,
	CategoryApi,
	CategoryClickthroughRequest,
	CategoryImpressionRequest,
	ErrorLogsApi,
	OrderApi,
	OrderTransactionSchemaData,
	Product,
	ProductApi,
	RecommendationsApi,
	RecommendationsClickthroughRequest,
	RecommendationsImpressionRequest,
	SearchApi,
	SearchClickthroughRequest,
	SearchImpressionRequest,
	ShopperApi,
	Configuration,
	InitOverrideFunction,
	FetchAPI,
	RecommendationsImpressionSchema,
	RedirectSchemaData,
	ClickthroughSchemaData,
	AddtocartSchemaData,
	ImpressionSchemaData,
	RecommendationsRenderSchemaData,
	RecommendationsImpressionSchemaData,
	RecommendationsAddtocartSchemaData,
	RecommendationsClickthroughSchemaData,
	RenderSchemaData,
	ProductPageviewSchemaData,
	ProductPageviewSchemaDataResult,
	ImpressionSchema,
	AttributionInner,
	Currency,
	LogSchemaData,
	ShopperContext,
	HTTPHeaders,
	RecommendationsAddtocartSchema,
	AddtocartSchema,
	ShopperLoginSchema,
	ChatApi,
	ChatImpressionSchemaData,
	ChatAddtocartSchemaData,
	ChatClickthroughSchemaData,
	ChatFeedbackSchemaData,
	BundlesImpressionSchemaData,
	BundlesRenderSchemaData,
	BundlesAddtocartSchemaData,
	BundlesClickthroughSchemaData,
	BundlesImpressionSchema,
	BundlesAddtocartSchema,
	ChatImpressionSchema,
	ChatAddtocartSchema,
} from './client';
import {
	AutocompleteAddtocartRequest,
	AutocompleteRedirectRequest,
	AutocompleteRenderRequest,
	CartAddRequest,
	CartRemoveRequest,
	CategoryAddtocartRequest,
	CategoryRenderRequest,
	LoginRequest,
	OrderTransactionRequest,
	ProductPageviewRequest,
	RecommendationsAddtocartRequest,
	RecommendationsRenderRequest,
	SearchAddtocartRequest,
	SearchRedirectRequest,
	SearchRenderRequest,
	LogShopifypixelRequest,
	LogSnapRequest,
	ChatImpressionRequest,
	ChatAddtocartRequest,
	ChatClickthroughRequest,
	ChatFeedbackRequest,
	BundlesImpressionRequest,
	BundlesRenderRequest,
	BundlesAddtocartRequest,
	BundlesClickthroughRequest,
	BundlesApi,
} from './client/apis';

declare global {
	interface Window {
		Beacon?: typeof Beacon;
		searchspring?: any;
		athos?: any;
	}
}
type LocalStorageItem = string | number | boolean | object | null;
type PageLoadData = { href: string; value: string; timestamp: string };
export type PreflightRequestModel = {
	userId: string;
	siteId: string;
	shopper?: string;
	cart?: string[];
	lastViewed?: string[];
	lastSearches?: string[];
};

export type PreflightOverrides = {
	userId?: string;
	siteId?: string;
	shopper?: string;
	cart?: Product[];
	lastViewed?: ProductPageviewSchemaDataResult[];
	lastSearches?: string[];
};

export type SearchedQuery = {
	query: string;
	timestamp: string;
};

export type BeaconConfig = {
	mode?: 'production' | 'development';
	initiator?: string;
	requesters?: {
		personalization?: {
			origin?: string;
			headers?: HTTPHeaders;
		};
		beacon?: {
			origin?: string;
			headers?: HTTPHeaders;
		};
	};
	apis?: {
		fetch?: FetchAPI;
	};
	href?: string;
	userAgent?: string;
};
export type BeaconGlobals = {
	siteId: string;
};

interface ApiMethodMap {
	shopper: ShopperApi;
	autocomplete: AutocompleteApi;
	search: SearchApi;
	category: CategoryApi;
	recommendations: RecommendationsApi;
	bundles: BundlesApi;
	chat: ChatApi;
	product: ProductApi;
	cart: CartApi;
	order: OrderApi;
	error: ErrorLogsApi;
}
export interface PayloadRequest {
	apiType: keyof ApiMethodMap;
	endpoint: string;
	payload: any;
}

export type Payload<T> = {
	siteId?: string;
	data: T;
};

export const REQUEST_GROUPING_TIMEOUT = 300;
export const PREFLIGHT_DEBOUNCE_TIMEOUT = 300;
export const COOKIE_SAMESITE = 'Lax';
const MAX_EXPIRATION = 47304000000; // 18 months
const THIRTY_MINUTES = 1800000; // 30 minutes
export const PAGE_LOAD_ID_EXPIRATION = 10000; // 10 seconds
const MAX_VIEWED_COUNT = 20;
const MAX_SEARCHED_COUNT = 10;
const MAX_SEARCHED_AGE = 1209600000; // 2 weeks
const EXPIRED_COOKIE = -1;
export const COOKIE_DOMAIN =
	(typeof window !== 'undefined' && window.location.hostname && '.' + window.location.hostname.replace(/^www\./, '')) || undefined;

// perSite keys are suffixed with the siteId they are stored for
export type KeyPair = { primary: string; legacy: string; perSite?: boolean };

export const USER_ID = 'userId';
const PAGE_LOAD_ID = 'pageLoadId';
const SESSION_ID = 'sessionId';
const SHOPPER_ID = 'shopperId';
const CART_PRODUCTS = 'cartProducts';
const VIEWED_PRODUCTS = 'viewedProducts';
const SEARCHED_QUERIES = 'searchedQueries';
const ATTRIBUTION = 'attribution';
export const STORAGE_KEYS: Record<
	| typeof USER_ID
	| typeof PAGE_LOAD_ID
	| typeof SESSION_ID
	| typeof SHOPPER_ID
	| typeof CART_PRODUCTS
	| typeof VIEWED_PRODUCTS
	| typeof SEARCHED_QUERIES
	| typeof ATTRIBUTION,
	KeyPair
> = {
	[USER_ID]: { primary: 'athosUserId', legacy: 'ssUserId' },
	[PAGE_LOAD_ID]: { primary: 'athosPageLoadId', legacy: 'ssPageLoadId' },
	[SESSION_ID]: { primary: 'athosSessionId', legacy: 'ssSessionId' },
	[SHOPPER_ID]: { primary: 'athosShopperId', legacy: 'ssShopperId' },
	[CART_PRODUCTS]: { primary: 'athosCartProducts', legacy: 'ssCartProducts' },
	[VIEWED_PRODUCTS]: { primary: 'athosViewedProducts', legacy: 'ssViewedProducts' },
	[SEARCHED_QUERIES]: { primary: 'athosSearchedQueries', legacy: 'ssSearchedQueries', perSite: true },
	[ATTRIBUTION]: { primary: 'athosAttribution', legacy: 'ssAttribution' },
};

export class Beacon {
	protected config: BeaconConfig;
	protected globals: BeaconGlobals;
	protected mode: 'production' | 'development' = 'production';
	private pageLoadId: string = '';
	private userId: string = '';
	private sessionId: string = '';
	private shopperId: string = '';
	private attribution: AttributionInner[] | undefined;
	private currency: Currency = {
		code: '',
	};
	private initiator: string = '';
	private batchIntervalTimeout: number | NodeJS.Timeout = 0;
	private preflightTimeout: number | NodeJS.Timeout = 0;
	private apis: ApiMethodMap;

	private requests: PayloadRequest[] = [];
	private sentPageViews: { pageLoadId: string; pagePath: string; keys: Set<string> } = { pageLoadId: '', pagePath: '', keys: new Set() };

	constructor(globals: BeaconGlobals, config?: BeaconConfig) {
		if (typeof globals != 'object' || typeof globals.siteId != 'string') {
			throw new Error(`Invalid config passed to tracker. The "siteId" attribute must be provided.`);
		}

		this.config = { mode: 'production', ...(config || {}) };

		if (this.config.mode && ['production', 'development'].includes(this.config.mode)) {
			this.mode = this.config.mode;
		}

		const fetchApi = this.config.apis?.fetch;

		const domain = `${globals.siteId}`.trim().toLowerCase().startsWith('at') ? 'athos' : 'searchspring';
		const basePath = domain === 'searchspring' ? 'https://analytics.searchspring.net/beacon/v2' : undefined;
		const apiConfig = new Configuration({
			fetchApi,
			basePath: this.config.requesters?.beacon?.origin || basePath,
			headers: { 'Content-Type': 'text/plain' },
		});
		this.apis = {
			shopper: new ShopperApi(apiConfig),
			autocomplete: new AutocompleteApi(apiConfig),
			search: new SearchApi(apiConfig),
			category: new CategoryApi(apiConfig),
			recommendations: new RecommendationsApi(apiConfig),
			bundles: new BundlesApi(apiConfig),
			chat: new ChatApi(apiConfig),
			product: new ProductApi(apiConfig),
			cart: new CartApi(apiConfig),
			order: new OrderApi(apiConfig),
			error: new ErrorLogsApi(apiConfig),
		};

		this.initiator = this.config.initiator || `${domain}/beaconjs/${version}`;

		this.globals = globals;
		this.pageLoadId = this.getPageLoadId();

		if (!this.globals?.siteId) {
			throw new Error('Beacon: No siteId found in globals. Beacon will not initialize.');
		} else {
			this.globals.siteId = `${this.globals.siteId}`.trim().toLowerCase();
		}
	}

	private setCookie(keyName: keyof typeof STORAGE_KEYS, value: string, samesite: string, expiration: number, domain?: string): void {
		if (featureFlags.cookies) {
			const keys = getKeysWrite(keyName, this.globals.siteId);
			keys.forEach((name) => {
				try {
					window.document.cookie = generateCookieString(name, value, samesite, expiration, domain);
					if (getCookieRaw(name) == null || getCookieRaw(name) != value) {
						const rootDomain = '.' + window.location.hostname;
						window.document.cookie = generateCookieString(name, value, samesite, expiration, rootDomain);
					}
				} catch (e) {
					console.error(`Failed to set '${name}' cookie:`, e);
				}
			});
		}
	}

	private getLocalStorageItem<T = LocalStorageItem>(keyName: keyof typeof STORAGE_KEYS, siteId: string = this.globals.siteId): T | undefined {
		const keys = getKeysRead(keyName, siteId);
		if (typeof window !== 'undefined' && featureFlags.storage) {
			let rawData = '';
			for (const key of keys) {
				const value = window.localStorage.getItem(key);
				if (value) {
					rawData = value;
					break;
				}
			}
			try {
				const data = JSON.parse(rawData);
				if (data && data.value) {
					return data.value;
				} else {
					// corrupted - delete entry
					keys.forEach((key) => {
						window.localStorage.removeItem(key);
					});
				}
			} catch {
				// noop - failed to parse stored value
			}
		}
	}

	private setLocalStorageItem(keyName: keyof typeof STORAGE_KEYS, value: LocalStorageItem, siteId: string = this.globals.siteId): void {
		const keys = getKeysWrite(keyName, siteId);
		if (typeof window !== 'undefined' && featureFlags.storage) {
			try {
				const item = JSON.stringify({ value });
				keys.forEach((key) => {
					window.localStorage.setItem(key, item);
				});
			} catch (e) {
				console.warn(`Something went wrong setting local storage item '${keyName}':`, e);
				throw e;
			}
		}
	}

	private getCookie(keyName: keyof typeof STORAGE_KEYS): string {
		const keys = getKeysRead(keyName, this.globals.siteId);
		for (const key of keys) {
			const value = getCookieRaw(key);
			if (value) {
				return value;
			}
		}
		return '';
	}

	storage = {
		cart: {
			get: (): Product[] => {
				// perhaps... always get from storage and return Product[] - storage always has Product[]
				const storedProducts = this.getLocalStorageItem(CART_PRODUCTS) as Product[];
				if (storedProducts) {
					try {
						if (Array.isArray(storedProducts)) {
							return storedProducts as Product[];
						}
					} catch {
						// corrupted - delete entry
						removeStorageItemsForKey(CART_PRODUCTS, this.globals.siteId);

						this.setCookie(CART_PRODUCTS, '', COOKIE_SAMESITE, 0, COOKIE_DOMAIN);
					}
				} else {
					const storedSkus = this.getCookie(CART_PRODUCTS);
					// split on ',' and remap to Product[], setting qty and price to unknowns (0?)
					return storedSkus
						.split(',')
						.filter((sku) => sku)
						.map((sku) => ({ parentId: sku, uid: sku, sku: sku, qty: 1, price: 0 }));
				}

				return [];
			},
			set: (products: Product[]): void => {
				// store Product[] into storage + store mapped string[] into cookie (for legacy purposes)
				const currentCartProducts = this.storage.cart.get();
				const stringifiedProducts = JSON.stringify(products);

				try {
					this.setLocalStorageItem(CART_PRODUCTS, products);
				} catch (e) {
					sendStorageError(e, this, CART_PRODUCTS, stringifiedProducts, this.globals.siteId);
				}

				// also set cookie with re-mapping - favoring the more specific variant
				const storedProductsCookie = products.map((product) => this.getProductId(product)).join(',');
				this.setCookie(CART_PRODUCTS, storedProductsCookie, COOKIE_SAMESITE, 0, COOKIE_DOMAIN);

				const productsHaveChanged = JSON.stringify(currentCartProducts) !== stringifiedProducts;
				if (productsHaveChanged) {
					this._sendPreflight();
				}
			},
			add: (products: Product[]): void => {
				if (products.length) {
					const existingCartProducts = this.storage.cart.get();
					const cartProducts = [...existingCartProducts];

					products
						.filter((product) => typeof product === 'object' && product.uid)
						.reverse()
						.forEach((product) => {
							// ensure objects have properties
							const isSkuAlreadyInCart = cartProducts.find((cartProduct) => cartProduct.uid === product.uid);
							if (!isSkuAlreadyInCart) {
								cartProducts.unshift(product);
							} else {
								isSkuAlreadyInCart.qty += product.qty;
								isSkuAlreadyInCart.price = product.price || isSkuAlreadyInCart.price;
								if (product.parentId !== isSkuAlreadyInCart.parentId || product.sku !== isSkuAlreadyInCart.sku) {
									// parentId or sku are set to the same values if fallback (due to localstorage disabled/full) to storing in cookie.
									isSkuAlreadyInCart.parentId = product.parentId;
									isSkuAlreadyInCart.sku = product.sku;
								}
							}
						});

					this.storage.cart.set(cartProducts);
				}
			},
			remove: (products: Product[]): void => {
				if (products.length) {
					const existingCartProducts = this.storage.cart.get();
					const cartProducts = [...existingCartProducts];

					products.forEach((product) => {
						const isSkuAlreadyInCart = cartProducts.find((cartProduct) => cartProduct.uid === product.uid);
						if (isSkuAlreadyInCart) {
							if (isSkuAlreadyInCart.qty > 0) {
								isSkuAlreadyInCart.qty -= product.qty || 1;
								if (product.parentId !== isSkuAlreadyInCart.parentId || product.sku !== isSkuAlreadyInCart.sku) {
									// parentId or sku are set to the same values if fallback (due to localstorage disabled/full) to storing in cookie.
									isSkuAlreadyInCart.parentId = product.parentId;
									isSkuAlreadyInCart.sku = product.sku;
								}
							}
						}
					});

					// keep products with qty > 0
					const updatedCartProducts = cartProducts.filter((product) => product.qty > 0);

					this.storage.cart.set(updatedCartProducts);
				}
			},
			clear: (): void => {
				this.storage.cart.set([]);
			},
		},
		viewed: {
			get: (): ProductPageviewSchemaDataResult[] => {
				const storedItems = this.getLocalStorageItem(VIEWED_PRODUCTS) as ProductPageviewSchemaDataResult[];
				if (storedItems) {
					try {
						if (Array.isArray(storedItems)) {
							return storedItems as ProductPageviewSchemaDataResult[];
						}
					} catch {
						// corrupted - delete entry
						removeStorageItemsForKey(VIEWED_PRODUCTS, this.globals.siteId);

						this.setCookie(VIEWED_PRODUCTS, '', COOKIE_SAMESITE, MAX_EXPIRATION, COOKIE_DOMAIN);
					}
				} else {
					const storedSkus = this.getCookie(VIEWED_PRODUCTS);
					// split on ',' and remap to Product[], setting qty and price to unknowns (0?)
					return storedSkus
						.split(',')
						.filter((sku) => sku)
						.map((sku) => ({ parentId: sku, uid: sku, sku: sku }));
				}
				return [];
			},
			set: (products: ProductPageviewSchemaDataResult[]): void => {
				const currentViewedItems = this.storage.viewed.get();
				const seenParentIds = new Set<string>();
				const seenProductIds = new Set<string>();
				// remove qty and price if product is provided
				const normalizedItems: ProductPageviewSchemaDataResult[] = products
					.map((item) => ({ sku: item.sku, parentId: item.parentId, uid: item.uid }))
					// keep only the first (most recent) entry per parent and per product id sent downstream (sku || uid), which also covers legacy cookie entries
					.filter((item) => {
						const productId = this.getProductId(item);
						if ((item.parentId && seenParentIds.has(item.parentId)) || (productId && seenProductIds.has(productId))) {
							return false;
						}
						if (item.parentId) {
							seenParentIds.add(item.parentId);
						}
						if (productId) {
							seenProductIds.add(productId);
						}
						return true;
					})
					.slice(0, MAX_VIEWED_COUNT);

				const stringifiedNormalizedItems = JSON.stringify(normalizedItems);

				try {
					this.setLocalStorageItem(VIEWED_PRODUCTS, normalizedItems);
				} catch (e) {
					sendStorageError(e, this, VIEWED_PRODUCTS, stringifiedNormalizedItems, this.globals.siteId);
				}

				// also set cookie with re-mapping - favoring the more specific variant
				const storedProductsCookie = normalizedItems.map((item) => this.getProductId(item)).join(',');
				this.setCookie(VIEWED_PRODUCTS, storedProductsCookie, COOKIE_SAMESITE, MAX_EXPIRATION, COOKIE_DOMAIN);

				// compare the product ids the preflight sends - cookie-restored items differ in shape and key order from stored items
				const productsHaveChanged = currentViewedItems.map((item) => this.getProductId(item)).join(',') !== storedProductsCookie;
				if (productsHaveChanged) {
					this._sendPreflight();
				}
			},
			add: (products: ProductPageviewSchemaDataResult[]): void => {
				// the order of the stored items matters - most recently viewed should be in front of array?
				if (products.length) {
					// add items to front of array (last product is the most recent) - set removes older entries for the same parent or product
					this.storage.viewed.set([...products].reverse().concat(this.storage.viewed.get()));
				}
			},
		},
		searched: {
			get: (siteId?: string): SearchedQuery[] => {
				const storedItems = this.getLocalStorageItem(SEARCHED_QUERIES, getSearchedSiteId(siteId, this.globals.siteId));
				if (Array.isArray(storedItems)) {
					return storedItems.filter(isSearchedQuery);
				}
				return [];
			},
			set: (queries: SearchedQuery[], siteId?: string): void => {
				const searchedSiteId = getSearchedSiteId(siteId, this.globals.siteId);
				const stringifiedLastSearches = JSON.stringify(this.getLastSearches(searchedSiteId));

				// most recent first - the first occurrence of a query (case insensitive) is kept
				const seenQueries = new Set<string>();
				const normalizedItems: SearchedQuery[] = [];
				queries.filter(isSearchedQuery).forEach((item) => {
					const query = item.query.trim();
					if (query && !seenQueries.has(query.toLowerCase()) && normalizedItems.length < MAX_SEARCHED_COUNT) {
						seenQueries.add(query.toLowerCase());
						normalizedItems.push({ query, timestamp: item.timestamp });
					}
				});

				try {
					this.setLocalStorageItem(SEARCHED_QUERIES, normalizedItems, searchedSiteId);
				} catch (e) {
					sendStorageError(e, this, SEARCHED_QUERIES, JSON.stringify(normalizedItems), searchedSiteId);
				}

				// re-read from storage so a failed or disabled write does not send a preflight
				// _sendPreflight only sends for the beacon siteId - queries for other siteIds are sent by sendPreflight({ siteId })
				const lastSearchesHaveChanged = JSON.stringify(this.getLastSearches(searchedSiteId)) !== stringifiedLastSearches;
				const beaconSiteId = getSearchedSiteId(undefined, this.globals.siteId);
				if (lastSearchesHaveChanged && searchedSiteId === beaconSiteId) {
					this._sendPreflight();
				}
			},
			add: (queries: string[], siteId?: string): void => {
				// queries are provided most recent first and added to the front of the stored queries
				if (queries.length) {
					const timestamp = this.getTimestamp();
					const addedItems = queries.map((query) => ({ query: `${query || ''}`, timestamp }));
					this.storage.searched.set([...addedItems, ...this.storage.searched.get(siteId)], siteId);
				}
			},
			remove: (queries: string[], siteId?: string): void => {
				// queries are matched case insensitively, the same way they are de-duplicated
				if (queries.length) {
					const queriesToRemove = queries.map((query) => `${query || ''}`.trim().toLowerCase());
					const storedItems = this.storage.searched.get(siteId);
					const remainingItems = storedItems.filter((item) => !queriesToRemove.includes(item.query.trim().toLowerCase()));
					if (remainingItems.length !== storedItems.length) {
						this.storage.searched.set(remainingItems, siteId);
					}
				}
			},
			clear: (siteId?: string): void => {
				this.storage.searched.set([], siteId);
			},
		},
	};

	events = {
		shopper: {
			login: (event: Payload<{ id: string }>) => {
				const context = this.getContext() as ShopperContext;
				if (!context.shopperId || context.shopperId !== event.data.id) {
					this.setShopperId(event.data.id);
					return;
				}

				context.shopperId = event.data?.id;
				if (event.data?.id) {
					const payload: LoginRequest = {
						siteId: event?.siteId || this.globals.siteId,
						shopperLoginSchema: {
							context,
						},
					};
					const request = this.createRequest('shopper', 'login', payload);
					this.queueRequest(request);
				}
			},
		},
		autocomplete: {
			render: (event: Payload<RenderSchemaData>) => {
				const payload: AutocompleteRenderRequest = {
					siteId: event?.siteId || this.globals.siteId,
					renderSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('autocomplete', 'autocompleteRender', payload);
				this.queueRequest(request);
			},
			impression: (event: Payload<ImpressionSchemaData>) => {
				const payload: AutocompleteImpressionRequest = {
					siteId: event?.siteId || this.globals.siteId,
					impressionSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('autocomplete', 'autocompleteImpression', payload);
				this.queueRequest(request);
			},
			addToCart: (event: Payload<AddtocartSchemaData>) => {
				if (event.data.results) {
					this.storage.cart.add(event.data.results);
				}

				const payload: AutocompleteAddtocartRequest = {
					siteId: event?.siteId || this.globals.siteId,
					addtocartSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('autocomplete', 'autocompleteAddtocart', payload);
				this.queueRequest(request);
			},
			clickThrough: (event: Payload<ClickthroughSchemaData>) => {
				const payload: AutocompleteClickthroughRequest = {
					siteId: event?.siteId || this.globals.siteId,
					clickthroughSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('autocomplete', 'autocompleteClickthrough', payload);
				this.sendRequests([request]);
			},
			redirect: (event: Payload<RedirectSchemaData>) => {
				const payload: AutocompleteRedirectRequest = {
					siteId: event?.siteId || this.globals.siteId,
					redirectSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('autocomplete', 'autocompleteRedirect', payload);
				this.sendRequests([request]);
			},
		},
		search: {
			render: (event: Payload<RenderSchemaData>) => {
				const payload: SearchRenderRequest = {
					siteId: event?.siteId || this.globals.siteId,
					renderSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('search', 'searchRender', payload);
				this.queueRequest(request);
			},
			impression: (event: Payload<ImpressionSchemaData>) => {
				const payload: SearchImpressionRequest = {
					siteId: event?.siteId || this.globals.siteId,
					impressionSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('search', 'searchImpression', payload);
				this.queueRequest(request);
			},
			addToCart: (event: Payload<AddtocartSchemaData>) => {
				if (event.data.results) {
					this.storage.cart.add(event.data.results);
				}

				const payload: SearchAddtocartRequest = {
					siteId: event?.siteId || this.globals.siteId,
					addtocartSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('search', 'searchAddtocart', payload);
				this.queueRequest(request);
			},
			clickThrough: (event: Payload<ClickthroughSchemaData>) => {
				const payload: SearchClickthroughRequest = {
					siteId: event?.siteId || this.globals.siteId,
					clickthroughSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('search', 'searchClickthrough', payload);
				this.sendRequests([request]);
			},
			redirect: (event: Payload<RedirectSchemaData>) => {
				const payload: SearchRedirectRequest = {
					siteId: event?.siteId || this.globals.siteId,
					redirectSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('search', 'searchRedirect', payload);
				this.sendRequests([request]);
			},
		},
		category: {
			render: (event: Payload<RenderSchemaData>) => {
				const payload: CategoryRenderRequest = {
					siteId: event?.siteId || this.globals.siteId,
					renderSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('category', 'categoryRender', payload);
				this.queueRequest(request);
			},
			impression: (event: Payload<ImpressionSchemaData>) => {
				const payload: CategoryImpressionRequest = {
					siteId: event?.siteId || this.globals.siteId,
					impressionSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('category', 'categoryImpression', payload);
				this.queueRequest(request);
			},
			addToCart: (event: Payload<AddtocartSchemaData>) => {
				if (event.data.results) {
					this.storage.cart.add(event.data.results);
				}

				const payload: CategoryAddtocartRequest = {
					siteId: event?.siteId || this.globals.siteId,
					addtocartSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('category', 'categoryAddtocart', payload);
				this.queueRequest(request);
			},
			clickThrough: (event: Payload<ClickthroughSchemaData>) => {
				const payload: CategoryClickthroughRequest = {
					siteId: event?.siteId || this.globals.siteId,
					clickthroughSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('category', 'categoryClickthrough', payload);
				this.sendRequests([request]);
			},
		},
		bundles: {
			render: (event: Payload<BundlesRenderSchemaData>) => {
				const payload: BundlesRenderRequest = {
					siteId: event?.siteId || this.globals.siteId,
					bundlesRenderSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('bundles', 'bundlesRender', payload);
				this.queueRequest(request);
			},
			impression: (event: Payload<BundlesImpressionSchemaData>) => {
				const payload: BundlesImpressionRequest = {
					siteId: event?.siteId || this.globals.siteId,
					bundlesImpressionSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('bundles', 'bundlesImpression', payload);
				this.queueRequest(request);
			},
			addToCart: (event: Payload<BundlesAddtocartSchemaData>) => {
				if (event.data.results) {
					this.storage.cart.add(event.data.results);
				}

				const payload: BundlesAddtocartRequest = {
					siteId: event?.siteId || this.globals.siteId,
					bundlesAddtocartSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('bundles', 'bundlesAddtocart', payload);
				this.queueRequest(request);
			},
			clickThrough: (event: Payload<BundlesClickthroughSchemaData>) => {
				const payload: BundlesClickthroughRequest = {
					siteId: event?.siteId || this.globals.siteId,
					bundlesClickthroughSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('bundles', 'bundlesClickthrough', payload);
				this.sendRequests([request]);
			},
		},
		chat: {
			impression: (event: Payload<ChatImpressionSchemaData>) => {
				const payload: ChatImpressionRequest = {
					siteId: event?.siteId || this.globals.siteId,
					chatImpressionSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('chat', 'chatImpression', payload);
				this.queueRequest(request);
			},
			addToCart: (event: Payload<ChatAddtocartSchemaData>) => {
				if (event.data.results) {
					this.storage.cart.add(event.data.results);
				}

				const payload: ChatAddtocartRequest = {
					siteId: event?.siteId || this.globals.siteId,
					chatAddtocartSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('chat', 'chatAddtocart', payload);
				this.queueRequest(request);
			},
			clickThrough: (event: Payload<ChatClickthroughSchemaData>) => {
				const payload: ChatClickthroughRequest = {
					siteId: event?.siteId || this.globals.siteId,
					chatClickthroughSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('chat', 'chatClickthrough', payload);
				this.sendRequests([request]);
			},
			feedback: (event: Payload<ChatFeedbackSchemaData>) => {
				const payload: ChatFeedbackRequest = {
					siteId: event?.siteId || this.globals.siteId,
					chatFeedbackSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('chat', 'chatFeedback', payload);
				this.sendRequests([request]);
			},
		},
		recommendations: {
			render: (event: Payload<RecommendationsRenderSchemaData>) => {
				const payload: RecommendationsRenderRequest = {
					siteId: event?.siteId || this.globals.siteId,
					recommendationsRenderSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('recommendations', 'recommendationsRender', payload);
				this.queueRequest(request);
			},
			impression: (event: Payload<RecommendationsImpressionSchemaData>) => {
				const payload: RecommendationsImpressionRequest = {
					siteId: event?.siteId || this.globals.siteId,
					recommendationsImpressionSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('recommendations', 'recommendationsImpression', payload);
				this.queueRequest(request);
			},
			addToCart: (event: Payload<RecommendationsAddtocartSchemaData>) => {
				if (event.data.results) {
					this.storage.cart.add(event.data.results);
				}

				const payload: RecommendationsAddtocartRequest = {
					siteId: event?.siteId || this.globals.siteId,
					recommendationsAddtocartSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('recommendations', 'recommendationsAddtocart', payload);
				this.queueRequest(request);
			},
			clickThrough: (event: Payload<RecommendationsClickthroughSchemaData>) => {
				const payload: RecommendationsClickthroughRequest = {
					siteId: event?.siteId || this.globals.siteId,
					recommendationsClickthroughSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('recommendations', 'recommendationsClickthrough', payload);
				this.sendRequests([request]);
			},
		},
		product: {
			pageView: (event: Payload<ProductPageviewSchemaData>) => {
				const siteId = event?.siteId || this.globals.siteId;
				const context = this.getContext();
				const item = event.data.result;

				// query string and hash are ignored so variant params (e.g. ?variant=) don't reset tracking, but SPA route changes do
				const pagePath = context.pageUrl.split(/[?#]/)[0];
				if (this.sentPageViews.pageLoadId !== context.pageLoadId || this.sentPageViews.pagePath !== pagePath) {
					this.sentPageViews = { pageLoadId: context.pageLoadId, pagePath, keys: new Set() };
				}

				// only send one pageView per unique variant per page load and path
				const pageViewKey = `${siteId}||${item.parentId}||${item.uid}||${item.sku || ''}`;
				if (!this.sentPageViews.keys.has(pageViewKey)) {
					this.sentPageViews.keys.add(pageViewKey);

					const payload: ProductPageviewRequest = {
						siteId,
						productPageviewSchema: {
							context,
							data: event.data,
						},
					};

					const request = this.createRequest('product', 'productPageview', payload);
					this.sendRequests([request]);
				}

				this.storage.viewed.add([item]);
			},
		},
		cart: {
			add: (event: Payload<CartSchemaData>) => {
				const data = {
					...event.data,
				};

				if (!data.cart) {
					if (data.results) {
						this.storage.cart.add(data.results);
					}
					data.cart = this.storage.cart.get();
				} else {
					this.storage.cart.set(data.cart);
				}

				const payload: CartAddRequest = {
					siteId: event?.siteId || this.globals.siteId,
					cartSchema: {
						context: this.getContext(),
						data,
					},
				};
				const request = this.createRequest('cart', 'cartAdd', payload);
				this.sendRequests([request]);
			},
			remove: (event: Payload<CartSchemaData>) => {
				const data = {
					...event.data,
				};
				if (!data.cart) {
					if (data.results) {
						this.storage.cart.remove(data.results);
					}
					data.cart = this.storage.cart.get();
				} else {
					this.storage.cart.set(data.cart);
				}

				const payload: CartRemoveRequest = {
					siteId: event?.siteId || this.globals.siteId,
					cartSchema: {
						context: this.getContext(),
						data,
					},
				};

				const request = this.createRequest('cart', 'cartRemove', payload);
				this.sendRequests([request]);
			},
		},
		order: {
			transaction: (event: Payload<OrderTransactionSchemaData>) => {
				const payload: OrderTransactionRequest = {
					siteId: event?.siteId || this.globals.siteId,
					orderTransactionSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('order', 'orderTransaction', payload);
				this.sendRequests([request]);
				this.storage.cart.clear();
			},
		},
		error: {
			shopifypixel: (event: Payload<LogSchemaData>) => {
				const payload: LogShopifypixelRequest = {
					siteId: event?.siteId || this.globals.siteId,
					logSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('error', 'logShopifypixel', payload);
				this.sendRequests([request]);
			},
			snap: (event: Payload<LogSchemaData>) => {
				const payload: LogSnapRequest = {
					siteId: event?.siteId || this.globals.siteId,
					logSchema: {
						context: this.getContext(),
						data: event.data,
					},
				};

				const request = this.createRequest('error', 'logSnap', payload);
				this.sendRequests([request]);
			},
		},
	};

	queueRequest(request: PayloadRequest): void {
		this.requests.push(request);

		clearTimeout(this.batchIntervalTimeout);
		this.batchIntervalTimeout = setTimeout(() => {
			this.processRequests();
		}, REQUEST_GROUPING_TIMEOUT);
	}

	updateContext(key: keyof Context, value: any): void {
		if (value === undefined) {
			return;
		}
		switch (key) {
			case USER_ID:
			case SESSION_ID:
			case SHOPPER_ID:
			case PAGE_LOAD_ID:
			case ATTRIBUTION:
				this[key] = value;
				break;
			case 'pageUrl':
				this.config.href = value;
				break;
			case 'userAgent':
				this.config.userAgent = value;
				break;
			case 'dev':
				if (['production', 'development'].includes(value)) this.mode = value;
				break;
			default:
				break;
		}
	}

	getContext(): Context {
		const context: Context = {
			userAgent: this.config.userAgent,
			timestamp: this.getTimestamp(),
			pageUrl: this.config.href || (typeof window !== 'undefined' && window.location.href) || '',
			userId: this.userId || this.getUserId(),
			sessionId: this.sessionId || this.getSessionId(),
			pageLoadId: this.pageLoadId,
			shopperId: this.shopperId || this.getShopperId(),
			initiator: this.initiator,
			dev: this.mode === 'development' ? true : undefined,
			attribution: this.attribution || this.getAttribution(),
		};
		if (this.currency.code) {
			context.currency = { ...this.currency };
		}
		return context;
	}

	private getStoredId(keyName: typeof USER_ID | typeof SESSION_ID, expiration: number): string {
		let uuid: string = '';
		let storedCookieValue: string = '';

		try {
			// try to get the value from the cookie
			storedCookieValue = this.getCookie(keyName);

			// try to get the value from the local storage
			// expiration is provided to getStoredId for a rolling expiration
			const data = this.getLocalStorageItem(keyName) as { timestamp: string; value: string };
			if (data.timestamp && new Date(data.timestamp).getTime() < Date.now() - expiration) {
				uuid = this.generateId();
				/**
				 * TODO: move this expiration to setLocalStorageItem at value level instead of data.value level and
				 * then create a new return type getLocalStorageItem with Product[], Item[],
				 *  AttributionInner[], and { timestamp: string; value: string }
				 */
				this.attribution = undefined;
			} else {
				uuid = data.value;
			}
		} catch {
			// noop - Either no value or failed to parse stored, create new id
		}
		const data = {
			value: storedCookieValue || uuid || this.generateId(),
			timestamp: this.getTimestamp(),
		};

		if (keyName === USER_ID) {
			this.userId = data.value;
		}
		if (keyName === SESSION_ID) {
			this.sessionId = data.value;
		}

		// set cookie
		this.setCookie(keyName, data.value, COOKIE_SAMESITE, EXPIRED_COOKIE, COOKIE_DOMAIN); // clear old subdomain cookie
		this.setCookie(keyName, data.value, COOKIE_SAMESITE, expiration); // attempt to store in cookie

		// set local storage
		try {
			this.setLocalStorageItem(keyName, data);
		} catch (e) {
			// failed to save value - storage may be disabled
			sendStorageError(e, this, keyName, data.value, this.globals.siteId);
		}

		return data.value;
	}

	public getPageLoadId(): string {
		if (this.pageLoadId) {
			return this.pageLoadId;
		}

		let pageLoadId = this.generateId();
		const pageLoadData = this.getLocalStorageItem<PageLoadData>(PAGE_LOAD_ID);
		const currentHref = this.config.href || (typeof window !== 'undefined' && window.location.href) || '';
		if (pageLoadData) {
			const { href, value, timestamp } = pageLoadData;
			if (href === currentHref && value && timestamp && new Date(timestamp).getTime() > Date.now() - PAGE_LOAD_ID_EXPIRATION) {
				pageLoadId = value;
			}
		}

		this.pageLoadId = pageLoadId;

		try {
			this.setLocalStorageItem(PAGE_LOAD_ID, { href: currentHref, value: pageLoadId, timestamp: this.getTimestamp() });
		} catch (e) {
			// failed to save value - storage may be disabled
			sendStorageError(e, this, PAGE_LOAD_ID, pageLoadId, this.globals.siteId);
		}

		return pageLoadId;
	}

	public getUserId(): string {
		return this.userId || this.getStoredId(USER_ID, MAX_EXPIRATION);
	}

	public getSessionId(): string {
		return this.sessionId || this.getStoredId(SESSION_ID, THIRTY_MINUTES);
	}

	public getShopperId(): string {
		try {
			// cookie value is always a string, but localstorage could be a number
			const cookieValue = this.getCookie(SHOPPER_ID);
			const storageValue = this.getLocalStorageItem(SHOPPER_ID) as string;

			// set the shopperId to the cookie value if it exists, otherwise use the local storage value and then convert to string if they exist
			const shopperId = cookieValue || (storageValue ? '' + storageValue : undefined);
			if (shopperId) {
				this.shopperId = shopperId;
			}
		} catch {
			// noop
		}

		return this.shopperId || '';
	}

	public setShopperId(shopperId: string): void {
		if (!shopperId) {
			return;
		}
		const existingShopperId = this.getShopperId();
		this.shopperId = '' + shopperId; // ensure string
		this.setCookie(SHOPPER_ID, this.shopperId, COOKIE_SAMESITE, MAX_EXPIRATION, COOKIE_DOMAIN);
		try {
			this.setLocalStorageItem(SHOPPER_ID, this.shopperId);
		} catch (e) {
			sendStorageError(e, this, SHOPPER_ID, this.shopperId, this.globals.siteId);
		}
		if (existingShopperId !== shopperId) {
			this.events.shopper.login({ data: { id: this.shopperId } });
			this._sendPreflight();
		}
	}

	private getAttribution(): AttributionInner[] | undefined {
		let attribution: AttributionInner[] = [];

		let urlAttribution: string | null = null;
		try {
			const url = new URL(this.config.href || (typeof window !== 'undefined' && window.location.href) || '');
			urlAttribution = url.searchParams.get('athos_attribution') || url.searchParams.get('ss_attribution');
		} catch {
			// noop - URL failed to parse empty url
		}

		const storedAttribution = this.getCookie(ATTRIBUTION) || (this.getLocalStorageItem(ATTRIBUTION) as AttributionInner[]);
		if (storedAttribution) {
			try {
				if (typeof storedAttribution === 'string') {
					// from cookie
					attribution = JSON.parse(storedAttribution) as AttributionInner[];
				} else if (Array.isArray(storedAttribution)) {
					attribution = storedAttribution;
				}
			} catch {
				// noop - failed to parse stored attribution
			}
		}

		if (urlAttribution) {
			try {
				const [type, id] = decodeURIComponent(urlAttribution).split(':');
				if (type && id && !attribution.find((attr) => attr.type === type && attr.id === id)) {
					attribution.unshift({ type, id });
				}
			} catch {
				// noop - failed to decode url attribution
			}
		}

		if (attribution.length) {
			const stringifiedAttribution = JSON.stringify(attribution);
			this.setCookie(ATTRIBUTION, stringifiedAttribution, COOKIE_SAMESITE, THIRTY_MINUTES, COOKIE_DOMAIN);
			try {
				this.setLocalStorageItem(ATTRIBUTION, attribution);
			} catch (e) {
				sendStorageError(e, this, ATTRIBUTION, stringifiedAttribution, this.globals.siteId);
			}
			this.attribution = attribution;
			return [...attribution];
		}
	}

	generateId(): string {
		return uuidv4();
	}

	getTimestamp(): string {
		return new Date().toISOString();
	}

	setCurrency(currency: Currency): void {
		if (currency && currency.code && this.currency?.code !== currency.code) {
			this.currency = currency;
		}
	}

	pageLoad(): string {
		this.pageLoadId = this.generateId();
		return this.pageLoadId;
	}

	// TODO: add resetSession method - clear cookies, local storage

	private createRequest(apiType: PayloadRequest['apiType'], endpoint: string, payload: any): PayloadRequest {
		const request: PayloadRequest = {
			apiType,
			endpoint,
			payload,
		};
		return request;
	}

	private getApiClient(apiType: PayloadRequest['apiType']): ApiMethodMap[typeof apiType] {
		return this.apis[apiType];
	}

	private sendRequests(requests: PayloadRequest[]): void {
		for (const request of requests) {
			const api = this.getApiClient(request.apiType);
			const apiMethod = request.endpoint;
			const initOverrides: InitOverrideFunction = async ({ init }) => {
				const headers = { ...init.headers, ...(this.config.requesters?.beacon?.headers || {}) };
				const isJSON = headers && 'Content-Type' in headers && headers['Content-Type'] === 'application/json';
				return {
					// Cypress intercepts does not support keepalive
					keepalive: this.mode === 'production' ? true : undefined,
					body: isJSON ? init.body : JSON.stringify(init.body),
					headers,
				};
			};

			// typing is difficult due to dynamic API and method call
			(api as any)[apiMethod as keyof typeof api](request.payload, initOverrides).catch((e: unknown) => {
				// noop - do not throw errors
				if (this.mode === 'development') {
					console.debug('Beacon: event request failed:', e);
				}
			});
		}
	}

	private processRequests(): void {
		const data = this.requests.reduce<{
			nonBatched: PayloadRequest[];
			batches: Record<string, PayloadRequest>;
		}>(
			(acc, request) => {
				let key = `${request.payload.siteId}||${request.endpoint}`;

				switch (request.endpoint) {
					case 'recommendationsAddtocart': {
						const recommendationsAddtocart = (request.payload as RecommendationsAddtocartRequest).recommendationsAddtocartSchema;
						key += additionalRequestKeys('recommendation', recommendationsAddtocart);
						appendResults(acc, key, 'recommendationsAddtocartSchema', request);
						break;
					}
					case 'recommendationsImpression': {
						const recommendationsImpression = (request.payload as RecommendationsImpressionRequest).recommendationsImpressionSchema;
						key += additionalRequestKeys('recommendation', recommendationsImpression);
						appendResults(acc, key, 'recommendationsImpressionSchema', request);
						break;
					}
					case 'bundlesAddtocart': {
						const bundlesAddtocart = (request.payload as BundlesAddtocartRequest).bundlesAddtocartSchema;
						key += additionalRequestKeys('bundle', bundlesAddtocart);
						appendResults(acc, key, 'bundlesAddtocartSchema', request);
						break;
					}
					case 'bundlesImpression': {
						const bundlesImpression = (request.payload as BundlesImpressionRequest).bundlesImpressionSchema;
						key += additionalRequestKeys('bundle', bundlesImpression);
						appendResults(acc, key, 'bundlesImpressionSchema', request);
						break;
					}
					case 'chatAddtocart': {
						const chatAddtocart = (request.payload as ChatAddtocartRequest).chatAddtocartSchema;
						key += additionalRequestKeys('chat', chatAddtocart);
						appendResults(acc, key, 'chatAddtocartSchema', request);
						break;
					}
					case 'chatImpression': {
						const chatImpression = (request.payload as ChatImpressionRequest).chatImpressionSchema;
						key += additionalRequestKeys('chat', chatImpression);
						appendResults(acc, key, 'chatImpressionSchema', request);
						break;
					}
					case 'searchAddtocart': {
						const searchAddtocart = (request.payload as SearchAddtocartRequest).addtocartSchema;
						key += additionalRequestKeys('search', searchAddtocart);
						appendResults(acc, key, 'addtocartSchema', request);
						break;
					}
					case 'searchImpression': {
						const searchImpression = (request.payload as SearchImpressionRequest).impressionSchema;
						key += additionalRequestKeys('search', searchImpression);
						appendResults(acc, key, 'impressionSchema', request);
						break;
					}
					case 'autocompleteAddtocart': {
						const autocompleteAddtocart = (request.payload as AutocompleteAddtocartRequest).addtocartSchema;
						key += additionalRequestKeys('autocomplete', autocompleteAddtocart);
						appendResults(acc, key, 'addtocartSchema', request);
						break;
					}
					case 'autocompleteImpression': {
						const autocompleteImpression = (request.payload as AutocompleteImpressionRequest).impressionSchema;
						key += additionalRequestKeys('autocomplete', autocompleteImpression);
						appendResults(acc, key, 'impressionSchema', request);
						break;
					}
					case 'categoryAddtocart': {
						const categoryAddtocart = (request.payload as CategoryAddtocartRequest).addtocartSchema;
						key += additionalRequestKeys('category', categoryAddtocart);
						appendResults(acc, key, 'addtocartSchema', request);
						break;
					}
					case 'categoryImpression': {
						const categoryImpression = (request.payload as CategoryImpressionRequest).impressionSchema;
						key += additionalRequestKeys('category', categoryImpression);
						appendResults(acc, key, 'impressionSchema', request);
						break;
					}
					case 'login': {
						const shopperLogin = (request.payload as LoginRequest).shopperLoginSchema;
						key += additionalRequestKeys('shopper', shopperLogin);
						appendResults(acc, key, 'shopperLoginSchema', request);
						break;
					}
					default: {
						// non-batched requests
						acc.nonBatched.push(request);
						break;
					}
				}

				return acc;
			},
			{
				nonBatched: [],
				batches: {},
			}
		);

		this.requests = [];

		// combine batches and non-batched requests
		const requestsToSend = Object.values(data.batches).reduce<PayloadRequest[]>((acc, batch) => {
			acc.push(batch);
			return acc;
		}, data.nonBatched);

		this.sendRequests(requestsToSend);
	}

	private _sendPreflight(): void {
		clearTimeout(this.preflightTimeout);
		this.preflightTimeout = setTimeout(() => {
			this.sendPreflight();
		}, PREFLIGHT_DEBOUNCE_TIMEOUT);
	}

	public sendPreflight(overrides?: PreflightOverrides): void {
		const userId = overrides?.userId || this.getUserId();
		const siteId = overrides?.siteId || this.globals.siteId;
		const shopper = overrides?.shopper || this.getShopperId();
		const cart = overrides?.cart || this.storage.cart.get();
		const lastViewed = overrides?.lastViewed || this.storage.viewed.get();
		const lastSearches = overrides?.lastSearches || this.getLastSearches(siteId);

		if (userId && typeof userId == 'string' && siteId) {
			const preflightParams: PreflightRequestModel = {
				userId,
				siteId,
			};

			if (shopper) {
				preflightParams.shopper = shopper;
			}
			if (cart.length) {
				preflightParams.cart = cart.map((item) => this.getProductId(item));
			}
			if (lastViewed.length) {
				preflightParams.lastViewed = lastViewed.map((item) => this.getProductId(item));
			}
			if (lastSearches.length) {
				preflightParams.lastSearches = lastSearches;
			}

			const domain = `${siteId}`.toLowerCase().startsWith('at') ? 'athoscommerce.net' : 'searchspring.io';
			const origin = this.config.requesters?.personalization?.origin || `https://${siteId}.a.${domain}`;
			const endpoint = `${origin}/v1/preflight`;

			if (this.config.apis?.fetch || typeof fetch !== 'undefined') {
				(this.config.apis?.fetch || fetch)(endpoint, {
					method: 'POST',
					headers: {
						'Content-Type': 'text/plain',
						...(this.config.requesters?.personalization?.headers || {}),
					},
					body: JSON.stringify(preflightParams),
					keepalive: true,
				}).catch((e: unknown) => {
					// noop - do not throw errors
					if (this.mode === 'development') {
						console.debug('Beacon: preflight request failed:', e);
					}
				});
			}
		}
	}

	public getLastSearches(siteId?: string): string[] {
		return this.storage.searched
			.get(siteId)
			.filter((item) => {
				const searchedAt = new Date(item.timestamp).getTime();
				return !isNaN(searchedAt) && searchedAt > Date.now() - MAX_SEARCHED_AGE;
			})
			.map((item) => item.query);
	}

	protected getProductId(product: Product | ProductPageviewSchemaDataResult): string {
		return `${product.sku || product.uid || ''}`.trim();
	}
}

export function appendResults(
	acc: {
		nonBatched: PayloadRequest[];
		batches: Record<string, PayloadRequest>;
	},
	key: string,
	schemaName: string,
	request: PayloadRequest
) {
	if (!acc.batches[key]) {
		// first request for this batch will contain context data
		acc.batches[key] = JSON.parse(JSON.stringify(request));
	} else {
		// append results
		const batchPayload = acc.batches[key].payload;
		const requestPayload = request.payload;
		const batchSchema = batchPayload[schemaName];
		const requestSchema = requestPayload[schemaName];

		if (requestSchema?.data?.results) {
			const results = batchSchema.data.results || [];
			const resultsToAdd = requestSchema.data.results;
			const newResults = [...results, ...resultsToAdd];
			batchSchema.data.results = newResults;
		}
		// also do this for banners
		if (requestSchema?.data?.banners) {
			const banners = batchSchema?.data?.banners || [];
			const bannersToAdd = requestSchema.data.banners;
			const newBanners = [...banners, ...bannersToAdd];
			batchSchema.data.banners = newBanners;
		}
	}
}

export function additionalRequestKeys(
	type: 'search' | 'autocomplete' | 'category' | 'recommendation' | 'bundle' | 'chat' | 'shopper',
	schema:
		| ImpressionSchema
		| RecommendationsImpressionSchema
		| RecommendationsAddtocartSchema
		| BundlesImpressionSchema
		| BundlesAddtocartSchema
		| ChatImpressionSchema
		| ChatAddtocartSchema
		| AddtocartSchema
		| ShopperLoginSchema
): string {
	let value = '';
	value += `||${schema.context.pageLoadId}`;
	value += `||${schema.context.sessionId}`;

	if ((schema as ChatImpressionSchema | ChatAddtocartSchema).data?.chatSessionId) {
		value += `||chatSessionId=${(schema as ChatImpressionSchema | ChatAddtocartSchema).data.chatSessionId}||responseId=${(schema as ChatImpressionSchema | ChatAddtocartSchema).data.responseId}`;
	} else if (
		(
			schema as
				| ImpressionSchema
				| RecommendationsImpressionSchema
				| RecommendationsAddtocartSchema
				| BundlesImpressionSchema
				| BundlesAddtocartSchema
				| AddtocartSchema
		).data?.responseId
	) {
		value += `||responseId=${(schema as ImpressionSchema | RecommendationsImpressionSchema | RecommendationsAddtocartSchema | BundlesImpressionSchema | BundlesAddtocartSchema | AddtocartSchema).data.responseId}`;
	} else if (type === 'shopper' && schema.context.shopperId) {
		value += `||shopperId=${schema.context.shopperId}`;
	}

	if (type === 'recommendation' || type === 'bundle') {
		value += `||tag=${(schema as RecommendationsImpressionSchema | RecommendationsAddtocartSchema | BundlesImpressionSchema | BundlesAddtocartSchema).data.tag}`;
	}

	return value;
}

export function getCookieRaw(name: string): string {
	if (typeof window !== 'undefined' && featureFlags.cookies) {
		const cookieName = name + '=';
		const cookiesList = window.document.cookie.split(';');

		for (let i = 0; i < cookiesList.length; i++) {
			let cookie = cookiesList[i];

			while (cookie.charAt(0) == ' ') {
				cookie = cookie.substring(1);
			}

			if (cookie.indexOf(cookieName) == 0) {
				return decodeURIComponent(cookie.substring(cookieName.length, cookie.length));
			}
		}
		return '';
	}
	return '';
}

function getKeysRead(keyName: keyof typeof STORAGE_KEYS, siteId: string): Array<string> {
	const keys = getKeyPair(keyName, siteId);
	if (siteId.trim().toLowerCase().startsWith('at')) {
		return [keys.primary, keys.legacy];
	}
	return [keys.legacy, keys.primary];
}

function getKeysWrite(keyName: keyof typeof STORAGE_KEYS, siteId: string): Array<string> {
	const keys = getKeyPair(keyName, siteId);
	if (siteId.trim().toLowerCase().startsWith('at')) {
		return [keys.primary];
	}
	return [keys.legacy];
}

function getKeyPair(keyName: keyof typeof STORAGE_KEYS, siteId: string): KeyPair {
	const keys = STORAGE_KEYS[keyName];
	if (keys.perSite) {
		return { primary: `${keys.primary}-${siteId}`, legacy: `${keys.legacy}-${siteId}` };
	}
	return keys;
}

function getSearchedSiteId(siteId: string | undefined, defaultSiteId: string): string {
	return `${siteId || defaultSiteId || ''}`.trim().toLowerCase();
}

function isSearchedQuery(item: unknown): item is SearchedQuery {
	return Boolean(item) && typeof (item as SearchedQuery).query === 'string' && typeof (item as SearchedQuery).timestamp === 'string';
}

function removeStorageItemsForKey(keyName: keyof typeof STORAGE_KEYS, siteId: string): void {
	const keys = getKeyPair(keyName, siteId);
	if (typeof window !== 'undefined') {
		window.localStorage?.removeItem(keys.primary);
		window.localStorage?.removeItem(keys.legacy);
	}
}

function sendStorageError(e: unknown, beacon: Beacon, keyName: keyof typeof STORAGE_KEYS, value: string, siteId: string) {
	if (e instanceof Error && e.name === 'QuotaExceededError') {
		const keys = getKeyPair(keyName, siteId);
		beacon.events.error.snap({
			data: {
				message: 'QuotaExceededError',
				details: {
					key: keys.legacy,
					keyPrimary: keys.primary,
					value,
				},
			},
		});
	}
}
