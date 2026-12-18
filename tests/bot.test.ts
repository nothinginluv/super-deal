import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { LazadaProductClient, type ProductInfo } from "../dist/index.js";
import { loadBotConfig } from "../dist/bot/config.js";
import { evaluateDeal } from "../dist/bot/deal-detector.js";
import {
  handleTelegramUpdate,
  runPriceCheckAll,
  type BotDependencies,
} from "../dist/bot/handlers.js";
import { MemoryWatchlistStorage, type WatchItem } from "../dist/bot/storage.js";
import { TelegramClient } from "../dist/bot/telegram.js";

function makeProduct(
  itemId: number,
  price: number,
  stock = 50,
  outOfStock = false
): ProductInfo {
  return {
    itemId,
    productName: `Sản phẩm ${itemId}`,
    shopName: "Shop Test",
    shopId: 1,
    brandName: "Brand",
    brandId: 2,
    categoryL1: 100,
    price,
    currency: "₫",
    stock,
    outOfStock,
    sales: 100,
    sales7d: 100,
    imageUrl: "https://example.com/a.jpg",
    pictures: ["https://example.com/a.jpg"],
    productLink: `https://www.lazada.vn/products/i${itemId}.html`,
    commission: 10000,
    commissionRate: 0.05,
    cpsCommission: 10000,
    cpsCommissionRate: 0.05,
    crossStoreCommissionRate: 0.05,
    sameProductCommissionRate: 0.05,
    sameStoreCommissionRate: 0.05,
    bonusOfferFlag: false,
    lastUpdate: "2026-12-17 23:00:00",
    dataSource: "api",
  };
}

function makeWatchItem(overrides: Partial<WatchItem> = {}): WatchItem {
  return {
    itemId: "3235542573",
    productName: "Sản phẩm 3235542573",
    productLink: "https://www.lazada.vn/products/i3235542573.html",
    initialPrice: 1000000,
    minPrice: 950000,
    lastPrice: 950000,
    outOfStock: false,
    addedAt: "2026-12-17T00:00:00.000Z",
    lastCheckedAt: "2026-12-17T00:00:00.000Z",
    ...overrides,
  };
}

describe("deal-detector (price change)", () => {
  it("triggers alert when price decreases and marks new all-time low", () => {
    const item = makeWatchItem();
    const product = makeProduct(3235542573, 850000);
    const res = evaluateDeal(item, product, {
      now: new Date("2026-12-18T01:00:00.000Z"),
    });

    assert.equal(res.shouldAlert, true);
    assert.ok(res.reasons.includes("PRICE_DECREASED"));
    assert.ok(res.reasons.includes("NEW_ALL_TIME_LOW"));
    assert.equal(res.priceDiff, -100000);
    assert.equal(res.updatedItem.minPrice, 850000);
    assert.equal(res.updatedItem.lastPrice, 850000);
  });

  it("triggers alert when price increases", () => {
    const item = makeWatchItem({ lastPrice: 950000, minPrice: 900000 });
    const product = makeProduct(3235542573, 1050000);
    const res = evaluateDeal(item, product, {
      now: new Date("2026-12-18T01:00:00.000Z"),
    });

    assert.equal(res.shouldAlert, true);
    assert.deepEqual(res.reasons, ["PRICE_INCREASED"]);
    assert.equal(res.priceDiff, 100000);
    assert.equal(res.updatedItem.minPrice, 900000);
    assert.equal(res.updatedItem.lastPrice, 1050000);
  });

  it("still alerts when price is unchanged (15-min heartbeat)", () => {
    const item = makeWatchItem({ lastPrice: 950000 });
    const res = evaluateDeal(item, makeProduct(3235542573, 950000));
    assert.equal(res.shouldAlert, true);
    assert.deepEqual(res.reasons, ["PRICE_UNCHANGED"]);
    assert.equal(res.priceDiff, 0);
  });
});

describe("bot handlers & cron", () => {
  function createMockDeps(
    productsById: Record<string, ProductInfo>
  ): {
    deps: BotDependencies;
    sentMessages: Array<{ chatId: string; text: string }>;
  } {
    const sentMessages: Array<{ chatId: string; text: string }> = [];
    const storage = new MemoryWatchlistStorage();
    const config = loadBotConfig({
      TELEGRAM_BOT_TOKEN: "test-token",
      ALLOWED_CHAT_IDS: "1001",
      UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "token",
    });

    const lazada = new LazadaProductClient({
      fetchImpl: async (input) => {
        const url = new URL(String(input));
        const ids = (url.searchParams.get("ids") ?? "")
          .split(",")
          .filter(Boolean);
        const found = ids
          .map((id) => productsById[id])
          .filter((p): p is ProductInfo => Boolean(p));

        if (ids.length === 1 && found.length === 1) {
          return new Response(
            JSON.stringify({ status: "success", count: 1, productInfo: found[0] }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({ status: "success", count: found.length, products: found }),
          { status: 200 }
        );
      },
    });

    const telegram = new TelegramClient("test-token", async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        chat_id: string;
        text: string;
      };
      sentMessages.push({ chatId: String(body.chat_id), text: body.text });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    return {
      deps: { config, storage, lazada, telegram },
      sentMessages,
    };
  }

  it("handles /add, /list, /remove and notifies on both price drop and price increase", async () => {
    const products: Record<string, ProductInfo> = {
      "3235542573": makeProduct(3235542573, 800000),
    };
    const { deps, sentMessages } = createMockDeps(products);

    // Unauthorized chat
    const unauth = await handleTelegramUpdate(
      { message: { chat: { id: 9999 }, text: "/list" } },
      deps
    );
    assert.equal(unauth.action, "unauthorized");

    // /add
    const addRes = await handleTelegramUpdate(
      { message: { chat: { id: 1001 }, text: "/add 3235542573" } },
      deps
    );
    assert.equal(addRes.action, "add");
    assert.match(sentMessages.at(-1)?.text ?? "", /Đã thêm vào danh sách/);

    // /list
    await handleTelegramUpdate(
      { message: { chat: { id: 1001 }, text: "/list" } },
      deps
    );
    assert.match(sentMessages.at(-1)?.text ?? "", /3235542573/);

    // Price unchanged -> heartbeat alert
    const noChange = await runPriceCheckAll(deps);
    assert.equal(noChange.alertsSent, 1);
    assert.match(sentMessages.at(-1)?.text ?? "", /GIỮ NGUYÊN/);

    // Price drops -> alert
    products["3235542573"] = makeProduct(3235542573, 650000);
    const dropSummary = await runPriceCheckAll(deps);
    assert.equal(dropSummary.alertsSent, 1);
    assert.match(sentMessages.at(-1)?.text ?? "", /GIÁ GIẢM/);

    // Price increases -> alert
    products["3235542573"] = makeProduct(3235542573, 720000);
    const upSummary = await runPriceCheckAll(deps);
    assert.equal(upSummary.alertsSent, 1);
    assert.match(sentMessages.at(-1)?.text ?? "", /GIÁ TĂNG/);

    // /remove
    await handleTelegramUpdate(
      { message: { chat: { id: 1001 }, text: "/remove 3235542573" } },
      deps
    );
    assert.match(sentMessages.at(-1)?.text ?? "", /Đã xóa sản phẩm/);
  });
});
