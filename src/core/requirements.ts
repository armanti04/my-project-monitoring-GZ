// Извлечение квалификационных требований из текста документации (D-3, D-4).
// Сначала правила; текст документов - только данные, никаких «инструкций» из него не исполняется.
import { normalize, shorten } from "./text";
import type { RequirementInfo, RequirementParams, RequirementType } from "./types";
import { REQUIREMENT_TYPES } from "./types";

export interface SourceFile {
  name: string;
  pages: string[];
}

interface Rule {
  type: RequirementType;
  re: RegExp;
  params?: (seg: string) => RequirementParams;
  title?: (seg: string, p: RequirementParams) => string;
}

const NUM_WORDS: Record<string, number> = {
  один: 1, одного: 1, одн: 1, два: 2, двух: 2, три: 3, трех: 3, четыре: 4, четырех: 4, пять: 5, пяти: 5,
  шесть: 6, шести: 6, семь: 7, семи: 7, десять: 10, десяти: 10,
};

function extractYears(seg: string): number | undefined {
  const n = normalize(seg);
  let m = n.match(/(\d+(?:[.,]\d+)?)\s*(?:\([^)]{1,20}\)\s*)?(?:год|лет)/);
  if (m) return parseFloat(m[1].replace(",", "."));
  m = n.match(/(?:не менее|не меньше|минимум)?\s*([а-я]+)\s*(?:\([^)]{1,20}\)\s*)?(?:год|лет)/);
  if (m && NUM_WORDS[m[1]] !== undefined) return NUM_WORDS[m[1]];
  return undefined;
}

function extractCount(seg: string): number | undefined {
  const m = normalize(seg).match(/(?:не менее|не меньше|минимум)\s*(\d+)\s*(?:\([^)]{1,20}\)\s*)?(?:специалист|сотрудник|работник|инженер|человек|единиц|ед)/);
  return m ? parseInt(m[1], 10) : undefined;
}

const RULES: Rule[] = [
  {
    type: "salary",
    re: /задолженност\S*\s+по\s+(?:выплате\s+)?(?:заработн|оплате\s+труда)/,
  },
  {
    type: "tax",
    re: /(?:налогов\S*\s+задолженност|задолженност\S*\s+по\s+(?:уплате\s+)?налог|налоговой\s+задолж)/,
  },
  {
    type: "bankruptcy",
    re: /(?:банкрот|ликвидац)/,
  },
  {
    type: "license",
    re: /(?:лиценз|разрешени\S*\s+на\s+(?:использование\s+)?радиочастот|уведомлени\S*\s+о\s+начале)/,
    params: (seg) => {
      const n = normalize(seg);
      const p: RequirementParams = { wholeContract: true };
      if (/радиочастот/.test(n)) p.licenseKind = "spectrum";
      else if (/уведомлени\S*\s+о\s+начале/.test(n) && !/лиценз/.test(n)) p.licenseKind = "notification";
      else p.licenseKind = "telecom";
      return p;
    },
    title: (_s, p) =>
      p.licenseKind === "spectrum"
        ? "Разрешение на использование радиочастотного спектра"
        : p.licenseKind === "notification"
          ? "Уведомление о начале деятельности"
          : "Лицензия на услуги в области связи",
  },
  {
    type: "experience",
    re: /опыт\S*\s+(?:работ|оказани|деятельност)|опыт\s+на\s+рынке|опыта\s+работы/,
    params: (seg) => ({ years: extractYears(seg) }),
    title: (_s, p) => (p.years ? `Опыт оказания аналогичных услуг не менее ${p.years} лет` : "Опыт оказания аналогичных услуг"),
  },
  {
    type: "personnel",
    re: /(?:специалист|квалифицированн\S*\s+(?:персонал|работник)|трудов\S*\s+ресурс|штатн\S*\s+сотрудник|инженерн\S*\s+персонал)/,
    params: (seg) => ({ count: extractCount(seg) }),
    title: (_s, p) => (p.count ? `Квалифицированный персонал: не менее ${p.count}` : "Квалифицированный персонал"),
  },
  {
    type: "material",
    re: /(?:материальн\S*\s+ресурс|оборудовани\S*\s+(?:на\s+праве|в\s+собственност|собственн)|наличи\S*\s+(?:собственного\s+)?оборудовани|наличи\S*\s+транспорт)/,
    title: () => "Материальные ресурсы (оборудование)",
  },
  {
    type: "financial",
    re: /(?:финансов\S*\s+устойчив|финансов\S*\s+отчетност|бухгалтерск\S*\s+баланс)/,
    title: () => "Финансовая устойчивость",
  },
  {
    type: "legal",
    re: /(?:правоспособн|справк\S*\s+о\s+(?:государственной\s+)?(?:пере)?регистрации|свидетельств\S*\s+о\s+(?:государственной\s+)?регистрации)/,
    title: () => "Правоспособность (регистрация юридического лица)",
  },
  {
    type: "other",
    re: /обеспечени\S*\s+(?:заявк|конкурсной\s+заявк)/,
    params: () => ({ kind: "bid_security" }),
    title: () => "Обеспечение заявки",
  },
  {
    type: "other",
    re: /авторизационн\S*\s+письм|письм\S*\s+(?:от\s+)?производител/,
    params: () => ({ kind: "auth_letter" }),
    title: () => "Авторизационное письмо производителя",
  },
  {
    type: "technical",
    re: /(?:соответств\S*\s+(?:требованиям\s+)?техническ\S*\s+спецификац|сертификат\S*\s+соответстви)/,
    title: () => "Техническое соответствие",
  },
];

const OBLIGATION = /(?:должен|должны|обязан|наличи|предостав|подтвержд|требовани|необходим|приложить|прилагает|не\s+(?:должен\s+)?име|отсутстви|не\s+подлежащ|не\s+являться|соответств)/;
const OPTIONAL = /(?:при\s+наличии|желательно|по\s+возможности|на\s+усмотрение)/;

/** Делит страницу на смысловые фрагменты: абзацы, длинные абзацы - на предложения. */
export function segments(page: string): string[] {
  const out: string[] = [];
  for (const para of page.split(/\n\s*\n|\r?\n(?=\s*(?:\d+[.)]|[-•–]))/)) {
    const p = para.replace(/\s+/g, " ").trim();
    if (p.length < 15) continue;
    if (p.length <= 600) out.push(p);
    else out.push(...p.split(/(?<=[.;])\s+(?=[А-ЯЁA-Z0-9])/).filter((s) => s.length >= 15));
  }
  return out;
}

export function extractRequirements(files: SourceFile[]): RequirementInfo[] {
  const found: RequirementInfo[] = [];
  const seen = new Set<string>();

  for (const f of files) {
    f.pages.forEach((page, idx) => {
      for (const seg of segments(page)) {
        const n = normalize(seg);
        if (!OBLIGATION.test(n)) continue;
        for (const rule of RULES) {
          if (!rule.re.test(n)) continue;
          const params = rule.params ? rule.params(seg) : {};
          let confidence = 0.65;
          if (/потенциальн\S*\s+поставщик|участник\S*\s+(?:конкурса|закупк)|поставщик\s+должен/.test(n)) confidence += 0.15;
          if (Object.values(params).some((v) => v !== undefined)) confidence += 0.1;
          if (seg.length > 500) confidence -= 0.15;
          const key = `${rule.type}:${params.kind ?? params.licenseKind ?? ""}`;
          // Одно требование одного типа на лот, если не отличается параметрами: оставляем более уверенное.
          const prev = found.find((r) => `${r.type}:${r.params.kind ?? r.params.licenseKind ?? ""}` === key);
          const rec: RequirementInfo = {
            type: rule.type,
            title: rule.title ? rule.title(seg, params) : REQUIREMENT_TYPES[rule.type],
            quote: shorten(seg, 600),
            fileName: f.name,
            page: idx + 1,
            params,
            mandatory: !OPTIONAL.test(n),
            confidence: Math.min(0.95, Math.max(0.3, Math.round(confidence * 100) / 100)),
            source: "extracted",
          };
          if (prev) {
            if (rec.confidence > prev.confidence || (rec.params.years ?? 0) > (prev.params.years ?? 0)) {
              Object.assign(prev, rec);
            }
            continue;
          }
          if (seen.has(key)) continue;
          seen.add(key);
          found.push(rec);
        }
      }
    });
  }
  return found;
}

/** Технические параметры лота (D-4): скорость, тип подключения, адреса, сроки, SLA, обеспечение, оплата, штрафы. */
export function extractTechParams(files: SourceFile[]): Record<string, string> {
  const text = files.flatMap((f) => f.pages).join("\n");
  const n = text.replace(/\s+/g, " ");
  const out: Record<string, string> = {};
  const grab = (key: string, re: RegExp) => {
    const m = n.match(re);
    if (m) out[key] = shorten(m[0], 200);
  };
  grab("Скорость", /(?:скорост\S*[^.]{0,40}?)?\d+(?:[.,]\d+)?\s*(?:Мбит\/с|Мбит|Гбит\/с|Гбит|Mbps|Gbps)/i);
  grab("Тип подключения", /(?:по\s+)?(?:ВОЛС|оптоволок\S*|волоконно-оптическ\S*\s+лини\S*|радиоканал\S*|спутников\S*\s+канал\S*|ADSL|GPON|медн\S*\s+пар\S*)/i);
  grab("Адрес оказания услуг", /(?:по\s+адрес\S*|адрес\S*\s+оказания\s+услуг)[:\s][^.;]{5,150}/i);
  grab("Срок оказания услуг", /(?:срок\S*\s+оказания\s+услуг|с\s+\d{2}\.\d{2}\.\d{4}\s+по\s+\d{2}\.\d{2}\.\d{4})[^.;]{0,120}/i);
  grab("SLA", /(?:доступност\S*\s+(?:услуг|канал)\S*[^.;]{0,30}?\d{2}(?:[.,]\d+)?\s*%|SLA[^.;]{0,120})/i);
  grab("Обеспечение", /обеспечени\S*\s+(?:исполнения\s+договора|заявк\S*)[^.;]{0,150}/i);
  grab("Оплата", /оплат\S*\s+(?:производится|осуществляется)[^.;]{0,150}/i);
  grab("Штрафы", /(?:неустойк|штраф|пен[ия])\S*[^.;]{0,150}/i);
  return out;
}

/** Срок договора в месяцах, если указан период оказания услуг. */
export function extractContractMonths(files: SourceFile[]): number | null {
  const text = files.flatMap((f) => f.pages).join(" ");
  const m = text.match(/с\s+(\d{2})\.(\d{2})\.(\d{4})\s*(?:г\.?|года)?\s+по\s+(\d{2})\.(\d{2})\.(\d{4})/);
  if (m) {
    const months = (+m[6] - +m[3]) * 12 + (+m[5] - +m[2]) + (+m[4] >= +m[1] ? 1 : 0);
    if (months > 0 && months < 120) return months;
  }
  const m2 = normalize(text).match(/в\s+течение\s+(\d+)\s*(?:\([^)]*\)\s*)?месяц/);
  return m2 ? parseInt(m2[1], 10) : null;
}
