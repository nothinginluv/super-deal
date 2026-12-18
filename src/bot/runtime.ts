import { LazadaProductClient } from "../client.js";
import { loadBotConfig } from "./config.js";
import type { BotDependencies } from "./handlers.js";
import { UpstashWatchlistStorage } from "./storage.js";
import { TelegramClient } from "./telegram.js";

export function createBotDependencies(
  env: NodeJS.ProcessEnv = process.env
): BotDependencies {
  const config = loadBotConfig(env);
  const storage = new UpstashWatchlistStorage(
    config.upstashUrl,
    config.upstashToken
  );
  const lazada = new LazadaProductClient({
    apiKey: config.addlivetagApiKey,
    defaultLocale: "vi-VN",
    timeoutMs: 25_000,
  });
  const telegram = new TelegramClient(config.telegramBotToken);

  return { config, storage, lazada, telegram };
}
