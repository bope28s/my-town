import { useEffect, useMemo, useState } from 'react';
import { useGame } from '../store/gameStore';
import { Modal, WorkImg } from '../components/common';
import { Icon, jobIcon } from '../components/Icon';
import { sound } from '../audio/sound';
import { assetUrl } from '../assets';
import { itemArtPath, wallpaperColors, floorColors } from '../render/items';
import { homeBedDataUrl, homeDeskDataUrl } from '../render/home';
import { homeFrameWorksOf, HOME_NAME, HOME_WORK_SLOTS, HOME_WALLPAPERS, HOME_FLOORS } from '../data/home';
import { ITEM_BY_ID } from '../data/catalog';
import { homeDiariesOf, homeStateOf } from '../domain/home';
import { DAY_PHASE_LABEL, dayPhaseOf } from '../domain/dayPhase';
import NightDiaryModal, { DiaryArchive } from '../components/NightDiaryModal';
import { workPayloadOf } from '../render/works';
import type { JobId, Placement } from '../domain/types';

/**
 * v2.4 (Phase 3 · 축 1) — 주인공의 집(우리 집) 실내 화면.
 *
 *  · 침대 · 책상(긴 나무 테이블) · 화분 · 동그란 창문 · 꽃무늬 러그 · 스탠드 조명 … 기본 배치(`village.home.placements`)를
 *    방 그림(벽지·바닥 테마) 위에 그리고, 벽에는 **화가 대표 그림**(예술가 최신 작품)이 자동으로 액자에 걸린다.
 *  · [하루 마무리하기](또는 침대 누르기) → 밤 연출 → 오늘의 마을 일기 → [잘 자요, 내일 만나요] → 다음 날 아침.
 *  · [벽 액자] — 내 작품 최대 4장 고르기 · [일기 보관함] — 지난 밤 일기 다시 읽기 · [벽지·바닥] — 열린 테마로 바꾸기.
 */
export default function HomeScreen() {
  const data = useGame((s) => s.data);
  const homeNight = useGame((s) => s.homeNight);
  const leaveHome = useGame((s) => s.leaveHome);
  const startHomeNight = useGame((s) => s.startHomeNight);
  const toggleHomeWork = useGame((s) => s.toggleHomeWork);
  const applyHomeTheme = useGame((s) => s.applyHomeTheme);
  const setToast = useGame((s) => s.setToast);
  const reduced = data?.settings.reducedMotion ?? false;
  const [wallOpen, setWallOpen] = useState(false);
  const [diaryOpen, setDiaryOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  // 밤 연출(1.2초 페이드)이 끝나면 일기 카드를 띄운다 — reducedMotion 이면 바로
  const [nightReveal, setNightReveal] = useState(false);
  useEffect(() => {
    if (!homeNight) {
      setNightReveal(false);
      return;
    }
    if (reduced) {
      setNightReveal(true);
      return;
    }
    setNightReveal(false);
    const t = setTimeout(() => setNightReveal(true), 1200);
    return () => clearTimeout(t);
  }, [homeNight, reduced]);

  const home = useMemo(() => (data ? homeStateOf(data.village) : null), [data]);
  const frames = useMemo(() => (data ? homeFrameWorksOf(data) : []), [data]);
  if (!data || !home) return null;

  const phase = dayPhaseOf(data);
  const wallPal = wallpaperColors(home.wallpaper);
  const floorPal = floorColors(home.floor);
  const diaries = homeDiariesOf(data.village);
  const floorItems = home.placements.filter((p) => p.surfaceId === 'floor' && p.itemId);
  const wallItems = home.placements.filter((p) => p.surfaceId === 'wall' && p.itemId);
  const bedUrl = homeBedDataUrl();
  const deskUrl = homeDeskDataUrl();

  /** 바닥 가구 자리 — 9×5 격자 → 방 안 % 위치. 발밑(bottom)을 행 높이에 맞추고 위로 그린다(앞줄일수록 살짝 크게) */
  const floorStyle = (p: Placement): React.CSSProperties => {
    const def = p.itemId ? ITEM_BY_ID[p.itemId] : undefined;
    const w = def?.size.w ?? 1;
    const isRug = !!p.itemId?.startsWith('rug_');
    const left = ((p.x + w / 2) / 9) * 100;
    const rowPct = Math.min(86, 14 + Math.max(0, p.y - 1) * 22);
    const width = isRug ? 11.4 * w : 7.6 * w + p.y * 0.9;
    return {
      left: `${left}%`,
      top: `${isRug ? rowPct - 4 : rowPct}%`,
      width: `${width}%`,
      zIndex: 100 + p.y * 4 + (isRug ? -60 : 0),
    };
  };
  const wallStyle = (p: Placement): React.CSSProperties => {
    const def = p.itemId ? ITEM_BY_ID[p.itemId] : undefined;
    const w = def?.size.w ?? 1;
    const left = ((p.x + w / 2) / 9) * 100;
    return { left: `${left}%`, width: `${10.5 * w}%` };
  };
  const onEndDay = () => {
    sound.play('select');
    startHomeNight();
  };

  return (
    <div className="screen home-screen" data-testid="home-screen" data-phase={phase}>
      <header className="hud home-hud">
        <div className="hud-left">
          <button
            type="button"
            className="village-name-btn home-back-btn"
            data-testid="home-back-btn"
            onClick={() => {
              sound.play('tap');
              leaveHome();
            }}
          >
            <Icon name="arrowLeft" size={17} />
            <span>마을로</span>
          </button>
        </div>
        <div className="hud-center">
          <span className="home-title-chip" data-testid="home-title">
            <Icon name="home" size={16} /> {HOME_NAME}
          </span>
        </div>
        <div className="hud-right">
          <span className="home-day-chip" data-testid="home-day-chip">
            {data.village.day}일차 · {DAY_PHASE_LABEL[phase]}
          </span>
        </div>
      </header>

      <div className="home-stage">
        <div
          className="home-room"
          data-testid="home-room"
          data-phase={phase}
          data-wallpaper={home.wallpaper}
          data-floor={home.floor}
          style={
            {
              '--home-wall-a': wallPal.base,
              '--home-wall-b': wallPal.alt,
              '--home-wall-accent': wallPal.accent,
              '--home-floor-a': floorPal.base,
              '--home-floor-b': floorPal.alt,
              '--home-floor-accent': floorPal.accent,
            } as React.CSSProperties
          }
        >
          <div className="home-wall">
            {/* 벽 액자 4칸 — 고른 작품, 없으면 화가 대표 그림이 자동으로 걸린다 */}
            <div className="home-frames" data-testid="home-frames">
              {Array.from({ length: HOME_WORK_SLOTS }).map((_, i) => {
                const f = frames[i];
                const w = f ? data.works.find((x) => x.id === f.workId) : undefined;
                const payload = w ? workPayloadOf(w) : null;
                return (
                  <div key={i} className={`home-frame ${f ? 'has-work' : 'is-empty'} ${f?.auto ? 'is-auto' : ''}`} data-testid={`home-frame-${i}`} data-work-id={f?.workId ?? ''}>
                    {f && payload ? (
                      <>
                        <WorkImg payload={payload} size="100%" className="home-frame-art" />
                        <span className="home-frame-tag" data-testid={`home-frame-tag-${i}`}>
                          <Icon name={jobIcon(f.jobId as JobId)} size={10} /> {f.auto ? '화가 그림' : f.title}
                        </span>
                      </>
                    ) : (
                      <span className="home-frame-hook" aria-hidden="true" />
                    )}
                  </div>
                );
              })}
              {frames[0]?.auto && (
                <span className="home-frame-caption" data-testid="home-frame-auto-caption">
                  벽 액자에 화가 대표 그림이 걸려 있어요
                </span>
              )}
            </div>
            {wallItems.map((p) => (
              <img
                key={p.placementId}
                className="home-wall-item"
                src={assetUrl(itemArtPath(p.itemId!))}
                style={wallStyle(p)}
                alt={ITEM_BY_ID[p.itemId!]?.name ?? ''}
                draggable={false}
              />
            ))}
          </div>

          <div className="home-floor">
            {floorItems.map((p) => (
              <img
                key={p.placementId}
                className={`home-floor-item ${p.itemId?.startsWith('rug_') ? 'is-rug' : ''}`}
                data-testid={`home-floor-item-${p.placementId}`}
                data-item={p.itemId ?? ''}
                src={assetUrl(itemArtPath(p.itemId!))}
                style={floorStyle(p)}
                alt={ITEM_BY_ID[p.itemId!]?.name ?? ''}
                draggable={false}
              />
            ))}
            {/* 침대 — 누르면 바로 하루 마무리 (가구 목록에 침대가 없어 집 그림이 직접 그린다) */}
            <button
              type="button"
              className="home-bed"
              data-testid="home-bed-btn"
              aria-label="침대 — 하루 마무리하기"
              onClick={onEndDay}
            >
              <img src={bedUrl} alt="" draggable={false} />
              <span className="home-bed-hint">
                <Icon name="moon" size={12} /> 누우면 하루 마무리
              </span>
            </button>
            {/* 책상 — 서랍 달린 나무 책상(집 그림이 직접 그린다) */}
            <img className="home-desk" data-testid="home-desk" src={deskUrl} alt="책상" draggable={false} />
            <div className="home-lamp-glow" aria-hidden="true" />
          </div>
        </div>

        <aside className="home-panel" data-testid="home-panel">
          <button type="button" className="btn btn-primary home-end-day-btn" data-testid="home-end-day-btn" onClick={onEndDay}>
            <Icon name="moon" size={16} /> 하루 마무리하기
          </button>
          <p className="home-panel-note" data-testid="home-panel-note">
            오늘 만든 작품과 마을에서 있었던 일을 일기로 남기고 내일 아침을 맞이해요.
          </p>
          <div className="home-panel-row">
            <button
              type="button"
              className="btn btn-sage btn-sm"
              data-testid="home-wall-btn"
              onClick={() => {
                sound.play('tap');
                setWallOpen(true);
              }}
            >
              <Icon name="frame" size={14} /> 벽 액자
            </button>
            <button
              type="button"
              className="btn btn-sage btn-sm"
              data-testid="home-diary-btn"
              onClick={() => {
                sound.play('tap');
                setDiaryOpen(true);
              }}
            >
              <Icon name="book" size={14} /> 일기 보관함
            </button>
            <button
              type="button"
              className="btn btn-sage btn-sm"
              data-testid="home-theme-btn"
              onClick={() => {
                sound.play('tap');
                setThemeOpen(true);
              }}
            >
              <Icon name="palette" size={14} /> 벽지·바닥
            </button>
          </div>
          <div className="home-panel-meta" data-testid="home-panel-meta">
            <Icon name="moon" size={12} /> 남긴 밤 일기 {diaries.length}장
          </div>
        </aside>
      </div>

      {/* 밤 연출 — 화면이 밤빛으로 잦아든다(1.2초 · reducedMotion 이면 즉시) */}
      {homeNight && !nightReveal && <div className="home-night-fade" data-testid="home-night-fade" aria-hidden="true" />}
      {homeNight && nightReveal && <NightDiaryModal entry={homeNight} />}

      {wallOpen && (
        <Modal
          title={`벽 액자 — 내 작품 ${HOME_WORK_SLOTS}장까지`}
          icon="frame"
          onClose={() => setWallOpen(false)}
          className="home-wall-modal"
          testId="home-wall-modal"
        >
          <p className="modal-text soft">
            벽에 걸고 싶은 작품을 골라 보세요. 아무것도 고르지 않으면 <b>화가 대표 그림</b>이 벽 액자에 자동으로 걸려요.
          </p>
          <div className="home-wall-grid" role="list">
            {[...data.works]
              .sort((a, b) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0))
              .map((w) => {
                const payload = workPayloadOf(w);
                if (!payload) return null;
                const on = (home.displayWorkIds ?? []).includes(w.id);
                return (
                  <button
                    key={w.id}
                    type="button"
                    role="listitem"
                    className={`home-wall-pick ${on ? 'on' : ''}`}
                    data-testid={`home-wall-pick-${w.id}`}
                    aria-pressed={on}
                    onClick={() => {
                      void toggleHomeWork(w.id).then((r) => {
                        if (!r.ok && r.reason === 'full') setToast('벽 액자는 4장까지 걸 수 있어요. 하나를 먼저 내려 주세요!', 'frame', 'info');
                      });
                    }}
                  >
                    <span className="home-wall-pick-art">
                      <WorkImg payload={payload} size={72} />
                    </span>
                    <span className="home-wall-pick-title">{w.title}</span>
                    <span className="home-wall-pick-job">
                      <Icon name={jobIcon(w.jobId)} size={11} /> {on ? '걸림' : '걸기'}
                    </span>
                  </button>
                );
              })}
          </div>
          {data.works.length === 0 && <p className="modal-text soft">아직 만든 작품이 없어요. 가게에서 첫 작품을 만들면 여기에 모여요!</p>}
          <div className="modal-actions">
            <button type="button" className="btn btn-primary" data-testid="home-wall-close" onClick={() => setWallOpen(false)}>
              다 골랐어요
            </button>
          </div>
        </Modal>
      )}

      {diaryOpen && (
        <Modal
          title="일기 보관함 — 지난 밤 일기"
          icon="book"
          onClose={() => setDiaryOpen(false)}
          className="home-diary-modal"
          testId="home-diary-modal"
        >
          <DiaryArchive entries={diaries} compact />
          <div className="modal-actions">
            <button type="button" className="btn btn-primary" data-testid="home-diary-close" onClick={() => setDiaryOpen(false)}>
              닫기
            </button>
          </div>
        </Modal>
      )}

      {themeOpen && (
        <Modal
          title="벽지·바닥 바꾸기"
          icon="palette"
          onClose={() => setThemeOpen(false)}
          className="home-theme-modal"
          testId="home-theme-modal"
        >
          <div className="home-theme-section">
            <h4>벽지</h4>
            <div className="home-theme-row">
              {HOME_WALLPAPERS.filter((id) => data.itemUnlocks.some((u) => u.itemId === id)).map((id) => {
                  const pal = wallpaperColors(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`home-theme-swatch ${home.wallpaper === id ? 'on' : ''}`}
                      data-testid={`home-wallpaper-${id}`}
                      aria-pressed={home.wallpaper === id}
                      style={{ background: `linear-gradient(135deg, ${pal.base}, ${pal.alt})` }}
                      onClick={() => void applyHomeTheme(id)}
                    >
                      <span>{ITEM_BY_ID[id]?.name ?? id}</span>
                    </button>
                  );
                })}
            </div>
            <h4>바닥</h4>
            <div className="home-theme-row">
              {HOME_FLOORS.filter((id) => data.itemUnlocks.some((u) => u.itemId === id)).map((id) => {
                  const pal = floorColors(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`home-theme-swatch ${home.floor === id ? 'on' : ''}`}
                      data-testid={`home-floor-${id}`}
                      aria-pressed={home.floor === id}
                      style={{ background: `linear-gradient(135deg, ${pal.base}, ${pal.alt})` }}
                      onClick={() => void applyHomeTheme(id)}
                    >
                      <span>{ITEM_BY_ID[id]?.name ?? id}</span>
                    </button>
                  );
                })}
            </div>
          </div>
          <p className="modal-text soft">
            상점에서 새 벽지·바닥을 열면 여기서도 고를 수 있어요. 집 벽 액자는 {HOME_WORK_SLOTS}장까지 걸 수 있어요.
          </p>
          <div className="modal-actions">
            <button type="button" className="btn btn-primary" data-testid="home-theme-close" onClick={() => setThemeOpen(false)}>
              닫기
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
