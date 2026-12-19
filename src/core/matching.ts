// Сравнение требований с документами компании - ключевая функция (M-1..M-4).
// Принцип: при сомнении - «Нужна проверка человеком», а не «Есть».
import { DAY_MS, normalize } from "./text";
import type { CompanyDocInfo, DocType, MatchStatus, RequirementInfo } from "./types";
import { DOC_TYPES } from "./types";

export interface MatchContext {
  companyBin: string;
  /** Окончание приёма заявок. */
  deadline: Date | null;
  /** Окончание договора (если известен срок), для лицензий проверяется действие на весь срок. */
  contractEnd?: Date | null;
  now?: Date;
}

export interface MatchResult {
  status: MatchStatus;
  explanation: string;
  docIds: number[];
  calc?: string;
  /** Какой документ нужен, если его нет: ключ для справочника подсказок. */
  docType?: string;
}

const fmt = (d: Date) => d.toLocaleDateString("ru-RU", { timeZone: "Asia/Almaty" });

/** Типы, которые портал проверяет сам по государственным базам данных. */
const PORTAL_CHECKED = new Set(["tax", "bankruptcy", "legal"]);

const NO_TERM = new Set<DocType>(["staff_doc", "equipment", "financial", "contract", "act"]);

const TELECOM_SUBJECT = /(?:интернет|связ|канал|передач\S*\s+данных|телеком|волс|vpn|ip-|широкополосн)/;

function candidateTypes(req: RequirementInfo): DocType[] {
  switch (req.type) {
    case "license":
      if (req.params.licenseKind === "spectrum") return ["spectrum_permit"];
      if (req.params.licenseKind === "notification") return ["notification", "license_telecom"];
      return ["license_telecom"];
    case "experience":
      return ["contract", "act"];
    case "personnel":
      return ["staff_doc"];
    case "material":
      return ["equipment"];
    case "financial":
      return ["financial"];
    case "other":
      if (req.params.kind === "bid_security") return ["bank_guarantee"];
      if (req.params.kind === "auth_letter") return ["auth_letter"];
      return [];
    default:
      return [];
  }
}

function neededDocType(req: RequirementInfo): string | undefined {
  if (req.type === "license") {
    return req.params.licenseKind === "spectrum" ? "spectrum_permit" : req.params.licenseKind === "notification" ? "notification" : "license_telecom";
  }
  const map: Partial<Record<string, string>> = {
    experience: "experience",
    personnel: "staff_doc",
    material: "equipment",
    financial: "financial",
    tax: "tax_debt",
    legal: "registration_cert",
    bankruptcy: "legal_info",
  };
  if (req.type === "other") return req.params.kind === "bid_security" ? "bank_guarantee" : req.params.kind === "auth_letter" ? "auth_letter" : undefined;
  return map[req.type];
}

/** Объединённая длительность периодов договоров в годах (пересечения не считаются дважды). */
export function experienceYears(docs: CompanyDocInfo[], until: Date): { years: number; lines: string[] } {
  const periods = docs
    .filter((d) => d.periodFrom && d.periodTo)
    // Дата окончания включительно: +1 день.
    .map((d) => ({ from: d.periodFrom!.getTime(), to: Math.min(d.periodTo!.getTime() + DAY_MS, until.getTime()), d }))
    .filter((p) => p.to > p.from)
    .sort((a, b) => a.from - b.from);
  const lines: string[] = [];
  let total = 0;
  let curFrom = -1;
  let curTo = -1;
  for (const p of periods) {
    lines.push(`${DOC_TYPES[p.d.type]}${p.d.number ? ` № ${p.d.number}` : ""}: ${fmt(new Date(p.from))} - ${fmt(new Date(p.to - 1))}`);
    if (p.from > curTo) {
      if (curTo > curFrom) total += curTo - curFrom;
      curFrom = p.from;
      curTo = p.to;
    } else curTo = Math.max(curTo, p.to);
  }
  if (curTo > curFrom) total += curTo - curFrom;
  return { years: Math.round((total / (365.25 * DAY_MS)) * 10) / 10, lines };
}

export function matchRequirement(req: RequirementInfo, allDocs: CompanyDocInfo[], ctx: MatchContext): MatchResult {
  const now = ctx.now ?? new Date();
  const checkDate = ctx.deadline ?? now;
  const docType = neededDocType(req);
  const docs = allDocs.filter((d) => !d.deleted);

  if (PORTAL_CHECKED.has(req.type)) {
    return {
      status: "portal",
      explanation: "Портал проверяет по государственным базам, отдельный файл обычно не нужен.",
      docIds: [],
      docType,
    };
  }

  const types = candidateTypes(req);
  if (types.length === 0) {
    return {
      status: "review",
      explanation: "Требование не сводится к конкретному документу из реестра - нужна проверка человеком по цитате.",
      docIds: [],
      docType,
    };
  }

  let candidates = docs.filter((d) => types.includes(d.type));
  const notes: string[] = [];

  // Документы другой компании не учитываются (F-5).
  const foreign = candidates.filter((d) => d.ownerBin && ctx.companyBin && d.ownerBin !== ctx.companyBin);
  if (foreign.length) {
    notes.push(`Не учтено ${foreign.length} док. другой компании (БИН ${[...new Set(foreign.map((d) => d.ownerBin))].join(", ")}).`);
    candidates = candidates.filter((d) => !foreign.includes(d));
  }

  if (req.type === "experience") {
    const relevant = candidates.filter((d) => !d.subject || TELECOM_SUBJECT.test(normalize(`${d.subject} ${d.title ?? ""}`)));
    const { years, lines } = experienceYears(relevant, checkDate);
    const need = req.params.years;
    const calc = [...lines, `Итого: ${years} лет${need ? `, требуется ${need}` : ""}`].join("\n");
    const ids = relevant.map((d) => d.id);
    if (years <= 0) {
      return { status: "missing", explanation: `Договоры и акты по аналогичным услугам с периодами оказания не найдены. ${notes.join(" ")}`.trim(), docIds: ids, calc, docType };
    }
    if (!need) {
      return { status: "review", explanation: `Опыт ${years} лет подтверждён договорами, но требуемый срок в документации не распознан. ${notes.join(" ")}`.trim(), docIds: ids, calc, docType };
    }
    if (years >= need) {
      if (req.confidence < 0.6) return { status: "review", explanation: `Опыт ${years} лет ≥ ${need}, но требование распознано неуверенно.`, docIds: ids, calc, docType };
      return { status: "have", explanation: `Опыт ${years} лет при требовании ${need}. ${notes.join(" ")}`.trim(), docIds: ids, calc, docType };
    }
    return { status: "partial", explanation: `Опыт ${years} лет при требовании ${need}: не хватает ${Math.round((need - years) * 10) / 10}. ${notes.join(" ")}`.trim(), docIds: ids, calc, docType };
  }

  if (candidates.length === 0) {
    return { status: "missing", explanation: `Документ «${DOC_TYPES[types[0]]}» в папке компании не найден. ${notes.join(" ")}`.trim(), docIds: [], docType };
  }

  // Проверка срока действия на дату окончания приёма (и на весь срок договора для лицензий) (M-3).
  const contractEnd = req.params.wholeContract ? ctx.contractEnd ?? null : null;
  // У дипломов, перечня оборудования, отчётности и договоров нет срока действия.
  const validOn = (d: CompanyDocInfo, date: Date) =>
    d.perpetual || NO_TERM.has(d.type) || (d.validUntil ? d.validUntil.getTime() >= date.getTime() : null);

  const valid: CompanyDocInfo[] = [];
  const expired: CompanyDocInfo[] = [];
  const unknownTerm: CompanyDocInfo[] = [];
  for (const d of candidates) {
    const v = validOn(d, checkDate);
    if (v === null) unknownTerm.push(d);
    else if (!v) expired.push(d);
    else if (contractEnd && !validOn(d, contractEnd)) expired.push(d);
    else valid.push(d);
  }

  const withoutBin = (d: CompanyDocInfo) => !d.ownerBin && ["license_telecom", "notification", "spectrum_permit"].includes(d.type);

  if (valid.length) {
    const best = valid[0];
    if (withoutBin(best)) {
      return { status: "review", explanation: `Найден «${best.title ?? DOC_TYPES[best.type]}», но БИН владельца в нём не распознан - сверьте вручную.`, docIds: [best.id], docType };
    }
    if (req.params.count && (req.type === "personnel" || req.type === "material")) {
      if (valid.length >= req.params.count) {
        return { status: "have", explanation: `Найдено документов: ${valid.length}, требуется не менее ${req.params.count}.`, docIds: valid.map((d) => d.id), docType };
      }
      return { status: "partial", explanation: `Найдено документов: ${valid.length}, требуется не менее ${req.params.count}.`, docIds: valid.map((d) => d.id), docType };
    }
    if (req.confidence < 0.6) {
      return { status: "review", explanation: "Документ найден, но требование распознано неуверенно - проверьте по цитате.", docIds: valid.map((d) => d.id), docType };
    }
    if (req.type === "license" && req.params.licenseKind === "notification" && best.type === "license_telecom") {
      notes.push("Вместо уведомления найдена лицензия - обычно этого достаточно, но уточните.");
    }
    const term = best.perpetual ? "бессрочно" : NO_TERM.has(best.type) || !best.validUntil ? "срок действия не требуется" : `действует до ${fmt(best.validUntil)}`;
    return {
      status: "have",
      explanation: `«${best.title ?? DOC_TYPES[best.type]}»${best.number ? ` № ${best.number}` : ""}, ${term}. ${notes.join(" ")}`.trim(),
      docIds: valid.map((d) => d.id),
      docType,
    };
  }

  if (expired.length) {
    const d = expired[0];
    const until = d.validUntil ? fmt(d.validUntil) : "?";
    const what = d.validUntil && d.validUntil.getTime() < checkDate.getTime()
      ? `не действует на дату окончания приёма заявок (${fmt(checkDate)})`
      : `истекает ${until}, раньше окончания договора${contractEnd ? ` (${fmt(contractEnd)})` : ""}`;
    return { status: "expired", explanation: `«${d.title ?? DOC_TYPES[d.type]}» действует до ${until} и ${what}. ${notes.join(" ")}`.trim(), docIds: expired.map((x) => x.id), docType };
  }

  return {
    status: "review",
    explanation: `Найден документ «${unknownTerm[0].title ?? DOC_TYPES[unknownTerm[0].type]}», но срок действия не определён. ${notes.join(" ")}`.trim(),
    docIds: unknownTerm.map((d) => d.id),
    docType,
  };
}
