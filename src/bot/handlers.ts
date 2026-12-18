import { LazadaProductClient } from "../client.js";
import type { ProductInfo } from "../types.js";
import { extractLazadaItemId, formatVnd, isHttpUrl } from "../utils.js";
import { type BotConfig, isChatAllowed } from "./config.js";
import { evaluateDeal } from "./deal-detector.js";
import type { WatchItem, WatchlistStorage } from "./storage.js";
import {
  TelegramClient,
  escapeHtml,
  formatDealAlertMessage,
  formatWatchlistMessage,
} from "./telegram.js";

export interface TelegramUpdate {
  update_id?: number;
  message?: {
    message_id?: number;
    chat?: { id: number | string };
    text?: string;
  };
}

export interface BotDependencies {
  config: BotConfig;
  storage: WatchlistStorage;
  lazada: LazadaProductClient;
  telegram: TelegramClient;
}

export interface CronRunSummary {
  totalChats: number;
  totalUniqueItems: number;
  checkedProducts: number;
  alertsSent: number;
  warnings: string[];
}

export async function handleTelegramUpdate(
  update: TelegramUpdate,
  deps: BotDependencies
): Promise<{ handled: boolean; action?: string }> {
  const message = update.message;
  const chatIdRaw = message?.chat?.id;
  const text = message?.text?.trim();

  if (chatIdRaw === undefined || !text) {
    return { handled: false };
  }

  const chatId = String(chatIdRaw);
  if (!isChatAllowed(chatId, deps.config.allowedChatIds)) {
    await deps.telegram.sendMessage(
      chatId,
      "⛔ Bạn không có quyền sử dụng bot này."
    );
    return { handled: true, action: "unauthorized" };
  }

  const [rawCommand, ...args] = text.split(/\s+/);
  const command = rawCommand.split("@")[0].toLowerCase();

  switch (command) {
    case "/start":
    case "/help": {
      await deps.telegram.sendMessage(
        chatId,
        [
          `🤖 <b>Bot Theo Dõi Biến Động Giá Sàn Xanh (Lazada)</b>`,
          ``,
          `Các lệnh hỗ trợ:`,
          `• <code>/add &lt;link_hoặc_ID&gt;</code> — Thêm sản phẩm cần theo dõi giá`,
          `  <i>Ví dụ: /add https://s.lazada.vn/s.nx6wD</i>`,
          `• <code>/list</code> — Xem danh sách đang theo dõi`,
          `• <code>/remove &lt;itemId&gt;</code> — Xóa khỏi danh sách`,
          `• <code>/check</code> — Kiểm tra giá mới nhất ngay lập tức`,
          ``,
          `📌 Mỗi lần quét (15 phút), bot sẽ báo giá mới về Telegram kể cả khi giá tăng, giảm hoặc giữ nguyên.`,
        ].join("\n"),
        true
      );
      return { handled: true, action: "help" };
    }

    case "/add": {
      const targetInput = args[0];
      if (!targetInput) {
        await deps.telegram.sendMessage(
          chatId,
          "⚠️ Cú pháp: <code>/add &lt;link_hoặc_ID&gt;</code>"
        );
        return { handled: true, action: "add_invalid" };
      }

      let product: ProductInfo | null = null;

      if (isHttpUrl(targetInput) && !extractLazadaItemId(targetInput)) {
        const res = await deps.lazada.getProductByUrl(targetInput, {
          clearCache: true,
        });
        product = res.product;
      } else {
        const itemId = extractLazadaItemId(targetInput);
        if (!itemId) {
          await deps.telegram.sendMessage(
            chatId,
            "⚠️ Không nhận diện được ID hoặc link Lazada hợp lệ."
          );
          return { handled: true, action: "add_invalid" };
        }
        product = await deps.lazada.getProductById(itemId, {
          clearCache: true,
        });
      }

      if (!product) {
        await deps.telegram.sendMessage(
          chatId,
          "❌ Không tìm thấy thông tin sản phẩm từ API."
        );
        return { handled: true, action: "add_not_found" };
      }

      const nowIso = new Date().toISOString();
      const item: WatchItem = {
        itemId: String(product.itemId),
        productName: product.productName,
        productLink: product.productLink,
        initialPrice: product.price,
        minPrice: product.price,
        lastPrice: product.price,
        outOfStock: product.outOfStock,
        addedAt: nowIso,
        lastCheckedAt: nowIso,
      };

      await deps.storage.upsertWatchItem(chatId, item);

      await deps.telegram.sendMessage(
        chatId,
        [
          `✅ <b>Đã thêm vào danh sách theo dõi!</b>`,
          `🛍 ${escapeHtml(product.productName)}`,
          `🆔 ID: <code>${escapeHtml(item.itemId)}</code>`,
          `💰 Giá hiện tại: <b>${formatVnd(product.price)}</b>`,
          `📌 Bot sẽ báo định kỳ mỗi 15 phút về tình trạng giá (tăng, giảm hoặc giữ nguyên).`,
        ].join("\n"),
        true
      );
      return { handled: true, action: "add" };
    }

    case "/list": {
      const items = await deps.storage.getWatchlist(chatId);
      await deps.telegram.sendMessage(
        chatId,
        formatWatchlistMessage(items),
        true
      );
      return { handled: true, action: "list" };
    }

    case "/remove": {
      const rawId = args[0];
      const itemId = rawId ? extractLazadaItemId(rawId) ?? rawId : "";
      if (!itemId) {
        await deps.telegram.sendMessage(
          chatId,
          "⚠️ Cú pháp: <code>/remove &lt;itemId&gt;</code>"
        );
        return { handled: true, action: "remove_invalid" };
      }

      const removed = await deps.storage.removeWatchItem(chatId, itemId);
      await deps.telegram.sendMessage(
        chatId,
        removed
          ? `🗑 Đã xóa sản phẩm <code>${escapeHtml(itemId)}</code> khỏi danh sách.`
          : `⚠️ Không tìm thấy sản phẩm <code>${escapeHtml(itemId)}</code> trong danh sách.`
      );
      return { handled: true, action: "remove" };
    }

    case "/check": {
      const items = await deps.storage.getWatchlist(chatId);
      if (items.length === 0) {
        await deps.telegram.sendMessage(
          chatId,
          "📭 Danh sách theo dõi đang trống. Dùng <code>/add</code> trước nhé."
        );
        return { handled: true, action: "check_empty" };
      }

      const result = await checkWatchlistForChats([chatId], deps);
      await deps.telegram.sendMessage(
        chatId,
        `🔄 Đã kiểm tra xong <b>${result.checkedProducts}</b> sản phẩm (gửi <b>${result.alertsSent}</b> cảnh báo giá đáy).`
      );
      return { handled: true, action: "check" };
    }

    default:
      return { handled: false };
  }
}

export async function runPriceCheckAll(
  deps: BotDependencies
): Promise<CronRunSummary> {
  const chatIds = await deps.storage.getActiveChatIds();
  return checkWatchlistForChats(chatIds, deps);
}

async function checkWatchlistForChats(
  chatIds: string[],
  deps: BotDependencies
): Promise<CronRunSummary> {
  if (chatIds.length === 0) {
    return {
      totalChats: 0,
      totalUniqueItems: 0,
      checkedProducts: 0,
      alertsSent: 0,
      warnings: [],
    };
  }

  const chatWatchlists = new Map<string, WatchItem[]>();
  const uniqueIds = new Set<string>();

  for (const chatId of chatIds) {
    const items = await deps.storage.getWatchlist(chatId);
    if (items.length > 0) {
      chatWatchlists.set(chatId, items);
      for (const item of items) {
        uniqueIds.add(item.itemId);
      }
    }
  }

  if (uniqueIds.size === 0) {
    return {
      totalChats: chatIds.length,
      totalUniqueItems: 0,
      checkedProducts: 0,
      alertsSent: 0,
      warnings: [],
    };
  }

  const batchResult = await deps.lazada.getProductsByIds(
    Array.from(uniqueIds),
    {
      clearCache: true,
      limit: 20,
    }
  );

  const productMap = new Map<string, ProductInfo>();
  for (const p of batchResult.products) {
    productMap.set(String(p.itemId), p);
  }

  let alertsSent = 0;
  const now = new Date();

  for (const [chatId, items] of chatWatchlists.entries()) {
    for (const item of items) {
      const product = productMap.get(item.itemId);
      if (!product) continue;

      const evaluation = evaluateDeal(item, product, { now });

      await deps.storage.upsertWatchItem(chatId, evaluation.updatedItem);

      if (evaluation.shouldAlert) {
        const msg = formatDealAlertMessage(evaluation, product);
        await deps.telegram.sendMessage(chatId, msg);
        alertsSent += 1;
      }
    }
  }

  return {
    totalChats: chatWatchlists.size,
    totalUniqueItems: uniqueIds.size,
    checkedProducts: productMap.size,
    alertsSent,
    warnings: batchResult.warnings,
  };
}
