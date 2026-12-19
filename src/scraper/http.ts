// Вежливые запросы к порталу (C-5): один поток, паузы 2-5 секунд, увеличение паузы при 429 и 5xx, robots.txt.

const UA = "Mozilla/5.0 (compatible; ZakupMonitor/1.0; public pages only)";

export class StructureError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "StructureError";
  }
}
export class BlockedError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "BlockedError";
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class PoliteClient {
  private chain: Promise<unknown> = Promise.resolve();
  private last = 0;
  private extraDelay = 0;
  private disallow: string[] | null = null;

  constructor(
    public readonly base: string,
    private minDelayMs = 2000,
    private maxDelayMs = 5000,
  ) {}

  private async loadRobots() {
    if (this.disallow) return;
    this.disallow = [];
    try {
      const r = await fetch(new URL("/robots.txt", this.base), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) return;
      let applies = false;
      for (const raw of (await r.text()).split(/\r?\n/)) {
        const line = raw.replace(/#.*/, "").trim();
        const [k, ...rest] = line.split(":");
        const v = rest.join(":").trim();
        if (/^user-agent$/i.test(k)) applies = v === "*" || /zakupmonitor/i.test(v);
        else if (applies && /^disallow$/i.test(k) && v) this.disallow.push(v);
      }
    } catch {
      /* robots.txt недоступен - продолжаем с осторожностью */
    }
  }

  allowed(url: URL): boolean {
    const p = url.pathname + url.search;
    return !(this.disallow ?? []).some((d) => p.startsWith(d));
  }

  /** Все запросы идут строго по очереди, в один поток. */
  request(pathOrUrl: string, opts: { binary?: boolean } = {}): Promise<{ status: number; text?: string; buf?: Buffer; url: string; contentType: string; fileName?: string }> {
    const run = async () => {
      await this.loadRobots();
      const url = new URL(pathOrUrl, this.base);
      if (url.origin === new URL(this.base).origin && !this.allowed(url)) throw new BlockedError(`Адрес запрещён robots.txt: ${url.pathname}`);
      for (let attempt = 0; attempt < 4; attempt++) {
        const wait = this.minDelayMs + Math.random() * (this.maxDelayMs - this.minDelayMs) + this.extraDelay;
        const since = Date.now() - this.last;
        if (since < wait) await sleep(wait - since);
        this.last = Date.now();
        let r: Response;
        try {
          r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "ru" }, redirect: "follow", signal: AbortSignal.timeout(30000) });
        } catch (e) {
          this.extraDelay = Math.min(300_000, (this.extraDelay || 5000) * 2);
          if (attempt === 3) throw new Error(`Портал недоступен: ${(e as Error).message}`);
          continue;
        }
        if (r.status === 429 || r.status >= 500) {
          this.extraDelay = Math.min(300_000, (this.extraDelay || 5000) * 2);
          const ra = Number(r.headers.get("retry-after"));
          if (ra > 0) await sleep(Math.min(ra * 1000, 600_000));
          if (attempt === 3) {
            if (r.status === 429) throw new BlockedError("Портал ограничил запросы (429). Сбор остановлен до следующего запуска.");
            throw new Error(`Портал отвечает ошибкой ${r.status}`);
          }
          continue;
        }
        if (r.status === 403) throw new BlockedError("Портал отклонил запрос (403) - возможна блокировка. Сбор остановлен.");
        this.extraDelay = Math.max(0, this.extraDelay / 2);
        const contentType = r.headers.get("content-type") ?? "";
        const cd = r.headers.get("content-disposition") ?? "";
        const fn = cd.match(/filename\*=UTF-8''([^;]+)/i)?.[1] ?? cd.match(/filename="?([^";]+)"?/i)?.[1];
        const fileName = fn ? decodeURIComponent(fn) : undefined;
        if (opts.binary) return { status: r.status, buf: Buffer.from(await r.arrayBuffer()), url: r.url, contentType, fileName };
        return { status: r.status, text: await r.text(), url: r.url, contentType, fileName };
      }
      throw new Error("Не удалось выполнить запрос");
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => {});
    return p;
  }
}
