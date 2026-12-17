import type { ProductInfo } from "../types.js";
import type { WatchItem } from "./storage.js";

export type AlertReason =
  | "TARGET_REACHED"
  | "NEW_ALL_TIME_LOW"
  | "SIGNIFICANT_DROP";

export interface DealDetectorOptions {
  alertDropPercent: number;
  alertCooldownHours: number;
  now?: Date;
}

export interface DealEvaluation {
  shouldAlert: boolean;
  reasons: AlertReason[];
  dropFromInitialPercent: number;
  previousMinPrice: number;
  updatedItem: WatchItem;
}

/**
 * Evaluates whether a newly fetched `ProductInfo` triggers a "giá đáy / siêu ưu đãi"
 * alert for a tracked `WatchItem`, while enforcing anti-spam cooldowns.
 */
export function evaluateDeal(
  item: WatchItem,
  product: ProductInfo,
  options: DealDetectorOptions
): DealEvaluation {
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const previousMinPrice = item.minPrice;

  const dropFromInitialPercent =
    item.initialPrice > 0
      ? ((item.initialPrice - product.price) / item.initialPrice) * 100
      : 0;

  const reasons: AlertReason[] = [];
  const isAvailable = !product.outOfStock && product.stock > 0;

  if (isAvailable) {
    if (item.targetPrice !== undefined && product.price <= item.targetPrice) {
      reasons.push("TARGET_REACHED");
    }
    if (product.price < previousMinPrice) {
      reasons.push("NEW_ALL_TIME_LOW");
    }
    if (dropFromInitialPercent >= options.alertDropPercent) {
      reasons.push("SIGNIFICANT_DROP");
    }
  }

  let shouldAlert = reasons.length > 0;

  // Anti-spam cooldown: suppress duplicate alerts unless price dropped even lower
  if (shouldAlert && item.lastAlertedAt && item.lastAlertedPrice !== undefined) {
    const isDeeperDrop = product.price < item.lastAlertedPrice;
    if (!isDeeperDrop) {
      const elapsedHours =
        (now.getTime() - new Date(item.lastAlertedAt).getTime()) / 3_600_000;
      if (elapsedHours < options.alertCooldownHours) {
        shouldAlert = false;
      }
    }
  }

  const updatedItem: WatchItem = {
    ...item,
    productName: product.productName || item.productName,
    productLink: product.productLink || item.productLink,
    minPrice: Math.min(previousMinPrice, product.price),
    lastPrice: product.price,
    outOfStock: product.outOfStock,
    lastCheckedAt: nowIso,
    lastAlertedPrice: shouldAlert ? product.price : item.lastAlertedPrice,
    lastAlertedAt: shouldAlert ? nowIso : item.lastAlertedAt,
  };

  return {
    shouldAlert,
    reasons,
    dropFromInitialPercent,
    previousMinPrice,
    updatedItem,
  };
}
