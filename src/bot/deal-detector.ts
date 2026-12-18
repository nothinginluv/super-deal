import type { ProductInfo } from "../types.js";
import type { WatchItem } from "./storage.js";

export type AlertReason =
  | "PRICE_DECREASED"
  | "PRICE_INCREASED"
  | "PRICE_UNCHANGED"
  | "NEW_ALL_TIME_LOW";

export interface DealDetectorOptions {
  now?: Date;
}

export interface DealEvaluation {
  shouldAlert: boolean;
  reasons: AlertReason[];
  previousPrice: number;
  priceDiff: number;
  priceDiffPercent: number;
  dropFromInitialPercent: number;
  previousMinPrice: number;
  updatedItem: WatchItem;
}

/**
 * Evaluates whether a newly fetched `ProductInfo` has a price change
 * (either increased or decreased) compared to `item.lastPrice`.
 */
export function evaluateDeal(
  item: WatchItem,
  product: ProductInfo,
  options: DealDetectorOptions = {}
): DealEvaluation {
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const previousPrice = item.lastPrice;
  const previousMinPrice = item.minPrice;

  const priceDiff = product.price - previousPrice;
  const priceDiffPercent =
    previousPrice > 0 ? (priceDiff / previousPrice) * 100 : 0;

  const dropFromInitialPercent =
    item.initialPrice > 0
      ? ((item.initialPrice - product.price) / item.initialPrice) * 100
      : 0;

  const reasons: AlertReason[] = [];

  if (product.price < previousPrice) {
    reasons.push("PRICE_DECREASED");
    if (product.price < previousMinPrice) {
      reasons.push("NEW_ALL_TIME_LOW");
    }
  } else if (product.price > previousPrice) {
    reasons.push("PRICE_INCREASED");
  } else {
    reasons.push("PRICE_UNCHANGED");
  }

  const shouldAlert = true;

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
    previousPrice,
    priceDiff,
    priceDiffPercent,
    dropFromInitialPercent,
    previousMinPrice,
    updatedItem,
  };
}
