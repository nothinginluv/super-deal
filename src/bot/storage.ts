export interface WatchItem {
  itemId: string;
  productName: string;
  productLink: string;
  targetPrice?: number;
  initialPrice: number;
  minPrice: number;
  lastPrice: number;
  outOfStock: boolean;
  addedAt: string;
  lastCheckedAt: string;
  lastAlertedPrice?: number;
  lastAlertedAt?: string;
}

export interface WatchlistStorage {
  getWatchlist(chatId: string): Promise<WatchItem[]>;
  upsertWatchItem(chatId: string, item: WatchItem): Promise<void>;
  removeWatchItem(chatId: string, itemId: string): Promise<boolean>;
  getActiveChatIds(): Promise<string[]>;
}

const ACTIVE_CHATS_KEY = "sansale:active_chats";
const watchlistKey = (chatId: string) => `sansale:watchlist:${chatId}`;

/**
 * Lightweight Upstash Redis / Vercel KV REST client (zero external dependencies).
 */
export class UpstashWatchlistStorage implements WatchlistStorage {
  private readonly url: string;
  private readonly token: string;
  private readonly fetchImpl: typeof fetch;

  constructor(
    url: string,
    token: string,
    fetchImpl: typeof fetch = globalThis.fetch
  ) {
    if (!url || !token) {
      throw new Error(
        "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required."
      );
    }
    this.url = url.replace(/\/+$/, "");
    this.token = token;
    this.fetchImpl = fetchImpl;
  }

  async getWatchlist(chatId: string): Promise<WatchItem[]> {
    const raw = await this.command<Record<string, string> | string[] | null>([
      "HGETALL",
      watchlistKey(chatId),
    ]);

    if (!raw) return [];

    // Upstash REST returns either an object { field: value } or flat array [field, value, ...]
    const items: WatchItem[] = [];
    if (Array.isArray(raw)) {
      for (let i = 1; i < raw.length; i += 2) {
        try {
          items.push(JSON.parse(raw[i]) as WatchItem);
        } catch {
          // skip malformed entry
        }
      }
    } else {
      for (const val of Object.values(raw)) {
        try {
          items.push(JSON.parse(val) as WatchItem);
        } catch {
          // skip malformed entry
        }
      }
    }

    return items.sort((a, b) => a.addedAt.localeCompare(b.addedAt));
  }

  async upsertWatchItem(chatId: string, item: WatchItem): Promise<void> {
    await this.command([
      "HSET",
      watchlistKey(chatId),
      item.itemId,
      JSON.stringify(item),
    ]);
    await this.command(["SADD", ACTIVE_CHATS_KEY, chatId]);
  }

  async removeWatchItem(chatId: string, itemId: string): Promise<boolean> {
    const deleted = await this.command<number>([
      "HDEL",
      watchlistKey(chatId),
      itemId,
    ]);
    const remaining = await this.command<number>([
      "HLEN",
      watchlistKey(chatId),
    ]);
    if (remaining === 0) {
      await this.command(["SREM", ACTIVE_CHATS_KEY, chatId]);
    }
    return deleted > 0;
  }

  async getActiveChatIds(): Promise<string[]> {
    const members = await this.command<string[]>([
      "SMEMBERS",
      ACTIVE_CHATS_KEY,
    ]);
    return Array.isArray(members) ? members : [];
  }

  private async command<T>(args: Array<string | number>): Promise<T> {
    const res = await this.fetchImpl(this.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
    });

    const data = (await res.json()) as { result?: T; error?: string };
    if (!res.ok || data.error) {
      throw new Error(
        `Upstash Redis error (${res.status}): ${data.error ?? res.statusText}`
      );
    }
    return data.result as T;
  }
}

/**
 * In-memory storage for local development and unit tests.
 */
export class MemoryWatchlistStorage implements WatchlistStorage {
  private readonly chats = new Map<string, Map<string, WatchItem>>();

  async getWatchlist(chatId: string): Promise<WatchItem[]> {
    const map = this.chats.get(chatId);
    if (!map) return [];
    return Array.from(map.values()).sort((a, b) =>
      a.addedAt.localeCompare(b.addedAt)
    );
  }

  async upsertWatchItem(chatId: string, item: WatchItem): Promise<void> {
    let map = this.chats.get(chatId);
    if (!map) {
      map = new Map();
      this.chats.set(chatId, map);
    }
    map.set(item.itemId, item);
  }

  async removeWatchItem(chatId: string, itemId: string): Promise<boolean> {
    const map = this.chats.get(chatId);
    if (!map) return false;
    const existed = map.delete(itemId);
    if (map.size === 0) {
      this.chats.delete(chatId);
    }
    return existed;
  }

  async getActiveChatIds(): Promise<string[]> {
    return Array.from(this.chats.keys());
  }
}
