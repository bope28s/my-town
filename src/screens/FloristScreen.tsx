import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { CoinPill, Modal, XpPill, TopBar } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import type { FloristFlowerId, FloristLeafId, FloristStyleId, FloristWorkPayload, OrderCheck, RewardResult, WaterLevel } from '../domain/types';
import {
  FLORIST_CARDS,
  FLORIST_FLOWERS,
  FLORIST_LEAVES,
  FLORIST_POTS,
  FLORIST_RIBBONS,
  FLORIST_STYLES,
  FLORIST_WRAPS,
  WATER_FILL_PER_SEC,
  WATER_LEVELS,
  WATER_SWEET_MAX,
  WATER_SWEET_MIN,
  evaluateFloristOrder,
  suggestFloristTitle,
  waterLevelFromMeter,
} from '../data/florist';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
import { renderFloristTransparentCanvas } from '../render/florist';
import { assetUrl } from '../assets';
import { sound } from '../audio/sound';

type Step = 'select' | 'care' | 'decorate';

interface FloristDraftData {
  step: Step;
  style: FloristStyleId;
  flower: FloristFlowerId;
  leaf: FloristLeafId;
  pot: string;
  wrap: string;
  ribbon: string;
  card: string;
  trimmedArr: boolean[];
  meter: number;
  watered: boolean;
  waterLevel: WaterLevel;
}
const STEPS: Array<{ id: Step; label: string }> = [
  { id: 'select', label: '꽃 고르기' },
  { id: 'care', label: '돌보기' },
  { id: 'decorate', label: '꾸미기' },
];
// (라벨은 짧게 유지해 좁은 화면에서도 세 단계가 한 줄에 들어간다)
// 시든 잎은 꽃다발(512×512 캔버스) 줄기 쪽 좌표(%)에 붙인다 — 공중에 뜬 스티커처럼 보이지 않게
const WILTED_POS = [
  { left: '41.5%', top: '46%', rot: -34 },
  { left: '58.5%', top: '50%', rot: 26 },
  { left: '50%', top: '55%', rot: 6 },
];

export default function FloristScreen() {
  const data = useGame((s) => s.data);
  const session = useGame((s) => s.baker);
  const ensureJobMission = useGame((s) => s.ensureJobMission);
  const completeOrder = useGame((s) => s.completeOrder);
  const saveFreeCreation = useGame((s) => s.saveFreeCreation);
  const leaveBaker = useGame((s) => s.leaveBaker);
  const openBaker = useGame((s) => s.openBaker);
  const openAlbum = useGame((s) => s.openAlbum);
  const openModal = useGame((s) => s.openModal);
  const setToast = useGame((s) => s.setToast);

  const mission = useMemo(
    () => (session?.missionId ? data?.missions.find((m) => m.id === session.missionId) ?? null : null),
    [data, session],
  );
  const seedWork = useMemo(() => {
    if (session?.mode === 'free' && session.seedWorkId && data) {
      const w = data.works.find((x) => x.id === session.seedWorkId);
      if (w && w.payload && (w.payload as { kind?: string }).kind === 'florist') {
        return w.payload as unknown as FloristWorkPayload;
      }
    }
    return null;
  }, [session, data]);

  const isFree = session?.mode === 'free';
  const draftKey = activityDraftKey('florist', session);
  // 앨범·설정을 잠깐 다녀와도 만들던 꽃다발이 그대로 남도록 메모리 초안에서 복원한다
  const [initialDraft] = useState<FloristDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as FloristDraftData | undefined) ?? null;
  });
  const [step, setStep] = useState<Step>(initialDraft?.step ?? (seedWork ? 'decorate' : 'select'));
  const [style, setStyle] = useState<FloristStyleId>(initialDraft?.style ?? seedWork?.style ?? 'bouquet');
  const [flower, setFlower] = useState<FloristFlowerId>(initialDraft?.flower ?? seedWork?.flower ?? 'rose');
  const [leaf, setLeaf] = useState<FloristLeafId>(initialDraft?.leaf ?? seedWork?.leaf ?? 'green');
  const [pot, setPot] = useState(initialDraft?.pot ?? seedWork?.pot ?? 'terracotta');
  const [wrap, setWrap] = useState(initialDraft?.wrap ?? (seedWork?.wrap && seedWork.wrap !== 'none' ? seedWork.wrap : 'cream'));
  const [ribbon, setRibbon] = useState(initialDraft?.ribbon ?? (seedWork?.ribbon && seedWork.ribbon !== 'none' ? seedWork.ribbon : 'pink'));
  const [card, setCard] = useState(initialDraft?.card ?? (seedWork?.card && seedWork.card !== 'none' ? seedWork.card : 'heart'));
  const [trimmedArr, setTrimmedArr] = useState<boolean[]>(initialDraft?.trimmedArr ?? [0, 1, 2].map((i) => i < (seedWork?.trimmed ?? 0)));
  const [meter, setMeter] = useState(initialDraft?.meter ?? seedWork?.water ?? 0);
  const [pouring, setPouring] = useState(false);
  const [watered, setWatered] = useState(initialDraft?.watered ?? !!seedWork);
  const [waterLevel, setWaterLevel] = useState<WaterLevel>(initialDraft?.waterLevel ?? seedWork?.waterLevel ?? 'thirsty');
  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState('');
  const [savingNow, setSavingNow] = useState(false);

  const meterRef = useRef(meter);
  const pouringRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const stateRef = useRef({ step, meter, waterLevel, watered, trimmedArr, pouring });
  stateRef.current = { step, meter, waterLevel, watered, trimmedArr, pouring };

  useEffect(() => {
    if (session?.mode === 'order' && !mission) {
      void ensureJobMission('florist');
    }
  }, [session, mission, ensureJobMission]);

  useEffect(() => {
    (window as unknown as { __MT_FLORIST__?: unknown }).__MT_FLORIST__ = {
      getState: () => {
        const s = stateRef.current;
        return {
          step: s.step,
          meter: s.meter,
          waterLevel: s.waterLevel,
          watered: s.watered,
          trimmed: s.trimmedArr.filter(Boolean).length,
          pouring: s.pouring,
        };
      },
    };
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      window.removeEventListener('pointerup', stopPouring);
      window.removeEventListener('pointercancel', stopPouring);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 작업 초안 저장 (완료·저장된 작품은 제외)
  useEffect(() => {
    if (!draftKey || saved) return;
    useGame.getState().setActivityDraft(draftKey, 'florist', { step, style, flower, leaf, pot, wrap, ribbon, card, trimmedArr, meter: meterRef.current, watered, waterLevel });
  }, [draftKey, saved, step, style, flower, leaf, pot, wrap, ribbon, card, trimmedArr, meter, watered, waterLevel]);

  if (!data || !session) return null;

  const trimmed = trimmedArr.filter(Boolean).length;
  const payload: FloristWorkPayload = {
    kind: 'florist',
    style,
    flower,
    leaf,
    trimmed,
    water: meter,
    waterLevel,
    wrap,
    ribbon,
    card,
    ...(style === 'pot' ? { pot } : {}),
  };
  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const checks = conditions.length > 0 ? evaluateFloristOrder(conditions, payload) : [];
  const suggested = suggestFloristTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const building = data.buildings.find((b) => b.jobId === 'florist');
  const shopName = getShopName(building);
  const jobProgress = data.jobProgress.find((p) => p.jobId === 'florist');
  const previewUrl = useMemo(() => renderFloristTransparentCanvas(payload, 240).toDataURL('image/png'), [
    style, flower, leaf, pot, trimmed, waterLevel, wrap, ribbon, card, // eslint-disable-line react-hooks/exhaustive-deps
  ]);
  const orderTitle = isFree ? '자유 창작' : mission?.orderTitle ?? '주문';
  const orderFrom = isFree ? '나의 상상' : `${mission?.fromName ?? '친구'}의 부탁`;

  // ── 물주기 게이지 (누르고 있으면 차오르고, 떼면 멈춰요) ──
  function tickWater() {
    if (!pouringRef.current) return;
    const next = Math.min(1, meterRef.current + (1 / 60) * WATER_FILL_PER_SEC);
    meterRef.current = next;
    setMeter(next);
    if (next >= 1) {
      stopPouring();
      return;
    }
    rafRef.current = requestAnimationFrame(tickWater);
  }
  function startPouring() {
    if (watered || pouringRef.current) return;
    pouringRef.current = true;
    setPouring(true);
    sound.play('water');
    window.addEventListener('pointerup', stopPouring);
    window.addEventListener('pointercancel', stopPouring);
    rafRef.current = requestAnimationFrame(tickWater);
  }
  function stopPouring() {
    if (!pouringRef.current) return;
    pouringRef.current = false;
    setPouring(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    window.removeEventListener('pointerup', stopPouring);
    window.removeEventListener('pointercancel', stopPouring);
    const m = meterRef.current;
    const lvl = waterLevelFromMeter(m);
    setMeter(m);
    setWaterLevel(lvl);
    setWatered(true);
    sound.play(lvl === 'perfect' ? 'bloom' : 'water');
  }
  function retryWater() {
    pouringRef.current = false;
    setPouring(false);
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    meterRef.current = 0;
    setMeter(0);
    setWatered(false);
    setWaterLevel('thirsty');
  }
  function trimLeaf(i: number) {
    setTrimmedArr((prev) => {
      if (prev[i]) return prev;
      const next = [...prev];
      next[i] = true;
      sound.play('snip');
      if (next.every(Boolean)) setTimeout(() => sound.play('sparkle'), 160);
      return next;
    });
  }

  const goCare = () => {
    setMissing(null);
    sound.play('whoosh');
    setStep('care');
  };
  const goDecorate = () => {
    if (!watered) {
      sound.play('softError');
      setToast('물을 먼저 줘야 꽃이 싱그러워져요! 물주기 버튼을 꾹 눌러 봐요.', 'info', 'soft');
      return;
    }
    setMissing(null);
    sound.play('page');
    setStep('decorate');
  };

  const onComplete = () => {
    if (!isFree) {
      const cks = evaluateFloristOrder(conditions, payload);
      if (!allConditionsMet(cks)) {
        sound.play('softError');
        setMissing(cks.filter((c) => !c.met));
        return;
      }
    }
    sound.play('page');
    setMissing(null);
    setCheckOpen(true);
  };

  const quickComplete = () => {
    if (step === 'select') {
      pouringRef.current = false;
      setTrimmedArr([true, true, true]);
      meterRef.current = 0.7;
      setMeter(0.7);
      setWaterLevel('perfect');
      setWatered(true);
      sound.play('bloom');
      setStep('decorate');
    } else if (step === 'care') {
      pouringRef.current = false;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      setPouring(false);
      setTrimmedArr([true, true, true]);
      meterRef.current = 0.7;
      setMeter(0.7);
      setWaterLevel('perfect');
      setWatered(true);
      sound.play('bloom');
      setStep('decorate');
    } else {
      onComplete();
    }
  };

  const doSave = async () => {
    if (savingNow || saved) return;
    setSavingNow(true);
    const title = (workName.trim() || suggested).slice(0, 24);
    const res = isFree ? await saveFreeCreation(title, payload) : await completeOrder(title, payload);
    setSavingNow(false);
    if (res.ok) {
      useGame.getState().clearActivityDraft(draftKey);
      setSaved(true);
      setReward(res);
      sound.play('fanfare');
      setTimeout(() => sound.play('coin'), 340);
      if (res.leveledUp) setTimeout(() => sound.play('levelUp'), 950);
    } else if (res.reason === 'already_completed') {
      useGame.getState().clearActivityDraft(draftKey);
      setSaved(true);
      setToast('이미 저장한 작품이에요! 앨범에서 다시 볼 수 있어요.', 'info', 'info');
    } else if (res.reason === 'works_limit') {
      setToast('작품 앨범이 가득 찼어요! 앨범에서 하나를 정리해 주세요.', 'info', 'soft');
    } else {
      sound.play('softError');
      setToast('잠깐! 조건을 다시 확인해 볼까요?', 'info', 'soft');
      setCheckOpen(false);
    }
  };

  const resetForNew = () => {
    useGame.getState().clearActivityDraft(draftKey);
    pouringRef.current = false;
    meterRef.current = 0;
    setStep('select');
    setStyle('bouquet');
    setFlower('rose');
    setLeaf('green');
    setPot('terracotta');
    setWrap('cream');
    setRibbon('pink');
    setCard('heart');
    setTrimmedArr([false, false, false]);
    setMeter(0);
    setWatered(false);
    setWaterLevel('thirsty');
    setPouring(false);
    setSaved(false);
    setReward(null);
    setWorkName('');
    setCheckOpen(false);
    setMissing(null);
  };

  const again = async () => {
    setCheckOpen(false);
    if (isFree) resetForNew();
    else await openBaker('order', null, 'florist');
  };

  const hasWork =
    step !== (seedWork ? 'decorate' : 'select') ||
    style !== (seedWork?.style ?? 'bouquet') ||
    flower !== (seedWork?.flower ?? 'rose') ||
    leaf !== (seedWork?.leaf ?? 'green') ||
    trimmedArr.some(Boolean) ||
    watered ||
    wrap !== (seedWork?.wrap && seedWork.wrap !== 'none' ? seedWork.wrap : 'cream') ||
    ribbon !== (seedWork?.ribbon && seedWork.ribbon !== 'none' ? seedWork.ribbon : 'pink') ||
    card !== (seedWork?.card && seedWork.card !== 'none' ? seedWork.card : 'heart');
  const onBack = () => {
    if (!saved && hasWork) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    pouringRef.current = false;
    sound.play('whoosh');
    leaveBaker();
  };

  return (
    <div className="screen baker-screen activity-screen florist-screen" data-testid="florist-screen" data-step={step}>
      <TopBar
        left={
          <>
            <button
              className="btn btn-ghost btn-sm back-btn"
              data-testid="florist-back-btn"
              onClick={onBack}
            >
              <Icon name="arrowLeft" size={15} /> <span>{shopName}으로</span>
            </button>
            <span className="hud-village">
              <Icon name={isFree ? 'palette' : 'flower'} size={16} /> {isFree ? '자유 창작' : '플로리스트 주문'}
            </span>
          </>
        }
        center={
          <>
            <CoinPill coins={data.village.coins} />
            <XpPill progress={jobProgress} />
          </>
        }
        right={
          <>
            <button className="btn btn-hud btn-sage" data-testid="florist-album-btn" onClick={() => openAlbum()}>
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
        <aside className="order-panel" data-testid="order-panel">
          <div className="order-head">
            <span className="order-icon" data-testid="order-icon">
              <Icon name={isFree ? 'palette' : 'flower'} size={26} strokeWidth={1.4} />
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
                  <small>꽃·잎·화분색·포장·리본 모두 내 마음</small>
                </span>
              </div>
            </>
          )}
          {isFree && (
            <div className="free-ribbon big">
              <Icon name="palette" size={20} />
              <span>
                무엇이든 <b>마음대로!</b>
                <small>꽃, 잎, 포장지, 리본, 카드를 내 마음껏 골라요.</small>
              </span>
            </div>
          )}
          <div className="baker-steps" aria-label="만드는 순서">
            {STEPS.map((s, i) => (
              <span key={s.id} className={`bstep ${step === s.id ? 'now' : ''} ${STEPS.findIndex((x) => x.id === step) > i ? 'done' : ''}`}>
                <b>{i + 1}</b>
                {s.label}
              </span>
            ))}
          </div>
        </aside>

        <div className="baker-stage-wrap">
          <div className="activity-stage florist-stage" style={{ backgroundImage: `url(${assetUrl('img/stage-florist.jpg')})` }}>
            <div className={`activity-preview ${pouring ? 'watering' : ''}`}>
              <div className="florist-preview-box">
                <img src={previewUrl} alt="꽃 미리보기" data-testid="florist-preview" draggable={false} />
                {step === 'care' &&
                  trimmedArr.map((isTrimmed, i) =>
                    isTrimmed ? null : (
                      <button
                        key={i}
                        className="wilted-leaf"
                        data-testid={`wilted-leaf-${i}`}
                        aria-label="시든 잎 떼어 내기"
                        style={{ left: WILTED_POS[i].left, top: WILTED_POS[i].top, ['--leaf-rot' as string]: `${WILTED_POS[i].rot}deg` }}
                        onClick={() => trimLeaf(i)}
                      >
                        <img src={assetUrl('florist/leaf-wilted.png')} alt="" draggable={false} />
                      </button>
                    ),
                  )}
              </div>
              {step === 'care' && pouring && (
                <span className="water-drops" aria-hidden="true">
                  <Icon name="drop" size={22} />
                  <Icon name="drop" size={16} />
                  <Icon name="drop" size={19} />
                </span>
              )}
              {step === 'care' && watered && (
                <div className="water-result-badge" data-testid="water-result" data-level={waterLevel}>
                  <b>{WATER_LEVELS[waterLevel].name}</b>
                  <small>{WATER_LEVELS[waterLevel].message}</small>
                </div>
              )}
            </div>
          </div>

          {step === 'select' && (
            <div className="baker-tools activity-tools" data-testid="florist-select-tools">
              <div className="tool-group scroll-x">
                <span className="tool-label">꽃 스타일</span>
                <div className="shape-row">
                  {FLORIST_STYLES.map((s) => (
                    <button
                      key={s.id}
                      className={`shape-card ${style === s.id ? 'on' : ''}`}
                      data-testid={`style-${s.id}`}
                      aria-pressed={style === s.id}
                      title={s.hint}
                      onClick={() => {
                        setStyle(s.id);
                        sound.play('snap');
                      }}
                    >
                      <span className="shape-emoji">
                        <Icon name={s.id === 'pot' ? 'pot' : 'flower'} size={22} />
                      </span>
                      <span className="shape-name">{s.name}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="tool-group scroll-x">
                <span className="tool-label">꽃</span>
                <div className="shape-row">
                  {FLORIST_FLOWERS.map((f) => (
                    <button
                      key={f.id}
                      className={`shape-card pick-card ${flower === f.id ? 'on' : ''}`}
                      data-testid={`flower-${f.id}`}
                      aria-pressed={flower === f.id}
                      title={f.hint}
                      onClick={() => {
                        setFlower(f.id);
                        sound.play('snap');
                      }}
                    >
                      <span className="pick-thumb">
                        <img src={assetUrl(`florist/flower-${f.id}.png`)} alt="" draggable={false} />
                      </span>
                      <span className="shape-name">{f.name}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="tool-group scroll-x">
                <span className="tool-label">잎</span>
                <div className="shape-row">
                  {FLORIST_LEAVES.map((l) => (
                    <button
                      key={l.id}
                      className={`shape-card pick-card ${leaf === l.id ? 'on' : ''}`}
                      data-testid={`leaf-${l.id}`}
                      aria-pressed={leaf === l.id}
                      title={l.hint}
                      onClick={() => {
                        setLeaf(l.id);
                        sound.play('snap');
                      }}
                    >
                      <span className="pick-thumb">
                        <img src={assetUrl(`florist/leaf-${l.id}.png`)} alt="" draggable={false} />
                      </span>
                      <span className="shape-name">{l.name}</span>
                    </button>
                  ))}
                </div>
              </div>
              {style === 'pot' && (
                <div className="tool-group scroll-x">
                  <span className="tool-label">화분</span>
                  <div className="shape-row">
                    {FLORIST_POTS.map((p) => (
                      <button
                        key={p.id}
                        className={`shape-card pick-card ${pot === p.id ? 'on' : ''}`}
                        data-testid={`pot-${p.id}`}
                        aria-pressed={pot === p.id}
                        title={p.hint}
                        onClick={() => {
                          setPot(p.id);
                          sound.play('snap');
                        }}
                      >
                        <span className="pick-thumb">
                          <img src={assetUrl(`florist/pot-${p.id}.png`)} alt="" draggable={false} />
                        </span>
                        <span className="shape-name">{p.name.replace(' 화분', '')}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="tool-actions">
                <button className="btn btn-ghost" data-testid="florist-quick-btn" onClick={quickComplete}>
                  <Icon name="sparkle" size={15} /> 빠른 완성
                </button>
                <button className="btn btn-primary btn-lg tool-next" data-testid="florist-next-btn" data-step="select" onClick={goCare}>
                  돌보러 가기 <Icon name="arrowRight" size={16} />
                </button>
              </div>
            </div>
          )}

          {step === 'care' && (
            <div className="baker-tools activity-tools" data-testid="florist-care-tools">
              <div className="tool-group water-group">
                <span className="tool-label">
                  <Icon name="drop" size={13} /> 물주기 <small>꾹 누르고 있다가 초록 구간에서 손을 떼요!</small>
                </span>
                <div className="water-gauge" data-testid="water-gauge">
                  <span
                    className="water-zone"
                    style={{ left: `${WATER_SWEET_MIN * 100}%`, width: `${(WATER_SWEET_MAX - WATER_SWEET_MIN) * 100}%` }}
                  />
                  <span className={`water-fill ${pouring ? 'pouring' : ''}`} style={{ width: `${Math.round(meter * 100)}%` }} />
                  <span
                    className={`water-marker ${meter >= WATER_SWEET_MIN && meter <= WATER_SWEET_MAX ? 'sweet' : ''}`}
                    data-testid="water-marker"
                    style={{ left: `${Math.round(meter * 100)}%` }}
                  />
                </div>
                <div className="water-scale">
                  <span>목마름</span>
                  <span className="sweet-label">촉촉 싱그러움</span>
                  <span>흠뻑</span>
                </div>
                <div className="water-actions">
                  <button
                    className={`btn btn-info btn-lg water-pour-btn ${pouring ? 'pouring' : ''}`}
                    data-testid="water-pour-btn"
                    disabled={watered}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      startPouring();
                    }}
                    onPointerUp={() => stopPouring()}
                    onPointerLeave={() => stopPouring()}
                  >
                    <Icon name="drop" size={17} /> {watered ? '물 줬어요!' : pouring ? '물 주는 중...' : '꾹 눌러 물 주기'}
                  </button>
                  {watered && (
                    <button className="btn btn-ghost btn-sm" data-testid="water-retry-btn" onClick={retryWater}>
                      <Icon name="refresh" size={14} /> 다시 물 주기
                    </button>
                  )}
                  <span className="water-trim-info" data-testid="trim-info">
                    시든 잎 {trimmed}/3 정리했어요
                  </span>
                </div>
              </div>
              <div className="tool-actions">
                <button className="btn btn-ghost" data-testid="florist-quick-btn" onClick={quickComplete}>
                  <Icon name="sparkle" size={15} /> 빠른 완성
                </button>
                <button
                  className="btn btn-primary btn-lg tool-next"
                  data-testid="florist-next-btn"
                  data-step="care"
                  disabled={!watered}
                  onClick={goDecorate}
                >
                  꾸미러 가기 <Icon name="arrowRight" size={16} />
                </button>
              </div>
            </div>
          )}

          {step === 'decorate' && (
            <div className="baker-tools activity-tools" data-testid="florist-decorate-tools">
              <div className="tool-group scroll-x">
                <span className="tool-label">포장지</span>
                <div className="shape-row">
                  {FLORIST_WRAPS.map((w) => (
                    <button
                      key={w.id}
                      className={`shape-card pick-card ${wrap === w.id ? 'on' : ''}`}
                      data-testid={`wrap-${w.id}`}
                      aria-pressed={wrap === w.id}
                      title={w.hint}
                      onClick={() => {
                        setWrap(w.id);
                        sound.play('snap');
                      }}
                    >
                      <span className="pick-thumb">
                        <img src={assetUrl(`florist/wrap-${w.id}.png`)} alt="" draggable={false} />
                      </span>
                      <span className="shape-name">{w.name.replace(' 포장지', '')}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="tool-group scroll-x">
                <span className="tool-label">리본</span>
                <div className="shape-row">
                  {FLORIST_RIBBONS.map((r) => (
                    <button
                      key={r.id}
                      className={`shape-card pick-card ${ribbon === r.id ? 'on' : ''}`}
                      data-testid={`ribbon-${r.id}`}
                      aria-pressed={ribbon === r.id}
                      title={r.hint}
                      onClick={() => {
                        setRibbon(r.id);
                        sound.play('snap');
                      }}
                    >
                      <span className="pick-thumb">
                        <img src={assetUrl(`florist/ribbon-${r.id}.png`)} alt="" draggable={false} />
                      </span>
                      <span className="shape-name">{r.name.replace(' 리본', '')}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="tool-group scroll-x">
                <span className="tool-label">카드</span>
                <div className="shape-row">
                  {FLORIST_CARDS.map((c) => (
                    <button
                      key={c.id}
                      className={`shape-card pick-card ${card === c.id ? 'on' : ''}`}
                      data-testid={`card-${c.id}`}
                      aria-pressed={card === c.id}
                      title={c.hint}
                      onClick={() => {
                        setCard(c.id);
                        sound.play('snap');
                      }}
                    >
                      <span className="pick-thumb">
                        <img src={assetUrl(`florist/card-${c.id}.png`)} alt="" draggable={false} />
                      </span>
                      <span className="shape-name">{c.name.replace(' 카드', '')}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="tool-actions">
                <button className="btn btn-ghost" data-testid="florist-quick-btn" onClick={quickComplete}>
                  <Icon name="sparkle" size={15} /> 빠른 완성
                </button>
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="florist-complete-btn" onClick={onComplete}>
                  {isFree ? '작품 완성!' : '꽃 완성!'} <Icon name="sparkle" size={16} />
                </button>
              </div>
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
                {missing.some((m) => ['flower', 'style', 'leaf'].includes(m.key)) && (
                  <button
                    className="btn btn-info btn-sm"
                    onClick={() => {
                      setMissing(null);
                      setStep('select');
                    }}
                  >
                    <Icon name="flower" size={14} /> 꽃 다시 고르기
                  </button>
                )}
                {missing.some((m) => ['wrap', 'ribbon', 'card'].includes(m.key)) && (
                  <button
                    className="btn btn-info btn-sm"
                    onClick={() => {
                      setMissing(null);
                      setStep('decorate');
                    }}
                  >
                    <Icon name="gift" size={14} /> 꾸미기 다시 하기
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

      {exitConfirm && (
        <Modal
          title="만들던 꽃다발을 그만둘까요?"
          icon="flower"
          onClose={() => setExitConfirm(false)}
          className="confirm-card"
          testId="work-exit-confirm"
        >
          <p className="modal-text">지금 나가면 지금까지 고른 꽃·잎·포장이 사라져요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="work-exit-cancel" onClick={() => setExitConfirm(false)}>
              계속 만들기
            </button>
            <button
              className="btn btn-rose"
              data-testid="work-exit-confirm-btn"
              onClick={() => {
                setExitConfirm(false);
                pouringRef.current = false;
                useGame.getState().clearActivityDraft(draftKey);
                sound.play('whoosh');
                leaveBaker();
              }}
            >
              그만두기
            </button>
          </div>
        </Modal>
      )}

      <WorkResultModal
        open={checkOpen}
        jobId="florist"
        isFree={!!isFree}
        mission={mission}
        checks={checks}
        payload={payload}
        suggested={suggested}
        workName={workName}
        setWorkName={setWorkName}
        saved={saved}
        reward={reward}
        freeXp={freeXp}
        savingNow={savingNow}
        onSave={() => void doSave()}
        onAgain={() => void again()}
        onGotoInterior={() => {
          setCheckOpen(false);
          leaveBaker();
        }}
        onClose={() => setCheckOpen(false)}
      />
    </div>
  );
}
