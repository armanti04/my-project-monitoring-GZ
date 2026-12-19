// Нормализация текста и нечёткий поиск фраз (русский и казахский).

export function normalize(s: string): string {
  return s.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
}

export function tokenize(s: string): string[] {
  return normalize(s).match(/[\p{L}\p{N}]+/gu) ?? [];
}

const STOP = new Set(["к", "по", "и", "в", "на", "с", "для", "о", "от", "до", "а", "сети"]);

/** Основа слова: префикс, покрывающий окончания (доступу ~ доступ, интернету ~ интернет). */
export function stem(word: string): string {
  if (word.length <= 3) return word;
  return word.slice(0, Math.max(4, Math.ceil(word.length * 0.7)));
}

function phraseStems(phrase: string): { s: string; exact: boolean }[] {
  return tokenize(phrase)
    .filter((t) => !STOP.has(t))
    .map((t) => ({ s: t.length <= 3 ? t : stem(t), exact: t.length <= 3 }));
}

/**
 * Ищет фразу в тексте: все значимые слова фразы встречаются по порядку,
 * в окне (число слов + 4), с учётом окончаний.
 */
export function containsPhrase(text: string, phrase: string): boolean {
  const words = tokenize(text);
  const stems = phraseStems(phrase);
  if (stems.length === 0) return false;
  const matches = (w: string, p: { s: string; exact: boolean }) => (p.exact ? w === p.s : w.startsWith(p.s));
  const window = stems.length + 4;
  for (let i = 0; i < words.length; i++) {
    if (!matches(words[i], stems[0])) continue;
    let k = 1;
    let j = i + 1;
    while (k < stems.length && j < words.length && j - i < window) {
      if (matches(words[j], stems[k])) k++;
      j++;
    }
    if (k === stems.length) return true;
  }
  return false;
}

/** Даты в форматах dd.mm.yyyy и yyyy-mm-dd → Date (полночь по Алматы, UTC+5). */
export function parseRuDate(s: string, utcOffsetHours = 5): Date | null {
  let m = s.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  let y: number, mo: number, d: number;
  if (m) {
    d = +m[1];
    mo = +m[2];
    y = +m[3];
  } else {
    m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    y = +m[1];
    mo = +m[2];
    d = +m[3];
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
  return new Date(Date.UTC(y, mo - 1, d, 0, 0, 0) - utcOffsetHours * 3600_000);
}

/** Дата и время портала "2026-12-25 10:00:00" или "25.12.2026 10:00" в часовом поясе портала → UTC. */
export function parsePortalDateTime(s: string, utcOffsetHours = 5): Date | null {
  const base = parseRuDate(s, utcOffsetHours);
  if (!base) return null;
  const t = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!t) return base;
  return new Date(base.getTime() + (+t[1] * 3600 + +t[2] * 60 + +(t[3] ?? 0)) * 1000);
}

export const DAY_MS = 24 * 3600_000;

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY_MS);
}

export function shorten(s: string, n = 400): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
}
