import type { ProductInfo } from "../types.js";
import { formatVnd } from "../utils.js";
import type { DealEvaluation } from "./deal-detector.js";
import type { WatchItem } from "./storage.js";

export interface TelegramMessagePayload {
  chat_id: string | number;
  text: string;
  parse_mode?: "HTML";
  disable_web_page_preview?: boolean;
}

export class TelegramClient {
  private readonly botToken: string;
  private readonly fetchImpl: typeof fetch;

  constructor(botToken: string, fetchImpl: typeof fetch = globalThis.fetch) {
    if (!botToken) {
      throw new Error("TELEGRAM_BOT_TOKEN is required.");
    }
    this.botToken = botToken;
    this.fetchImpl = fetchImpl;
  }

  async sendMessage(
    chatId: string | number,
    htmlText: string,
    disablePreview = false
  ): Promise<void> {
    const endpoint = `https://api.telegram.org/bot${this.botToken}/sendMessage`;
    const payload: TelegramMessagePayload = {
      chat_id: chatId,
      text: htmlText,
      parse_mode: "HTML",
      disable_web_page_preview: disablePreview,
    };

    const res = await this.fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Telegram sendMessage failed (${res.status}): ${body}`);
    }
  }
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function formatDealAlertMessage(
  evaluation: DealEvaluation,
  product: ProductInfo
): string {
  const {
    reasons,
    previousPrice,
    priceDiff,
    priceDiffPercent,
    previousMinPrice,
    updatedItem,
  } = evaluation;

  const isDown = priceDiff < 0;
  const isUp = priceDiff > 0;
  const isNewLow = reasons.includes("NEW_ALL_TIME_LOW");
  const header = isDown
    ? isNewLow
      ? `🔥📉 <b>GIÁ GIẢM &amp; LẬP ĐÁY MỚI!</b>`
      : `📉 <b>GIÁ GIẢM!</b>`
    : isUp
      ? `📈 <b>GIÁ TĂNG!</b>`
      : `✅ <b>CẬP NHẬT GIÁ (GIỮ NGUYÊN)</b>`;

  const stockStatus = product.outOfStock ? "⛔ Hết hàng" : `✅ Còn ${product.stock}`;

  const lines = [
    header,
    ``,
    `🛍 <b>${escapeHtml(product.productName)}</b>`,
    priceDiff === 0
      ? `💰 Giá hiện tại: <b>${formatVnd(product.price)}</b> (không đổi)`
      : `💰 Giá mới: <b>${formatVnd(product.price)}</b> (cũ: ${formatVnd(previousPrice)})`,
  ];

  if (priceDiff !== 0) {
    const sign = priceDiff > 0 ? "+" : "-";
    const absDiff = Math.abs(priceDiff);
    const absPct = Math.abs(priceDiffPercent).toFixed(1);
    lines.push(`📊 Biến động: <b>${sign}${formatVnd(absDiff)} (${sign}${absPct}%)</b>`);
  }

  lines.push(
    `📉 Đáy đã ghi nhận: ${formatVnd(
      Math.min(previousMinPrice, product.price)
    )} | Lúc thêm: ${formatVnd(updatedItem.initialPrice)}`,
    `📦 Tồn kho: ${stockStatus} | Đã bán 7 ngày: ${product.sales7d}`,
    `🔗 <a href="${escapeHtml(product.productLink)}">Mở sản phẩm ngay</a>`
  );

  return lines.join("\n");
}

export function formatWatchlistMessage(items: WatchItem[]): string {
  if (items.length === 0) {
    return [
      `📭 Danh sách theo dõi đang trống.`,
      `Dùng <code>/add &lt;link_hoặc_ID&gt;</code> để thêm sản phẩm.`,
    ].join("\n");
  }

  const lines = [`📋 <b>Danh sách đang theo dõi (${items.length}):</b>`, ``];

  for (const [idx, item] of items.entries()) {
    const status = item.outOfStock ? "⛔ Hết hàng" : "✅ Còn hàng";
    lines.push(
      `${idx + 1}. <b>${escapeHtml(item.productName)}</b>`,
      `   ID: <code>${escapeHtml(item.itemId)}</code> | ${status}`,
      `   Hiện tại: <b>${formatVnd(item.lastPrice)}</b> | Đáy: ${formatVnd(
        item.minPrice
      )}`,
      `   <a href="${escapeHtml(item.productLink)}">Xem sản phẩm</a>`,
      ``
    );
  }

  return lines.join("\n").trim();
}
