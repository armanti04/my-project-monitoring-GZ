// Интеграционные проверки на отдельной тестовой базе (data/test.db).
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { saveSettings } from "@/lib/settings";
import { seedDictionaries } from "@/services/dictionaries";
import { runCollect } from "@/services/pipeline";
import { runNextJob } from "@/services/jobs";
import { scheduleFolderScan } from "@/services/scheduler";
import type { Adapter } from "@/scraper/goszakup";

const DAY = 86400_000;
let acceptEnd = new Date(Date.now() + 20 * DAY);
let docsDir = "";

const TENDER = `ТЕХНИЧЕСКАЯ СПЕЦИФИКАЦИЯ
Потенциальный поставщик должен иметь лицензию на предоставление услуг в области связи.

Потенциальный поставщик обязан внести обеспечение заявки в размере 1% (банковская гарантия).`;

const fakeAdapter = (): Adapter => ({
  name: "fake",
  async search(q) {
    if (q.text !== "доступ к интернету") return [];
    return [{ announceId: "555", announceNumber: "555-1", lotNumber: "555-1-L1", title: "Услуги по доступу к сети Интернет", description: null, customerName: "ГУ Тест, г. Астана", amount: 1_000_000, method: "ЗЦП", status: "Опубликовано", code: null, region: "г. Астана" }];
  },
  async announce() {
    return {
      info: { externalId: "555", number: "555-1", title: "Интернет", status: "Опубликовано", method: "ЗЦП", customerName: "ГУ Тест, г. Астана", customerBin: null, publishedAt: new Date(), acceptStart: new Date(), acceptEnd, url: "https://goszakup.gov.kz/ru/announce/index/555" },
      lots: [{ lotNumber: "555-1-L1", title: "Услуги по доступу к сети Интернет", description: null, code: null, amount: 1_000_000, customerName: "ГУ Тест", region: "г. Астана" }],
      files: [{ name: "ТС.txt", url: "https://example.invalid/ts.txt" }],
      filesNeedLogin: false,
    };
  },
  async download() {
    return { buf: Buffer.from(TENDER, "utf8"), fileName: "ТС.txt", needsLogin: false };
  },
});

async function snapshot(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const walk = async (d: string) => {
    for (const e of await fs.readdir(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else {
        const st = await fs.stat(p);
        out[p] = createHash("sha256").update(await fs.readFile(p)).digest("hex") + ":" + st.mtimeMs;
      }
    }
  };
  await walk(dir);
  return out;
}

const collect = () => runCollect(null, async () => {}, fakeAdapter());

beforeAll(async () => {
  docsDir = await fs.mkdtemp(path.join(os.tmpdir(), "company-docs-"));
  await fs.cp(path.resolve("demo", "company-docs"), docsDir, { recursive: true });
  await seedDictionaries();
  await saveSettings({ docsDir, companyBin: "123456789012", maxSearchPages: 1 });
  await scheduleFolderScan("test");
  while (await runNextJob()) {}
});

afterAll(async () => {
  await prisma.$disconnect();
  await fs.rm(docsDir, { recursive: true, force: true });
});

describe("сбор, дубли и уведомления", () => {
  it("повторный сбор не создаёт дублей", async () => {
    await collect();
    await collect();
    expect(await prisma.purchase.count({ where: { number: "555-1" } })).toBe(1);
    expect(await prisma.lot.count({ where: { lotNumber: "555-1-L1" } })).toBe(1);
    expect(await prisma.event.count({ where: { type: "new_lot" } })).toBe(1);
    expect(await prisma.tenderFile.count({ where: { status: { not: "replaced" } } })).toBe(1);
  });

  it("требования извлечены, недостающее обеспечение даёт «Можно, если успеть дополучить»", async () => {
    const lot = await prisma.lot.findFirstOrThrow({ where: { lotNumber: "555-1-L1" }, include: { requirements: { include: { match: true } } } });
    const byTitle = Object.fromEntries(lot.requirements.map((r) => [r.title, r.match?.status]));
    expect(byTitle["Лицензия на услуги в области связи"]).toBe("have");
    expect(byTitle["Обеспечение заявки"]).toBe("missing");
    expect(lot.verdict).toBe("can_if");
  });

  it("изменение срока закупки вызывает ровно одно уведомление", async () => {
    acceptEnd = new Date(acceptEnd.getTime() + 5 * DAY);
    await collect();
    await collect();
    const changes = await prisma.event.findMany({ where: { type: "lot_change" } });
    expect(changes).toHaveLength(1);
    expect(changes[0].title).toContain("Срок окончания приёма");
  });
});

describe("папка документов компании", () => {
  it("новый файл в папке меняет статус требования без перезапуска", async () => {
    const before = await snapshot(docsDir);
    await fs.writeFile(
      path.join(docsDir, "Банковская_гарантия.txt"),
      `БАНКОВСКАЯ ГАРАНТИЯ № БГ-001\nПринципал: ТОО «Демо Телеком», БИН 123456789012\nОбеспечение заявки на участие в закупке 555-1\nДата выдачи: 01.12.2026\nДействительна до ${new Date(Date.now() + 60 * DAY).toLocaleDateString("ru-RU")}`,
    );
    // Так же, как это делает фоновый процесс при событии от наблюдателя за папкой.
    await scheduleFolderScan("watch");
    while (await runNextJob()) {}

    const lot = await prisma.lot.findFirstOrThrow({ where: { lotNumber: "555-1-L1" }, include: { requirements: { include: { match: true } } } });
    expect(lot.requirements.find((r) => r.title === "Обеспечение заявки")!.match!.status).toBe("have");
    expect(lot.verdict).toBe("can");

    // Файлы в папке компании не изменяются.
    const after = await snapshot(docsDir);
    for (const [p, sig] of Object.entries(before)) expect(after[p]).toBe(sig);
  });

  it("документ другой компании и просроченный документ не получают «Есть»", async () => {
    const foreign = await prisma.companyDoc.findFirstOrThrow({ where: { ownerBin: "987654321098" } });
    const expired = await prisma.companyDoc.findFirstOrThrow({ where: { type: "spectrum_permit" } });
    expect(foreign.status).toBe("needs_review");
    expect(expired.status).toBe("expired");
    const matches = await prisma.match.findMany({ where: { status: "have" } });
    for (const m of matches) {
      const ids: number[] = JSON.parse(m.docIds);
      expect(ids).not.toContain(foreign.id);
      expect(ids).not.toContain(expired.id);
    }
  });

  it("удалённый файл помечается удалённым", async () => {
    await fs.rm(path.join(docsDir, "Банковская_гарантия.txt"));
    await scheduleFolderScan("watch2");
    while (await runNextJob()) {}
    const d = await prisma.companyDoc.findFirstOrThrow({ where: { path: path.join(docsDir, "Банковская_гарантия.txt") } });
    expect(d.deleted).toBe(true);
    const lot = await prisma.lot.findFirstOrThrow({ where: { lotNumber: "555-1-L1" } });
    expect(lot.verdict).toBe("can_if");
  });
});
