import { runPriceCheckAll } from "../src/bot/handlers.js";
import { createBotDependencies } from "../src/bot/runtime.js";

async function handleCron(request: Request): Promise<Response> {
  const deps = createBotDependencies();

  if (deps.config.cronSecret) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${deps.config.cronSecret}`) {
      return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const summary = await runPriceCheckAll(deps);
    console.log("[cron] completed:", JSON.stringify(summary));
    return Response.json({ ok: true, ...summary });
  } catch (err) {
    console.error("Cron error:", err);
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "Internal error" },
      { status: 500 }
    );
  }
}

export async function GET(request: Request): Promise<Response> {
  return handleCron(request);
}

export async function POST(request: Request): Promise<Response> {
  return handleCron(request);
}
