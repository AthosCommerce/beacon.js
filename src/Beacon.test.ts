import 'whatwg-fetch';
import {
	additionalRequestKeys,
	appendResults,
	Beacon,
	STORAGE_KEYS,
	PAGE_LOAD_ID_EXPIRATION,
	PayloadRequest,
	PREFLIGHT_DEBOUNCE_TIMEOUT,
	REQUEST_GROUPING_TIMEOUT,
	USER_ID,
} from './Beacon';
import { ChatFeedbackSchemaDataFeedbackEnum, Currency, ImpressionSchemaData, Product, ResultProductType } from './client';

const resetAllCookies = () => {
	const cookies = document.cookie.split(';');
	for (let i = 0; i < cookies.length; i++) {
		const cookie = cookies[i];
		const eqPos = cookie.indexOf('=');
		const name = eqPos > -1 ? cookie.substr(0, eqPos) : cookie;
		document.cookie = name + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT';
	}
};

// Helper to flush the microtask queue. Provides two microtask ticks:
// 1) async function invocation schedules a microtask, 2) await Promise.resolve() schedules another.
// This double-flush is needed for nested promise chains in the beacon code to fully resolve.
const flushPromises = async () => {
	await Promise.resolve();
};

// Mock localStorage - shared across all test suites to avoid Object.defineProperty conflicts
const localStorageMock = (() => {
	let store: Record<string, string> = {};
	return {
		getItem: jest.fn((key: string) => store[key] || null),
		setItem: jest.fn((key: string, value: string) => {
			store[key] = value.toString();
		}),
		removeItem: jest.fn((key: string) => {
			delete store[key];
		}),
		clear: jest.fn(() => {
			store = {};
		}),
	};
})();

Object.defineProperty(window, 'localStorage', {
	value: localStorageMock,
});

for (const { isAthos, siteId } of [
	{ isAthos: false, siteId: 'abc123' },
	{ isAthos: true, siteId: 'athos0' },
]) {
	// mocks fetch so beacon client does not make network requests
	jest.spyOn(global.window, 'fetch').mockImplementation(() => Promise.resolve({ status: 200, json: () => Promise.resolve({}) } as Response));

	describe(`Beacon ${isAthos ? 'Athos' : 'Searchspring'} Tests`, () => {
		let beacon: Beacon;
		const mockFetchApi = jest.fn().mockResolvedValue(Promise.resolve({ status: 200, json: () => Promise.resolve({}) }));
		const mockGlobals = { siteId };
		const storageArea = isAthos ? 'primary' : 'legacy';
		const preflightDomain = isAthos ? 'athoscommerce.net' : 'searchspring.io';
		const apiBasePath = isAthos ? 'analytics.athoscommerce.net' : 'analytics.searchspring.net';
		const mockConfig = {
			apis: {
				fetch: mockFetchApi,
			},
			requesters: {
				beacon: {
					headers: {
						'Content-Type': 'application/json',
					},
				},
			},
			mode: 'development' as const,
		};

		console.error = jest.fn();

		beforeEach(() => {
			jest.useFakeTimers();
			jest.clearAllMocks();
			resetAllCookies();
			localStorageMock.clear();
			beacon = new Beacon(mockGlobals, mockConfig);
		});

		describe('Constructor', () => {
			it('should create an instance with default values', () => {
				expect(beacon['globals']).toBe(mockGlobals);
				expect(beacon['config'].mode).toBe('development');
				expect(beacon['pageLoadId']).toStrictEqual(expect.any(String));
			});

			it('should throw an error if siteId is missing', () => {
				expect(() => new Beacon({} as any)).toThrow('Invalid config passed to tracker. The "siteId" attribute must be provided.');
			});
		});

		describe('Storage', () => {
			describe('Cart', () => {
				const multiQuantityTestProduct = { uid: 'multiQuantityText', parentId: 'multiQuantityParentText', qty: 3, price: 10 };
				const mockProducts: Product[] = [
					{ uid: 'productUid1', parentId: 'productparentId1', sku: 'productSku1', qty: 1, price: 9.99 },
					{ uid: 'productUid2', parentId: 'productparentId2', sku: 'productSku2', qty: 2, price: 10.99 },
					{ uid: 'productUid3', parentId: 'productparentId3', sku: 'productSku3', qty: 3, price: 0 },
					{ uid: 'productUid4', parentId: 'productparentId4', qty: 3, price: 0 },
					multiQuantityTestProduct,
				];

				it('supports legacy key cart products', () => {
					expect(localStorageMock.getItem(STORAGE_KEYS.cartProducts.primary)).toBe(null);

					localStorageMock.setItem(STORAGE_KEYS.cartProducts.legacy, JSON.stringify({ value: mockProducts }));

					const cart = beacon.storage.cart.get();
					expect(cart).toEqual(mockProducts);
				});

				it('supports primary key cart products', () => {
					expect(localStorageMock.getItem(STORAGE_KEYS.cartProducts.legacy)).toBe(null);

					localStorageMock.setItem(STORAGE_KEYS.cartProducts.primary, JSON.stringify({ value: mockProducts }));

					const cart = beacon.storage.cart.get();
					expect(cart).toEqual(mockProducts);
				});

				it('favors primary key', () => {
					localStorageMock.setItem(STORAGE_KEYS.cartProducts.primary, JSON.stringify({ value: isAthos ? mockProducts : [] }));
					localStorageMock.setItem(STORAGE_KEYS.cartProducts.legacy, JSON.stringify({ value: isAthos ? [] : mockProducts }));

					const cart = beacon.storage.cart.get();
					expect(cart).toEqual(mockProducts);
				});

				it('can set and get cart products', () => {
					beacon.storage.cart.set(mockProducts);

					// beacon cart getter
					const cartData = beacon.storage.cart.get();
					expect(cartData).toEqual(mockProducts);

					// cookie contains cart data (both primary and legacy keys)
					const encodedCartCookie = encodeURIComponent(mockProducts.map((product) => product.sku || product.uid).join(','));
					expect(global.document.cookie).toContain(`${STORAGE_KEYS.cartProducts[storageArea]}=${encodedCartCookie}`);

					// localStorage contains cart data (both primary and legacy keys)
					expect(localStorageMock.setItem).toHaveBeenCalled();
					expect(localStorageMock.getItem(STORAGE_KEYS.cartProducts[storageArea])).toBe(JSON.stringify({ value: mockProducts }));

					// can add to existing cart data and should be at the front
					const product = { uid: 'productUid5', parentId: 'productparentId5', sku: 'productSku5', qty: 1, price: 9.99 };
					beacon.storage.cart.add([product]);

					const updatedCartData = beacon.storage.cart.get();
					expect(updatedCartData).toEqual([product, ...mockProducts]);

					// can remove from cart data
					beacon.storage.cart.remove([product]);
					const removedCartData = beacon.storage.cart.get();
					expect(removedCartData).toEqual(mockProducts);

					// can decrease quantity from existing cart data
					const decreaseQuantityBy = 2;
					expect(multiQuantityTestProduct.qty).toBeGreaterThan(decreaseQuantityBy);
					beacon.storage.cart.remove([{ ...multiQuantityTestProduct, qty: decreaseQuantityBy }]);

					const removedSingleQuantityCartData = beacon.storage.cart.get();
					expect(removedSingleQuantityCartData).toEqual([
						...mockProducts.filter((p) => p.uid !== multiQuantityTestProduct.uid),
						{
							...multiQuantityTestProduct,
							qty: multiQuantityTestProduct.qty - decreaseQuantityBy,
						},
					]);

					// can add to existing cart data and should be at the front
					const product2 = { uid: 'productUid6', parentId: 'productparentId6', sku: 'productSku6', qty: 1, price: 9.99 };
					beacon.storage.cart.add([product2]);
					const addedCartData = beacon.storage.cart.get();
					expect(addedCartData).toEqual([product2, ...removedSingleQuantityCartData]);

					// can add quantity to existing sku in cart data
					const increaseQuantityBy = 2;
					const product3 = { ...product2, qty: increaseQuantityBy };
					beacon.storage.cart.add([product3]);
					const increasedCartData = beacon.storage.cart.get();
					expect(increasedCartData).toEqual([{ ...product2, qty: product2.qty + increaseQuantityBy }, ...removedSingleQuantityCartData]);

					// can clear cart data
					beacon.storage.cart.clear();
					const clearedCartData = beacon.storage.cart.get();
					expect(clearedCartData).toEqual([]);
					expect(global.document.cookie).toContain(`${STORAGE_KEYS.cartProducts[storageArea]}=`);
					expect(localStorageMock.getItem(STORAGE_KEYS.cartProducts[storageArea])).toBe(JSON.stringify({ value: [] }));
				});
			});
			describe('Viewed', () => {
				const parent1VariantA = { uid: 'parent1VariantA', parentId: 'parent1', sku: 'parent1SkuA' };
				const parent1VariantB = { uid: 'parent1VariantB', parentId: 'parent1', sku: 'parent1SkuB' };
				const parent2VariantA = { uid: 'parent2VariantA', parentId: 'parent2', sku: 'parent2SkuA' };

				it('adds viewed products to the front', () => {
					beacon.storage.viewed.add([parent1VariantA]);
					beacon.storage.viewed.add([parent2VariantA]);

					expect(beacon.storage.viewed.get()).toStrictEqual([parent2VariantA, parent1VariantA]);
				});

				it('keeps one entry per parent, replacing it with the latest variant and moving it to the front', () => {
					beacon.storage.viewed.add([parent1VariantA]);
					beacon.storage.viewed.add([parent2VariantA]);
					beacon.storage.viewed.add([parent1VariantB]);

					expect(beacon.storage.viewed.get()).toStrictEqual([parent1VariantB, parent2VariantA]);
				});

				it('keeps only the last variant of a parent when multiple are added at once', () => {
					beacon.storage.viewed.add([parent1VariantA, parent2VariantA, parent1VariantB]);

					expect(beacon.storage.viewed.get()).toStrictEqual([parent1VariantB, parent2VariantA]);
				});

				it('does not keep the same product under multiple parents', () => {
					const sameVariantOtherParent = { ...parent1VariantA, parentId: 'parent3' };

					beacon.storage.viewed.add([parent1VariantA]);
					beacon.storage.viewed.add([sameVariantOtherParent]);

					expect(beacon.storage.viewed.get()).toStrictEqual([sameVariantOtherParent]);
				});

				it('removes every stored variant of a parent', () => {
					const parent1VariantC = { uid: 'parent1VariantC', parentId: 'parent1', sku: 'parent1SkuC' };
					localStorageMock.setItem(
						STORAGE_KEYS.viewedProducts[storageArea],
						JSON.stringify({ value: [parent1VariantA, parent1VariantB, parent2VariantA] })
					);

					beacon.storage.viewed.add([parent1VariantC]);

					expect(beacon.storage.viewed.get()).toStrictEqual([parent1VariantC, parent2VariantA]);
				});

				it('keeps only the first entry per parent and product when set directly', () => {
					const sameVariantOtherParent = { ...parent2VariantA, parentId: 'parent3' };

					beacon.storage.viewed.set([parent1VariantB, parent2VariantA, parent1VariantA, sameVariantOtherParent]);

					expect(beacon.storage.viewed.get()).toStrictEqual([parent1VariantB, parent2VariantA]);
				});

				it('does not merge different products without a parentId (sku-only views)', () => {
					const skuOnlyA = { uid: 'skuOnlyA', parentId: '', sku: 'skuOnlyA' };
					const skuOnlyB = { uid: 'skuOnlyB', parentId: '', sku: 'skuOnlyB' };

					beacon.storage.viewed.add([skuOnlyA]);
					beacon.storage.viewed.add([skuOnlyB]);
					beacon.storage.viewed.add([parent1VariantA]);
					beacon.storage.viewed.add([skuOnlyA]);

					expect(beacon.storage.viewed.get()).toStrictEqual([skuOnlyA, parent1VariantA, skuOnlyB]);
				});

				it('does not merge different products on an empty product id', () => {
					const noIdA = { uid: '', parentId: 'parent1' };
					const noIdB = { uid: '', parentId: 'parent2' };

					beacon.storage.viewed.add([noIdA]);
					beacon.storage.viewed.add([noIdB]);

					expect(beacon.storage.viewed.get()).toStrictEqual([noIdB, noIdA]);
				});

				it('replaces legacy cookie entries for the same product', () => {
					global.document.cookie = `${STORAGE_KEYS.viewedProducts[storageArea]}=${parent1VariantA.sku},${parent2VariantA.sku}`;

					beacon.storage.viewed.add([parent1VariantA]);

					expect(beacon.storage.viewed.get()).toStrictEqual([
						parent1VariantA,
						{ uid: parent2VariantA.sku, parentId: parent2VariantA.sku, sku: parent2VariantA.sku },
					]);
				});
			});

			describe('Searched', () => {
				const timestamp = '2026-09-23T14:00:00.000Z';
				const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
				const searchedQueriesKey = isAthos ? 'athosSearchedQueries-athos0' : 'ssSearchedQueries-abc123';
				const readStored = () => JSON.parse(localStorageMock.getItem(searchedQueriesKey) || '{}').value;
				const getQueries = (siteId?: string) => beacon.storage.searched.get(siteId).map((item) => item.query);

				beforeEach(() => {
					jest.setSystemTime(new Date(timestamp));
				});

				it('returns an empty array when nothing has been searched', () => {
					expect(beacon.storage.searched.get()).toEqual([]);
				});

				it('can add searched queries and returns them most recent first with their timestamp', () => {
					beacon.storage.searched.add(['shoes']);
					beacon.storage.searched.add(['boots']);

					expect(beacon.storage.searched.get()).toEqual([
						{ query: 'boots', timestamp },
						{ query: 'shoes', timestamp },
					]);
				});

				it('adds several queries keeping the first as the most recent', () => {
					beacon.storage.searched.add(['boots']);
					beacon.storage.searched.add(['hats', 'gloves']);

					expect(getQueries()).toEqual(['hats', 'gloves', 'boots']);
				});

				it('stores each query with an ISO timestamp', () => {
					beacon.storage.searched.add(['shoes']);

					expect(localStorageMock.getItem(searchedQueriesKey)).toBe(JSON.stringify({ value: [{ query: 'shoes', timestamp }] }));
				});

				it('stores and returns queries containing special characters unchanged', () => {
					const query = 'red & blue, 50% off / "sale"';
					beacon.storage.searched.add([query]);

					expect(readStored()[0].query).toBe(query);
					expect(getQueries()).toEqual([query]);
				});

				it('moves an existing query to the front with a new timestamp when searched again (case insensitive)', () => {
					beacon.storage.searched.add(['shoes']);
					beacon.storage.searched.add(['boots']);
					const laterTimestamp = '2026-09-24T14:00:00.000Z';
					jest.setSystemTime(new Date(laterTimestamp));
					beacon.storage.searched.add(['Shoes']);

					expect(beacon.storage.searched.get()).toEqual([
						{ query: 'Shoes', timestamp: laterTimestamp },
						{ query: 'boots', timestamp },
					]);
				});

				it('trims queries and ignores empty queries', () => {
					beacon.storage.searched.add(['  shoes  ', '', '   ']);

					expect(getQueries()).toEqual(['shoes']);
				});

				it('limits stored queries to the 10 most recent', () => {
					for (let i = 1; i <= 12; i++) {
						beacon.storage.searched.add([`query${i}`]);
					}

					const searched = getQueries();
					expect(searched).toHaveLength(10);
					expect(searched[0]).toBe('query12');
					expect(searched[9]).toBe('query3');
				});

				it('can set searched queries directly', () => {
					const items = [
						{ query: 'hats', timestamp },
						{ query: 'gloves', timestamp: daysAgo(3) },
					];
					beacon.storage.searched.set(items);

					expect(beacon.storage.searched.get()).toEqual(items);
					expect(readStored()).toEqual(items);
				});

				it('de-duplicates queries (case insensitive) keeping the first occurrence when set directly', () => {
					beacon.storage.searched.set(['Boots', ' boots ', 'shoes', 'SHOES', 'hats'].map((query) => ({ query, timestamp })));

					expect(getQueries()).toEqual(['Boots', 'shoes', 'hats']);
				});

				it('can clear searched queries', () => {
					beacon.storage.searched.add(['shoes']);
					beacon.storage.searched.clear();

					expect(beacon.storage.searched.get()).toEqual([]);
					expect(localStorageMock.getItem(searchedQueriesKey)).toBe(JSON.stringify({ value: [] }));
				});

				it('can remove searched queries case insensitively', () => {
					beacon.storage.searched.add(['shoes', 'Boots', 'hats']);

					beacon.storage.searched.remove(['boots', ' HATS ']);

					expect(beacon.storage.searched.get()).toEqual([{ query: 'shoes', timestamp }]);
				});

				it('does not write to storage when removing a query that was not searched', () => {
					beacon.storage.searched.add(['shoes']);
					localStorageMock.setItem.mockClear();

					beacon.storage.searched.remove(['boots']);

					expect(localStorageMock.setItem).not.toHaveBeenCalled();
					expect(getQueries()).toEqual(['shoes']);
				});

				it('sends a preflight request with the remaining queries when a query is removed', async () => {
					beacon.storage.searched.add(['shoes', 'boots']);
					jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
					await flushPromises();
					mockFetchApi.mockClear();

					beacon.storage.searched.remove(['boots']);
					jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
					await flushPromises();

					expect(mockFetchApi).toHaveBeenCalledWith(
						expect.stringContaining('/v1/preflight'),
						expect.objectContaining({ body: expect.stringContaining('"lastSearches":["shoes"]') })
					);
				});

				it('keeps queries older than 2 weeks in storage', () => {
					const expired = { query: 'boots', timestamp: daysAgo(15) };
					localStorageMock.setItem(searchedQueriesKey, JSON.stringify({ value: [expired] }));

					beacon.storage.searched.add(['shoes']);

					expect(beacon.storage.searched.get()).toEqual([{ query: 'shoes', timestamp }, expired]);
				});

				it('keeps the original timestamp of existing queries when another query is added', () => {
					const existing = { query: 'boots', timestamp: daysAgo(3) };
					localStorageMock.setItem(searchedQueriesKey, JSON.stringify({ value: [existing] }));

					beacon.storage.searched.add(['shoes']);

					expect(readStored()).toEqual([{ query: 'shoes', timestamp }, existing]);
				});

				it('ignores malformed stored entries', () => {
					const valid = { query: 'shoes', timestamp };
					localStorageMock.setItem(
						searchedQueriesKey,
						JSON.stringify({
							value: [valid, { query: 123, timestamp }, { query: 'gloves' }, { value: 'hats', timestamp }, 'boots', null],
						})
					);

					expect(beacon.storage.searched.get()).toEqual([valid]);
				});

				it('sends a preflight request when searched queries change', async () => {
					beacon.storage.searched.add(['shoes']);

					jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
					await flushPromises();

					expect(mockFetchApi).toHaveBeenCalledWith(expect.stringContaining('/v1/preflight'), expect.any(Object));
				});

				it('does not send a preflight request when searched queries are unchanged', async () => {
					beacon.storage.searched.add(['shoes']);
					jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
					await flushPromises();
					mockFetchApi.mockClear();

					beacon.storage.searched.set(beacon.storage.searched.get());
					jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
					await flushPromises();

					expect(mockFetchApi).not.toHaveBeenCalledWith(expect.stringContaining('/v1/preflight'), expect.any(Object));
				});

				it('does not send a preflight request when the most recent query is searched again', async () => {
					beacon.storage.searched.add(['shoes']);
					jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
					await flushPromises();
					mockFetchApi.mockClear();

					jest.setSystemTime(new Date('2026-09-24T14:00:00.000Z'));
					beacon.storage.searched.add(['shoes']);
					jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
					await flushPromises();

					expect(mockFetchApi).not.toHaveBeenCalledWith(expect.stringContaining('/v1/preflight'), expect.any(Object));
				});

				it('sends a preflight request when a query older than 2 weeks is searched again', async () => {
					localStorageMock.setItem(searchedQueriesKey, JSON.stringify({ value: [{ query: 'shoes', timestamp: daysAgo(15) }] }));

					beacon.storage.searched.add(['shoes']);
					jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
					await flushPromises();

					expect(mockFetchApi).toHaveBeenCalledWith(expect.stringContaining('/v1/preflight'), expect.any(Object));
				});

				it('does not send a preflight request when storing the queries fails', async () => {
					const quotaError = new Error('quota exceeded');
					quotaError.name = 'QuotaExceededError';
					localStorageMock.setItem.mockImplementationOnce(() => {
						throw quotaError;
					});
					const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

					beacon.storage.searched.add(['shoes']);
					jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
					await flushPromises();

					expect(beacon.storage.searched.get()).toEqual([]);
					expect(mockFetchApi).not.toHaveBeenCalledWith(expect.stringContaining('/v1/preflight'), expect.any(Object));
					warnSpy.mockRestore();
				});

				it('stores queries under a key namespaced by the beacon siteId', () => {
					beacon.storage.searched.add(['shoes']);

					expect(readStored()).toEqual([{ query: 'shoes', timestamp }]);
					expect(localStorageMock.getItem(STORAGE_KEYS.searchedQueries.primary)).toBeNull();
					expect(localStorageMock.getItem(STORAGE_KEYS.searchedQueries.legacy)).toBeNull();
				});

				it('keeps queries for each siteId separate', () => {
					beacon.storage.searched.add(['boots'], 'other1');
					beacon.storage.searched.add(['shoes']);

					expect(getQueries()).toEqual(['shoes']);
					expect(getQueries('other1')).toEqual(['boots']);
				});

				it('normalizes the siteId used to namespace queries', () => {
					beacon.storage.searched.add(['boots'], ' OTHER1 ');

					expect(getQueries('other1')).toEqual(['boots']);
					expect(localStorageMock.getItem('ssSearchedQueries-other1')).not.toBeNull();
				});

				it('picks the athos or legacy key from the namespaced siteId', () => {
					beacon.storage.searched.add(['boots'], 'atother');
					beacon.storage.searched.add(['shoes'], 'ssother');

					expect(JSON.parse(localStorageMock.getItem('athosSearchedQueries-atother') || '{}').value[0].query).toBe('boots');
					expect(JSON.parse(localStorageMock.getItem('ssSearchedQueries-ssother') || '{}').value[0].query).toBe('shoes');
				});

				it('only sets and clears queries for the given siteId', () => {
					beacon.storage.searched.set(
						['boots', 'hats'].map((query) => ({ query, timestamp })),
						'other1'
					);
					beacon.storage.searched.add(['shoes']);

					beacon.storage.searched.clear('other1');

					expect(getQueries('other1')).toEqual([]);
					expect(getQueries()).toEqual(['shoes']);
				});

				it('only removes queries for the given siteId', () => {
					beacon.storage.searched.add(['boots'], 'other1');
					beacon.storage.searched.add(['boots']);

					beacon.storage.searched.remove(['boots'], 'other1');

					expect(getQueries('other1')).toEqual([]);
					expect(getQueries()).toEqual(['boots']);
				});

				it('uses the same queries for the beacon siteId whether or not it is passed', () => {
					const upperCaseSiteId = siteId.toUpperCase();
					const upperCaseBeacon = new Beacon({ siteId: upperCaseSiteId }, mockConfig);

					upperCaseBeacon.storage.searched.add(['boots'], upperCaseSiteId);
					upperCaseBeacon.storage.searched.add(['shoes']);

					expect(upperCaseBeacon.getLastSearches()).toEqual(['shoes', 'boots']);
					expect(upperCaseBeacon.getLastSearches(upperCaseSiteId)).toEqual(['shoes', 'boots']);
				});

				it('sends a preflight request when queries change for the beacon siteId passed in a different case', async () => {
					const upperCaseSiteId = siteId.toUpperCase();
					const upperCaseBeacon = new Beacon({ siteId: upperCaseSiteId }, mockConfig);
					jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
					await flushPromises();
					mockFetchApi.mockClear();

					upperCaseBeacon.storage.searched.add(['boots'], siteId);
					jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
					await flushPromises();

					expect(mockFetchApi).toHaveBeenCalledWith(
						expect.stringContaining('/v1/preflight'),
						expect.objectContaining({ body: expect.stringContaining('"lastSearches":["boots"]') })
					);
				});

				it('does not send a preflight request when queries change for another siteId', async () => {
					beacon.storage.searched.add(['boots'], 'other1');

					jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
					await flushPromises();

					expect(mockFetchApi).not.toHaveBeenCalledWith(expect.stringContaining('/v1/preflight'), expect.any(Object));
				});

				it('reports the namespaced key when storage quota is exceeded', () => {
					const quotaError = new Error('quota exceeded');
					quotaError.name = 'QuotaExceededError';
					localStorageMock.setItem.mockImplementationOnce(() => {
						throw quotaError;
					});
					const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
					const errorSpy = jest.spyOn(beacon.events.error, 'snap');

					beacon.storage.searched.add(['boots'], 'other1');

					expect(errorSpy).toHaveBeenCalledWith({
						data: {
							message: 'QuotaExceededError',
							details: {
								key: 'ssSearchedQueries-other1',
								keyPrimary: 'athosSearchedQueries-other1',
								value: expect.stringContaining('boots'),
							},
						},
					});
					warnSpy.mockRestore();
				});

				describe('getLastSearches', () => {
					it('returns the queries searched within the past 2 weeks, most recent first', () => {
						localStorageMock.setItem(
							searchedQueriesKey,
							JSON.stringify({
								value: [
									{ query: 'shoes', timestamp: daysAgo(1) },
									{ query: 'hats', timestamp: daysAgo(13) },
									{ query: 'boots', timestamp: daysAgo(15) },
								],
							})
						);

						expect(beacon.getLastSearches()).toEqual(['shoes', 'hats']);
					});

					it('ignores queries with an invalid timestamp', () => {
						localStorageMock.setItem(
							searchedQueriesKey,
							JSON.stringify({
								value: [
									{ query: 'shoes', timestamp },
									{ query: 'hats', timestamp: 'not-a-date' },
								],
							})
						);

						expect(beacon.getLastSearches()).toEqual(['shoes']);
					});

					it('returns the queries of the given siteId', () => {
						beacon.storage.searched.add(['boots'], 'other1');
						beacon.storage.searched.add(['shoes']);

						expect(beacon.getLastSearches('other1')).toEqual(['boots']);
					});
				});
			});
			describe('Methods', () => {
				it('can getStoredId', async () => {
					// must use real timers with cookie expiration
					jest.useRealTimers();

					const id1 = beacon['getStoredId'](USER_ID, 0);
					expect(id1).toStrictEqual(expect.any(String));

					await new Promise((resolve) => setTimeout(resolve, 101)); // wait for timestamp to change

					const id2 = beacon['getStoredId'](USER_ID, 0);
					expect(id2).toStrictEqual(expect.any(String));
					expect(id1).toBe(id2);
				});

				it('can get new id with getStoredId when expired', async () => {
					// must use real timers with cookie expiration
					jest.useRealTimers();

					const expiration = 100;
					const id1 = beacon['getStoredId'](USER_ID, expiration);
					expect(id1).toStrictEqual(expect.any(String));

					await new Promise((resolve) => setTimeout(resolve, expiration / 2));

					const id2 = beacon['getStoredId'](USER_ID, expiration);
					expect(id2).toStrictEqual(expect.any(String));
					expect(id1).toBe(id2);

					await new Promise((resolve) => setTimeout(resolve, expiration + 100));

					const id3 = beacon['getStoredId'](USER_ID, expiration);
					expect(id3).toStrictEqual(expect.any(String));
					expect(id3).not.toBe(id2);
				});

				it('can getPageLoadId', async () => {
					localStorageMock.clear(); // clear storage again due to reinstantiating beacon
					const href = 'test-href';
					beacon = new Beacon(mockGlobals, {
						...mockConfig,
						href,
					});
					const pageLoadId1 = beacon.getPageLoadId();
					expect(pageLoadId1).toStrictEqual(expect.any(String));

					jest.advanceTimersByTime(100);

					// should return the same id
					const pageLoadId2 = beacon.getPageLoadId();
					expect(pageLoadId2).toStrictEqual(pageLoadId1);

					// should save generated id to storage
					const stored = localStorageMock.getItem(STORAGE_KEYS.pageLoadId[storageArea]) || '{}';
					expect(JSON.parse(stored)).toStrictEqual({
						value: {
							href,
							value: pageLoadId1,
							timestamp: expect.any(String),
						},
					});
				});

				it('can getPageLoadId from storage', async () => {
					localStorageMock.clear(); // clear stale data from beforeEach beacon construction
					const stored = { href: 'test-href', value: 'test-value', timestamp: beacon.getTimestamp() };
					localStorageMock.setItem(STORAGE_KEYS.pageLoadId[storageArea], JSON.stringify({ value: stored }));

					jest.advanceTimersByTime(100); // wait for timestamp to change
					// reconstruct beacon due to pageLoadId being created in constructor
					beacon = new Beacon(mockGlobals, {
						...mockConfig,
						href: stored.href,
					});
					expect(beacon['config'].href).toStrictEqual(stored.href);
					expect(beacon['pageLoadId']).toStrictEqual(stored.value);

					// stored value shouldn't change - timestamp should be different
					const stored2 = localStorageMock.getItem(STORAGE_KEYS.pageLoadId[storageArea]) || '{}';
					expect(JSON.parse(stored2)).toStrictEqual({
						value: {
							href: stored.href,
							value: stored.value,
							timestamp: expect.any(String),
						},
					});
					expect(JSON.parse(stored2).value.value).toBe(stored.value);
					expect(JSON.parse(stored2).value.timestamp).not.toBe(stored.timestamp);
				});

				it('does not get expired pageLoadId from storage', async () => {
					localStorageMock.clear();
					const stored = { href: 'test-href', value: 'test-value', timestamp: beacon.getTimestamp() };

					localStorageMock.setItem(STORAGE_KEYS.pageLoadId[storageArea], JSON.stringify({ value: stored }));

					jest.advanceTimersByTime(PAGE_LOAD_ID_EXPIRATION + 10);

					// reconstruct beacon due to pageLoadId being created in constructor
					beacon = new Beacon(mockGlobals, {
						...mockConfig,
						href: stored.href,
					});
					expect(beacon['config'].href).toStrictEqual(stored.href);
					expect(beacon['pageLoadId']).not.toBe(stored.value);
					expect(beacon['pageLoadId']).toStrictEqual(expect.any(String));

					// should save new id to storage
					const stored2 = localStorageMock.getItem(STORAGE_KEYS.pageLoadId[storageArea]) || '{}';

					expect(JSON.parse(stored2)).toStrictEqual({
						value: {
							href: stored.href,
							value: expect.any(String),
							timestamp: expect.any(String),
						},
					});
					expect(JSON.parse(stored2).value.value).not.toBe(stored.value);
					expect(JSON.parse(stored2).value.timestamp).not.toBe(stored.timestamp);
				});
			});
		});

		describe('Beacon methods', () => {
			it('can getContext', () => {
				const context = beacon.getContext();
				expect(context).toEqual({
					userId: expect.any(String),
					sessionId: expect.any(String),
					shopperId: expect.any(String),
					pageLoadId: expect.any(String),
					timestamp: expect.any(String),
					pageUrl: expect.any(String),
					initiator: expect.any(String),
					attribution: undefined,
					userAgent: undefined,
					currency: undefined,
					dev: true,
				});
			});

			it('can persist getContext values', async () => {
				// recreate beacon to contain attribution
				const type = 'attr_type';
				const id = 'attr_value';
				const href = `https://www.example.com/test.html?ss_attribution=${type}:${id}`;
				beacon = new Beacon(mockGlobals, { ...mockConfig, href });

				beacon.setShopperId('test-shopper-id');
				beacon.setCurrency({ code: 'EUR' });

				const context1 = beacon.getContext();
				jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);

				await flushPromises();
				const context2 = beacon.getContext();

				expect(context1.userId).toBe(context2.userId);
				expect(context1.sessionId).toBe(context2.sessionId);
				expect(context1.shopperId).toBe(context2.shopperId);
				expect(context1.pageLoadId).toBe(context2.pageLoadId);
				expect(context1.pageUrl).toBe(context2.pageUrl);
				expect(context1.initiator).toBe(context2.initiator);
				expect(context1.userAgent).toBe(context2.userAgent);
				expect(context1.currency).toStrictEqual(context2.currency);
				expect(context1.attribution).toStrictEqual(context2.attribution);

				// should be different timestamps
				expect(context1.timestamp).not.toBe(context2.timestamp);
			});

			it('can setShopperId and getShopperId', async () => {
				// context should not have shopperId initially
				const context = beacon.getContext();
				expect(context.shopperId).toEqual('');

				// storage should not have shopperId initially
				const emptyStoredShopperId = beacon.getShopperId();
				expect(emptyStoredShopperId).toEqual('');

				// set shopperId
				const shopperId = 'test-shopper-id';
				beacon.setShopperId(shopperId);
				jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);

				await flushPromises();

				// should be stored
				const storedShopperId = beacon.getShopperId();
				expect(storedShopperId).toEqual(shopperId);

				// should be on context
				const updatedContext = beacon.getContext();
				expect(updatedContext.shopperId).toEqual(shopperId);
			});

			it('can setCurrency', () => {
				// context should not have currency initially
				const context = beacon.getContext();
				expect(context.currency).toBeUndefined();
				expect(beacon['currency']).toStrictEqual({ code: '' });

				// set currency
				const currency: Currency = { code: 'EUR' };
				beacon.setCurrency(currency);

				// should be stored on class property
				expect(beacon['currency']).toStrictEqual(currency);

				// should be on context
				const updatedContext = beacon.getContext();
				expect(updatedContext.currency).toStrictEqual(currency);
			});

			it('can getAttribution', () => {
				// context should not have currency initially
				const context = beacon.getContext();
				expect(context.attribution).toBeUndefined();

				// unable to mock url in jest, using config.href instead
				const type = 'attr_type';
				const id = 'attr_value';
				const href = `https://www.example.com/test.html?ss_attribution=${type}:${id}`;
				beacon = new Beacon(mockGlobals, { ...mockConfig, href });

				const attribution = beacon['getAttribution']();
				expect(attribution).toStrictEqual([{ type, id }]);

				// should be on context
				const updatedContext = beacon.getContext();
				expect(updatedContext.attribution).toStrictEqual([{ type, id }]);

				// get persisted attribution
				const beacon2 = new Beacon(mockGlobals, mockConfig);
				const attribution2 = beacon2['getAttribution']();
				expect(attribution2).toStrictEqual([{ type, id }]);
			});
		});

		describe(`${preflightDomain} domain tests`, () => {
			it(`can switch siteIds to ${preflightDomain}`, async () => {
				const beacon = new Beacon(mockGlobals, mockConfig);
				const basePath = apiBasePath;
				expect(beacon['apis'].shopper['configuration'].basePath).toContain(basePath);
				expect(beacon['apis'].autocomplete['configuration'].basePath).toContain(basePath);
				expect(beacon['apis'].search['configuration'].basePath).toContain(basePath);
				expect(beacon['apis'].category['configuration'].basePath).toContain(basePath);
				expect(beacon['apis'].recommendations['configuration'].basePath).toContain(basePath);
				expect(beacon['apis'].bundles['configuration'].basePath).toContain(basePath);
				expect(beacon['apis'].chat['configuration'].basePath).toContain(basePath);
				expect(beacon['apis'].product['configuration'].basePath).toContain(basePath);
				expect(beacon['apis'].cart['configuration'].basePath).toContain(basePath);
				expect(beacon['apis'].order['configuration'].basePath).toContain(basePath);
				expect(beacon['apis'].error['configuration'].basePath).toContain(basePath);
			});
		});

		describe('Events', () => {
			const otherFetchParams = {
				headers: {
					'Content-Type': 'application/json',
				},
				method: 'POST',
			};
			describe('Shopper Login', () => {
				it('can process login event', async () => {
					const shopperId = 'shopper123';
					const spy = jest.spyOn(beacon['apis'].shopper, 'login');
					beacon.setShopperId(shopperId);
					beacon.setShopperId(shopperId);
					beacon.setShopperId(shopperId);

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);

					await flushPromises();
					expect(beacon['shopperId']).toBe(shopperId);

					expect(spy).toHaveBeenCalledTimes(1);
					expect(mockFetchApi).toHaveBeenCalledTimes(2);
					expect(mockFetchApi).toHaveBeenCalledWith(expect.stringContaining('/v1/preflight'), expect.any(Object));
					expect(mockFetchApi).toHaveBeenCalledWith(expect.stringContaining(`${apiBasePath}/beacon/v2`), fetchPayloadAssertion);
				});

				it('can batch multiple login events', async () => {
					const shopperId = 'shopper123';
					const spy = jest.spyOn(beacon['apis'].shopper, 'login');

					beacon.events.shopper.login({ data: { id: shopperId } });
					beacon.events.shopper.login({ data: { id: shopperId } });
					beacon.events.shopper.login({ data: { id: shopperId } });

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);

					await flushPromises();
					expect(beacon['shopperId']).toBe(shopperId);

					expect(spy).toHaveBeenCalledTimes(1);
					expect(mockFetchApi).toHaveBeenCalledTimes(2);
					expect(mockFetchApi).toHaveBeenCalledWith(expect.stringContaining('/v1/preflight'), expect.any(Object));
					expect(mockFetchApi).toHaveBeenCalledWith(expect.stringContaining(`${apiBasePath}/beacon/v2`), fetchPayloadAssertion);
				});
			});
			describe('Autocomplete', () => {
				it('can process render event', async () => {
					const data = {
						responseId: 'responseId-test',
					};
					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].autocomplete, 'autocompleteRender');

					beacon.events.autocomplete.render({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process impression event', async () => {
					const data = {
						responseId: 'test-response-id',
						results: [
							{ type: ResultProductType.Product, parentId: 'parentId1', uid: 'prodUid1', sku: 'prodSku1' },
							{ type: ResultProductType.Product, parentId: 'parentId2', uid: 'prodUid2', sku: 'prodSku2' },
							{ type: ResultProductType.Product, parentId: 'parentId3', uid: 'prodUid3', sku: 'prodSku3' },
							{ type: ResultProductType.Product, parentId: 'parentId4', uid: 'prodUid4', sku: 'prodSku4' },
							{ type: ResultProductType.Banner, uid: 'inlinebanneruid' },
						],
						banners: [{ uid: 'merchandisingbanneruid' }],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};
					const spy = jest.spyOn(beacon['apis'].autocomplete, 'autocompleteImpression');
					beacon.events.autocomplete.impression({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process addToCart event', async () => {
					beacon.storage.cart.clear();

					const data = {
						responseId: 'test-response-id',
						results: [
							{ uid: 'prodUid1', parentId: 'prodparentId1', sku: 'prodSku1', qty: 1, price: 10.99 },
							{ uid: 'prodUid2', parentId: 'prodparentId2', sku: 'prodSku2', qty: 1, price: 10.99 },
						],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].autocomplete, 'autocompleteAddtocart');

					beacon.events.autocomplete.addToCart({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);

					// validate cart storage data
					const cartData = beacon.storage.cart.get();
					expect(cartData).toEqual(data.results);
				});
				it('can process clickThrough event', async () => {
					const data = {
						responseId: 'test-response-id',
						results: [{ type: ResultProductType.Product, parentId: 'parentId1', uid: 'prodUid1', sku: 'prodSku1' }],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].autocomplete, 'autocompleteClickthrough');

					beacon.events.autocomplete.clickThrough({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process redirect event', async () => {
					const data = {
						responseId: 'test-response-id',
						redirect: '/new-url',
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].autocomplete, 'autocompleteRedirect');

					beacon.events.autocomplete.redirect({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
			});
			describe('Chat', () => {
				it('can process impression event', async () => {
					const data = {
						chatSessionId: 'test-chat-session-id',
						responseId: 'test-response-id',
						results: [
							{ type: ResultProductType.Product, parentId: 'parentId1', uid: 'prodUid1', sku: 'prodSku1' },
							{ type: ResultProductType.Product, parentId: 'parentId2', uid: 'prodUid2', sku: 'prodSku2' },
						],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].chat, 'chatImpression');

					beacon.events.chat.impression({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process addToCart event', async () => {
					beacon.storage.cart.clear();

					const data = {
						chatSessionId: 'test-chat-session-id',
						responseId: 'test-response-id',
						results: [
							{ uid: 'prodUid1', parentId: 'prodparentId1', sku: 'prodSku1', qty: 1, price: 10.99 },
							{ uid: 'prodUid2', parentId: 'prodparentId2', sku: 'prodSku2', qty: 1, price: 10.99 },
						],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].chat, 'chatAddtocart');

					beacon.events.chat.addToCart({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);

					// validate cart storage data
					const cartData = beacon.storage.cart.get();
					expect(cartData).toEqual(data.results);
				});
				it('can process clickThrough event', async () => {
					const data = {
						chatSessionId: 'test-chat-session-id',
						responseId: 'test-response-id',
						results: [{ type: ResultProductType.Product, parentId: 'parentId1', uid: 'prodUid1', sku: 'prodSku1' }],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].chat, 'chatClickthrough');

					beacon.events.chat.clickThrough({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process positive feedback event', async () => {
					const data = {
						chatSessionId: 'test-chat-session-id',
						feedback: ChatFeedbackSchemaDataFeedbackEnum.Positive,
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].chat, 'chatFeedback');

					beacon.events.chat.feedback({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process negative feedback event', async () => {
					const data = {
						chatSessionId: 'test-chat-session-id',
						feedback: ChatFeedbackSchemaDataFeedbackEnum.Negative,
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].chat, 'chatFeedback');

					beacon.events.chat.feedback({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
			});
			describe('Search', () => {
				it('can process render event', async () => {
					const data = {
						responseId: 'test-response-id',
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].search, 'searchRender');

					beacon.events.search.render({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process impression event', async () => {
					const results = [
						{ type: ResultProductType.Product, parentId: 'parentId1', uid: 'prodUid1', sku: 'prodSku1' },
						{ type: ResultProductType.Product, parentId: 'parentId2', uid: 'prodUid2', sku: 'prodSku2' },
						{ type: ResultProductType.Product, parentId: 'parentId3', uid: 'prodUid3', sku: 'prodSku3' },
						{ type: ResultProductType.Product, parentId: 'parentId4', uid: 'prodUid4', sku: 'prodSku4' },
						{ type: ResultProductType.Banner, uid: 'inlinebanneruid' },
					];
					const banners = [{ uid: 'merchandisingbanneruid2' }, { uid: 'merchandisingbanneruid3' }];
					const data: ImpressionSchemaData = {
						responseId: 'test-response-id',
						results: [],
						banners: [],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data: {
								...data,
								results: [{ type: ResultProductType.Product, parentId: 'parentId0', uid: 'prodUid0', sku: 'prodSku0' }, ...results],
								banners: [{ uid: 'merchandisingbanneruid0' }, { uid: 'merchandisingbanneruid1' }, ...banners],
							},
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].search, 'searchImpression');

					results.forEach((result, index) => {
						if (index === 0) {
							beacon.events.search.impression({
								data: {
									...data,
									results: [{ type: ResultProductType.Product, parentId: 'parentId0', uid: 'prodUid0', sku: 'prodSku0' }, result],
									banners: [{ uid: 'merchandisingbanneruid0' }, { uid: 'merchandisingbanneruid1' }],
								},
							});
						} else {
							beacon.events.search.impression({
								data: {
									...data,
									results: [result],
								},
							});
						}
					});
					banners.forEach((banner) => {
						beacon.events.search.impression({
							data: {
								...data,
								banners: [banner],
							},
						});
					});

					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process addToCart event', async () => {
					beacon.storage.cart.clear();

					const data = {
						responseId: 'test-response-id',
						results: [
							{ uid: 'prodUid1', parentId: 'prodparentId1', sku: 'prodSku1', qty: 1, price: 10.99 },
							{ uid: 'prodUid2', parentId: 'prodparentId2', sku: 'prodSku2', qty: 1, price: 10.99 },
						],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].search, 'searchAddtocart');

					beacon.events.search.addToCart({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);

					// validate cart storage data
					const cartData = beacon.storage.cart.get();
					expect(cartData).toEqual(data.results);
				});
				it('can process clickThrough event', async () => {
					const data = {
						responseId: 'test-response-id',
						results: [{ type: ResultProductType.Product, parentId: 'parentId1', uid: 'prodUid1', sku: 'prodSku1' }],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].search, 'searchClickthrough');

					beacon.events.search.clickThrough({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process redirect event', async () => {
					const data = {
						responseId: 'test-response-id',
						redirect: '/new-url',
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].search, 'searchRedirect');

					beacon.events.search.redirect({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
			});
			describe('Category', () => {
				it('can process render event', async () => {
					const data = {
						responseId: 'test-response-id',
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].category, 'categoryRender');

					beacon.events.category.render({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process impression event', async () => {
					const data = {
						responseId: 'test-response-id',
						results: [
							{ type: ResultProductType.Product, parentId: 'parentId1', uid: 'prodUid1', sku: 'prodSku1' },
							{ type: ResultProductType.Product, parentId: 'parentId2', uid: 'prodUid2', sku: 'prodSku2' },
							{ type: ResultProductType.Product, parentId: 'parentId3', uid: 'prodUid3', sku: 'prodSku3' },
							{ type: ResultProductType.Product, parentId: 'parentId4', uid: 'prodUid4', sku: 'prodSku4' },
							{ type: ResultProductType.Banner, uid: 'inlinebanneruid' },
						],
						banners: [{ uid: 'merchandisingbanneruid' }],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].category, 'categoryImpression');

					beacon.events.category.impression({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process addToCart event', async () => {
					beacon.storage.cart.clear();

					const data = {
						responseId: 'test-response-id',
						results: [
							{ uid: 'prodUid1', parentId: 'prodparentId1', sku: 'prodSku1', qty: 1, price: 10.99 },
							{ uid: 'prodUid2', parentId: 'prodparentId2', sku: 'prodSku2', qty: 1, price: 10.99 },
						],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].category, 'categoryAddtocart');

					beacon.events.category.addToCart({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);

					// validate cart storage data
					const cartData = beacon.storage.cart.get();
					expect(cartData).toEqual(data.results);
				});
				it('can process clickThrough event', async () => {
					const data = {
						responseId: 'test-response-id',
						results: [{ type: ResultProductType.Product, parentId: 'parentId1', uid: 'prodUid1', sku: 'prodSku1' }],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].category, 'categoryClickthrough');

					beacon.events.category.clickThrough({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
			});
			describe('Recommendations', () => {
				it('can process render event', async () => {
					const data = {
						tag: 'test-tag',
						responseId: 'test-response-id',
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].recommendations, 'recommendationsRender');

					beacon.events.recommendations.render({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process impression event', async () => {
					const data = {
						responseId: 'test-response-id',
						tag: 'test-tag',
						results: [
							{ type: ResultProductType.Product, parentId: 'parentId1', uid: 'prodUid1', sku: 'prodSku1' },
							{ type: ResultProductType.Product, parentId: 'parentId2', uid: 'prodUid2', sku: 'prodSku2' },
							{ type: ResultProductType.Product, parentId: 'parentId3', uid: 'prodUid3', sku: 'prodSku3' },
							{ type: ResultProductType.Product, parentId: 'parentId4', uid: 'prodUid4', sku: 'prodSku4' },
							{ type: ResultProductType.Banner, uid: 'inlinebanneruid' },
						],
						banners: [{ uid: 'merchandisingbanneruid' }],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].recommendations, 'recommendationsImpression');

					beacon.events.recommendations.impression({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process addToCart event', async () => {
					beacon.storage.cart.clear();

					const data = {
						responseId: 'test-response-id',
						tag: 'test-tag',
						results: [
							{ uid: 'prodUid1', parentId: 'prodparentId1', sku: 'prodSku1', qty: 1, price: 10.99 },
							{ uid: 'prodUid2', parentId: 'prodparentId2', sku: 'prodSku2', qty: 1, price: 10.99 },
						],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].recommendations, 'recommendationsAddtocart');

					beacon.events.recommendations.addToCart({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);

					// validate cart storage data
					const cartData = beacon.storage.cart.get();
					expect(cartData).toEqual(data.results);
				});
				it('can process clickThrough event', async () => {
					const data = {
						responseId: 'test-response-id',
						tag: 'test-tag',
						results: [{ type: ResultProductType.Product, parentId: 'parentId1', uid: 'prodUid1', sku: 'prodSku1' }],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].recommendations, 'recommendationsClickthrough');

					beacon.events.recommendations.clickThrough({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
			});
			describe('Bundles', () => {
				it('can process render event', async () => {
					const data = {
						tag: 'test-tag',
						responseId: 'test-response-id',
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].bundles, 'bundlesRender');

					beacon.events.bundles.render({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process impression event', async () => {
					const data = {
						responseId: 'test-response-id',
						tag: 'test-tag',
						results: [
							{ type: ResultProductType.Product, parentId: 'parentId1', uid: 'prodUid1', sku: 'prodSku1' },
							{ type: ResultProductType.Product, parentId: 'parentId2', uid: 'prodUid2', sku: 'prodSku2' },
							{ type: ResultProductType.Product, parentId: 'parentId3', uid: 'prodUid3', sku: 'prodSku3' },
							{ type: ResultProductType.Product, parentId: 'parentId4', uid: 'prodUid4', sku: 'prodSku4' },
							{ type: ResultProductType.Banner, uid: 'inlinebanneruid' },
						],
						banners: [{ uid: 'merchandisingbanneruid' }],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].bundles, 'bundlesImpression');

					beacon.events.bundles.impression({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process addToCart event', async () => {
					beacon.storage.cart.clear();

					const data = {
						responseId: 'test-response-id',
						tag: 'test-tag',
						results: [
							{ uid: 'prodUid1', parentId: 'prodparentId1', sku: 'prodSku1', qty: 1, price: 10.99 },
							{ uid: 'prodUid2', parentId: 'prodparentId2', sku: 'prodSku2', qty: 1, price: 10.99 },
						],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].bundles, 'bundlesAddtocart');

					beacon.events.bundles.addToCart({ data });
					jest.advanceTimersByTime(REQUEST_GROUPING_TIMEOUT);

					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);

					// validate cart storage data
					const cartData = beacon.storage.cart.get();
					expect(cartData).toEqual(data.results);
				});
				it('can process clickThrough event', async () => {
					const data = {
						responseId: 'test-response-id',
						tag: 'test-tag',
						results: [{ type: ResultProductType.Product, parentId: 'parentId1', uid: 'prodUid1', sku: 'prodSku1' }],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].bundles, 'bundlesClickthrough');

					beacon.events.bundles.clickThrough({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
			});
			describe('Product', () => {
				it('can process pageView event', async () => {
					const data = {
						result: { uid: 'prodUid1', parentId: 'prodparentId1', sku: 'prodSku1' },
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].product, 'productPageview');

					beacon.events.product.pageView({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});

				describe('pageView deduplication', () => {
					const variantA = { uid: 'variantA', parentId: 'parent1', sku: 'skuA' };
					const variantB = { uid: 'variantB', parentId: 'parent1', sku: 'skuB' };

					it('does not resend a pageView for the same variant within the same page load', async () => {
						const spy = jest.spyOn(beacon['apis'].product, 'productPageview');

						beacon.events.product.pageView({ data: { result: variantA } });
						beacon.events.product.pageView({ data: { result: variantA } });
						await flushPromises();

						expect(spy).toHaveBeenCalledTimes(1);
					});

					it('sends a pageView for each unique variant but not when toggling back and forth', async () => {
						const spy = jest.spyOn(beacon['apis'].product, 'productPageview');

						beacon.events.product.pageView({ data: { result: variantA } });
						beacon.events.product.pageView({ data: { result: variantB } });
						beacon.events.product.pageView({ data: { result: variantA } });
						beacon.events.product.pageView({ data: { result: variantB } });
						await flushPromises();

						expect(spy).toHaveBeenCalledTimes(2);
						expect(spy.mock.calls[0][0].productPageviewSchema.data.result).toStrictEqual(variantA);
						expect(spy.mock.calls[1][0].productPageviewSchema.data.result).toStrictEqual(variantB);
					});

					it('resends a previously viewed variant after a new page load', async () => {
						const spy = jest.spyOn(beacon['apis'].product, 'productPageview');

						beacon.events.product.pageView({ data: { result: variantA } });
						beacon.pageLoad();
						beacon.events.product.pageView({ data: { result: variantA } });
						await flushPromises();

						expect(spy).toHaveBeenCalledTimes(2);
						expect(spy.mock.calls[0][0].productPageviewSchema.context.pageLoadId).not.toBe(
							spy.mock.calls[1][0].productPageviewSchema.context.pageLoadId
						);
					});

					it('resends a previously viewed variant when pageLoadId is updated via updateContext', async () => {
						const spy = jest.spyOn(beacon['apis'].product, 'productPageview');

						beacon.events.product.pageView({ data: { result: variantA } });
						beacon.updateContext('pageLoadId', 'new-page-load-id');
						beacon.events.product.pageView({ data: { result: variantA } });
						await flushPromises();

						expect(spy).toHaveBeenCalledTimes(2);
						expect(spy.mock.calls[1][0].productPageviewSchema.context.pageLoadId).toBe('new-page-load-id');
					});

					it('still updates viewed products when a duplicate pageView is skipped', () => {
						beacon.events.product.pageView({ data: { result: variantA } });
						beacon.events.product.pageView({ data: { result: variantB } });
						beacon.events.product.pageView({ data: { result: variantA } });

						expect(beacon.storage.viewed.get()).toStrictEqual([variantA]);
					});

					it('resends a previously viewed variant when the page path changes', async () => {
						const spy = jest.spyOn(beacon['apis'].product, 'productPageview');
						const variantC = { uid: 'variantC', parentId: 'parent2', sku: 'skuC' };

						beacon.updateContext('pageUrl', 'https://example.com/products/a');
						beacon.events.product.pageView({ data: { result: variantA } });
						beacon.updateContext('pageUrl', 'https://example.com/products/c');
						beacon.events.product.pageView({ data: { result: variantC } });
						beacon.updateContext('pageUrl', 'https://example.com/products/a');
						beacon.events.product.pageView({ data: { result: variantA } });
						await flushPromises();

						expect(spy).toHaveBeenCalledTimes(3);
						expect(spy.mock.calls[2][0].productPageviewSchema.data.result).toStrictEqual(variantA);
					});

					it('does not resend a previously viewed variant when only the query string or hash changes', async () => {
						const spy = jest.spyOn(beacon['apis'].product, 'productPageview');

						beacon.updateContext('pageUrl', 'https://example.com/products/a?variant=A');
						beacon.events.product.pageView({ data: { result: variantA } });
						beacon.updateContext('pageUrl', 'https://example.com/products/a?variant=B#reviews');
						beacon.events.product.pageView({ data: { result: variantB } });
						beacon.updateContext('pageUrl', 'https://example.com/products/a?variant=A');
						beacon.events.product.pageView({ data: { result: variantA } });
						await flushPromises();

						expect(spy).toHaveBeenCalledTimes(2);
					});
				});
			});
			describe('Cart', () => {
				it('can process add event', async () => {
					const cart = [
						{ uid: 'prodUidA', parentId: 'prodparentIdA', sku: 'prodSkuA', qty: 1, price: 10.99 },
						{ uid: 'prodUidB', parentId: 'prodparentIdB', sku: 'prodSkuB', qty: 1, price: 10.99 },
					];

					beacon.storage.cart.set(cart);

					const results = [
						{ uid: 'prodUid1', parentId: 'prodparentId1', sku: 'prodSku1', qty: 1, price: 10 },
						{ uid: 'prodUid2', parentId: 'prodparentId2', sku: 'prodSku2', qty: 1, price: 10 },
						{ uid: 'prodUid3', parentId: 'prodparentId3', sku: 'prodSku3', qty: 1, price: 10 },
						{ uid: 'prodUid4', parentId: 'prodparentId4', sku: 'prodSku4', qty: 1, price: 10 },
					];
					const data = {
						results,
						cart: cart.concat(results),
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].cart, 'cartAdd');

					beacon.events.cart.add({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();

					// actual event is the third request due to storage changes sending preflights
					expect(mockFetchApi).toHaveBeenNthCalledWith(1, expect.any(String), fetchPayloadAssertion);

					// validate cart storage data
					const cartData = beacon.storage.cart.get();
					expect(cartData).toEqual(data.cart);
				});

				it('can process remove event', async () => {
					const cart = [
						{ uid: 'prodUidA', parentId: 'prodparentIdA', sku: 'prodSkuA', qty: 1, price: 10.99 },
						{ uid: 'prodUidB', parentId: 'prodparentIdB', sku: 'prodSkuB', qty: 1, price: 10.99 },
						{ uid: 'prodUid1', parentId: 'prodparentId1', sku: 'prodSku1', qty: 1, price: 10 },
						{ uid: 'prodUid2', parentId: 'prodparentId2', sku: 'prodSku2', qty: 1, price: 10 },
						{ uid: 'prodUid3', parentId: 'prodparentId3', sku: 'prodSku3', qty: 1, price: 10 },
						{ uid: 'prodUid4', parentId: 'prodparentId4', sku: 'prodSku4', qty: 1, price: 10 },
					];

					beacon.storage.cart.set(cart);

					const results = [
						{ uid: 'prodUidA', parentId: 'prodparentIdA', sku: 'prodSkuA', qty: 1, price: 10.99 },
						{ uid: 'prodUid1', parentId: 'prodparentId1', sku: 'prodSku1', qty: 1, price: 10 },
					];
					const data = {
						results,
						cart: [
							{ uid: 'prodUidB', parentId: 'prodparentIdB', sku: 'prodSkuB', qty: 1, price: 10.99 },
							{ uid: 'prodUid2', parentId: 'prodparentId2', sku: 'prodSku2', qty: 1, price: 10 },
							{ uid: 'prodUid3', parentId: 'prodparentId3', sku: 'prodSku3', qty: 1, price: 10 },
							{ uid: 'prodUid4', parentId: 'prodparentId4', sku: 'prodSku4', qty: 1, price: 10 },
						],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].cart, 'cartRemove');

					beacon.events.cart.remove({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);

					// validate cart storage data
					const storedCartData = beacon.storage.cart.get();
					expect(storedCartData).toEqual(data.cart);
				});
			});
			describe('Order', () => {
				it('can process transaction event', async () => {
					const data = {
						orderId: '12345',
						transactionTotal: 100,
						total: 110,
						city: 'test-city',
						state: 'test-state',
						country: 'test-country',
						results: [
							{ uid: 'prodUid1', parentId: 'prodparentId1', sku: 'prodSku1', qty: 1, price: 10 },
							{ uid: 'prodUid2', parentId: 'prodparentId2', sku: 'prodSku2', qty: 1, price: 10 },
							{ uid: 'prodUid3', parentId: 'prodparentId3', sku: 'prodSku3', qty: 1, price: 10 },
							{ uid: 'prodUid4', parentId: 'prodparentId4', sku: 'prodSku4', qty: 1, price: 10 },
						],
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].order, 'orderTransaction');

					beacon.events.order.transaction({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
			});
			describe('Error', () => {
				it('can process shopifypixel event', async () => {
					const data = {
						message: 'test-message',
						stack: 'test-stack',
						details: { test: 'test' },
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].error, 'logShopifypixel');

					beacon.events.error.shopifypixel({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
				it('can process snap event', async () => {
					const data = {
						message: 'test-message',
						stack: 'test-stack',
						details: { test: 'test' },
					};

					const fetchPayloadAssertion = {
						...otherFetchParams,
						body: {
							data,
							context: {
								...beacon.getContext(),
								timestamp: expect.any(String),
							},
						},
					};

					const spy = jest.spyOn(beacon['apis'].error, 'logSnap');

					beacon.events.error.snap({ data });
					await flushPromises();

					expect(spy).toHaveBeenCalled();
					expect(mockFetchApi).toHaveBeenCalledWith(expect.any(String), fetchPayloadAssertion);
				});
			});
		});

		describe('Functions', () => {
			const mockContext = {
				userId: 'user123',
				sessionId: 'session123',
				shopperId: 'shopper123',
				pageLoadId: 'pageLoad123',
				timestamp: '123',
				pageUrl: 'pageUrl',
				initiator: 'initiator',
				attribution: [],
				userAgent: 'userAgent',
				currency: {
					code: 'USD',
				},
				dev: true,
			};
			const mockData = {
				responseId: 'responseId',
				tag: 'tag',
				banners: [{ uid: 'merchandisingBanner' }],
				results: [
					{ type: ResultProductType.Product, parentId: 'parentId1', uid: 'product1', sku: 'sku1' },
					{ type: ResultProductType.Product, parentId: 'parentId2', uid: 'product2', sku: 'sku2' },
					{ type: ResultProductType.Banner, uid: 'inlineBanner' },
				],
				pagination: {
					totalResults: 100,
					page: 1,
					resultsPerPage: 20,
				},
			};
			describe('additionalRequestKeys', () => {
				it('handles search impression type', () => {
					const schema = {
						context: mockContext,
						data: mockData,
					};
					const context = schema.context;
					const data = schema.data;
					const { pageLoadId, sessionId } = context;
					const { responseId } = data;

					const key = additionalRequestKeys('search', schema);
					const expected = `||${pageLoadId}||${sessionId}||responseId=${responseId}`;
					expect(key).toStrictEqual(expected);
				});

				it('handles recommendation impression type', () => {
					const schema = {
						context: mockContext,
						data: mockData,
					};
					const context = schema.context;
					const data = schema.data;
					const { pageLoadId, sessionId } = context;
					const { responseId, tag } = data;

					const key = additionalRequestKeys('recommendation', schema);
					const expected = `||${pageLoadId}||${sessionId}||responseId=${responseId}||tag=${tag}`;
					expect(key).toStrictEqual(expected);
				});

				it('does not duplicate the base key when used with key += at call sites', () => {
					const schema = {
						context: mockContext,
						data: mockData,
					};
					const { pageLoadId, sessionId } = schema.context;
					const { responseId } = schema.data;

					let key = `${mockGlobals.siteId}||searchImpression`;
					key += additionalRequestKeys('search', schema);

					const expected = `${mockGlobals.siteId}||searchImpression||${pageLoadId}||${sessionId}||responseId=${responseId}`;
					expect(key).toStrictEqual(expected);

					// ensure the base key appears exactly once
					const baseKey = `${mockGlobals.siteId}||searchImpression`;
					const occurrences = key.split(baseKey).length - 1;
					expect(occurrences).toBe(1);
				});
			});

			describe('appendResults', () => {
				it('can appendResults', () => {
					const acc: {
						nonBatched: PayloadRequest[];
						batches: Record<string, PayloadRequest>;
					} = {
						nonBatched: [],
						batches: {},
					};

					const schemaName = 'impressionSchema';
					const initialRequest = {
						apiType: 'search' as const,
						endpoint: 'searchImpression',
						payload: {
							[schemaName]: {
								context: mockContext,
								data: mockData,
							},
						},
					};
					const context = initialRequest.payload[schemaName].context;
					const data = initialRequest.payload[schemaName].data;

					const { pageLoadId, sessionId } = context;
					const { responseId } = data;

					const key = `${mockGlobals.siteId}||${initialRequest.endpoint}||${pageLoadId}||${sessionId}||responseId=${responseId}`;

					// first request should initialize the key in batches
					appendResults(acc, key, schemaName, initialRequest);
					expect(acc.batches[key]).toStrictEqual(initialRequest);
					expect(acc.batches[key].payload[schemaName].data.results.length).toBe(3);
					expect(acc.batches[key].payload[schemaName].data.banners.length).toBe(1);
					expect(acc.nonBatched.length).toBe(0);

					// additional request should append results to same key
					const additionalRequest = {
						apiType: 'search' as const,
						endpoint: 'searchImpression',
						payload: {
							[schemaName]: {
								context: mockContext,
								data: {
									...mockData,
									results: [
										{ type: ResultProductType.Product, parentId: 'parentId3', uid: 'product3', sku: 'sku3' },
										{ type: ResultProductType.Product, parentId: 'parentId4', uid: 'product4', sku: 'sku4' },
										{ type: ResultProductType.Banner, uid: 'inlineBanner1' },
									],
									banners: [{ uid: 'banner1' }],
								},
							},
						},
					};

					appendResults(acc, key, schemaName, additionalRequest);

					// Should still be just one batched request
					expect(Object.keys(acc.batches).length).toBe(1);

					// The original request should be preserved (not replaced)
					expect(acc.batches[key]).toStrictEqual({
						...initialRequest,
						payload: {
							[schemaName]: {
								...initialRequest.payload[schemaName],
								data: {
									...initialRequest.payload[schemaName].data,
									results: [...initialRequest.payload[schemaName].data.results, ...additionalRequest.payload[schemaName].data.results],
									banners: [...initialRequest.payload[schemaName].data.banners, ...additionalRequest.payload[schemaName].data.banners],
								},
							},
						},
					});

					// Results should be appended
					expect(acc.batches[key].payload[schemaName].data.results.length).toBe(6);
					expect(acc.batches[key].payload[schemaName].data.banners.length).toBe(2);

					// Test with different key - should create a new batch
					// Simulate different responseId
					const differentRequest = {
						...additionalRequest,
						payload: {
							[schemaName]: {
								...additionalRequest.payload[schemaName],
								context: {
									...additionalRequest.payload[schemaName].context,
									pageLoadId: 'differentPage',
								},
								data: {
									...additionalRequest.payload[schemaName].data,
									responseId: 'differentResponseId',
								},
							},
						},
					};

					const context2 = differentRequest.payload[schemaName].context;
					const data2 = differentRequest.payload[schemaName].data;
					const key2 = `${mockGlobals.siteId}||${differentRequest.endpoint}||${context2.pageLoadId}||${context2.sessionId}||responseId=${data2.responseId}`;

					appendResults(acc, key2, schemaName, differentRequest);

					// Now should have two batched requests
					expect(Object.keys(acc.batches).length).toBe(2);
					expect(acc.batches[key2]).toStrictEqual(differentRequest);

					// Original batch should be unchanged
					expect(acc.batches[key].payload[schemaName].data.results.length).toBe(6);
					expect(acc.batches[key].payload[schemaName].data.banners.length).toBe(2);

					// New batch should have its own results
					expect(acc.batches[key2].payload[schemaName].data.results.length).toBe(3);
					expect(acc.batches[key2].payload[schemaName].data.banners.length).toBe(1);

					// Test different schema on same original pageLoadId
					const recsSchemaName = 'recommendationsImpressionSchema';
					const recommendationsRequest = {
						apiType: 'recommendations' as const,
						endpoint: 'recommendationsImpression',
						payload: {
							[recsSchemaName]: {
								context: mockContext,
								data: {
									responseId: 'recResponseId',
									tag: 'tag',
									results: [
										{ uid: 'recProduct1', sku: 'recSku1' },
										{ uid: 'recProduct2', sku: 'recSku2' },
									],
									banners: [],
								},
							},
						},
					};

					const recs_context = recommendationsRequest.payload[recsSchemaName].context;
					const recs_data = recommendationsRequest.payload[recsSchemaName].data;
					const recsKey = `${mockGlobals.siteId}||${recommendationsRequest.endpoint}||${recs_context.pageLoadId}||${recs_context.sessionId}||responseId=${recs_data.responseId}||tag=${recs_data.tag}`;

					appendResults(acc, recsKey, recsSchemaName, recommendationsRequest);

					// Now should have three batched requests
					expect(Object.keys(acc.batches).length).toBe(3);

					// Other batches should remain unchanged
					expect(acc.batches[key].payload[schemaName].data.results.length).toBe(6);
					expect(acc.batches[key].payload[schemaName].data.banners.length).toBe(2);
					expect(acc.batches[key2].payload[schemaName].data.results.length).toBe(3);
					expect(acc.batches[key2].payload[schemaName].data.banners.length).toBe(1);

					// New recommendations batch should have its results
					expect(acc.batches[recsKey].payload[recsSchemaName].data.results.length).toBe(2);
					expect(acc.batches[recsKey].payload[recsSchemaName].data.banners.length).toBe(0);
				});
			});
		});

		describe('sendPreflight', () => {
			it('does not send duplicate lastViewed product ids', async () => {
				[
					{ uid: 'uid123', sku: 'sku123', parentId: 'parent123' },
					{ uid: 'uid123', sku: 'sku123', parentId: 'parent1234' },
					{ uid: 'uid1231', sku: 'sku1231', parentId: 'parent1234' },
					{ uid: 'uid123', sku: 'sku123', parentId: 'parent1234' },
				].forEach((result) => beacon.events.product.pageView({ data: { result } }));

				jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
				await flushPromises();

				const preflightCall = mockFetchApi.mock.calls.find(([url]) => `${url}`.endsWith('/v1/preflight'));
				expect(JSON.parse(preflightCall[1].body).lastViewed).toStrictEqual(['sku123']);
			});

			it('does not send a preflight when a product restored from the cookie is viewed again', async () => {
				global.document.cookie = `${STORAGE_KEYS.viewedProducts[storageArea]}=sku123`;

				beacon.storage.viewed.add([{ uid: 'uid123', sku: 'sku123', parentId: 'parent123' }]);

				jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
				await flushPromises();

				expect(mockFetchApi.mock.calls.filter(([url]) => `${url}`.endsWith('/v1/preflight'))).toStrictEqual([]);
			});

			it('can sendPreflight via POST', async () => {
				// only add 1 product to be under threshold and still generate GET request
				const items = [{ uid: 'uid123', sku: 'sku123', parentId: 'parentId123', qty: 1, price: 10.99 }];

				beacon.storage.cart.add(items);

				const body = {
					userId: beacon.getUserId(),
					// @ts-ignore - accessing protected property
					siteId: beacon.globals.siteId,
					cart: items,
				};

				jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
				await flushPromises();

				expect(mockFetchApi).toHaveBeenCalledWith(`https://${mockGlobals.siteId}.a.${preflightDomain}/v1/preflight`, {
					method: 'POST',
					headers: {
						'Content-Type': 'text/plain',
					},
					body: JSON.stringify({
						...body,
						cart: items.map((item) => item.sku || item.uid),
					}),
					keepalive: true,
				});
			});

			it(`can sendPreflight via POST to ${preflightDomain}`, async () => {
				// only add 1 product to be under threshold and still generate GET request
				const items = [{ uid: 'uid123', sku: 'sku123', parentId: 'parentId123', qty: 1, price: 10.99 }];

				beacon = new Beacon(mockGlobals, mockConfig);
				beacon.storage.cart.add(items);

				const body = {
					userId: beacon.getUserId(),
					// @ts-ignore - accessing protected property
					siteId: beacon.globals.siteId,
					cart: items,
				};

				jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
				await flushPromises();

				expect(mockFetchApi).toHaveBeenCalledWith(`https://${mockGlobals.siteId}.a.${preflightDomain}/v1/preflight`, {
					method: 'POST',
					headers: {
						'Content-Type': 'text/plain',
					},
					body: JSON.stringify({
						...body,
						cart: items.map((item) => item.sku || item.uid),
					}),
					keepalive: true,
				});
			});

			describe('when the preflight request fails', () => {
				const fetchError = new TypeError('Failed to fetch');
				const rejectingFetch = jest.fn(() => Promise.reject(fetchError));
				const unhandled: unknown[] = [];
				const onUnhandledRejection = (reason: unknown) => {
					unhandled.push(reason);
				};

				// Jest does not fail a test on an unhandled rejection by itself, so listen for it
				beforeEach(() => {
					unhandled.length = 0;
					process.on('unhandledRejection', onUnhandledRejection);
				});

				afterEach(() => {
					process.off('unhandledRejection', onUnhandledRejection);
				});

				// Node reports unhandled rejections after the microtask queue drains, so wait for a real macrotask
				const waitForUnhandledRejections = async () => {
					jest.useRealTimers();
					await new Promise((resolve) => setTimeout(resolve, 0));
				};

				it('leaves no unhandled rejection', async () => {
					const failingBeacon = new Beacon(mockGlobals, { ...mockConfig, apis: { fetch: rejectingFetch } });
					const debugSpy = jest.spyOn(console, 'debug').mockImplementation(() => undefined);

					expect(() => failingBeacon.sendPreflight()).not.toThrow();
					await waitForUnhandledRejections();

					expect(rejectingFetch).toHaveBeenCalledWith(expect.stringContaining('/v1/preflight'), expect.any(Object));
					expect(unhandled).toStrictEqual([]);
					debugSpy.mockRestore();
				});

				it('logs the error to console.debug in development mode', async () => {
					const failingBeacon = new Beacon(mockGlobals, { ...mockConfig, mode: 'development', apis: { fetch: rejectingFetch } });
					const debugSpy = jest.spyOn(console, 'debug').mockImplementation(() => undefined);

					failingBeacon.sendPreflight();
					await waitForUnhandledRejections();

					expect(debugSpy).toHaveBeenCalledWith(fetchError);
					expect(unhandled).toStrictEqual([]);
					debugSpy.mockRestore();
				});

				it('logs nothing in production mode', async () => {
					const failingBeacon = new Beacon(mockGlobals, { ...mockConfig, mode: 'production', apis: { fetch: rejectingFetch } });
					const debugSpy = jest.spyOn(console, 'debug').mockImplementation(() => undefined);

					failingBeacon.sendPreflight();
					await waitForUnhandledRejections();

					expect(debugSpy).not.toHaveBeenCalled();
					expect(unhandled).toStrictEqual([]);
					debugSpy.mockRestore();
				});
			});

			it('includes the lastSearches of the siteId the preflight is sent for', async () => {
				beacon.storage.searched.add(['boots'], 'other1');
				beacon.storage.searched.add(['shoes']);
				jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
				await flushPromises();
				mockFetchApi.mockClear();

				const userId = beacon.getUserId();
				beacon.sendPreflight({ userId, siteId: 'other1', shopper: '', cart: [], lastViewed: [] });

				expect(mockFetchApi).toHaveBeenCalledWith('https://other1.a.searchspring.io/v1/preflight', {
					method: 'POST',
					headers: {
						'Content-Type': 'text/plain',
					},
					body: JSON.stringify({ userId, siteId: 'other1', lastSearches: ['boots'] }),
					keepalive: true,
				});
			});

			it('includes lastSearches (most recent first) in the preflight request', async () => {
				beacon.storage.searched.add(['shoes']);
				beacon.storage.searched.add(['boots & sandals']);

				jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
				await flushPromises();

				expect(mockFetchApi).toHaveBeenCalledWith(`https://${mockGlobals.siteId}.a.${preflightDomain}/v1/preflight`, {
					method: 'POST',
					headers: {
						'Content-Type': 'text/plain',
					},
					body: JSON.stringify({
						userId: beacon.getUserId(),
						// @ts-ignore - accessing protected property
						siteId: beacon.globals.siteId,
						lastSearches: ['boots & sandals', 'shoes'],
					}),
					keepalive: true,
				});
			});

			it('only includes lastSearches searched within the past 2 weeks in the preflight request', async () => {
				const searchedQueriesKey = isAthos ? 'athosSearchedQueries-athos0' : 'ssSearchedQueries-abc123';
				const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
				localStorageMock.setItem(searchedQueriesKey, JSON.stringify({ value: [{ query: 'boots', timestamp: daysAgo(15) }] }));

				beacon.storage.searched.add(['shoes']);
				jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
				await flushPromises();

				expect(mockFetchApi).toHaveBeenCalledWith(
					expect.stringContaining('/v1/preflight'),
					expect.objectContaining({
						body: JSON.stringify({
							userId: beacon.getUserId(),
							// @ts-ignore - accessing protected property
							siteId: beacon.globals.siteId,
							lastSearches: ['shoes'],
						}),
					})
				);
			});

			it('uses the lastSearches override instead of the stored queries', async () => {
				beacon.storage.searched.add(['shoes']);
				jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
				await flushPromises();
				mockFetchApi.mockClear();

				beacon.sendPreflight({ lastSearches: ['boots', 'hats'] });

				expect(mockFetchApi).toHaveBeenCalledWith(
					expect.stringContaining('/v1/preflight'),
					expect.objectContaining({
						body: JSON.stringify({
							userId: beacon.getUserId(),
							// @ts-ignore - accessing protected property
							siteId: beacon.globals.siteId,
							lastSearches: ['boots', 'hats'],
						}),
					})
				);
			});

			it('does not send lastSearches when the override is an empty array', async () => {
				beacon.storage.searched.add(['shoes']);
				jest.advanceTimersByTime(PREFLIGHT_DEBOUNCE_TIMEOUT);
				await flushPromises();
				mockFetchApi.mockClear();

				beacon.sendPreflight({ lastSearches: [] });

				expect(mockFetchApi).toHaveBeenCalledWith(
					expect.stringContaining('/v1/preflight'),
					expect.objectContaining({
						body: JSON.stringify({
							userId: beacon.getUserId(),
							// @ts-ignore - accessing protected property
							siteId: beacon.globals.siteId,
						}),
					})
				);
			});
		});
	});
}
