import type { ProductInfo } from "../types.js";
import { formatVnd } from "../utils.js";
import type { AlertReason, DealEvaluation } from "./deal-detector.js";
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

const REASON_LABELS: Record<AlertReason, string> = {
  TARGET_REACHED: "Chạm giá mục tiêu",
  NEW_ALL_TIME_LOW: "Lập ĐÁY MỚI",
  SIGNIFICANT_DROP: "Giảm sâu bất ngờ",
};

export function formatDealAlertMessage(
  evaluation: DealEvaluation,
  product: ProductInfo
): string {
  const { reasons, dropFromInitialPercent, previousMinPrice, updatedItem } =
    evaluation;

  const badge = reasons.map((r) => REASON_LABELS[r]).join(" • ");
  const lines = [
    `🔥 <b>SĂN SALE GIÁ ĐÁY!</b> (${escapeHtml(badge)})`,
    ``,
    `🛍 <b>${escapeHtml(product.productName)}</b>`,
    `💰 Giá hiện tại: <b>${formatVnd(product.price)}</b>`,
    `📉 Đáy trước đó: ${formatVnd(previousMinPrice)} | Giá lúc thêm: ${formatVnd(updatedItem.initialPrice)}`,
  ];

  if (dropFromInitialPercent > 0) {
    lines.push(`📊 Giảm: <b>-${dropFromInitialPercent.toFixed(1)}%</b>`);
  }
  if (updatedItem.targetPrice !== undefined) {
    lines.push(`🎯 Mục tiêu của bạn: ${formatVnd(updatedItem.targetPrice)}`);
  }

  lines.push(
    `📦 Tồn kho: ${product.stock} | Đã bán 7 ngày: ${product.sales7d}`,
    `🔗 <a href="${escapeHtml(product.productLink)}">Mở sản phẩm ngay</a>`
  );

  return lines.join("\n");
}

export function formatWatchlistMessage(items: WatchItem[]): string {
  if (items.length === 0) {
    return [
      `📭 Danh sách theo dõi đang trống.`,
      `Dùng <code>/add &lt;link_hoặc_ID&gt; [giá_mục_tiêu]</code> để thêm sản phẩm.`,
    ].join("\n");
  }

  const lines = [`📋 <b>Danh sách đang theo dõi (${items.length}):</b>`, ``];

  for (const [idx, item] of items.entries()) {
    const status = item.outOfStock ? "⛔ Hết hàng" : "✅ Còn hàng";
    const target =
      item.targetPrice !== undefined
        ? ` | 🎯 Mục tiêu: ${formatVnd(item.targetPrice)}`
        : "";
    lines.push(
      `${idx + 1}. <b>${escapeHtml(item.productName)}</b>`,
      `   ID: <code>${escapeHtml(item.itemId)}</code> | ${status}`,
      `   Hiện tại: <b>${formatVnd(item.lastPrice)}</b> | Đáy: ${formatVnd(
        item.minPrice
      )}${target}`,
      `   <a href="${escapeHtml(item.productLink)}">Xem sản phẩm</a>`,
      ``
    );
  }

  return lines.join("\n").trim();
}
