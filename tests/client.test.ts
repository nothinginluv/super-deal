import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  LazadaApiError,
  LazadaProductClient,
  extractLazadaItemId,
  formatCommissionRate,
  formatVnd,
  normalizeProductList,
  type ProductInfo,
} from "../dist/index.js";

function makeProduct(itemId: number, name = "Test Product"): ProductInfo {
  return {
    itemId,
    productName: name,
    shopName: "Test Shop",
    shopId: 201039472060,
    brandName: "Test Brand",
    brandId: 127592261,
    categoryL1: 4405,
    price: 807000,
    currency: "₫",
    stock: 2958,
    outOfStock: false,
    sales: 3107,
    sales7d: 3107,
    imageUrl: "https://example.com/img.jpg",
    pictures: ["https://example.com/img.jpg"],
    productLink: `https://www.lazada.vn/products/i${itemId}.html`,
    commission: 40350,
    commissionRate: 0.05,
    cpsCommission: 40350,
    cpsCommissionRate: 0.05,
    crossStoreCommissionRate: 0.05,
    sameProductCommissionRate: 0.05,
    sameStoreCommissionRate: 0.05,
    bonusOfferFlag: true,
    lastUpdate: "2026-07-17 14:05:32",
    dataSource: "db",
  };
}

describe("utils", () => {
  it("extracts itemId from raw ID and standard Lazada URLs without taking -s", () => {
    assert.equal(extractLazadaItemId("3235542573"), "3235542573");
    assert.equal(
      extractLazadaItemId(
        "https://www.lazada.vn/products/pdp-i3235542573-s1286570835.html?spm=a2o4n"
      ),
      "3235542573"
    );
    assert.equal(
      extractLazadaItemId("https://www.lazada.vn/products/i579832468.html"),
      "579832468"
    );
    assert.equal(extractLazadaItemId("https://s.lazada.vn/s.nx6wD"), null);
    assert.equal(extractLazadaItemId("   "), null);
  });

  it("normalizes single productInfo and multiple products[]", () => {
    const p1 = makeProduct(1);
    const p2 = makeProduct(2);
    assert.deepEqual(
      normalizeProductList({ status: "success", count: 1, productInfo: p1 }),
      [p1]
    );
    assert.deepEqual(
      normalizeProductList({ status: "success", count: 2, products: [p1, p2] }),
      [p1, p2]
    );
  });

  it("formats VNĐ and commission rate", () => {
    assert.equal(formatVnd(807000), "807.000 ₫");
    assert.equal(formatCommissionRate(0.05), "5.00%");
  });
});

describe("LazadaProductClient", () => {
  it("fetches single product by ID with query options", async () => {
    const calls: Array<{ url: string; apiKey: string | null }> = [];
    const client = new LazadaProductClient({
      apiKey: "my-secret-key",
      defaultLocale: "vi-VN",
      defaultCacheTtlHours: 12,
      fetchImpl: async (input, init) => {
        const headers = new Headers(init?.headers);
        calls.push({ url: String(input), apiKey: headers.get("X-API-Key") });
        return new Response(
          JSON.stringify({
            status: "success",
            count: 1,
            productInfo: makeProduct(3235542573),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      },
    });

    const product = await client.getProductById("3235542573", {
      clearCache: true,
      offerTypes: [1, 2],
    });

    assert.equal(product?.itemId, 3235542573);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].apiKey, "my-secret-key");
    const url = new URL(calls[0].url);
    assert.equal(url.pathname, "/lazada/product.php");
    assert.equal(url.searchParams.get("ids"), "3235542573");
    assert.equal(url.searchParams.get("locale"), "vi-VN");
    assert.equal(url.searchParams.get("cacheTtlHours"), "12");
    assert.equal(url.searchParams.get("clear_cache"), "1");
    assert.equal(url.searchParams.get("offerTypes"), "1,2");
  });

  it("chunks multiple IDs and preserves notFoundIds and warnings", async () => {
    const calls: Array<{ url: string; method?: string; body?: string }> = [];
    const client = new LazadaProductClient({
      fetchImpl: async (input, init) => {
        calls.push({
          url: String(input),
          method: init?.method,
          body: init?.body ? String(init.body) : undefined,
        });
        const params = new URLSearchParams(String(init?.body ?? ""));
        const ids = (params.get("ids") ?? "").split(",");
        if (ids.includes("111")) {
          return new Response(
            JSON.stringify({
              status: "success",
              count: 2,
              products: [makeProduct(111), makeProduct(222)],
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            status: "success",
            count: 0,
            products: [],
            notFoundIds: ["333"],
            warning: "Some IDs not found",
          }),
          { status: 200 }
        );
      },
    });

    const res = await client.getProductsByIds(["111", "222", "333"], {
      limit: 2,
      method: "POST",
    });

    assert.equal(calls.length, 2);
    assert.equal(calls[0].method, "POST");
    assert.equal(res.products.length, 2);
    assert.deepEqual(res.notFoundIds, ["333"]);
    assert.deepEqual(res.warnings, ["Some IDs not found"]);
  });

  it("resolves short links via getProductByUrl and resolveLink", async () => {
    const client = new LazadaProductClient({
      fetchImpl: async (input) => {
        const urlStr = String(input);
        if (urlStr.includes("resolve.php")) {
          return new Response(
            JSON.stringify({
              status: "success",
              itemId: "579832468",
              skuId: "1286570835",
              originLink:
                "https://www.lazada.vn/products/pdp-i579832468-s1286570835.html",
              resolvedBy: "link-rel-origin",
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            status: "success",
            count: 1,
            productInfo: makeProduct(579832468),
            resolvedLink: {
              inputUrl: "https://s.lazada.vn/s.nx6wD",
              originLink:
                "https://www.lazada.vn/products/pdp-i579832468-s1286570835.html",
              itemId: "579832468",
              skuId: "1286570835",
              resolvedBy: "link-rel-origin",
            },
          }),
          { status: 200 }
        );
      },
    });

    const resolved = await client.resolveLink("https://s.lazada.vn/s.nx6wD");
    assert.equal(resolved.itemId, "579832468");
    assert.equal(resolved.resolvedBy, "link-rel-origin");

    const byUrl = await client.getProductByUrl("https://s.lazada.vn/s.nx6wD");
    assert.equal(byUrl.product?.itemId, 579832468);
    assert.equal(byUrl.resolvedLink?.itemId, "579832468");
  });

  it("handles mixed batch inputs and deduplicates IDs", async () => {
    const client = new LazadaProductClient({
      fetchImpl: async (input) => {
        const urlStr = String(input);
        if (urlStr.includes("resolve.php")) {
          return new Response(
            JSON.stringify({
              status: "success",
              itemId: "579832468",
              originLink:
                "https://www.lazada.vn/products/pdp-i579832468-s1286570835.html",
              resolvedBy: "link-rel-origin",
            }),
            { status: 200 }
          );
        }
        const url = new URL(urlStr);
        const ids = url.searchParams.get("ids");
        assert.equal(ids, "3235542573,579832468");
        return new Response(
          JSON.stringify({
            status: "success",
            count: 2,
            products: [makeProduct(3235542573), makeProduct(579832468)],
          }),
          { status: 200 }
        );
      },
    });

    const batch = await client.getProductsBatch([
      "3235542573",
      "https://www.lazada.vn/products/pdp-i3235542573-s1286570835.html",
      "https://s.lazada.vn/s.nx6wD",
    ]);

    assert.equal(batch.products.length, 2);
    assert.equal(batch.resolvedLinks["https://s.lazada.vn/s.nx6wD"]?.itemId, "579832468");
  });

  it("throws LazadaApiError on HTTP 400 error response", async () => {
    const client = new LazadaProductClient({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            status: "error",
            message: "Missing ids or url parameter",
          }),
          { status: 400 }
        ),
    });

    await assert.rejects(
      () => client.getProductById("3235542573"),
      (err: unknown) => {
        assert.ok(err instanceof LazadaApiError);
        assert.equal(err.statusCode, 400);
        assert.equal(err.message, "Missing ids or url parameter");
        return true;
      }
    );
  });
});
