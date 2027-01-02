/**
 * v3.0 (Phase 4 · 축 2) — ‘그날의 한 컷’ 추억첩과 실제 광장 무대(plazaStage) 도메인 (순수 함수).
 *
 *  · 원칙 ① 실제 광장이 먼저다 — 피날레 저녁에 `openPlazaStage()`가 광장 연출(plazaStage)과 한 컷(SavedTableau)을
 *    같은 순간에 채운다. 다음 날 아침이 되면 연출은 해제되고 한 컷·추억 카드만 남는다.
 *  · 원칙 ② 빈 슬롯·점선 표시 금지 — `composeTableau()`는 **참여자만으로** 장면을 배치한다.
 *    1개 가게만 참여해도 그 작품이 장면 중심에 크게 놓인 완성된 장면이 된다(빈 자리 항목을 만들지 않는다).
 *  · 원칙 ③ 참여는 선택 — 아무도 보태지 않아도 주최 가게(hosts)만으로 완성된 한 컷이 열린다.
 *  · 원칙 ④ 하루가 지나면 해제 — `plazaStage.day !== village.day` 이면 읽을 때 null, 저장은 최신 1개만.
 */
import type {
  DayPhase,
  GameData,
  JobId,
  LifeStoriesState,
  PlazaStage,
  SavedTableau,
  SavedTableauParticipant,
  StorySeries,
  TableauHostKind,
  TableauSlot,
  Village,
  Work,
  WorkKind,
} from './types';
import {
  DEFAULT_TABLEAU_TEMPLATE_ID,
  JOB_TABLEAU_CAPTION,
  PLAZA_STAGE_CENTER,
  tableauTemplateOf,
  tableauTemplateIdForSeries,
  type TableauTemplate,
} from '../data/tableaus';
import { JOB_BY_ID } from '../data/jobs';
import { greeterOfShop, protagonistOf } from './firstJob';
import { dayPhaseOf } from './dayPhase';
import { addMemoryEntry, workTokenOf } from './villageMemory';
import { episodeJoinJobsOf, hostJobOf, seriesTemplateOf, type StorySeriesTemplate } from '../data/storySeries';

export const MAX_TABLEAUX = 12;
export const TABLEAU_STAGED_KEEP_DAYS = 1;

export const WORK_KINDS: WorkKind[] = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'];
const HOST_KINDS: TableauHostKind[] = ['birthday', 'concert', 'picnic', 'exhibit', 'festival'];

export function isWorkKind(v: unknown): v is WorkKind {
  return typeof v === 'string' && (WORK_KINDS as string[]).includes(v);
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, max) : null;
}

// ──────────────────────────────────────────────────────────
// 템플릿 · 자막
// ──────────────────────────────────────────────────────────

export function tableauSlotOf(template: TableauTemplate, jobId: WorkKind): TableauSlot | null {
  const a = template.anchors[jobId];
  return a ?? null;
}

export function defaultCaptionOf(jobId: WorkKind): string {
  return JOB_TABLEAU_CAPTION[jobId] ?? '가게의 작품';
}

/** 한 컷 자막 한 줄 — `콩이 · 빵집의 생일 케이크 「딸기 케이크」` (참여한 작품에만 붙는다) */
export function tableauCaptionLine(p: SavedTableauParticipant): string {
  const cap = (p.caption || defaultCaptionOf(p.jobId)).trim();
  const title = (p.workTitle ?? '').trim();
  return `${p.crewName ? `${p.crewName} · ` : ''}${cap}${title ? ` 「${title}」` : ''}`;
}

// ──────────────────────────────────────────────────────────
// composeTableau — 참여자만으로 장면을 배치(빈 슬롯 없음)
// ──────────────────────────────────────────────────────────

export interface ComposedTableauItem {
  participant: SavedTableauParticipant;
  /** 장면 안 중심 좌표 0~1 */
  x: number;
  y: number;
  /** 기준 크기 대비 배율 */
  scale: number;
  caption: string;
  captionLine: string;
  /** anchors 의 원래 자리를 썼는지(참여 수가 적으면 중심으로 재배치) */
  anchored: boolean;
}

export interface ComposedTableau {
  templateId: string;
  title: string;
  hostKind: TableauHostKind;
  hostName: string;
  extraLine: string;
  bg: TableauTemplate['bg'];
  baseProps: TableauTemplate['baseProps'];
  /** 참여한 가게만큼만 들어 있다 — 길이는 항상 participants.length */
  items: ComposedTableauItem[];
  participantCount: number;
  /** 빈 슬롯·점선 자리 수는 항상 0 (금지 규칙) */
  emptySlotCount: 0;
  minParticipants: number;
}

/** 1명일 때 장면 중심 자리 — 템플릿마다 중심이 조금씩 다르다(무대 위 = 조금 위쪽) */
function centerSpotOf(hostKind: TableauHostKind): { x: number; y: number } {
  if (hostKind === 'concert' || hostKind === 'festival') return { x: 0.5, y: 0.56 };
  if (hostKind === 'exhibit') return { x: 0.5, y: 0.56 };
  return { x: 0.5, y: 0.58 };
}

export function composeTableau(templateId: string | null | undefined, participants: SavedTableauParticipant[]): ComposedTableau {
  const tpl = tableauTemplateOf(templateId);
  const list = (participants ?? []).filter((p): p is SavedTableauParticipant => !!p && isWorkKind(p.jobId));
  const n = list.length;

  let items: ComposedTableauItem[] = [];
  if (n === 1) {
    // 1명: 그 작품을 장면 중심에 크게 + 템플릿 baseProps 로 완성(빈 자리 없음)
    const p = list[0];
    const a = tpl.anchors[p.jobId];
    const c = centerSpotOf(tpl.hostKind);
    items = [
      {
        participant: p,
        x: c.x,
        y: c.y,
        scale: Math.max(1.3, (a?.scale ?? 1) * 1.32),
        caption: p.caption || a?.caption || defaultCaptionOf(p.jobId),
        captionLine: tableauCaptionLine(p),
        anchored: false,
      },
    ];
  } else if (n >= 2) {
    const allAnchored = list.every((p) => !!tpl.anchors[p.jobId]);
    if (allAnchored) {
      // 2명 이상: 각자 anchors 자리로 퍼지고, 참여 수에 맞춰 크기를 살짝 조절한다(고정 격자에 구멍을 남기지 않는다)
      const scaleAdj = n <= 2 ? 1.06 : n <= 4 ? 1.0 : n <= 6 ? 0.96 : 0.92;
      items = list.map((p) => {
        const a = tpl.anchors[p.jobId]!;
        return {
          participant: p,
          x: a.x,
          y: a.y,
          scale: Math.max(0.6, a.scale * scaleAdj),
          caption: p.caption || a.caption || defaultCaptionOf(p.jobId),
          captionLine: tableauCaptionLine(p),
          anchored: true,
        };
      });
    } else {
      // anchors 가 없는 직업이 섞여 있으면 참여 수에 맞춰 호를 고르게 나눈다 — 자리 사이에 빈 칸을 만들지 않는다
      const startX = 0.16;
      const endX = 0.84;
      const baseScale = n <= 2 ? 1.08 : n <= 4 ? 0.98 : n <= 6 ? 0.9 : 0.82;
      items = list.map((p, i) => {
        const t = n === 1 ? 0.5 : i / (n - 1);
        const x = startX + (endX - startX) * t;
        const y = 0.6 + (i % 2 === 0 ? 0.06 : -0.04);
        const a = tpl.anchors[p.jobId];
        return {
          participant: p,
          x,
          y,
          scale: baseScale,
          caption: p.caption || a?.caption || defaultCaptionOf(p.jobId),
          captionLine: tableauCaptionLine(p),
          anchored: false,
        };
      });
    }
  }

  // 어떤 경우에도 참여자 수와 장면 항목 수가 같다 — 빈 슬롯 항목을 만들지 않는다
  if (items.length !== n) items = items.slice(0, n);

  return {
    templateId: tpl.templateId,
    title: tpl.title,
    hostKind: tpl.hostKind,
    hostName: tpl.hostName,
    extraLine: tpl.extraLine,
    bg: tpl.bg,
    baseProps: tpl.baseProps,
    items,
    participantCount: n,
    emptySlotCount: 0,
    minParticipants: tpl.minParticipants,
  };
}

// ──────────────────────────────────────────────────────────
// 저장된 한 컷 정리 · 검증
// ──────────────────────────────────────────────────────────

export function sanitizeParticipant(raw: unknown): SavedTableauParticipant | null {
  if (!isObj(raw)) return null;
  if (!isWorkKind(raw.jobId)) return null;
  const tokenRaw = raw.workToken;
  const workToken =
    isObj(tokenRaw) && isWorkKind(tokenRaw.jobId)
      ? {
          jobId: tokenRaw.jobId as WorkKind,
          title: cleanText(tokenRaw.title, 40) ?? '작품',
          look: typeof tokenRaw.look === 'string' ? tokenRaw.look.slice(0, 40) : 'default',
          colors: Array.isArray(tokenRaw.colors)
            ? tokenRaw.colors.filter((c): c is string => typeof c === 'string').map((c) => c.slice(0, 24)).slice(0, 3)
            : [],
          ...(typeof tokenRaw.note === 'string' ? { note: tokenRaw.note.slice(0, 60) } : {}),
        }
      : null;
  return {
    jobId: raw.jobId,
    crewName: cleanText(raw.crewName, 16),
    workId: typeof raw.workId === 'string' && raw.workId ? raw.workId.slice(0, 80) : null,
    workTitle: cleanText(raw.workTitle, 40),
    workToken,
    caption: cleanText(raw.caption, 40) ?? defaultCaptionOf(raw.jobId),
  };
}

export function sanitizeTableau(raw: unknown): SavedTableau | null {
  if (!isObj(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : '';
  if (!id) return null;
  const templateId = typeof raw.templateId === 'string' && raw.templateId.trim() ? raw.templateId.trim().slice(0, 60) : DEFAULT_TABLEAU_TEMPLATE_ID;
  const tpl = tableauTemplateOf(templateId);
  const rawParts = Array.isArray(raw.participants) ? raw.participants : [];
  const seen = new Set<WorkKind>();
  const participants: SavedTableauParticipant[] = [];
  for (const rp of rawParts) {
    const p = sanitizeParticipant(rp);
    if (!p || seen.has(p.jobId)) continue;
    seen.add(p.jobId);
    participants.push(p);
  }
  // 참여한 가게가 하나도 없는 한 컷은 만들지 않는다(빈 슬롯 금지 원칙)
  if (participants.length === 0) return null;
  const day = typeof raw.day === 'number' && Number.isFinite(raw.day) ? Math.max(1, Math.floor(raw.day)) : 1;
  const createdAt = typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? Math.max(0, Math.floor(raw.createdAt)) : 0;
  return {
    id,
    templateId: tpl.templateId,
    title: cleanText(raw.title, 40) ?? tpl.title,
    day,
    createdAt,
    participants,
    hostName: cleanText(raw.hostName, 20) ?? tpl.hostName,
    extraLine: cleanText(raw.extraLine, 90) ?? tpl.extraLine,
    eventTemplateId: typeof raw.eventTemplateId === 'string' ? raw.eventTemplateId.slice(0, 60) : null,
    seriesId: typeof raw.seriesId === 'string' ? raw.seriesId.slice(0, 60) : null,
    stagedDay: typeof raw.stagedDay === 'number' && Number.isFinite(raw.stagedDay) ? Math.floor(raw.stagedDay) : null,
  };
}

export function tableauxOf(village: { tableaux?: unknown } | null | undefined): SavedTableau[] {
  const raw = village?.tableaux;
  if (!Array.isArray(raw)) return [];
  const out: SavedTableau[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const t = sanitizeTableau(item);
    if (!t || seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
  }
  return out.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)).slice(-MAX_TABLEAUX);
}

export function tableauById(data: Pick<GameData, 'village'> | null | undefined, id: string | null | undefined): SavedTableau | null {
  if (!id) return null;
  return tableauxOf(data?.village).find((t) => t.id === id) ?? null;
}

/** 백업 검증용 — tableaux 가 있으면 모양과 상한 확인 */
export function validateTableaux(raw: unknown): string | null {
  if (raw === undefined) return null;
  if (!Array.isArray(raw)) return '한 컷 추억첩 정보가 잘못됐어요.';
  if (raw.length > MAX_TABLEAUX + 20) return '한 컷 추억첩이 너무 길어요.';
  for (const item of raw) {
    if (!isObj(item)) return '한 컷 추억첩 정보가 잘못됐어요.';
    if (typeof item.id !== 'string' || !item.id) return '한 컷 추억첩 정보가 잘못됐어요.';
    if (typeof item.templateId !== 'string' || !item.templateId) return '한 컷 추억첩 정보가 잘못됐어요.';
    if (typeof item.title !== 'string') return '한 컷 추억첩 정보가 잘못됐어요.';
    if (!Array.isArray(item.participants)) return '한 컷 추억첩 정보가 잘못됐어요.';
    if (item.participants.length === 0) return '한 컷 추억첩에 참여한 가게가 없어요.';
    if (item.participants.length > WORK_KINDS.length) return '한 컷 추억첩 정보가 잘못됐어요.';
    for (const p of item.participants) {
      if (!isObj(p) || typeof p.jobId !== 'string' || !isWorkKind(p.jobId) || typeof p.caption !== 'string') {
        return '한 컷 추억첩 정보가 잘못됐어요.';
      }
    }
  }
  return null;
}

export function sanitizePlazaStage(raw: unknown): PlazaStage | null {
  if (!isObj(raw)) return null;
  if (typeof raw.tableauId !== 'string' || !raw.tableauId) return null;
  if (typeof raw.templateId !== 'string' || !raw.templateId) return null;
  const day = typeof raw.day === 'number' && Number.isFinite(raw.day) ? Math.max(1, Math.floor(raw.day)) : 0;
  if (!day) return null;
  const jobs = Array.isArray(raw.participantJobIds)
    ? Array.from(new Set(raw.participantJobIds.filter((j): j is WorkKind => isWorkKind(j)))).slice(0, WORK_KINDS.length)
    : [];
  const hostKind: TableauHostKind = HOST_KINDS.includes(raw.hostKind as TableauHostKind) ? (raw.hostKind as TableauHostKind) : tableauTemplateOf(raw.templateId).hostKind;
  const phaseFrom: DayPhase = raw.phaseFrom === 'afternoon' ? 'afternoon' : 'evening';
  return {
    tableauId: raw.tableauId,
    templateId: tableauTemplateOf(raw.templateId).templateId,
    day,
    participantJobIds: jobs,
    hostKind,
    phaseFrom,
  };
}

export function validatePlazaStage(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (!isObj(raw)) return '광장 무대 정보가 잘못됐어요.';
  if (typeof raw.tableauId !== 'string' || !raw.tableauId) return '광장 무대 정보가 잘못됐어요.';
  if (typeof raw.templateId !== 'string' || !raw.templateId) return '광장 무대 정보가 잘못됐어요.';
  if (typeof raw.day !== 'number' || !Number.isFinite(raw.day)) return '광장 무대 정보가 잘못됐어요.';
  if (!Array.isArray(raw.participantJobIds) || raw.participantJobIds.some((j) => !isWorkKind(j))) return '광장 무대 정보가 잘못됐어요.';
  if (!HOST_KINDS.includes(raw.hostKind as TableauHostKind)) return '광장 무대 정보가 잘못됐어요.';
  if (raw.phaseFrom !== 'afternoon' && raw.phaseFrom !== 'evening') return '광장 무대 정보가 잘못됐어요.';
  return null;
}

/** 저장된 plazaStage(모양만 정리, 날짜 만료는 activePlazaStageOf 가 판단) */
export function rawPlazaStageOf(village: Village | null | undefined): PlazaStage | null {
  return sanitizePlazaStage(village?.plazaStage);
}

const PHASE_RANK: Record<DayPhase, number> = { morning: 0, afternoon: 1, evening: 2 };

/**
 * 지금 마을에 보여 줄 실제 광장 연출 — 그날(`stage.day === village.day`)이고
 * `phaseFrom` 시간대 이상일 때만 유효하다. 다음 날이면 읽을 때 null(해제).
 */
export function activePlazaStageOf(data: Pick<GameData, 'village'> | null | undefined): PlazaStage | null {
  if (!data?.village) return null;
  const st = rawPlazaStageOf(data.village);
  if (!st) return null;
  if (st.day !== data.village.day) return null;
  if (PHASE_RANK[dayPhaseOf(data)] < PHASE_RANK[st.phaseFrom]) return null;
  return st;
}

/** 다음 날 아침 — 광장 연출 해제(저장에서 지운다). 한 컷·추억 카드는 그대로 남는다 */
export function clearPlazaStageForNewDay(data: GameData, newDay?: number): GameData {
  const st = data.village.plazaStage;
  if (!st) return data;
  const day = newDay ?? data.village.day;
  if (st.day === day) return data;
  return { ...data, village: { ...data.village, plazaStage: null } };
}

// ──────────────────────────────────────────────────────────
// 한 컷 저장 · 광장 무대 열기
// ──────────────────────────────────────────────────────────

export interface SaveTableauInput {
  templateId: string;
  /** 참여한 가게 — 주최 가게(hosts) + 플레이어가 보탠 가게 */
  participantJobIds: WorkKind[];
  day?: number;
  title?: string;
  hostName?: string | null;
  extraLine?: string | null;
  eventTemplateId?: string | null;
  seriesId?: string | null;
  /** 직업별로 쓸 작품을 직접 지정(없으면 그 직업의 가장 최근 작품) */
  works?: Partial<Record<WorkKind, { id?: string | null; title?: string | null }>>;
}

function latestWorkOfKind(data: GameData, kind: WorkKind): Work | null {
  const list = data.works.filter((w) => w.jobId === kind).sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt) || b.createdAt - a.createdAt);
  return list[0] ?? null;
}

function participantOf(data: GameData, kind: WorkKind, tpl: TableauTemplate, explicit?: { id?: string | null; title?: string | null }): SavedTableauParticipant {
  const work = explicit?.id ? data.works.find((w) => w.id === explicit.id) ?? null : latestWorkOfKind(data, kind);
  const title = explicit?.title ?? work?.title ?? null;
  const crew = greeterOfShop(data, kind as JobId);
  const anchor = tpl.anchors[kind];
  return {
    jobId: kind,
    crewName: crew?.name ?? null,
    workId: work?.id ?? null,
    workTitle: title,
    workToken: work ? workTokenOf(work) : null,
    caption: anchor?.caption ?? defaultCaptionOf(kind),
  };
}

/** 완성된 한 컷을 village.tableaux 에 더한다(최신 MAX_TABLEAUX 장 유지) */
export function saveTableau(data: GameData, input: SaveTableauInput, now = Date.now()): { data: GameData; tableau: SavedTableau | null } {
  const tpl = tableauTemplateOf(input.templateId);
  const day = input.day ?? data.village.day;
  const jobs: WorkKind[] = [];
  for (const j of input.participantJobIds ?? []) {
    if (isWorkKind(j) && !jobs.includes(j)) jobs.push(j);
  }
  if (jobs.length === 0) return { data, tableau: null };
  const participants = jobs.map((j) => participantOf(data, j, tpl, input.works?.[j]));
  const existing = tableauxOf(data.village);
  // 같은 날 같은 템플릿으로 이미 만든 한 컷이 있으면 새로 만들지 않는다(중복 방지)
  const already = existing.find((t) => t.templateId === tpl.templateId && t.day === day && (t.seriesId ?? null) === (input.seriesId ?? null));
  if (already) return { data, tableau: already };
  let seq = 1;
  for (const t of existing) {
    const m = /-d(\d+)-(\d+)$/.exec(t.id);
    if (m && Number(m[1]) === day) seq = Math.max(seq, Number(m[2]) + 1);
  }
  const id = `tab-s${data.slot.slotId}-d${day}-${seq}`;
  const tableau: SavedTableau = {
    id,
    templateId: tpl.templateId,
    title: cleanText(input.title, 40) ?? tpl.title,
    day,
    createdAt: now,
    participants,
    hostName: cleanText(input.hostName, 20) ?? tpl.hostName,
    extraLine: cleanText(input.extraLine, 90) ?? tpl.extraLine,
    eventTemplateId: input.eventTemplateId ?? null,
    seriesId: input.seriesId ?? null,
    stagedDay: day,
  };
  const list = [...existing, tableau].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)).slice(-MAX_TABLEAUX);
  const kept = new Set(list.map((t) => t.id));
  const removed = existing.filter((t) => !kept.has(t.id)).map((t) => t.id);
  let nextVillage: Village = { ...data.village, tableaux: list, updatedAt: now };
  // 이미 한 컷이 오래되어 정리되면 그 한 컷을 가리키던 추억 카드는 참조만 비운다(카드는 남는다)
  if (removed.length > 0 && Array.isArray(nextVillage.memoryBook)) {
    const rem = new Set(removed);
    nextVillage = {
      ...nextVillage,
      memoryBook: nextVillage.memoryBook.map((e) => (e.tableauId && rem.has(e.tableauId) ? { ...e, tableauId: null } : e)),
    };
  }
  return {
    data: { ...data, village: nextVillage },
    tableau,
  };
}

export interface TableauMemoryInfo {
  seriesId?: string | null;
  eventTemplateId?: string | null;
}

/** 한 컷을 마을 추억첩 카드(kind 'event', tableauId·seriesId)로 남긴다 */
export function recordTableauMemory(data: GameData, tableau: SavedTableau, info: TableauMemoryInfo = {}, now = Date.now()): GameData {
  const first = tableau.participants[0];
  const firstJob = (first?.jobId ?? null) as JobId | null;
  const firstToken = tableau.participants.find((p) => p.workToken)?.workToken ?? null;
  const crews = tableau.participants
    .map((p) => (p.jobId ? greeterOfShop(data, p.jobId as JobId) : null))
    .filter((r): r is NonNullable<typeof r> => !!r)
    .slice(0, 3);
  const player = protagonistOf(data);
  return addMemoryEntry(
    data,
    {
      kind: 'event',
      title: tableau.title,
      summary: tableau.extraLine ?? tableauTemplateOf(tableau.templateId).extraLine,
      jobId: firstJob,
      shopName: firstJob ? data.buildings.find((b) => b.jobId === firstJob)?.customName ?? JOB_BY_ID[firstJob]?.buildingName ?? null : null,
      work: firstToken,
      residents: [...(player ? [player] : []), ...crews].slice(0, 4).map((r) => ({
        id: r.id,
        name: r.name,
        jobId: r.jobId,
        appearance: { ...r.appearance },
      })),
      eventTemplateId: info.eventTemplateId ?? tableau.templateId,
      tableauId: tableau.id,
      seriesId: info.seriesId ?? tableau.seriesId ?? null,
      createdAt: now,
    },
    now,
  );
}

export interface OpenPlazaStageResult {
  data: GameData;
  stage: PlazaStage | null;
  tableau: SavedTableau | null;
  /** 이번 호출에서 새로 열렸는지 */
  opened: boolean;
}

/**
 * 피날레(광장 사건) — 연작의 마지막 날 저녁에 실제 광장 연출과 한 컷을 같은 순간에 채운다.
 *  · 참여 = 주최 가게(hosts) + 플레이어가 보탠 가게(contributedJobIds) — 아무도 안 보태도 주최만으로 성립.
 *  · 이미 한 컷이 있으면 다시 만들지 않고 그대로 돌려준다(중복 방지).
 *  · 추억 카드(kind 'event', tableauId)도 함께 남긴다.
 */
export function openPlazaStage(data: GameData, seriesId: string, now = Date.now()): OpenPlazaStageResult {
  const state: LifeStoriesState | undefined = data.village.lifeStories;
  const series: StorySeries | undefined = state?.series?.find((s) => s.id === seriesId);
  if (!series) return { data, stage: null, tableau: null, opened: false };
  const tpl: StorySeriesTemplate | null = seriesTemplateOf(series.templateId);
  const tableauTemplateId = tpl?.tableauId ?? tableauTemplateIdForSeries(series.templateId) ?? DEFAULT_TABLEAU_TEMPLATE_ID;
  const tableauTpl = tableauTemplateOf(tableauTemplateId);

  // 이미 한 컷이 있으면 그대로 — 광장 연출만 오늘 것이 없으면 다시 세운다
  if (series.tableauId) {
    const existing = tableauxOf(data.village).find((t) => t.id === series.tableauId) ?? null;
    if (existing) {
      if (data.village.plazaStage?.tableauId === existing.id && data.village.plazaStage.day === data.village.day) {
        return { data, stage: activePlazaStageOf(data), tableau: existing, opened: false };
      }
      const stage: PlazaStage = {
        tableauId: existing.id,
        templateId: existing.templateId,
        day: data.village.day,
        participantJobIds: existing.participants.map((p) => p.jobId),
        hostKind: tableauTpl.hostKind,
        phaseFrom: tableauTpl.hostKind === 'picnic' || tableauTpl.hostKind === 'exhibit' ? 'afternoon' : 'evening',
      };
      return {
        data: { ...data, village: { ...data.village, plazaStage: stage, updatedAt: now } },
        stage,
        tableau: existing,
        opened: false,
      };
    }
  }

  const openKinds = new Set(data.buildings.map((b) => b.jobId));
  const jobs: WorkKind[] = [];
  const push = (j: WorkKind | null | undefined) => {
    if (j && isWorkKind(j) && !jobs.includes(j) && openKinds.has(j as JobId)) jobs.push(j);
  };
  for (const h of tpl?.hosts ?? []) push(h);
  for (const h of tpl?.requires ?? []) push(h);
  for (const j of series.contributedJobIds ?? []) push(j);
  if (jobs.length === 0) {
    // 주최 가게가 없어진 옛 세이브 호환 — 열린 첫 가게라도 참여로 세워 한 컷이 비지 않게 한다
    const anyOpen = data.buildings.map((b) => b.jobId).find(isWorkKind);
    if (anyOpen) jobs.push(anyOpen);
  }
  if (jobs.length === 0) return { data, stage: null, tableau: null, opened: false };

  const hostName = tpl?.hostKind === 'birthday' ? '토토' : hostJobOf(tpl) ? greeterOfShop(data, hostJobOf(tpl)!)?.name ?? tableauTpl.hostName : tableauTpl.hostName;
  const saved = saveTableau(
    data,
    {
      templateId: tableauTemplateId,
      participantJobIds: jobs,
      title: tpl?.title ?? tableauTpl.title,
      hostName,
      extraLine: tpl?.extraLine ?? tableauTpl.extraLine,
      eventTemplateId: series.templateId,
      seriesId: series.id,
    },
    now,
  );
  if (!saved.tableau) return { data, stage: null, tableau: null, opened: false };
  const tableau = saved.tableau;

  // 연작에 한 컷 id 를 남긴다
  const st = saved.data.village.lifeStories;
  let withSeries = saved.data;
  if (st?.series) {
    withSeries = {
      ...saved.data,
      village: {
        ...saved.data.village,
        lifeStories: {
          ...st,
          series: st.series.map((s) => (s.id === seriesId ? { ...s, tableauId: tableau.id } : s)),
        },
        updatedAt: now,
      },
    };
  }
  const stage: PlazaStage = {
    tableauId: tableau.id,
    templateId: tableau.templateId,
    day: withSeries.village.day,
    participantJobIds: jobs,
    hostKind: tableauTpl.hostKind,
    phaseFrom: tableauTpl.hostKind === 'picnic' || tableauTpl.hostKind === 'exhibit' ? 'afternoon' : 'evening',
  };
  const withStage: GameData = { ...withSeries, village: { ...withSeries.village, plazaStage: stage, updatedAt: now } };
  const withMemory = recordTableauMemory(withStage, tableau, { seriesId, eventTemplateId: series.templateId }, now);
  return { data: withMemory, stage, tableau, opened: true };
}

/**
 * 구 자동 릴레이(‘미나의 생일 파티’·‘마을 알록 전시회’)와 별빛 축제 완료 호환 —
 * 같은 파이프라인으로 광장 연출 + 한 컷을 만든다.
 */
export function saveLegacyRelayTableau(
  data: GameData,
  info: { eventTemplateId: string; title: string; doneLine?: string | null; participantJobIds: WorkKind[]; hostName?: string | null },
  now = Date.now(),
): { data: GameData; tableau: SavedTableau | null; stage: PlazaStage | null } {
  const tid = info.eventTemplateId;
  const tableauTemplateId = tid.startsWith('festival-starlight')
    ? 'tableau-starlight-festival'
    : tid.includes('birthday')
      ? 'tableau-toto-birthday'
      : 'tableau-flower-exhibit';
  const tpl = tableauTemplateOf(tableauTemplateId);
  const openKinds = new Set(data.buildings.map((b) => b.jobId));
  const jobs = Array.from(new Set(info.participantJobIds.filter((j) => isWorkKind(j) && openKinds.has(j as JobId))));
  if (jobs.length === 0) return { data, tableau: null, stage: null };
  const saved = saveTableau(
    data,
    {
      templateId: tableauTemplateId,
      participantJobIds: jobs,
      title: info.title,
      hostName: info.hostName ?? tpl.hostName,
      extraLine: info.doneLine ?? tpl.extraLine,
      eventTemplateId: info.eventTemplateId,
      seriesId: null,
    },
    now,
  );
  if (!saved.tableau) return { data, tableau: null, stage: null };
  const stage: PlazaStage = {
    tableauId: saved.tableau.id,
    templateId: saved.tableau.templateId,
    day: saved.data.village.day,
    participantJobIds: jobs,
    hostKind: tpl.hostKind,
    phaseFrom: 'evening',
  };
  return {
    data: { ...saved.data, village: { ...saved.data.village, plazaStage: stage, updatedAt: now } },
    tableau: saved.tableau,
    stage,
  };
}

/** 연작의 현재 편에서 플레이어가 보탠 가게를 기록할 수 있는지 — 작품이 들어오면 contributedJobIds 에 쌓는다 */
export function seriesJoinJobsFor(data: GameData, kind: WorkKind): { series: StorySeries; ep: number; jobs: WorkKind[] } | null {
  const series = (data.village.lifeStories?.series ?? []).find((s) => s.status === 'running' || (s.status === 'finale' && !s.tableauId));
  if (!series) return null;
  const tpl = seriesTemplateOf(series.templateId);
  if (!tpl) return null;
  // 피날레 날(마지막 편)에는 주최·도움 가게 어느 쪽이든 보탤 수 있다
  const jobs = episodeJoinJobsOf(tpl, series.episode);
  if (!jobs.includes(kind)) return null;
  return { series, ep: series.episode, jobs };
}

/** 광장 무대에 놓을 작품 — 참여 가게의 최신 작품(없으면 null → 토큰 카드) */
export function stageWorkOfKind(data: GameData, kind: WorkKind): Work | null {
  return latestWorkOfKind(data, kind);
}

/** 광장 무대 연출의 중심 좌표(검증·카메라용) */
export const PLAZA_STAGE_FOCUS = PLAZA_STAGE_CENTER;
