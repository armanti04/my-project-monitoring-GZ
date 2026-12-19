// Определение типа, номера, владельца, БИН, дат и срока действия документа по содержимому (F-2, F-4, F-5).
import { DAY_MS, normalize, parseRuDate } from "./text";
import type { DocStatus, DocType } from "./types";

export interface ParsedCompanyDoc {
  type: DocType;
  title: string | null;
  number: string | null;
  ownerName: string | null;
  ownerBin: string | null;
  issuedAt: Date | null;
  validUntil: Date | null;
  perpetual: boolean;
  periodFrom: Date | null;
  periodTo: Date | null;
  subject: string | null;
}

const TYPE_RULES: [DocType, RegExp][] = [
  ["spectrum_permit", /разрешени\S*\s+на\s+использование\s+радиочастотн/],
  ["license_telecom", /лиценз\S*[\s\S]{0,300}(?:связ|телекоммуникац)|(?:связ|телекоммуникац)[\s\S]{0,200}лиценз/],
  ["notification", /уведомлени\S*\s+о\s+начале\s+(?:или\s+прекращении\s+)?(?:осуществления\s+)?деятельност/],
  ["tax_debt", /(?:налогов\S*\s+задолженност|отсутстви\S*\s+(?:\(наличии\)\s+)?задолженност)/],
  ["registration_cert", /справк\S*\s+о\s+(?:государственной\s+)?(?:пере)?регистрации\s+юридическ/],
  ["legal_info", /сведени\S*\s+о\s+зарегистрированном\s+юридическом/],
  ["bank_guarantee", /банковск\S*\s+гаранти/],
  ["auth_letter", /авторизационн\S*\s+письм/],
  ["act", /акт\S*\s+(?:оказанных\s+услуг|выполненных\s+работ|приема[-\s]передачи)/],
  ["contract", /^(?:[\s\S]{0,200})договор\S*\s+(?:№|о\s+(?:государственных\s+)?закупк|на\s+оказание|об\s+оказании)/],
  ["staff_doc", /(?:диплом|сертификат\S*\s+(?:специалиста|о\s+прохождении)|удостоверени\S*\s+о|трудов\S*\s+договор|приказ\S*\s+о\s+приеме)/],
  ["equipment", /(?:накладн|оборотно-сальдов|инвентарн\S*\s+(?:карточк|опис)|основн\S*\s+средств|договор\S*\s+аренды\s+оборудования|перечень\s+оборудования)/],
  ["financial", /(?:бухгалтерск\S*\s+баланс|финансов\S*\s+отчетност|отчет\S*\s+о\s+прибыл)/],
];

export function classifyDoc(text: string, fileName = ""): DocType {
  const head = normalize(`${fileName.replace(/[_-]+/g, " ")} ${text.slice(0, 1500)}`);
  for (const [type, re] of TYPE_RULES) if (re.test(head)) return type;
  return "other";
}

const DATE = String.raw`(\d{1,2}[./]\d{1,2}[./]\d{4})`;

export function parseCompanyDoc(text: string, fileName = ""): ParsedCompanyDoc {
  const t = text.replace(/ /g, " ");
  const n = normalize(t);
  const type = classifyDoc(t, fileName);

  const firstLine = t.split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 3) ?? null;
  const numberM = t.match(/№\s*([\p{L}\p{N}][\p{L}\p{N}\-/.]{1,40})/u);
  const binM = t.match(/(?:БИН|ИИН\/БИН|БИН\/ИИН)[\s:]*(\d{12})/i) ?? t.match(/\b(\d{12})\b/);
  const ownerM = t.match(/((?:ТОО|АО|ИП|ГУ|КГУ|РГП|ГККП)\s*[«"“][^»"”]{2,80}[»"”])/u);

  const issuedM =
    n.match(new RegExp(String.raw`(?:дата\s+выдачи|дата\s+регистрации|выдан[ао]?|дата\s+формирования|дата\s+документа)[\s:]*` + DATE)) ??
    n.match(new RegExp(String.raw`(?:^|[\s(,])от\s+` + DATE));
  const validM = n.match(new RegExp(String.raw`(?:действительн\S*|действует|срок\s+действия|срок\s+действия\s+лицензии)\s*(?:до|по)?[\s:]*(?:до|по)?\s*` + DATE));
  const periodM = n.match(new RegExp(String.raw`(?:период\S*|срок\S*\s+оказания\s+услуг|оказан\S*\s+услуг)?[^\n]{0,60}?(?:^|[\s(:])с\s+` + DATE + String.raw`\s*(?:г\.?|года)?\s+по\s+` + DATE));

  const perpetual = /бессрочн/.test(n);
  const subjectM =
    n.match(/предмет\S*\s+договора[:\s]+([^.]{5,160})/) ??
    n.match(/наименование\s+услуг\S*[:\s]+([^.]{5,160})/) ??
    n.match(/(?:на\s+оказание|об\s+оказании)\s+(услуг[^.]{8,160})/);

  return {
    type,
    title: firstLine ? firstLine.slice(0, 200) : null,
    number: numberM ? numberM[1].replace(/[.,]$/, "") : null,
    ownerName: ownerM ? ownerM[1].replace(/\s+/g, " ") : null,
    ownerBin: binM ? binM[1] : null,
    issuedAt: issuedM ? parseRuDate(issuedM[1]) : null,
    validUntil: validM ? parseRuDate(validM[1]) : null,
    perpetual,
    periodFrom: periodM ? parseRuDate(periodM[1]) : null,
    periodTo: periodM ? parseRuDate(periodM[2]) : null,
    subject: subjectM ? subjectM[1].trim() : null,
  };
}

export interface DocStatusResult {
  status: DocStatus;
  warnings: string[];
}

/** Статус по реестру (F-4) и предупреждение о чужом документе (F-5). */
export function docStatus(
  d: { type: DocType; ownerBin?: string | null; validUntil?: Date | null; perpetual?: boolean },
  companyBin: string,
  now = new Date(),
  expiringDays = 30,
): DocStatusResult {
  const warnings: string[] = [];
  if (d.ownerBin && companyBin && d.ownerBin !== companyBin) {
    warnings.push(`Документ выдан другой компании: БИН ${d.ownerBin}, у нас ${companyBin}`);
    return { status: "needs_review", warnings };
  }
  if (!d.ownerBin && ["license_telecom", "notification", "spectrum_permit", "registration_cert", "legal_info", "tax_debt"].includes(d.type)) {
    warnings.push("БИН владельца в документе не найден");
  }
  if (!d.validUntil && ["staff_doc", "equipment", "financial", "contract", "act"].includes(d.type)) {
    return { status: warnings.length ? "needs_review" : "valid", warnings };
  }
  if (d.perpetual) return { status: warnings.length ? "needs_review" : "valid", warnings };
  if (!d.validUntil) return { status: warnings.length ? "needs_review" : "unknown", warnings };
  const left = d.validUntil.getTime() - now.getTime();
  if (left < 0) return { status: "expired", warnings };
  if (left <= expiringDays * DAY_MS) return { status: "expiring", warnings };
  return { status: warnings.length ? "needs_review" : "valid", warnings };
}
