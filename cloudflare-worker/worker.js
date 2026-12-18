export default {
  async scheduled(_event, env, ctx) {
    const cronUrl =
      env.VERCEL_CRON_URL || "https://super-deal-eosin.vercel.app/api/cron";

    const run = fetch(cronUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.CRON_SECRET}`,
        "Content-Type": "application/json",
      },
    }).then(async (res) => {
      const text = await res.text();
      if (!res.ok) {
        throw new Error(`Vercel cron failed (${res.status}): ${text}`);
      }
      console.log("Cron result:", text);
    });

    ctx.waitUntil(run);
  },

  async fetch() {
    return new Response("super-deal-cron worker is running", { status: 200 });
  },
};
