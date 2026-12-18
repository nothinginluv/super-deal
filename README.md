# Sàn Xanh Product Data SDK & Telegram Bot Săn Giá Đáy

TypeScript / Node.js SDK tích hợp **Sàn Xanh (Lazada) Product Data API** (`https://data.addlivetag.com/lazada`), kèm **Telegram Bot săn giá đáy** chạy 24/7 trên **Vercel + GitHub Actions + Upstash Redis**.

> **Lưu ý:** API miễn phí cho mục đích học tập / nghiên cứu / công cụ nội bộ — **KHÔNG dùng cho mục đích thương mại**.

## Cấu trúc thư mục

- `src/` — SDK `LazadaProductClient` (`client.ts`, `types.ts`, `utils.ts`, `errors.ts`)
- `src/bot/` — Logic Telegram Bot (`config.ts`, `storage.ts`, `deal-detector.ts`, `telegram.ts`, `handlers.ts`, `runtime.ts`)
- `api/webhook.ts` — Vercel Serverless nhận Telegram Webhook (`/add`, `/list`, `/remove`, `/check`)
- `api/cron.ts` — Vercel Serverless quét giá theo batch 20 ID (`clear_cache=1`)
- `.github/workflows/cron.yml` — GitHub Actions Cron chạy mỗi 15 phút gọi `/api/cron`
- `examples/basic.ts` — Ví dụ sử dụng SDK trực tiếp
- `tests/` — Unit tests (`client.test.ts`, `bot.test.ts`)

## Kiểm tra local

```bash
npm install
npm run typecheck
npm test
```

## Hướng dẫn Deploy Bot 24/7 (Vercel + GitHub Actions + Upstash)

### 1. Tạo Database Upstash Redis (miễn phí)
1. Tạo database trên [Upstash Console](https://console.upstash.com/).
2. Lấy `UPSTASH_REDIS_REST_URL` và `UPSTASH_REDIS_REST_TOKEN`.

### 2. Tạo Telegram Bot
1. Nhắn `@BotFather` tạo bot mới -> lấy `TELEGRAM_BOT_TOKEN`.
2. Nhắn `@userinfobot` để lấy `chatId` cá nhân điền vào `ALLOWED_CHAT_IDS`.

### 3. Deploy lên Vercel
1. Push repo này lên GitHub và import vào Vercel.
2. Thêm các biến môi trường trong Vercel Project Settings (tham khảo `.env.example`):
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_WEBHOOK_SECRET`
   - `ALLOWED_CHAT_IDS`
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
   - `CRON_SECRET`
3. Đăng ký Telegram Webhook sau khi có domain Vercel:
   ```bash
   curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{"url":"https://<your-app>.vercel.app/api/webhook","secret_token":"<TELEGRAM_WEBHOOK_SECRET>"}'
   ```

### 4. Bật GitHub Actions Cron (mỗi 15 phút)
Vào GitHub Repo → **Settings → Secrets and variables → Actions**, thêm 2 secrets:
- `VERCEL_CRON_URL`: `https://<your-app>.vercel.app/api/cron`
- `CRON_SECRET`: khớp với `CRON_SECRET` trên Vercel.

## Các lệnh Telegram Bot

- `/add <link_hoặc_ID>` — Thêm sản phẩm (hỗ trợ cả link rút gọn `s.lazada.vn`, `c.lazada.vn`, `lzd.co`)
- `/list` — Xem danh sách đang theo dõi, giá hiện tại và giá đáy
- `/remove <itemId>` — Xóa sản phẩm khỏi danh sách
- `/check` — Kiểm tra giá mới nhất ngay lập tức (tự động báo mỗi khi giá tăng hoặc giảm)
