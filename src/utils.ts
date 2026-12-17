import type { ProductApiResponse, ProductInfo } from "./types.js";

const NUMERIC_ID_REGEX = /^\d+$/;
const LAZADA_ITEM_ID_REGEX = /-i(\d+)(?:-s\d+)?\.html/i;
const LAZADA_PATH_ID_REGEX = /\/products\/i(\d+)\.html/i;

/**
 * Extracts Lazada `itemId` from a raw ID or a standard Lazada product URL.
 *
 * Examples:
 * - `"3235542573"` -> `"3235542573"`
 * - `"https://www.lazada.vn/products/pdp-i3235542573-s1286570835.html"` -> `"3235542573"` (ignores `-s1286570835`)
 * - `"https://www.lazada.vn/products/i3235542573.html"` -> `"3235542573"`
 *
 * Returns `null` for short links (e.g. `s.lazada.vn/s.xxxxx`, `c.lazada.vn/t/...`, `lzd.co/...`)
 * that require server-side resolution.
 */
export function extractLazadaItemId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (NUMERIC_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  const pdpMatch = trimmed.match(LAZADA_ITEM_ID_REGEX);
  if (pdpMatch?.[1]) {
    return pdpMatch[1];
  }

  const shortPathMatch = trimmed.match(LAZADA_PATH_ID_REGEX);
  if (shortPathMatch?.[1]) {
    return shortPathMatch[1];
  }

  return null;
}

/**
 * Checks whether a string looks like an HTTP(S) URL.
 */
export function isHttpUrl(input: string): boolean {
  return /^https?:\/\//i.test(input.trim());
}

/**
 * Normalizes `product.php` response into a consistent array of `ProductInfo`,
 * whether the API returned `productInfo` (1 ID) or `products[]` (multiple IDs).
 * Useful when integrating with Sàn Cam / unified codebase.
 */
export function normalizeProductList(response: ProductApiResponse): ProductInfo[] {
  if (Array.isArray(response.products)) {
    return response.products;
  }
  if (response.productInfo) {
    return [response.productInfo];
  }
  return [];
}

/**
 * Formats a VNĐ amount for display (e.g. `807000` -> `"807.000 ₫"`).
 */
export function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat("vi-VN").format(amount)} ₫`;
}

/**
 * Formats decimal commission rate as percentage string (e.g. `0.05` -> `"5.00%"`).
 */
export function formatCommissionRate(rate: number): string {
  return `${(rate * 100).toFixed(2)}%`;
}
