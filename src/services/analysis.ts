// Извлечение требований по лоту и сравнение с реестром документов.
import { prisma, parseJson } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { matchRequirement } from "@/core/matching";
import { extractContractMonths, extractRequirements, extractTechParams, type SourceFile } from "@/core/requirements";
import { computeVerdict } from "@/core/verdict";
import type { CompanyDocInfo, DocType, HintInfo, MatchStatus, RequirementInfo, RequirementType } from "@/core/types";
import { addDays } from "@/core/text";

export function hintFromRow(h: {
  docType: string; title: string; authority: string; url: string | null; steps: string; prepare: string;
  durationDays: number | null; obtainable: boolean; cost: string | null; source: string | null; checkedAt: Date | null;
}): HintInfo {
  return { ...h, steps: parseJson<string[]>(h.steps, []), prepare: parseJson<string[]>(h.prepare, []) };
}

export async function loadHints(): Promise<Map<string, HintInfo>> {
  const rows = await prisma.hint.findMany();
  return new Map(rows.map((h) => [h.docType, hintFromRow(h)]));
}

export async function loadCompanyDocs(): Promise<CompanyDocInfo[]> {
  const rows = await prisma.companyDoc.findMany({ where: { deleted: false } });
  return rows.map((r) => {
    const m = parseJson<Partial<Record<string, string | boolean | null>>>(r.manual, {});
    const date = (k: string, v: Date | null) => (k in m ? (m[k] ? new Date(m[k] as string) : null) : v);
    return {
      id: r.id,
      type: ((m.type as string) ?? r.type) as DocType,
      title: (m.title as string) ?? r.title,
      number: (m.number as string) ?? r.number,
      ownerName: (m.ownerName as string) ?? r.ownerName,
      ownerBin: (m.ownerBin as string) ?? r.ownerBin,
      issuedAt: date("issuedAt", r.issuedAt),
      validUntil: date("validUntil", r.validUntil),
      perpetual: "perpetual" in m ? Boolean(m.perpetual) : r.perpetual,
      periodFrom: date("periodFrom", r.periodFrom),
      periodTo: date("periodTo", r.periodTo),
      subject: (m.subject as string) ?? r.subject,
      path: r.path,
    };
  });
}

/** Текст файлов закупки в постраничном виде. */
async function lotSources(lotId: number, purchaseId: number): Promise<SourceFile[]> {
  const files = await prisma.tenderFile.findMany({
    where: { purchaseId, status: { in: ["ok", "manual"] }, OR: [{ lotId }, { lotId: null }] },
  });
  return files.map((f) => ({ name: f.name, pages: parseJson<string[]>(f.pagesJson, f.text ? [f.text] : []) }));
}

/** Извлекает требования заново, сохраняя ручные статусы совпадающих требований. */
export async function analyzeLot(lotId: number): Promise<void> {
  const lot = await prisma.lot.findUniqueOrThrow({ where: { id: lotId }, include: { requirements: { include: { match: true } } } });
  const sources = await lotSources(lotId, lot.purchaseId);
  const extracted = extractRequirements(sources);

  const common = await prisma.commonRequirement.findMany();
  const reqs: RequirementInfo[] = [...extracted];
  for (const c of common) {
    if (!reqs.some((r) => r.type === c.type)) {
      reqs.push({ type: c.type as RequirementType, title: c.title, quote: c.text, fileName: c.source, page: null, params: {}, mandatory: c.mandatory, confidence: 0.9, source: "common" });
    }
  }

  const keyOf = (type: string, params: string) => {
    const p = parseJson<Record<string, unknown>>(params, {});
    return `${type}:${p.kind ?? p.licenseKind ?? ""}`;
  };
  const manual = new Map(
    lot.requirements.filter((r) => r.match?.manualStatus).map((r) => [keyOf(r.type, r.params), r.match!]),
  );

  const techParams = extractTechParams(sources);
  const contractMonths = extractContractMonths(sources);

  await prisma.$transaction(async (tx) => {
    await tx.requirement.deleteMany({ where: { lotId } });
    for (const r of reqs) {
      const created = await tx.requirement.create({
        data: {
          lotId, type: r.type, title: r.title, quote: r.quote, fileName: r.fileName ?? null, page: r.page ?? null,
          params: JSON.stringify(r.params), mandatory: r.mandatory, confidence: r.confidence, source: r.source ?? "extracted",
        },
      });
      const prev = manual.get(keyOf(r.type, JSON.stringify(r.params)));
      if (prev) {
        await tx.match.create({
          data: {
            requirementId: created.id, status: prev.status, explanation: prev.explanation, manualStatus: prev.manualStatus,
            manualNote: prev.manualNote, changedBy: prev.changedBy, changedAt: prev.changedAt,
          },
        });
      }
    }
    await tx.lot.update({
      where: { id: lotId },
      data: { techParams: JSON.stringify(techParams), contractMonths: contractMonths ?? lot.contractMonths, analyzedAt: new Date() },
    });
  });

  await matchLot(lotId);
}

/** Сравнение всех требований лота с документами и итог по лоту. */
export async function matchLot(lotId: number, ctx?: { docs?: CompanyDocInfo[]; hints?: Map<string, HintInfo>; companyBin?: string }) {
  const lot = await prisma.lot.findUniqueOrThrow({ where: { id: lotId }, include: { purchase: true, requirements: { include: { match: true } } } });
  const docs = ctx?.docs ?? (await loadCompanyDocs());
  const hints = ctx?.hints ?? (await loadHints());
  const companyBin = ctx?.companyBin ?? (await getSettings()).companyBin;
  const deadline = lot.purchase.acceptEnd;
  const contractEnd = deadline && lot.contractMonths ? addDays(deadline, lot.contractMonths * 30 + 30) : null;

  const items: { title: string; mandatory: boolean; status: MatchStatus; docType?: string | null }[] = [];
  for (const r of lot.requirements) {
    const info: RequirementInfo = {
      type: r.type as RequirementType, title: r.title, quote: r.quote, params: parseJson(r.params, {}),
      mandatory: r.mandatory, confidence: r.confidence, source: r.source as "extracted" | "common",
    };
    const res = matchRequirement(info, docs, { companyBin, deadline, contractEnd });
    const data = { status: res.status, explanation: res.explanation, docIds: JSON.stringify(res.docIds), calc: res.calc ?? null, docType: res.docType ?? null };
    await prisma.match.upsert({ where: { requirementId: r.id }, create: { requirementId: r.id, ...data }, update: data });
    items.push({ title: r.title, mandatory: r.mandatory, status: (r.match?.manualStatus as MatchStatus) ?? res.status, docType: res.docType });
  }

  let v = computeVerdict(items, hints, deadline);
  if (!lot.requirements.some((r) => r.source === "extracted")) {
    const files = await prisma.tenderFile.count({ where: { purchaseId: lot.purchaseId, status: { in: ["ok", "manual"] } } });
    v = {
      verdict: "review",
      reason: files
        ? "Из документации не извлечено ни одного квалификационного требования - проверьте документацию вручную"
        : "Документация закупки не загружена или недоступна без входа - загрузите файлы вручную",
    };
  }
  await prisma.lot.update({ where: { id: lotId }, data: { verdict: v.verdict, verdictReason: v.reason } });
  return v;
}

/** Повторное сравнение по всем лотам в работе (после изменений в папке компании). */
export async function rematchActiveLots(): Promise<number> {
  const lots = await prisma.lot.findMany({
    where: { relevance: { in: ["match", "review"] }, stage: { notIn: ["Выиграли", "Проиграли", "Отказались"] }, analyzedAt: { not: null } },
    select: { id: true },
  });
  const docs = await loadCompanyDocs();
  const hints = await loadHints();
  const companyBin = (await getSettings()).companyBin;
  for (const l of lots) await matchLot(l.id, { docs, hints, companyBin });
  return lots.length;
}
