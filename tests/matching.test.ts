import { describe, expect, it } from "vitest";
import { matchRequirement } from "@/core/matching";
import { computeVerdict } from "@/core/verdict";
import { feasibility } from "@/core/hints";
import type { CompanyDocInfo, HintInfo, RequirementInfo } from "@/core/types";

const BIN = "123456789012";
const d = (s: string) => new Date(`${s}T00:00:00+05:00`);
const now = d("2026-12-19");
const deadline = d("2027-01-10");
const ctx = { companyBin: BIN, deadline, now };

const licenseReq: RequirementInfo = { type: "license", title: "Лицензия", quote: "должен иметь лицензию", params: { licenseKind: "telecom", wholeContract: true }, mandatory: true, confidence: 0.9 };
const expReq = (years: number): RequirementInfo => ({ type: "experience", title: `Опыт ${years}`, quote: "опыт работы", params: { years }, mandatory: true, confidence: 0.9 });
const lic = (p: Partial<CompanyDocInfo>): CompanyDocInfo => ({ id: 1, type: "license_telecom", title: "Лицензия", ownerBin: BIN, perpetual: true, ...p });
const contract = (id: number, from: string, to: string): CompanyDocInfo => ({ id, type: "contract", ownerBin: BIN, periodFrom: d(from), periodTo: d(to), subject: "доступ к сети интернет" });

const hint = (p: Partial<HintInfo>): HintInfo => ({ docType: "x", title: "X", authority: "egov", steps: [], prepare: [], durationDays: 3, obtainable: true, ...p });

describe("сопоставление требований (M-1..M-4)", () => {
  it("действующая бессрочная лицензия своей компании - «Есть»", () => {
    expect(matchRequirement(licenseReq, [lic({})], ctx).status).toBe("have");
  });

  it("просроченный документ не получает «Есть»", () => {
    const r = matchRequirement(licenseReq, [lic({ perpetual: false, validUntil: d("2026-12-01") })], ctx);
    expect(r.status).toBe("expired");
    expect(r.explanation).toContain("не действует на дату окончания приёма");
  });

  it("документ, истекающий раньше конца договора, - «Просрочен / истекает»", () => {
    const r = matchRequirement(licenseReq, [lic({ perpetual: false, validUntil: d("2027-03-01") })], { ...ctx, contractEnd: d("2027-12-31") });
    expect(r.status).toBe("expired");
  });

  it("документ другой компании не получает «Есть»", () => {
    const r = matchRequirement(licenseReq, [lic({ ownerBin: "987654321098" })], ctx);
    expect(r.status).toBe("missing");
    expect(r.explanation).toContain("другой компании");
  });

  it("опыт 2 года при требовании 3 года - «Частично», с расчётом", () => {
    const docs = [contract(1, "2022-01-01", "2022-12-31"), contract(2, "2023-01-01", "2023-12-31")];
    const r = matchRequirement(expReq(3), docs, ctx);
    expect(r.status).toBe("partial");
    expect(r.calc).toContain("Итого: 2 лет, требуется 3");
  });

  it("пересекающиеся договоры не считаются дважды", () => {
    const docs = [contract(1, "2022-01-01", "2023-12-31"), contract(2, "2023-01-01", "2023-12-31")];
    expect(matchRequirement(expReq(3), docs, ctx).status).toBe("partial");
    expect(matchRequirement(expReq(2), docs, ctx).status).toBe("have");
  });

  it("неуверенно распознанное требование - «Нужна проверка человеком», а не «Есть»", () => {
    expect(matchRequirement({ ...licenseReq, confidence: 0.4 }, [lic({})], ctx).status).toBe("review");
  });

  it("лицензия без распознанного БИН - проверка человеком", () => {
    expect(matchRequirement(licenseReq, [lic({ ownerBin: null })], ctx).status).toBe("review");
  });

  it("налоговая задолженность проверяется порталом", () => {
    expect(matchRequirement({ ...licenseReq, type: "tax", params: {} }, [], ctx).status).toBe("portal");
  });
});

describe("итог по лоту и сроки получения (H-3)", () => {
  const hints = new Map<string, HintInfo>([
    ["bank_guarantee", hint({ docType: "bank_guarantee", durationDays: 3 })],
    ["spectrum_permit", hint({ docType: "spectrum_permit", durationDays: 60 })],
    ["experience", hint({ docType: "experience", obtainable: false, durationDays: null })],
  ]);

  it("все требования есть - «Можно участвовать»", () => {
    expect(computeVerdict([{ title: "a", mandatory: true, status: "have" }, { title: "b", mandatory: true, status: "portal" }], hints, deadline, now).verdict).toBe("can");
  });

  it("недостающее можно получить в срок - «Можно, если успеть дополучить»", () => {
    expect(computeVerdict([{ title: "a", mandatory: true, status: "missing", docType: "bank_guarantee" }], hints, deadline, now).verdict).toBe("can_if");
  });

  it("не успеваем - «Не проходим», и это важнее остальных итогов", () => {
    const v = computeVerdict([
      { title: "a", mandatory: true, status: "missing", docType: "bank_guarantee" },
      { title: "b", mandatory: true, status: "review" },
      { title: "c", mandatory: true, status: "expired", docType: "spectrum_permit" },
    ], hints, deadline, now);
    expect(v.verdict).toBe("cannot");
    expect(v.reason.indexOf("«c»")).toBe(0);
  });

  it("неизвестный срок получения - «Нужна проверка»", () => {
    expect(computeVerdict([{ title: "a", mandatory: true, status: "missing", docType: "unknown" }], hints, deadline, now).verdict).toBe("review");
  });

  it("опыт нельзя быстро получить", () => {
    expect(computeVerdict([{ title: "a", mandatory: true, status: "partial", docType: "experience" }], hints, deadline, now).verdict).toBe("cannot");
  });

  it("крайняя дата обращения = окончание приёма - срок - 1 день запаса", () => {
    const f = feasibility(hint({ durationDays: 3 }), deadline, now);
    expect(f.feasible).toBe(true);
    expect(f.latestStart!.toISOString()).toBe(d("2027-01-06").toISOString());
  });

  it("если порядок неизвестен - честно сообщает", () => {
    expect(feasibility(undefined, deadline, now).text).toContain("неизвестен");
  });
});
