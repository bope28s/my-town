import { useEffect, useMemo, useState } from 'react';
import { useGame } from '../store/gameStore';
import { AvatarImg, KoText, formatShortDate } from './common';
import { Icon, jobIcon, type IconName } from './Icon';
import type { MemoryEntry, MemoryKind } from '../domain/types';
import { JOB_BY_ID } from '../data/jobs';
import { guestDefOf } from '../data/guests';
import { MAX_MEMORY_ENTRIES, MEMORY_STICKERS, memoryBookOf } from '../domain/villageMemory';
import { memoryWorkView } from '../render/memoryToken';
import { sound } from '../audio/sound';

const KIND_META: Record<MemoryKind, { label: string; icon: IconName; tone: string }> = {
  start: { label: '첫걸음', icon: 'home', tone: 'sage' },
  shop: { label: '가게 개업', icon: 'shop', tone: 'wood' },
  event: { label: '이벤트 완료', icon: 'celebrate', tone: 'rose' },
  growth: { label: '마을 성장', icon: 'sprout', tone: 'green' },
  'first-work': { label: '첫 작품', icon: 'palette', tone: 'sky' },
  regular: { label: '단골 달성', icon: 'heart', tone: 'pink' },
};

/**
 * v3 5단계 — 마을 추억첩.
 *  이벤트 완료 · 마을 성장 · 첫 작품 · 단골 달성 · 가게 개업 · 첫걸음 같은 순간이
 *  경량 스냅샷 카드로 시간순(오래된 → 최신) 차곡차곡 쌓인다.
 *  카드를 넘겨보며 제목을 바꾸고 스티커를 붙일 수 있고,
 *  원본 작품을 앨범에서 지워도 여기의 스냅샷(작품 미니 토큰·주민 외형 토큰·문구)은 그대로 남는다.
 */
export default function MemoryBook() {
  const data = useGame((s) => s.data);
  const editMemory = useGame((s) => s.editMemory);
  const setToast = useGame((s) => s.setToast);
  const openTableau = useGame((s) => s.openTableau);

  const entries = useMemo<MemoryEntry[]>(() => (data ? memoryBookOf(data.village) : []), [data]);
  const [index, setIndex] = useState<number>(() => Math.max(0, entries.length - 1));
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');

  useEffect(() => {
    setIndex((i) => Math.min(Math.max(0, entries.length - 1), Math.max(0, i)));
  }, [entries.length]);

  useEffect(() => {
    setEditing(false);
  }, [index]);

  if (!data) return null;

  if (entries.length === 0) {
    return (
      <div className="memory-book memory-book-empty" data-testid="memory-book" data-count="0">
        <div className="album-empty-emoji" aria-hidden="true">
          <Icon name="book" size={52} strokeWidth={1.2} />
        </div>
        <h2 className="album-empty-title">아직 추억첩이 비어 있어요</h2>
        <p className="album-empty-sub">가게를 열고, 소식을 해결하고, 첫 작품을 만들면 이곳에 추억 카드가 차곡차곡 쌓여요!</p>
      </div>
    );
  }

  const safeIndex = Math.min(index, entries.length - 1);
  const entry = entries[safeIndex];
  const meta = KIND_META[entry.kind] ?? KIND_META.event;
  const guest = entry.guestId ? guestDefOf(entry.guestId) : null;
  const jobDef = entry.jobId ? JOB_BY_ID[entry.jobId] : null;
  const workView = entry.work ? memoryWorkView(entry.work) : null;
  const soft = jobDef?.colorSoft ?? '#F3ECDD';

  const go = (next: number) => {
    const i = Math.max(0, Math.min(entries.length - 1, next));
    if (i === safeIndex) return;
    sound.play('page');
    setIndex(i);
  };

  const startEdit = () => {
    setTitleDraft(entry.title);
    setEditing(true);
  };

  const saveTitle = () => {
    const t = titleDraft.trim();
    setEditing(false);
    if (!t || t === entry.title) return;
    void editMemory(entry.id, { title: t }).then(() => {
      sound.play('select');
      setToast('추억 제목을 바꿨어요!', 'check', 'good');
    });
  };

  const toggleSticker = (sticker: string) => {
    const next = entry.sticker === sticker ? null : sticker;
    void editMemory(entry.id, { sticker: next }).then(() => sound.play('pop'));
  };

  return (
    <div className="memory-book" data-testid="memory-book" data-count={entries.length}>
      <div className="memory-lead">
        <Icon name="info" size={15} /> 이벤트·마을 성장·첫 작품·단골 같은 순간이 차곡차곡 모여요. 원본 작품을 지워도 추억 카드는 그대로 남아요!
      </div>

      <div className="memory-pager" role="group" aria-label="추억 카드 넘겨보기">
        <button
          className="btn btn-sage btn-sm"
          data-testid="memory-prev"
          disabled={safeIndex <= 0}
          onClick={() => go(safeIndex - 1)}
        >
          <Icon name="arrowLeft" size={14} /> 이전
        </button>
        <span className="memory-count" data-testid="memory-count">
          {safeIndex + 1} / {entries.length}
        </span>
        <button
          className="btn btn-sage btn-sm"
          data-testid="memory-next"
          disabled={safeIndex >= entries.length - 1}
          onClick={() => go(safeIndex + 1)}
        >
          다음 <Icon name="arrowRight" size={14} />
        </button>
      </div>

      <article
        className={`memory-card memory-kind-${entry.kind} ${entry.sticker ? 'has-sticker' : ''}`}
        data-testid="memory-card"
        data-kind={entry.kind}
        data-index={safeIndex}
        data-entry-id={entry.id}
      >
        {entry.sticker && (
          <span className="memory-card-sticker" aria-hidden="true" data-testid="memory-card-sticker">
            {entry.sticker}
          </span>
        )}
        <div className="memory-card-top">
          <span className={`memory-kind-chip tone-${meta.tone}`}>
            <Icon name={meta.icon} size={13} /> {meta.label}
          </span>
          <span className="memory-date">
            <Icon name="sun" size={12} /> {entry.day}일차 · {formatShortDate(entry.createdAt)}
          </span>
          {jobDef && (
            <span className="memory-shop-chip">
              <Icon name={jobIcon(entry.jobId!)} size={12} /> {entry.shopName ?? jobDef.buildingName}
            </span>
          )}
          {guest && (
            <span className="memory-guest-chip">
              <Icon name="heart" size={11} /> {guest.name} 손님
            </span>
          )}
        </div>

        <div className="memory-card-title-row">
          {editing ? (
            <>
              <input
                className="text-input memory-title-input"
                data-testid="memory-title-input"
                value={titleDraft}
                maxLength={40}
                onChange={(e) => setTitleDraft(e.target.value)}
                aria-label="추억 제목"
              />
              <button className="btn btn-primary btn-sm" data-testid="memory-title-save" onClick={saveTitle}>
                저장
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>
                그만두기
              </button>
            </>
          ) : (
            <>
              <h3 className="memory-card-title" data-testid="memory-card-title">
                {entry.title}
              </h3>
              <button className="btn btn-ghost btn-xs" data-testid="memory-title-edit" onClick={startEdit} aria-label="추억 제목 바꾸기">
                <Icon name="pencil" size={12} /> 제목
              </button>
            </>
          )}
        </div>

        <p className="memory-card-summary" data-testid="memory-card-summary">
          <KoText text={entry.summary} />
        </p>

        {/* v3.0 — 광장 사건을 마친 ‘그날의 한 컷’이 있으면 언제든 다시 꺼내 본다 */}
        {entry.tableauId && (
          <div className="memory-tableau-row">
            <button
              type="button"
              className="btn btn-sage btn-sm memory-tableau-btn"
              data-testid="memory-tableau-open"
              data-tableau-id={entry.tableauId}
              onClick={() => {
                sound.play('select');
                openTableau(entry.tableauId!);
              }}
            >
              <Icon name="celebrate" size={14} /> 한 컷 다시 보기
            </button>
          </div>
        )}

        <div className="memory-card-body">
          {entry.work && workView && (
            <div className="memory-work" data-testid="memory-card-work" data-job={entry.work.jobId}>
              <span className="memory-work-badge" style={{ background: soft }}>
                <Icon name={jobIcon(entry.work.jobId)} size={30} strokeWidth={1.4} />
              </span>
              <div className="memory-work-text">
                <div className="memory-work-title">{entry.work.title}</div>
                <div className="memory-work-meta">
                  {workView.lookLabel}
                  {entry.work.note ? ` · ${entry.work.note}` : ''}
                </div>
                {workView.swatches.length > 0 && (
                  <div className="memory-work-swatches" aria-label="대표 색">
                    {workView.swatches.map((hex, i) => (
                      <span key={`${hex}-${i}`} className="memory-swatch" style={{ background: hex }} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {entry.residents.length > 0 && (
            <div className="memory-residents" data-testid="memory-card-residents">
              {entry.residents.map((r) => (
                <div key={r.id} className="memory-resident" data-testid="memory-resident">
                  <AvatarImg appearance={r.appearance} size={46} />
                  <span className="memory-resident-name">{r.name}</span>
                  <span className="memory-resident-job">
                    {r.jobId ? JOB_BY_ID[r.jobId]?.name ?? '친구' : '마을 주인공'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="memory-sticker-row" role="group" aria-label="추억 카드에 스티커 붙이기">
          <span className="opt-label">
            <Icon name="sparkle" size={13} /> 스티커
          </span>
          {MEMORY_STICKERS.map((s, i) => (
            <button
              key={s}
              className={`memory-sticker-btn ${entry.sticker === s ? 'on' : ''}`}
              data-testid={`memory-sticker-${i}`}
              aria-pressed={entry.sticker === s}
              aria-label={`스티커 ${s}`}
              onClick={() => toggleSticker(s)}
            >
              {s}
            </button>
          ))}
        </div>
      </article>

      <div className="memory-timeline" role="tablist" aria-label="추억 시간순 목록">
        {entries.map((e, i) => {
          const m = KIND_META[e.kind] ?? KIND_META.event;
          return (
            <button
              key={e.id}
              role="tab"
              aria-selected={i === safeIndex}
              className={`memory-timeline-item ${i === safeIndex ? 'on' : ''}`}
              data-testid={`memory-dot-${i}`}
              title={e.title}
              onClick={() => go(i)}
            >
              <span className="memory-timeline-ico">
                <Icon name={m.icon} size={13} />
              </span>
              <span className="memory-timeline-text">{e.title}</span>
            </button>
          );
        })}
      </div>
      <div className="memory-foot-note">
        <Icon name="book" size={13} /> 추억 {entries.length}장 · 최근 {MAX_MEMORY_ENTRIES}장까지 기기에 차곡차곡 저장돼요
      </div>
    </div>
  );
}
