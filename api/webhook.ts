import { handleTelegramUpdate, type TelegramUpdate } from "../src/bot/handlers.js";
import { createBotDependencies } from "../src/bot/runtime.js";
import { escapeHtml } from "../src/bot/telegram.js";

export async function POST(request: Request): Promise<Response> {
  const deps = createBotDependencies();

  if (deps.config.telegramWebhookSecret) {
    const headerSecret = request.headers.get("x-telegram-bot-api-secret-token");
    if (headerSecret !== deps.config.telegramWebhookSecret) {
      return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const result = await handleTelegramUpdate(update, deps);
    return Response.json({ ok: true, ...result });
  } catch (err) {
    console.error("Webhook error:", err);
    const errMsg = err instanceof Error ? err.message : "Internal error";
    const chatId = update.message?.chat?.id;
    if (chatId !== undefined) {
      try {
        await deps.telegram.sendMessage(
          chatId,
          `⚠️ <b>Có lỗi xảy ra:</b> ${escapeHtml(errMsg)}`
        );
      } catch (notifyErr) {
        console.error("Failed to send error message to Telegram:", notifyErr);
      }
    }
    return Response.json({ ok: false, error: errMsg }, { status: 200 });
  }
}

export async function GET(): Promise<Response> {
  return Response.json({ ok: true, service: "san-xanh-telegram-webhook" });
}
