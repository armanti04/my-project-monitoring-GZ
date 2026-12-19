// Начальные справочники, первый администратор и (при DEMO=1) демо-данные.
import { promises as fs } from "node:fs";
import path from "node:path";
import { prisma } from "../src/lib/db";
import { hashPassword } from "../src/lib/password";
import { DAY_MS } from "../src/core/text";
import { seedDictionaries } from "../src/services/dictionaries";
import { analyzeLot } from "../src/services/analysis";
import { scanFolder } from "../src/services/folderScan";
import { emitNewLotEvent, loadScoring, upsertPurchaseAndLot } from "../src/services/pipeline";
import { ingestTenderFile } from "../src/services/tenderFiles";

async function ensureUsers() {
  if ((await prisma.user.count()) > 0) return;
  const email = process.env.ADMIN_EMAIL ?? "admin@example.local";
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) throw new Error("Задайте ADMIN_PASSWORD в .env для создания первого администратора");
  await prisma.user.create({ data: { name: "Администратор", email, passwordHash: hashPassword(pw), role: "admin" } });
  if (process.env.DEMO === "1" && process.env.DEMO_MANAGER_PASSWORD) {
    await prisma.user.create({
      data: { name: "Менеджер (демо)", email: process.env.DEMO_MANAGER_EMAIL ?? "manager@example.local", passwordHash: hashPassword(process.env.DEMO_MANAGER_PASSWORD), role: "manager" },
    });
  }
}

const now = Date.now();
const days = (n: number) => new Date(now + n * DAY_MS);

const DEMO = [
  { n: "DEMO-1001", file: "astana_internet.txt", title: "Услуги по доступу к сети Интернет", customer: "ГУ «Аппарат акима района (демо)», г. Астана", code: "611040.000.000001", amount: 7_200_000, method: "Запрос ценовых предложений", pub: -3, end: 10 },
  { n: "DEMO-1002", file: "karaganda_schools.txt", title: "Услуги широкополосного доступа к сети Интернет для организаций образования", customer: "ГУ «Отдел образования (демо)», Карагандинская область", code: "611040.000.000002", amount: 38_400_000, method: "Открытый конкурс", pub: -5, end: 6 },
  { n: "DEMO-1003", file: "almaty_channel.txt", title: "Аренда выделенного канала связи (ВОЛС)", customer: "КГП «Городская поликлиника (демо)», г. Алматы", code: "611010.000.000005", amount: 3_600_000, method: "Запрос ценовых предложений", pub: -1, end: 12 },
  { n: "DEMO-1004", file: "zhambyl_satellite.txt", title: "Услуги спутникового интернета для сельских школ", customer: "КГУ «Управление образования Жамбылской области (демо)»", code: "611040.000.000003", amount: 15_000_000, method: "Открытый конкурс", pub: -2, end: 45 },
  { n: "DEMO-1005", file: "pavlodar_iptransit.txt", title: "Услуги IP-транзита и организации VPN", customer: "АО «Региональная энергокомпания (демо)», Павлодарская область", code: null, amount: 9_800_000, method: "Открытый конкурс", pub: -4, end: 3 },
  { n: "DEMO-1006", file: null, title: "Услуги передачи данных для банкоматной сети", customer: "АО «Демо Банк», г. Шымкент", code: null, amount: 2_100_000, method: "Запрос ценовых предложений", pub: -1, end: 9 },
  { n: "DEMO-1007", file: null, title: "Разработка интернет-портала акимата", customer: "ГУ «Аппарат акима (демо)», Костанайская область", code: "620110.000.000001", amount: 5_000_000, method: "Открытый конкурс", pub: -2, end: 14 },
  { n: "DEMO-1008", file: null, title: "Услуги интернет-рекламы", customer: "ТОО «Демо Медиа», г. Алматы", code: null, amount: 1_200_000, method: "Из одного источника", pub: -6, end: 2 },
];

const HISTORY = [
  { n: "DEMO-0901", title: "Услуги доступа к сети Интернет для поликлиник", customer: "Управление здравоохранения Акмолинской области (демо)", pub: -150, stage: "Выиграли", amount: 5_400_000 },
  { n: "DEMO-0902", title: "Интернет для школ района", customer: "Отдел образования Атырауской области (демо)", pub: -120, stage: "Проиграли", amount: 12_000_000 },
  { n: "DEMO-0903", title: "Выделенный канал связи для ЦОН", customer: "НАО ГК (демо), г. Астана", pub: -95, stage: "Выиграли", amount: 8_700_000 },
  { n: "DEMO-0904", title: "Широкополосный доступ к Интернету", customer: "Акимат Мангистауской области (демо)", pub: -70, stage: "Отказались", amount: 4_100_000 },
  { n: "DEMO-0905", title: "Услуги интернет для сельских акиматов", customer: "Аппарат акима ВКО (демо)", pub: -40, stage: "Подана", amount: 6_900_000 },
  { n: "DEMO-0906", title: "Канал связи и передача данных", customer: "КГУ Туркестанской области (демо)", pub: -25, stage: "Проиграли", amount: 3_300_000 },
  { n: "DEMO-0907", title: "Доступ к сети Интернет для библиотек", customer: "Управление культуры Северо-Казахстанской области (демо)", pub: -12, stage: "Готовим заявку", amount: 2_800_000 },
];

async function seedDemo() {
  if ((await prisma.purchase.count()) > 0) return;
  console.log("Демо: сканирование папки документов компании…");
  console.log(await scanFolder());
  const cfg = await loadScoring();
  const tendersDir = path.resolve("demo", "tenders");

  for (const d of DEMO) {
    const info = {
      externalId: d.n, number: d.n, title: d.title, status: "Опубликовано (прием заявок)", method: d.method, customerName: d.customer,
      customerBin: null, publishedAt: days(d.pub), acceptStart: days(d.pub), acceptEnd: days(d.end), url: "https://goszakup.gov.kz/ru/search/lots", source: "demo",
    };
    const { detectRegion } = await import("../src/scraper/regions");
    const res = await upsertPurchaseAndLot(info, { lotNumber: `${d.n}-1`, title: d.title, description: null, code: d.code, amount: d.amount, customerName: d.customer, region: detectRegion(d.customer) }, cfg);
    if (res.lot.relevance === "reject") continue;
    const file = d.file ?? "generic.txt";
    await ingestTenderFile({ purchaseId: res.purchase.id, name: `Техническая_спецификация_${file}`, buf: await fs.readFile(path.join(tendersDir, file)) });
    await analyzeLot(res.lot.id);
    await emitNewLotEvent(res.lot.id);
  }

  for (const h of HISTORY) {
    const { detectRegion } = await import("../src/scraper/regions");
    const p = await prisma.purchase.create({
      data: { number: h.n, title: h.title, customerName: h.customer, status: "Завершено", method: "Открытый конкурс", publishedAt: days(h.pub), acceptEnd: days(h.pub + 14), source: "demo" },
    });
    const lot = await prisma.lot.create({
      data: {
        purchaseId: p.id, lotNumber: `${h.n}-1`, title: h.title, amount: h.amount, region: detectRegion(h.customer), score: 100, relevance: "match",
        stage: h.stage, scoreReasons: JSON.stringify(["Демо-история участия"]), createdAt: days(h.pub),
      },
    });
    if (h.stage === "Готовим заявку") {
      await ingestTenderFile({ purchaseId: p.id, name: "Техническая_спецификация_generic.txt", buf: await fs.readFile(path.join(tendersDir, "generic.txt")) });
      await analyzeLot(lot.id);
    }
  }
  // Демо-события не рассылаются.
  await prisma.event.updateMany({ data: { sentAt: new Date(), sendError: "Демо-данные" } });
}

async function main() {
  await seedDictionaries();
  await ensureUsers();
  if (process.env.DEMO === "1") await seedDemo();
  console.log("Seed завершён");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
