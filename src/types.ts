/**
 * Offer types supported by the Sàn Xanh Product Data API:
 * - 1: Standard / CPS offer
 * - 2: MM offer (requires `mmCampaignId` when fetching live)
 * - 3: DM offer (requires `dmInviteId` when fetching live)
 */
export type OfferType = 1 | 2 | 3;

export type DataSource = "api" | "db" | (string & {});

export interface ProductInfo {
  itemId: number | string;
  productName: string;
  shopName: string;
  shopId: number | string;
  brandName: string;
  brandId: number | string;
  categoryL1: number | string;
  /** Current discount price (VNĐ). */
  price: number;
  currency: string;
  stock: number;
  outOfStock: boolean;
  /** Sold in the last 7 days. */
  sales: number;
  /** Sold in the last 7 days. */
  sales7d: number;
  imageUrl: string;
  pictures: string[];
  productLink: string;
  /** Total commission amount in VNĐ (`totalCommissionAmount`). */
  commission: number;
  /** Commission rate as decimal (e.g. 0.05 = 5%). */
  commissionRate: number;
  cpsCommission: number;
  cpsCommissionRate: number;
  crossStoreCommissionRate: number;
  sameProductCommissionRate: number;
  sameStoreCommissionRate: number;
  bonusOfferFlag: boolean;
  /** Datetime in `Asia/Ho_Chi_Minh` timezone. */
  lastUpdate: string;
  /** `"api"` = fresh from source | `"db"` = cached in DB. */
  dataSource: DataSource;
}

export interface ResolvedLink {
  inputUrl?: string;
  originLink: string;
  itemId: string;
  skuId?: string;
  resolvedBy: string;
}

export interface ResolveLinkResponse {
  status: "success" | "error";
  itemId?: string;
  skuId?: string;
  originLink?: string;
  resolvedBy?: string;
  message?: string;
}

export interface ProductQueryOptions {
  /** Offer types (1, 2, 3), defaults to `[1, 2]` on server. */
  offerTypes?: OfferType[];
  /** Page number (default 1). */
  page?: number;
  /** Items per page (default 20). */
  limit?: number;
  /** Filter by level-1 category ID. */
  categoryL1?: number | string;
  /** Required for live `offerTypes=2` (MM). */
  mmCampaignId?: string;
  /** Required for live `offerTypes=3` (DM). */
  dmInviteId?: string;
  /** Locale / language (default `"en-US"`). */
  locale?: string;
  /** DB cache TTL in hours (default 24). */
  cacheTtlHours?: number;
  /** Bypass cache, fetch source API and update DB (`clear_cache=1`). */
  clearCache?: boolean;
  /** HTTP method for `product.php` (`"GET"` or `"POST"`, default `"GET"`). */
  method?: "GET" | "POST";
}

export interface ProductApiResponse {
  status: "success" | "error";
  count?: number;
  /** Returned when querying a single ID or URL. */
  productInfo?: ProductInfo;
  /** Returned when querying multiple IDs (in the exact order of `ids`). */
  products?: ProductInfo[];
  /** Returned when querying by `url`. */
  resolvedLink?: ResolvedLink;
  /** IDs that do not exist. */
  notFoundIds?: Array<string | number>;
  /** Warning message (e.g. fallback to expired cache or missing IDs). */
  warning?: string;
  /** Error message when `status === "error"`. */
  message?: string;
}

export interface BatchLookupResult {
  products: ProductInfo[];
  notFoundIds: Array<string | number>;
  warnings: string[];
  resolvedLinks: Record<string, ResolvedLink>;
}

export interface LazadaClientOptions {
  /** Base URL without trailing slash. Default: `"https://data.addlivetag.com/lazada"`. */
  baseUrl?: string;
  /** API key for data.addlivetag.com (sent via `X-API-Key` header). */
  apiKey?: string;
  /** Request timeout in milliseconds. Default: `15000`. */
  timeoutMs?: number;
  /** Default locale (`locale` param). Default: `"en-US"`. */
  defaultLocale?: string;
  /** Default DB cache TTL in hours. */
  defaultCacheTtlHours?: number;
  /** Custom fetch implementation (useful for testing or custom runtimes). */
  fetchImpl?: typeof fetch;
}
