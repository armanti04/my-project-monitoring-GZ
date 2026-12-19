import { describe, expect, it } from "vitest";
import { DEFAULT_SCORING, scoreLot } from "@/core/scoring";
import { containsPhrase } from "@/core/text";

describe("отбор закупок (S-1..S-3)", () => {
  it("«Услуги по доступу к сети Интернет» попадают в отбор", () => {
    const r = scoreLot({ title: "Услуги по доступу к сети Интернет" });
    expect(r.relevance).toBe("match");
    expect(r.score).toBeGreaterThanOrEqual(DEFAULT_SCORING.threshold);
    expect(r.reasons.join(" ")).toContain("доступ к интернету");
  });

  it("«Разработка интернет-портала» не попадает", () => {
    const r = scoreLot({ title: "Разработка интернет-портала" });
    expect(r.relevance).toBe("reject");
    expect(r.reasons.join(" ")).toContain("минус-слово");
  });

  it("учитывает код ЕНС ТРУ 61104", () => {
    const r = scoreLot({ title: "Услуги связи", code: "611040.000.000001" });
    expect(r.score).toBeGreaterThanOrEqual(60);
    expect(r.reasons[0]).toContain("61104");
  });

  it("находит казахские слова", () => {
    expect(scoreLot({ title: "Интернет қызметтері мектептер үшін" }).relevance).toBe("match");
  });

  it("сомнительная закупка уходит «На проверку»", () => {
    expect(scoreLot({ title: "Услуги передачи данных для банкоматов" }).relevance).toBe("review");
  });

  it("интернет-магазин и интернет-реклама отсеиваются", () => {
    expect(scoreLot({ title: "Услуги интернет-рекламы" }).relevance).toBe("reject");
    expect(scoreLot({ title: "Закупка через интернет-магазин" }).relevance).toBe("reject");
  });

  it("поиск фраз учитывает окончания", () => {
    expect(containsPhrase("широкополосного доступа к сети", "широкополосный доступ")).toBe(true);
    expect(containsPhrase("выделенных каналов", "выделенный канал")).toBe(true);
    expect(containsPhrase("канализация", "канал связи")).toBe(false);
  });
});
