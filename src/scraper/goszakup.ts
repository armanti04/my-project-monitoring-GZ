// Адаптер goszakup.gov.kz: только открытые страницы, без входа и без API (C-1..C-3, C-6).
// Другие площадки (например, zakup.sk.kz) подключаются отдельным адаптером с тем же интерфейсом (C-8).
import * as cheerio from "cheerio";
import { parsePortalDateTime } from "@/core/text";
import { COLUMNS, FIELDS, PORTAL, SEL } from "./selectors";
import { PoliteClient, StructureError } from "./http";
import { detectRegion } from "./regions";

export interface SearchRow {
  announceId: string;
  announceNumber: string | null;
  lotNumber: string;
  title: string;
  description: string | null;
  customerName: string | null;
  amount: number | null;
  method: string | null;
  status: string | null;
  code: string | null;
  region: string | null;
}

export interface AnnounceInfo {
  externalId: string;
  number: string;
  title: string;
  status: string | null;
  method: string | null;
  customerName: string | null;
  customerBin: string | null;
  publishedAt: Date | null;
  acceptStart: Date | null;
  acceptEnd: Date | null;
  url: string;
}

export interface AnnounceLot {
  lotNumber: string;
  title: string;
  description: string | null;
  code: string | null;
  amount: number | null;
  customerName: string | null;
  region: string | null;
}

export interface FileLink {
  name: string;
  url: string;
}

export interface Adapter {
  name: string;
  search(query: { text?: string; code?: string }, page: number): Promise<SearchRow[]>;
  announce(id: string): Promise<{ info: AnnounceInfo; lots: AnnounceLot[]; files: FileLink[]; filesNeedLogin: boolean }>;
  download(url: string): Promise<{ buf: Buffer; fileName?: string; needsLogin: boolean }>;
}

const clean = (s: string | undefined | null) => (s ?? "").replace(/\s+/g, " ").trim();

export function parseAmount(s: string): number | null {
  const t = s.replace(/\s| /g, "").replace(/[^\d.,]/g, "").replace(",", ".");
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : null;
}

function columnMap(headers: string[]): Partial<Record<keyof typeof COLUMNS, number>> {
  const map: Partial<Record<keyof typeof COLUMNS, number>> = {};
  const lower = headers.map((h) => h.toLowerCase());
  for (const [key, needles] of Object.entries(COLUMNS) as [keyof typeof COLUMNS, string[]][]) {
    const idx = lower.findIndex((h, i) => needles.some((n) => h.includes(n)) && !Object.values(map).includes(i));
    if (idx >= 0) map[key] = idx;
  }
  return map;
}

/** Разбор страницы поиска лотов. Если таблицы нет и нет признака «ничего не найдено» - это изменение структуры. */
export function parseSearchPage(html: string, utcOffset = 5): SearchRow[] {
  void utcOffset;
  const $ = cheerio.load(html);
  const table = $(SEL.searchTable).first();
  if (!table.length) {
    if (SEL.emptyMarker.test($("body").text())) return [];
    throw new StructureError("На странице поиска не найдена таблица результатов");
  }
  const headers = table.find("thead th, tr:first-child th").map((_, th) => clean($(th).text())).get();
  const col = columnMap(headers);
  if (col.title === undefined) throw new StructureError(`Не найдена колонка «Наименование» в таблице поиска. Колонки: ${headers.join(" | ")}`);

  const rows: SearchRow[] = [];
  table.find("tbody tr").each((_, tr) => {
    const tds = $(tr).find("td");
    if (tds.length < 3) return;
    const cell = (k: keyof typeof COLUMNS) => (col[k] !== undefined ? tds.eq(col[k]!) : null);
    const link = $(tr).find(SEL.announceLink).first();
    const href = link.attr("href") ?? "";
    const announceId = href.match(/announce\/index\/(\d+)/)?.[1];
    if (!announceId) return;
    const titleCell = cell("title");
    const titleText = clean(titleCell?.find("a, strong, b").first().text() || titleCell?.text());
    const fullTitle = clean(titleCell?.text());
    const lotCellText = clean(cell("lotNumber")?.text());
    const announceText = clean(cell("announce")?.text());
    const customer = clean(cell("customer")?.text()) || null;
    rows.push({
      announceId,
      announceNumber: announceText.match(/[\d]+-\S+|\d{6,}/)?.[0] ?? null,
      lotNumber: lotCellText.match(/[\d]+-\S+|\d+/)?.[0] ?? lotCellText ?? "1",
      title: titleText || fullTitle,
      description: fullTitle !== titleText ? fullTitle : null,
      customerName: customer,
      amount: cell("amount") ? parseAmount(cell("amount")!.text()) : null,
      method: clean(cell("method")?.text()) || null,
      status: clean(cell("status")?.text()) || null,
      code: clean(cell("code")?.text()).match(/\d{6}[\d.]*/)?.[0] ?? null,
      region: detectRegion(`${clean(cell("region")?.text())} ${customer ?? ""}`),
    });
  });
  return rows;
}

function fieldValue($: cheerio.CheerioAPI, labels: string[]): string | null {
  let found: string | null = null;
  $(SEL.formGroup).each((_, el) => {
    if (found) return;
    const label = clean($(el).find("label, th").first().text()).toLowerCase();
    if (!label || !labels.some((l) => label.includes(l))) return;
    const input = $(el).find("input, textarea").first();
    const v = clean(input.attr("value") ?? input.text()) || clean($(el).find("td, .form-control-static, p, span").last().text());
    if (v) found = v;
  });
  return found;
}

export function parseAnnounceGeneral(html: string, id: string, base: string, utcOffset = 5): AnnounceInfo {
  const $ = cheerio.load(html);
  const number = fieldValue($, FIELDS.number);
  const title = fieldValue($, FIELDS.title);
  if (!number || !title) throw new StructureError("На странице объявления не найдены «Номер объявления» и «Наименование»");
  const d = (k: keyof typeof FIELDS) => {
    const v = fieldValue($, FIELDS[k]);
    return v ? parsePortalDateTime(v, utcOffset) : null;
  };
  const customer = fieldValue($, FIELDS.customer);
  return {
    externalId: id,
    number,
    title,
    status: fieldValue($, FIELDS.status),
    method: fieldValue($, FIELDS.method),
    customerName: customer,
    customerBin: (fieldValue($, FIELDS.customerBin) ?? customer ?? "").match(/\d{12}/)?.[0] ?? null,
    publishedAt: d("publishedAt"),
    acceptStart: d("acceptStart"),
    acceptEnd: d("acceptEnd"),
    url: new URL(PORTAL.announcePath(id), base).toString(),
  };
}

export function parseAnnounceLots(html: string): AnnounceLot[] {
  const $ = cheerio.load(html);
  const lots: AnnounceLot[] = [];
  $(SEL.lotsTable).each((_, t) => {
    const headers = $(t).find("thead th, tr:first-child th").map((_, th) => clean($(th).text())).get();
    const col = columnMap(headers);
    if (col.title === undefined || col.lotNumber === undefined) return;
    $(t).find("tbody tr").each((_, tr) => {
      const tds = $(tr).find("td");
      if (tds.length < 3) return;
      const get = (k: keyof typeof COLUMNS) => (col[k] !== undefined ? clean(tds.eq(col[k]!).text()) : "");
      const customer = get("customer") || null;
      lots.push({
        lotNumber: get("lotNumber").match(/[\d]+-\S+|\d+/)?.[0] ?? get("lotNumber"),
        title: get("title"),
        description: null,
        code: get("code").match(/\d{6}[\d.]*/)?.[0] ?? null,
        amount: col.amount !== undefined ? parseAmount(get("amount")) : null,
        customerName: customer,
        region: detectRegion(`${get("region")} ${customer ?? ""}`),
      });
    });
  });
  return lots;
}

export function parseFileLinks(html: string, base: string): { files: FileLink[]; modals: [string, string][]; needsLogin: boolean } {
  const $ = cheerio.load(html);
  const files: FileLink[] = [];
  $(SEL.fileLink).each((_, a) => {
    const href = $(a).attr("href");
    if (!href || href.startsWith("javascript")) return;
    files.push({ name: clean($(a).text()) || href.split("/").pop() || "file", url: new URL(href, base).toString() });
  });
  const modals: [string, string][] = [];
  $("[onclick]").each((_, el) => {
    const m = ($(el).attr("onclick") ?? "").match(SEL.modalTrigger);
    if (m) modals.push([m[1], m[2]]);
  });
  const needsLogin = files.length === 0 && modals.length === 0 && SEL.loginMarker.test($("body").text());
  return { files, modals, needsLogin };
}

/** Browser Automation (C-3): открывает страницу в Chrome, если обычный запрос вернул пустую JS-страницу. */
async function renderWithBrowser(url: string): Promise<string | null> {
  const exe = process.env.CHROME_PATH;
  if (!exe) return null;
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath: exe, headless: true });
  try {
    const page = await browser.newPage({ locale: "ru-RU" });
    await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
    return await page.content();
  } finally {
    await browser.close();
  }
}

export function createGoszakupAdapter(base = process.env.PORTAL_BASE_URL ?? "https://goszakup.gov.kz"): Adapter {
  const client = new PoliteClient(base);
  const offset = Number(process.env.PORTAL_UTC_OFFSET ?? 5);
  const PAGE_SIZE = 50;

  async function getHtml(path: string): Promise<string> {
    const r = await client.request(path);
    const html = r.text ?? "";
    // Если страница пришла без таблиц и с признаками SPA - пробуем через браузер.
    if (!/<table/i.test(html) && /<script/i.test(html) && html.length < 5000) {
      const rendered = await renderWithBrowser(new URL(path, base).toString());
      if (rendered) return rendered;
    }
    return html;
  }

  return {
    name: "goszakup",
    async search(q, page) {
      const params = q.code ? PORTAL.searchByCodeParams(q.code, page, PAGE_SIZE) : PORTAL.searchParams(q.text ?? "", page, PAGE_SIZE);
      return parseSearchPage(await getHtml(`${PORTAL.searchLotsPath}?${params}`), offset);
    },
    async announce(id) {
      const info = parseAnnounceGeneral(await getHtml(PORTAL.announceTab(id, "general")), id, base, offset);
      const lots = parseAnnounceLots(await getHtml(PORTAL.announceTab(id, "lots")));
      const docs = parseFileLinks(await getHtml(PORTAL.announceTab(id, "documents")), base);
      const files = [...docs.files];
      for (const [aid, did] of docs.modals) {
        const modal = parseFileLinks(await getHtml(PORTAL.modalFilesPath(aid, did)), base);
        files.push(...modal.files);
      }
      const uniq = [...new Map(files.map((f) => [f.url, f])).values()];
      return { info, lots, files: uniq, filesNeedLogin: docs.needsLogin };
    },
    async download(url) {
      const r = await client.request(url, { binary: true });
      const needsLogin = /text\/html/i.test(r.contentType) && SEL.loginMarker.test(r.buf?.toString("utf8", 0, 20000) ?? "");
      return { buf: r.buf ?? Buffer.alloc(0), fileName: r.fileName, needsLogin };
    },
  };
}
