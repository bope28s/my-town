import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '../store/gameStore';
import BakerStage, { type BakerApi } from '../pixi/BakerStage';
import { CoinPill, XpPill, Modal, TopBar, WorkImg } from '../components/common';
import { Icon, bakeLevelIcon, conditionIcon, shapeIcon } from '../components/Icon';
import type { BakerShapeId, BakerToppingPlacement, BakerWorkPayload, BakeLevel, OrderCheck, RewardResult } from '../domain/types';
import {
  BAKER_SHAPES,
  BAKE_LEVELS,
  CREAMS,
  CREAM_BY_ID,
  DOUGH_COLORS,
  OVEN_SWEEP_PERIOD,
  TOPPINGS,
  TOPPING_BY_ID,
  allConditionsMet,
  bakeLevelFromMeter,
  evaluateBakerOrder,
  isSweetZone,
  sanitizePayloadToppings,
  suggestWorkTitle,
} from '../data/baker';
import { assetUrl } from '../assets';
import { sound } from '../audio/sound';

type Step = 'dough' | 'bake' | 'decorate';

function clampNorm(n: number): number {
  if (n > 0.95) return 0.95;
  if (n < -0.95) return -0.95;
  return n;
}

export default function BakerScreen() {
  const data = useGame((s) => s.data);
  const baker = useGame((s) => s.baker);
  const mission = useMemo(
    () => (baker?.missionId ? data?.missions.find((m) => m.id === baker.missionId) ?? null : null),
    [data, baker],
  );
  const ensureBakerMission = useGame((s) => s.ensureBakerMission);
  const completeOrder = useGame((s) => s.completeOrder);
  const saveFreeCreation = useGame((s) => s.saveFreeCreation);
  const leaveBaker = useGame((s) => s.leaveBaker);
  const openBaker = useGame((s) => s.openBaker);
  const openAlbum = useGame((s) => s.openAlbum);
  const openModal = useGame((s) => s.openModal);
  const setToast = useGame((s) => s.setToast);
  const markTutorial = useGame((s) => s.markTutorial);

  const seedWork = useMemo(() => {
    if (baker?.mode === 'free' && baker.seedWorkId && data) {
      const w = data.works.find((x) => x.id === baker.seedWorkId);
      if (w) return w.payload as unknown as BakerWorkPayload;
    }
    return null;
  }, [baker, data]);

  const isFree = baker?.mode === 'free';
  const [step, setStep] = useState<Step>(seedWork ? 'decorate' : 'dough');
  const [shape, setShape] = useState<BakerShapeId>(seedWork?.shape ?? 'cookie');
  const [doughColor, setDoughColor] = useState(seedWork?.doughColor ?? 'butter');
  const [bake, setBake] = useState<BakeLevel>(seedWork?.bake ?? 'perfect');
  const [bakeMeter, setBakeMeter] = useState(seedWork?.bakeMeter ?? 0.5);
  const [cream, setCream] = useState<string | null>(seedWork?.cream ?? null);
  const [toppings, setToppings] = useState<BakerToppingPlacement[]>(seedWork?.toppings ? sanitizePayloadToppings(seedWork.toppings) : []);
  const [tapTopping, setTapTopping] = useState<string | null>(null);
  const [dragTopping, setDragTopping] = useState<{ id: string; clientX: number; clientY: number } | null>(null);
  const [bakeLocked, setBakeLocked] = useState(!!seedWork);
  const [ovenRunning, setOvenRunning] = useState(false);
  const [ovenMeter, setOvenMeter] = useState(seedWork?.bakeMeter ?? 0);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState('');
  const [savingNow, setSavingNow] = useState(false);

  const meterRef = useRef(seedWork?.bakeMeter ?? 0);
  const rafRef = useRef<number | null>(null);
  const stageApiRef = useRef<BakerApi | null>(null);
  const dragRef = useRef<{ id: string; pointerId: number; startX: number; startY: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);

  const debugRef = useRef({ step, ovenRunning, bakeLocked });
  debugRef.current = { step, ovenRunning, bakeLocked };

  useEffect(() => {
    if (baker?.mode === 'order' && !mission) {
      void ensureBakerMission();
    }
  }, [baker, mission, ensureBakerMission]);

  useEffect(() => {
    (window as unknown as { __MT_BAKER__?: unknown }).__MT_BAKER__ = {
      getOven: () => ({
        meter: meterRef.current,
        sweet: isSweetZone(meterRef.current),
        running: debugRef.current.ovenRunning,
        locked: debugRef.current.bakeLocked,
        step: debugRef.current.step,
      }),
      getStep: () => debugRef.current.step,
    };
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      window.removeEventListener('pointermove', onWindowMove);
      window.removeEventListener('pointerup', onWindowUp);
      window.removeEventListener('pointercancel', onWindowUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (seedWork) markTutorial('baker-guided');
  }, [seedWork, markTutorial]);

  if (!data || !baker) return null;

  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const payload: BakerWorkPayload = { kind: 'baker', shape, doughColor, bake, bakeMeter, cream, toppings };
  const checks = conditions.length > 0 ? evaluateBakerOrder(conditions, payload) : [];
  const suggested = suggestWorkTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;

  // ── 오븐 타이머 ──
  const cancelOven = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };
  const startOven = () => {
    cancelOven();
    setBakeLocked(false);
    setOvenRunning(true);
    setOvenMeter(0);
    meterRef.current = 0;
    sound.play('ovenStart');
    const t0 = performance.now();
    const loop = () => {
      const p = ((performance.now() - t0) / 1000 / OVEN_SWEEP_PERIOD) % 1;
      const m = p < 0.5 ? p * 2 : 2 - p * 2;
      meterRef.current = m;
      setOvenMeter(m);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  };
  const stopOven = () => {
    cancelOven();
    const m = meterRef.current;
    const lvl = bakeLevelFromMeter(m);
    setBake(lvl);
    setBakeMeter(m);
    setBakeLocked(true);
    setOvenRunning(false);
    sound.play('ovenDone');
  };

  const goBake = () => {
    setMissing(null);
    sound.play('whoosh');
    setStep('bake');
    startOven();
  };
  const goDecorate = () => {
    cancelOven();
    setOvenRunning(false);
    setBakeLocked(true);
    sound.play('page');
    setStep('decorate');
  };
  const retryBake = () => {
    setBakeLocked(false);
    startOven();
  };

  // ── 꾸미기 ──
  const addTopping = (id: string, nx: number, ny: number) => {
    if (!TOPPING_BY_ID[id]) return;
    if (toppings.length >= 14) {
      sound.play('softError');
      setToast('토핑이 가득 찼어요! 쿠키 위 토핑을 눌러 하나 빼 볼까요?', 'info', 'soft');
      return;
    }
    setToppings((prev) => [...prev, { id, x: clampNorm(nx), y: clampNorm(ny), rot: (Math.random() - 0.5) * 0.4 }]);
    sound.play('pop');
  };
  const removeTopping = (index: number) => {
    setToppings((prev) => prev.filter((_, i) => i !== index));
    sound.play('remove');
  };
  const applyCream = (id: string | null) => {
    setCream(id);
    sound.play(id ? 'cream' : 'remove');
    if (id) setTapTopping(null);
  };

  const onToppingPointerDown = (e: React.PointerEvent, id: string) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragRef.current = { id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false };
    window.addEventListener('pointermove', onWindowMove);
    window.addEventListener('pointerup', onWindowUp);
    window.addEventListener('pointercancel', onWindowUp);
  };
  function onWindowMove(e: PointerEvent) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 9) d.moved = true;
    if (d.moved) setDragTopping({ id: d.id, clientX: e.clientX, clientY: e.clientY });
  }
  function onWindowUp(e: PointerEvent) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    window.removeEventListener('pointermove', onWindowMove);
    window.removeEventListener('pointerup', onWindowUp);
    window.removeEventListener('pointercancel', onWindowUp);
    setDragTopping(null);
    if (!d.moved) return;
    suppressClickRef.current = true;
    setTimeout(() => {
      suppressClickRef.current = false;
    }, 80);
    const api = stageApiRef.current;
    const res = api?.toPastryNorm(e.clientX, e.clientY);
    if (res && res.inside) {
      addTopping(d.id, res.x, res.y);
    } else {
      sound.play('softError');
      setToast('쿠키 위에 올려 주세요! 쿠키를 누른 뒤 토핑을 눌러도 돼요.', 'info', 'soft');
    }
  }

  // ── 완성 ──
  const onComplete = () => {
    if (!isFree) {
      const cks = evaluateBakerOrder(conditions, payload);
      if (!allConditionsMet(cks)) {
        sound.play('softError');
        setMissing(cks.filter((c) => !c.met));
        return;
      }
    }
    sound.play('page');
    setMissing(null);
    setCheckOpen(true);
    setCelebrate(true);
  };

  const doSave = async () => {
    if (savingNow || saved) return;
    setSavingNow(true);
    const title = (workName.trim() || suggested).slice(0, 24);
    const res = isFree ? await saveFreeCreation(title, payload) : await completeOrder(title, payload);
    setSavingNow(false);
    if (res.ok) {
      setSaved(true);
      setReward(res);
      sound.play('fanfare');
      setTimeout(() => sound.play('coin'), 340);
      if (res.leveledUp) setTimeout(() => sound.play('levelUp'), 950);
    } else if (res.reason === 'already_completed') {
      setSaved(true);
      setToast('이미 저장한 작품이에요! 앨범에서 다시 볼 수 있어요.', 'info', 'info');
    } else if (res.reason === 'works_limit') {
      setToast('작품 앨범이 가득 찼어요! 앨범에서 하나를 정리해 주세요.', 'info', 'soft');
    } else {
      sound.play('softError');
      setToast('잠깐! 조건을 다시 확인해 볼까요?', 'info', 'soft');
      setCheckOpen(false);
      setCelebrate(false);
    }
  };

  const resetForNew = () => {
    cancelOven();
    setShape('cookie');
    setDoughColor('butter');
    setBake('perfect');
    setBakeMeter(0.5);
    setCream(null);
    setToppings([]);
    setTapTopping(null);
    setBakeLocked(false);
    setStep('dough');
    setSaved(false);
    setReward(null);
    setWorkName('');
    setCheckOpen(false);
    setCelebrate(false);
    setMissing(null);
    setOvenRunning(false);
    setOvenMeter(0);
    meterRef.current = 0;
  };

  const again = async () => {
    setCheckOpen(false);
    setCelebrate(false);
    if (isFree) {
      resetForNew();
    } else {
      await openBaker('order');
    }
  };

  const missingHasBake = missing?.some((m) => m.key === 'bake');
  const missingHasDough = missing?.some((m) => m.key === 'shape' || m.key === 'dough');
  const selectedCreamDef = cream ? CREAM_BY_ID[cream] : null;
  const orderTitle = isFree ? '자유 창작' : mission?.orderTitle ?? '주문';
  const orderFrom = isFree ? '나의 상상' : `${mission?.fromName ?? '친구'}의 부탁`;

  return (
    <div className="screen baker-screen" data-testid="baker-screen">
      <TopBar
        left={
          <>
            <button
              className="btn btn-ghost btn-sm back-btn"
              data-testid="baker-back-btn"
              onClick={() => {
                cancelOven();
                sound.play('whoosh');
                leaveBaker();
              }}
            >
              <Icon name="arrowLeft" size={15} /> <span>빵집으로</span>
            </button>
            <span className="hud-village">
              <Icon name={isFree ? 'palette' : 'chef'} size={16} /> {isFree ? '자유 창작' : '제빵사 주문'}
            </span>
          </>
        }
        center={
          <>
            <CoinPill coins={data.village.coins} />
            <XpPill progress={data.jobProgress.find((p) => p.jobId === 'baker')} />
          </>
        }
        right={
          <>
            <button className="btn btn-hud btn-sage" data-testid="baker-album-btn" onClick={() => openAlbum()}>
              <Icon name="book" size={18} />
              <span className="hud-btn-label">앨범</span>
            </button>
            <button className="btn btn-hud btn-ghost" onClick={() => openModal('settings')}>
              <Icon name="settings" size={18} />
              <span className="hud-btn-label">설정</span>
            </button>
          </>
        }
      />

      <div className="baker-body">
        {/* 왼쪽: 주문 카드 */}
        <aside className="order-panel" data-testid="order-panel">
          <div className="order-head">
            <span className="order-icon" data-testid="order-icon">
              <Icon name={isFree ? 'palette' : 'bread'} size={26} strokeWidth={1.4} />
            </span>
            <div>
              <div className="order-from">{orderFrom}</div>
              <div className="order-title" data-testid="order-title">
                {orderTitle}
              </div>
            </div>
          </div>

          {!isFree && (
            <>
              <div className="order-label">꼭 필요한 것 {conditions.length}가지</div>
              <ul className="cond-list">
                {checks.map((c) => (
                  <li key={c.key} className={`cond-item ${c.met ? 'ok' : ''}`} data-testid={`cond-${c.key}`} data-met={c.met ? 'true' : 'false'}>
                    <span className="cond-mark" aria-hidden="true">
                      {c.met ? <Icon name="check" size={12} strokeWidth={2.2} /> : null}
                    </span>
                    <span className="cond-ico" aria-hidden="true">
                      <Icon name={conditionIcon(c.key, condDefByKey.get(c.key)?.value)} size={17} />
                    </span>
                    <span className="cond-text">
                      <b>{c.label}</b>
                      <small>{c.met ? '했어요!' : c.hint}</small>
                    </span>
                  </li>
                ))}
              </ul>
              <div className="free-ribbon">
                <Icon name="heart" size={16} />
                <span>
                  나머지는 <b>마음대로!</b>
                  <small>모양 · 반죽색 · 토핑 · 이름 모두 내 마음</small>
                </span>
              </div>
            </>
          )}
          {isFree && (
            <div className="free-ribbon big">
              <Icon name="palette" size={20} />
              <span>
                무엇이든 <b>마음대로!</b>
                <small>모양, 반죽색, 크림, 토핑, 이름을 내 마음껏 만들어요.</small>
              </span>
            </div>
          )}

          <div className="baker-steps" aria-label="만드는 순서">
            {(['dough', 'bake', 'decorate'] as Step[]).map((s, i) => (
              <span key={s} className={`bstep ${step === s ? 'now' : ''} ${(['dough', 'bake', 'decorate'] as Step[]).indexOf(step) > i ? 'done' : ''}`}>
                <b>{i + 1}</b>
                {s === 'dough' ? '반죽' : s === 'bake' ? '굽기' : '꾸미기'}
              </span>
            ))}
          </div>
        </aside>

        {/* 가운데: 무대 + 도구 */}
        <div className="baker-stage-wrap">
          <BakerStage
            step={step}
            payload={payload}
            ovenRunning={ovenRunning}
            ovenMeter={ovenMeter}
            bakeLocked={bakeLocked}
            celebrate={celebrate}
            reducedMotion={data.settings.reducedMotion}
            tapToppingId={tapTopping}
            onRemoveTopping={removeTopping}
            onPlaceTopping={(nx, ny) => {
              if (tapTopping) addTopping(tapTopping, nx, ny);
            }}
            bindApi={(api) => {
              stageApiRef.current = api;
            }}
          />

          {/* 단계별 도구 */}
          {step === 'dough' && (
            <div className="baker-tools dough-tools" data-testid="dough-tools">
              <div className="tool-group scroll-x">
                <span className="tool-label">모양</span>
                <div className="shape-row">
                  {BAKER_SHAPES.map((s) => (
                    <button
                      key={s.id}
                      className={`shape-card ${shape === s.id ? 'on' : ''}`}
                      data-testid={`shape-${s.id}`}
                      aria-pressed={shape === s.id}
                      onClick={() => {
                        setShape(s.id);
                        sound.play('snap');
                      }}
                    >
                      <span className="shape-emoji">
                        <Icon name={shapeIcon(s.id)} size={22} />
                      </span>
                      <span className="shape-name">{s.name}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="tool-group">
                <span className="tool-label">반죽색</span>
                <div className="cream-row">
                  {DOUGH_COLORS.map((d) => (
                    <button
                      key={d.id}
                      className={`color-dot ${doughColor === d.id ? 'on' : ''}`}
                      data-testid={`dough-${d.id}`}
                      style={{ background: `radial-gradient(circle at 35% 30%, ${d.light}, ${d.base} 55%, ${d.dark})` }}
                      aria-label={`반죽색 ${d.name}`}
                      aria-pressed={doughColor === d.id}
                      title={d.name}
                      onClick={() => {
                        setDoughColor(d.id);
                        sound.play('snap');
                      }}
                    >
                      {doughColor === d.id ? <Icon name="check" size={13} strokeWidth={2.4} /> : null}
                    </button>
                  ))}
                </div>
              </div>
              <button className="btn btn-primary btn-lg tool-next" data-testid="baker-next-btn" onClick={goBake}>
                오븐에 굽기 <Icon name="arrowRight" size={16} />
              </button>
            </div>
          )}

          {step === 'bake' && (
            <div className="baker-tools bake-tools" data-testid="bake-tools">
              {!bakeLocked ? (
                <>
                  <div className="oven-gauge-wrap">
                    <div className="oven-gauge-labels">
                      <span>몽글</span>
                      <span className="sweet-label">노릇노릇 딱 좋음</span>
                      <span>바삭</span>
                    </div>
                    <div className="oven-gauge" data-testid="oven-gauge">
                      <span className="oven-zone" style={{ left: '28%', width: '44%' }} />
                      <span
                        className={`oven-marker ${isSweetZone(ovenMeter) ? 'sweet' : ''}`}
                        style={{ left: `${Math.round(ovenMeter * 100)}%` }}
                      />
                    </div>
                  </div>
                  <button className="btn btn-rose btn-lg tool-next oven-stop-btn" data-testid="oven-stop-btn" onClick={stopOven}>
                    지금! 멈추기
                  </button>
                </>
              ) : (
                <>
                  <div className="bake-result" data-testid="bake-result">
                    <span className="bake-emoji">
                      <Icon name={bakeLevelIcon(bake)} size={24} />
                    </span>
                    <span>
                      <b>{BAKE_LEVELS[bake].name}</b>
                      <small>{BAKE_LEVELS[bake].message}</small>
                    </span>
                  </div>
                  <div className="bake-actions">
                    <button className="btn btn-ghost btn-sm" data-testid="oven-retry-btn" onClick={retryBake}>
                      <Icon name="refresh" size={14} /> 다시 굽기
                    </button>
                    <button className="btn btn-primary btn-lg" data-testid="baker-next-btn" onClick={goDecorate}>
                      꾸미러 가기 <Icon name="arrowRight" size={16} />
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {step === 'decorate' && (
            <div className="baker-tools decorate-tools" data-testid="decorate-tools">
              <div className="tool-group cream-group">
                <span className="tool-label">크림 {selectedCreamDef ? `· ${selectedCreamDef.name}` : '· 없음'}</span>
                <div className="cream-row scroll-x">
                  {CREAMS.map((c) => (
                    <button
                      key={c.id}
                      className={`cream-btn ${cream === c.id ? 'on' : ''}`}
                      data-testid={`cream-${c.id}`}
                      style={{ background: `radial-gradient(circle at 35% 30%, ${c.light}, ${c.base} 60%, ${c.dark})` }}
                      aria-label={c.name}
                      aria-pressed={cream === c.id}
                      title={c.name}
                      onClick={() => applyCream(c.id)}
                    />
                  ))}
                  <button
                    className={`cream-none ${cream === null ? 'on' : ''}`}
                    data-testid="cream-none"
                    onClick={() => applyCream(null)}
                    title="크림 없이"
                  >
                    없음
                  </button>
                </div>
              </div>
              <div className="tool-group topping-group">
                <span className="tool-label">
                  토핑 <small>누르거나 끌어서 올려요</small>
                </span>
                <div className="topping-row scroll-x">
                  {TOPPINGS.map((t) => (
                    <button
                      key={t.id}
                      className={`topping-btn ${tapTopping === t.id ? 'on' : ''}`}
                      data-testid={`topping-${t.id}`}
                      aria-pressed={tapTopping === t.id}
                      onPointerDown={(e) => onToppingPointerDown(e, t.id)}
                      onClick={() => {
                        if (suppressClickRef.current) return;
                        sound.play('select');
                        setTapTopping((cur) => (cur === t.id ? null : t.id));
                      }}
                    >
                      <span className="topping-emoji" aria-hidden="true">
                        <img src={assetUrl(`baker/topping-${t.id}.png`)} alt="" draggable={false} />
                      </span>
                      <span className="topping-name">{t.name}</span>
                    </button>
                  ))}
                </div>
              </div>
              <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="baker-complete-btn" onClick={onComplete}>
                {isFree ? '작품 완성!' : '쿠키 완성!'} <Icon name="sparkle" size={16} />
              </button>
            </div>
          )}

          {step === 'decorate' && toppings.length > 0 && (
            <div className="decorate-hint" data-testid="decorate-hint">
              쿠키 위 토핑을 누르면 뺄 수 있어요 · {toppings.length}개 올림
            </div>
          )}

          {missing && missing.length > 0 && (
            <div className="missing-card" data-testid="missing-card">
              <div className="missing-head">거의 다 됐어요!</div>
              <ul className="missing-list">
                {missing.map((m) => (
                  <li key={m.key}>
                    <Icon name={conditionIcon(m.key, condDefByKey.get(m.key)?.value)} size={15} /> <b>{m.label}</b> — {m.hint}
                  </li>
                ))}
              </ul>
              <div className="missing-note">나머지는 정말 마음대로 해도 돼요!</div>
              <div className="modal-actions">
                {missingHasDough && (
                  <button
                    className="btn btn-info btn-sm"
                    onClick={() => {
                      setMissing(null);
                      cancelOven();
                      setOvenRunning(false);
                      setStep('dough');
                    }}
                  >
                    <Icon name="cookie" size={14} /> 반죽 다시 고르기
                  </button>
                )}
                {missingHasBake && (
                  <button
                    className="btn btn-info btn-sm"
                    onClick={() => {
                      setMissing(null);
                      setStep('bake');
                      startOven();
                    }}
                  >
                    <Icon name="flame" size={14} /> 오븐 다시 굽기
                  </button>
                )}
                <button className="btn btn-primary btn-sm" onClick={() => setMissing(null)} data-testid="missing-ok-btn">
                  알겠어요!
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {dragTopping && (
        <div className="drag-ghost topping-ghost" style={{ left: dragTopping.clientX, top: dragTopping.clientY }} aria-hidden="true">
          <img src={assetUrl(`baker/topping-${dragTopping.id}.png`)} alt="" />
        </div>
      )}

      {checkOpen && (
        <Modal
          title={saved ? '앨범에 저장했어요!' : '멋진 작품이 완성됐어요!'}
          icon={saved ? 'book' : 'sparkle'}
          onClose={saved ? () => { setCheckOpen(false); setCelebrate(false); } : undefined}
          lockBackdrop={!saved}
          className="result-card"
          testId="result-modal"
        >
          <div className="result-layout">
            <div className="result-preview">
              <WorkImg payload={payload} size={172} />
              <div className="result-artist">
                <Icon name="palette" size={13} /> {data.residents.find((r) => !r.isGuide)?.name ?? '나'}의 작품
              </div>
            </div>
            <div className="result-info">
              <div className="result-order-line">
                <Icon name={isFree ? 'palette' : 'bread'} size={16} /> {orderTitle}
                {!isFree && mission ? ` — ${mission.fromName}의 주문` : ' — 자유 창작'}
              </div>
              {!isFree && checks.length > 0 && (
                <ul className="check-list" data-testid="result-checks">
                  {checks.map((c) => (
                    <li key={c.key} className={c.met ? 'ok' : 'no'}>
                      <Icon name={c.met ? 'check' : 'close'} size={13} strokeWidth={2} />
                      <Icon name={conditionIcon(c.key, condDefByKey.get(c.key)?.value)} size={14} />
                      <span>{c.label}</span>
                    </li>
                  ))}
                </ul>
              )}
              {isFree && <p className="result-free-note">자유롭게 만든 작품이에요. 어떤 모양도 멋져요!</p>}

              {!saved ? (
                <>
                  <div className="reward-row">
                    <span className="reward-chip coin">
                      <Icon name="coin" size={14} /> +{isFree ? 0 : mission?.reward.coins ?? 0}
                    </span>
                    <span className="reward-chip xp">
                      <Icon name="star" size={13} /> +{isFree ? freeXp : mission?.reward.xp ?? 0} XP
                    </span>
                  </div>
                  <label className="opt-label" htmlFor="work-name-input">
                    <Icon name="pencil" size={15} /> 작품 이름을 지어 보세요 <span className="opt-hint">(마음대로!)</span>
                  </label>
                  <div className="name-field">
                    <input
                      id="work-name-input"
                      className="text-input"
                      data-testid="work-name-input"
                      value={workName}
                      maxLength={24}
                      placeholder={suggested}
                      onChange={(e) => setWorkName(e.target.value)}
                      onFocus={() => sound.play('select')}
                    />
                    <button className="btn btn-wood btn-round" title="추천 이름 넣기" aria-label="추천 이름 넣기" onClick={() => setWorkName(suggested)}>
                      <Icon name="dice" size={18} />
                    </button>
                  </div>
                  <div className="suggest-line">
                    추천 이름: <b>{suggested}</b> — 마음에 안 들면 직접 지어도 돼요!
                  </div>
                  <button className="btn btn-primary btn-lg result-save" data-testid="save-work-btn" disabled={savingNow} onClick={() => void doSave()}>
                    <Icon name="book" size={16} /> 작품 앨범에 저장
                  </button>
                  <p className="result-note">저장하면 코인과 경험치를 받고, 앨범에서 다시 꺼내 꾸밀 수 있어요!</p>
                </>
              ) : (
                <div className="saved-box" data-testid="saved-box">
                  {reward?.leveledUp && (
                    <div className="levelup-banner" data-testid="levelup-banner">
                      <Icon name="star" size={16} /> 레벨 업! Lv.{reward.newLevel}이 됐어요!
                    </div>
                  )}
                  <div className="reward-row">
                    <span className="reward-chip coin">
                      <Icon name="coin" size={14} /> +{reward?.coinsGained ?? 0}
                    </span>
                    <span className="reward-chip xp">
                      <Icon name="star" size={13} /> +{reward?.xpGained ?? 0} XP
                    </span>
                  </div>
                  <div className="saved-name">「{workName.trim() || suggested}」</div>
                  <div className="modal-actions three">
                    <button
                      className="btn btn-sage btn-sm"
                      data-testid="result-album-btn"
                      onClick={() => {
                        setCheckOpen(false);
                        setCelebrate(false);
                        openAlbum();
                      }}
                    >
                      <Icon name="book" size={14} /> 앨범에서 보기
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      data-testid="result-interior-btn"
                      onClick={() => {
                        setCheckOpen(false);
                        setCelebrate(false);
                        leaveBaker();
                      }}
                    >
                      <Icon name="home" size={14} /> 빵집으로
                    </button>
                    <button className="btn btn-primary btn-sm" data-testid="result-again-btn" onClick={() => void again()}>
                      <Icon name="sparkle" size={14} /> 한 번 더
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
