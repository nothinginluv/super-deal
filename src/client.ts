import { LazadaApiError } from "./errors.js";
import type {
  BatchLookupResult,
  LazadaClientOptions,
  ProductApiResponse,
  ProductInfo,
  ProductQueryOptions,
  ResolvedLink,
  ResolveLinkResponse,
} from "./types.js";
import {
  extractLazadaItemId,
  isHttpUrl,
  normalizeProductList,
} from "./utils.js";

const DEFAULT_BASE_URL = "https://data.addlivetag.com/lazada";
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_LIMIT = 20;

export class LazadaProductClient {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly timeoutMs: number;
  private readonly defaultLocale?: string;
  private readonly defaultCacheTtlHours?: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: LazadaClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.apiKey = options.apiKey?.trim() || undefined;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.defaultLocale = options.defaultLocale;
    this.defaultCacheTtlHours = options.defaultCacheTtlHours;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;

    if (typeof this.fetchImpl !== "function") {
      throw new Error(
        "Fetch API is not available. Provide `fetchImpl` in LazadaClientOptions."
      );
    }
  }

  /**
   * Low-level typed call to `product.php`.
   */
  async queryProducts(
    target: { ids: Array<string | number> } | { url: string },
    options: ProductQueryOptions = {}
  ): Promise<ProductApiResponse> {
    const params = this.buildQueryParams(target, options);
    const method = options.method ?? "GET";
    const endpoint = `${this.baseUrl}/product.php`;

    const data =
      method === "POST"
        ? await this.requestJson<ProductApiResponse>(endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
            },
            body: params.toString(),
          })
        : await this.requestJson<ProductApiResponse>(
            `${endpoint}?${params.toString()}`,
            { method: "GET" }
          );

    if (data.status === "error") {
      throw new LazadaApiError(
        data.message ?? "Lazada Product API returned an error",
        400,
        data.status,
        data
      );
    }

    return data;
  }

  /**
   * Fetches a single product by ID (or standard Lazada product URL containing `-i<id>`).
   */
  async getProductById(
    idOrUrl: string | number,
    options: ProductQueryOptions = {}
  ): Promise<ProductInfo | null> {
    const extracted =
      typeof idOrUrl === "number"
        ? String(idOrUrl)
        : extractLazadaItemId(idOrUrl);

    if (!extracted) {
      throw new LazadaApiError(
        `Invalid Lazada product ID: "${idOrUrl}"`,
        400,
        "error"
      );
    }

    const res = await this.queryProducts({ ids: [extracted] }, options);
    const list = normalizeProductList(res);
    return list[0] ?? null;
  }

  /**
   * Fetches multiple products by IDs, preserving the order of `ids`.
   * Automatically chunks requests if `ids.length` exceeds `limit` (default 20).
   */
  async getProductsByIds(
    ids: Array<string | number>,
    options: ProductQueryOptions = {}
  ): Promise<BatchLookupResult> {
    const normalizedIds = ids
      .map((id) =>
        typeof id === "number" ? String(id) : extractLazadaItemId(id)
      )
      .filter((id): id is string => Boolean(id));

    if (normalizedIds.length === 0) {
      return {
        products: [],
        notFoundIds: [],
        warnings: [],
        resolvedLinks: {},
      };
    }

    const chunkSize = Math.max(1, options.limit ?? DEFAULT_LIMIT);
    const products: ProductInfo[] = [];
    const notFoundIds: Array<string | number> = [];
    const warnings: string[] = [];

    for (let i = 0; i < normalizedIds.length; i += chunkSize) {
      const chunk = normalizedIds.slice(i, i + chunkSize);
      const res = await this.queryProducts(
        { ids: chunk },
        { ...options, page: 1, limit: chunkSize }
      );

      products.push(...normalizeProductList(res));
      if (Array.isArray(res.notFoundIds)) {
        notFoundIds.push(...res.notFoundIds);
      }
      if (res.warning) {
        warnings.push(res.warning);
      }
    }

    return {
      products,
      notFoundIds,
      warnings,
      resolvedLinks: {},
    };
  }

  /**
   * Fetches product info from a Lazada product URL or short link
   * (`lazada.vn/products/pdp-i...-s....html`, `s.lazada.vn/...`, `c.lazada.vn/...`, `lzd.co/...`).
   */
  async getProductByUrl(
    url: string,
    options: ProductQueryOptions = {}
  ): Promise<{
    product: ProductInfo | null;
    resolvedLink?: ResolvedLink;
    warning?: string;
  }> {
    const trimmed = url.trim();
    if (!isHttpUrl(trimmed)) {
      throw new LazadaApiError(`Invalid URL: "${url}"`, 400, "error");
    }

    const res = await this.queryProducts({ url: trimmed }, options);
    const list = normalizeProductList(res);

    return {
      product: list[0] ?? null,
      resolvedLink: res.resolvedLink,
      warning: res.warning,
    };
  }

  /**
   * Resolves a Lazada short link or product URL via `resolve.php` without fetching product details.
   */
  async resolveLink(url: string): Promise<ResolvedLink> {
    const trimmed = url.trim();
    if (!isHttpUrl(trimmed)) {
      throw new LazadaApiError(`Invalid URL: "${url}"`, 400, "error");
    }

    const endpoint = `${this.baseUrl}/resolve.php?url=${encodeURIComponent(
      trimmed
    )}`;
    const data = await this.requestJson<ResolveLinkResponse>(endpoint, {
      method: "GET",
    });

    if (data.status === "error" || !data.itemId || !data.originLink) {
      throw new LazadaApiError(
        data.message ?? `Failed to resolve URL: "${url}"`,
        400,
        data.status,
        data
      );
    }

    return {
      inputUrl: trimmed,
      itemId: data.itemId,
      skuId: data.skuId,
      originLink: data.originLink,
      resolvedBy: data.resolvedBy ?? "unknown",
    };
  }

  /**
   * Convenience batch lookup accepting a mix of raw IDs, full Lazada URLs, and short links.
   * Extracts IDs locally where possible and resolves short links via `resolve.php` first.
   */
  async getProductsBatch(
    inputs: Array<string | number>,
    options: ProductQueryOptions = {}
  ): Promise<BatchLookupResult> {
    const idsToFetch: string[] = [];
    const seenIds = new Set<string>();
    const resolvedLinks: Record<string, ResolvedLink> = {};
    const warnings: string[] = [];

    for (const rawInput of inputs) {
      if (typeof rawInput === "number") {
        const idStr = String(rawInput);
        if (!seenIds.has(idStr)) {
          seenIds.add(idStr);
          idsToFetch.push(idStr);
        }
        continue;
      }

      const trimmed = rawInput.trim();
      if (!trimmed) continue;

      const localId = extractLazadaItemId(trimmed);
      if (localId) {
        if (!seenIds.has(localId)) {
          seenIds.add(localId);
          idsToFetch.push(localId);
        }
        continue;
      }

      if (isHttpUrl(trimmed)) {
        try {
          const resolved = await this.resolveLink(trimmed);
          resolvedLinks[trimmed] = resolved;
          if (!seenIds.has(resolved.itemId)) {
            seenIds.add(resolved.itemId);
            idsToFetch.push(resolved.itemId);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          warnings.push(`Failed to resolve "${trimmed}": ${msg}`);
        }
      } else {
        warnings.push(`Skipped invalid input: "${trimmed}"`);
      }
    }

    const result = await this.getProductsByIds(idsToFetch, options);
    return {
      products: result.products,
      notFoundIds: result.notFoundIds,
      warnings: [...warnings, ...result.warnings],
      resolvedLinks,
    };
  }

  private buildQueryParams(
    target: { ids: Array<string | number> } | { url: string },
    options: ProductQueryOptions
  ): URLSearchParams {
    const params = new URLSearchParams();

    if ("ids" in target) {
      params.set("ids", target.ids.map(String).join(","));
    } else {
      params.set("url", target.url);
    }

    if (options.offerTypes && options.offerTypes.length > 0) {
      params.set("offerTypes", options.offerTypes.join(","));
    }
    if (options.page !== undefined) {
      params.set("page", String(options.page));
    }
    if (options.limit !== undefined) {
      params.set("limit", String(options.limit));
    }
    if (options.categoryL1 !== undefined) {
      params.set("categoryL1", String(options.categoryL1));
    }
    if (options.mmCampaignId !== undefined) {
      params.set("mmCampaignId", options.mmCampaignId);
    }
    if (options.dmInviteId !== undefined) {
      params.set("dmInviteId", options.dmInviteId);
    }

    const locale = options.locale ?? this.defaultLocale;
    if (locale !== undefined) {
      params.set("locale", locale);
    }

    const cacheTtlHours = options.cacheTtlHours ?? this.defaultCacheTtlHours;
    if (cacheTtlHours !== undefined) {
      params.set("cacheTtlHours", String(cacheTtlHours));
    }

    if (options.clearCache) {
      params.set("clear_cache", "1");
    }

    return params;
  }

  private async requestJson<T>(url: string, init: RequestInit): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const headers = new Headers(init.headers);
      if (this.apiKey && !headers.has("X-API-Key")) {
        headers.set("X-API-Key", this.apiKey);
      }

      const response = await this.fetchImpl(url, {
        ...init,
        headers,
        signal: controller.signal,
      });

      const rawText = await response.text();
      let parsed: unknown;
      try {
        parsed = rawText ? JSON.parse(rawText) : {};
      } catch {
        throw new LazadaApiError(
          `Invalid JSON response (HTTP ${response.status})`,
          response.status,
          undefined,
          rawText
        );
      }

      if (!response.ok) {
        const errBody = parsed as { status?: string; message?: string };
        throw new LazadaApiError(
          errBody.message ?? `HTTP ${response.status} ${response.statusText}`,
          response.status,
          errBody.status,
          parsed
        );
      }

      return parsed as T;
    } catch (err) {
      if (err instanceof LazadaApiError) {
        throw err;
      }
      if (err instanceof Error && err.name === "AbortError") {
        throw new LazadaApiError(
          `Request timed out after ${this.timeoutMs}ms`,
          408
        );
      }
      throw new LazadaApiError(
        err instanceof Error ? err.message : "Network request failed",
        0
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
