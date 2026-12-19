import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractContractMonths, extractRequirements, extractTechParams } from "@/core/requirements";
import { docStatus, parseCompanyDoc } from "@/core/companyDocs";
import { extractAny } from "@/core/textExtract";

const demo = (p: string) => readFileSync(path.resolve("demo", p), "utf8");

describe("извлечение требований (D-3, D-4)", () => {
  const reqs = extractRequirements([{ name: "ТС.txt", pages: ["Титульный лист", demo("tenders/karaganda_schools.txt")] }]);

  it("каждое требование - отдельная запись с цитатой, файлом и страницей", () => {
    const types = reqs.map((r) => r.type);
    expect(types).toEqual(expect.arrayContaining(["license", "experience", "material", "financial", "tax"]));
    for (const r of reqs) {
      expect(r.quote.length).toBeGreaterThan(10);
      expect(r.fileName).toBe("ТС.txt");
      expect(r.page).toBe(2);
    }
  });

  it("распознаёт срок опыта «не менее 3 (трех) лет»", () => {
    expect(reqs.find((r) => r.type === "experience")!.params.years).toBe(3);
  });

  it("отличает разрешение на спектр от лицензии", () => {
    const r = extractRequirements([{ name: "a", pages: [demo("tenders/zhambyl_satellite.txt")] }]);
    expect(r.filter((x) => x.type === "license").map((x) => x.params.licenseKind).sort()).toEqual(["spectrum", "telecom"]);
  });

  it("извлекает параметры услуг и срок договора", () => {
    const files = [{ name: "a", pages: [demo("tenders/astana_internet.txt")] }];
    const t = extractTechParams(files);
    expect(t["Скорость"]).toMatch(/200 Мбит/);
    expect(t["Штрафы"]).toBeDefined();
    expect(extractContractMonths(files)).toBe(12);
  });
});

describe("распознавание документов компании (F-2, F-4, F-5)", () => {
  it("лицензия: тип, номер, БИН, бессрочность", () => {
    const p = parseCompanyDoc(demo("company-docs/Лицензии/Лицензия_связь.txt"));
    expect(p).toMatchObject({ type: "license_telecom", number: "19001234", ownerBin: "123456789012", perpetual: true });
    expect(docStatus(p, "123456789012").status).toBe("valid");
  });

  it("просроченное разрешение получает статус «Просрочен»", () => {
    const p = parseCompanyDoc(demo("company-docs/Лицензии/Разрешение_радиочастоты.txt"));
    expect(p.type).toBe("spectrum_permit");
    expect(docStatus(p, "123456789012", new Date("2026-12-19")).status).toBe("expired");
  });

  it("документ другой компании - предупреждение", () => {
    const p = parseCompanyDoc(demo("company-docs/Разное/Лицензия_партнёра.txt"));
    const s = docStatus(p, "123456789012");
    expect(s.status).toBe("needs_review");
    expect(s.warnings[0]).toContain("другой компании");
  });

  it("договор: период оказания услуг и предмет", () => {
    const p = parseCompanyDoc(demo("company-docs/Опыт/Договор_2022_интернет.txt"));
    expect(p.type).toBe("contract");
    expect(p.periodFrom).not.toBeNull();
    expect(p.subject).toContain("интернет");
  });
});

describe("чтение файлов (D-2)", () => {
  it("повреждённый PDF не роняет обработку", async () => {
    const [r] = await extractAny(Buffer.from("not a pdf"), "broken.pdf");
    expect(r.error).toBeDefined();
    expect(r.pages).toEqual([]);
  });

  it("ZIP раскрывается в список файлов", async () => {
    const JSZip = (await import("jszip")).default;
    const z = new JSZip();
    z.file("a.txt", "Потенциальный поставщик должен иметь лицензию в области связи.");
    z.file("inner/b.txt", "текст");
    const files = await extractAny(await z.generateAsync({ type: "nodebuffer" }), "docs.zip");
    expect(files.map((f) => f.name)).toEqual(["docs.zip/a.txt", "docs.zip/inner/b.txt"]);
  });

  it("неподдерживаемый формат возвращает понятную ошибку", async () => {
    const [r] = await extractAny(Buffer.from("x"), "file.xyz");
    expect(r.error).toContain("не поддерживается");
  });
});
