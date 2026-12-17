export interface BotConfig {
  addlivetagApiKey?: string;
  telegramBotToken: string;
  telegramWebhookSecret?: string;
  allowedChatIds: Set<string>;
  upstashUrl: string;
  upstashToken: string;
  cronSecret?: string;
  alertDropPercent: number;
  alertCooldownHours: number;
}

export function loadBotConfig(env: NodeJS.ProcessEnv = process.env): BotConfig {
  const telegramBotToken = env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
  const upstashUrl =
    (env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL)?.trim() ?? "";
  const upstashToken =
    (env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN)?.trim() ?? "";

  const allowedRaw = env.ALLOWED_CHAT_IDS?.trim() ?? "";
  const allowedChatIds = new Set(
    allowedRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );

  const alertDropPercent = Number(env.ALERT_DROP_PERCENT ?? "10");
  const alertCooldownHours = Number(env.ALERT_COOLDOWN_HOURS ?? "6");

  return {
    addlivetagApiKey: env.ADDLIVETAG_API_KEY?.trim() || undefined,
    telegramBotToken,
    telegramWebhookSecret: env.TELEGRAM_WEBHOOK_SECRET?.trim() || undefined,
    allowedChatIds,
    upstashUrl: upstashUrl.replace(/\/+$/, ""),
    upstashToken,
    cronSecret: env.CRON_SECRET?.trim() || undefined,
    alertDropPercent: Number.isFinite(alertDropPercent) ? alertDropPercent : 10,
    alertCooldownHours: Number.isFinite(alertCooldownHours)
      ? alertCooldownHours
      : 6,
  };
}

export function isChatAllowed(
  chatId: string | number,
  allowedChatIds: Set<string>
): boolean {
  if (allowedChatIds.size === 0) {
    return true;
  }
  return allowedChatIds.has(String(chatId));
}
