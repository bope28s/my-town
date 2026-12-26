import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { CoinPill, Modal, XpPill, TopBar } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import { josa } from '../domain/josa';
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
  floristWaterUi,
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
// 시든 잎은 꽃다발(512×512 캔버스) 줄기·포장지 쪽 좌표(%)에 붙인다 — 공중에 뜬 스티커처럼 보이지 않게.
// 2026-12-24(라운드5): 가운데에 몰려 있던 3장을 왼쪽 아래·오른쪽 아래·가운데 포장지 위로 넓게 벌려
// 작은 화면(740×360)에서도 탭 영역이 겹치지 않고 한 장씩 정확히 눌리게 한다.
// 2026-12-24(라운드8): 3번째 시든 잎이 흰 포장지(50%, 77%) 위에 생성되던 것을 포장지 왼쪽 바깥
// 줄기·잎 끝자락(34%, 70%)으로 옮겼다.
// 2026-12-26(라운드9 마무리): (34%, 70%)는 꽃다발 왼쪽 아래 바깥 — 무대 사진의 나무 탁자 위에 떠 보였다.
// 리본 왼쪽 고리에 붙는 (44%, 64%)로 옮겨 꽃다발에 자연스럽게 붙게 하고,
// 작은 화면(667×320)에서도 시든 잎 0번 탭 중심을 가리지 않는다.
const WILTED_POS = [
  { left: '25%', top: '56%', rot: -34 },
  { left: '75%', top: '54%', rot: 28 },
  { left: '44%', top: '64%', rot: -18 },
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
  const [limitOpen, setLimitOpen] = useState(false);
  // 라운드8: 결과 모달도 저장 전에 닫아 편집·뒤로가기로 돌아갈 수 있다(꽃집·동물병원)
  const [, setLimitTried] = useState(false);

  const meterRef = useRef(meter);
  const pouringRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const lastWaterTsRef = useRef<number | null>(null);
  const stateRef = useRef({ step, meter, waterLevel, watered, trimmedArr, pouring, style, flower, leaf, pot, wrap, ribbon, card });
  stateRef.current = { step, meter, waterLevel, watered, trimmedArr, pouring, style, flower, leaf, pot, wrap, ribbon, card };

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
          style: s.style,
          flower: s.flower,
          leaf: s.leaf,
          pot: s.pot,
          wrap: s.wrap,
          ribbon: s.ribbon,
          card: s.card,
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
    // 화분에는 포장지가 렌더링되지 않으므로 꽃다발일 때만 포장지를 싣는다
    wrap: style === 'pot' ? 'none' : wrap,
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

  // ── 물주기 게이지 (누르고 있으면 차오르고, 떼면 멈춰요) — 프레임 수가 아니라 실제 경과 시간(deltaTime) 기준 ──
  function tickWater(ts: number) {
    if (!pouringRef.current) return;
    const last = lastWaterTsRef.current ?? ts;
    // 탭을 잠갔 다 돌아오면 dt 가 커지므로 한 프레임 최대 50ms 로 제한한다
    const dt = Math.min(0.05, Math.max(0, (ts - last) / 1000));
    lastWaterTsRef.current = ts;
    const next = Math.min(1, meterRef.current + dt * WATER_FILL_PER_SEC);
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
    lastWaterTsRef.current = null;
    sound.play('water');
    window.addEventListener('pointerup', stopPouring);
    window.addEventListener('pointercancel', stopPouring);
    rafRef.current = requestAnimationFrame(tickWater);
  }
  function stopPouring() {
    if (!pouringRef.current) return;
    pouringRef.current = false;
    setPouring(false);
    lastWaterTsRef.current = null;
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
    lastWaterTsRef.current = null;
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

  // 단계 탭으로 언제든 자유롭게 이동 (이미 고른 꽃·포장·장식은 그대로 유지)
  // 단, 돌보기에서 물주기를 마치기 전에는 꾸미기로 건너뛸 수 없다(빠른 완성은 의도된 건너뛰기)
  const waterUi = floristWaterUi(waterLevel, watered, pouring);
  const waterOk = waterUi.waterOk;
  const waterFailHint = (level: WaterLevel): string =>
    level === 'thirsty'
      ? '물이 부족해요! 돌보기에서 [다시 물 주기]를 누르고 초록 구간에서 손을 떼요.'
      : '물이 너무 많아요! 돌보기에서 [다시 물 주기]를 누르고 초록 구간에서 손을 떼요.';
  const goStep = (next: Step) => {
    if (next === step) return;
    if (next === 'decorate' && waterLevel !== 'perfect') {
      sound.play('softError');
      setToast(watered ? waterFailHint(waterLevel) : '물을 먼저 줘야 꽃이 싱그러워져요! 돌보기에서 물주기 버튼을 꾹 눌러 초록 구간에서 손을 떼요.', 'info', 'soft');
      return;
    }
    if (pouringRef.current) stopPouring();
    setMissing(null);
    sound.play(next === 'select' ? 'whoosh' : 'page');
    setStep(next);
  };
  const goCare = () => {
    setMissing(null);
    sound.play('whoosh');
    setStep('care');
  };
  const goDecorate = () => {
    if (waterLevel !== 'perfect') {
      sound.play('softError');
      setToast(watered ? waterFailHint(waterLevel) : '물을 먼저 줘야 꽃이 싱그러워져요! 물주기 버튼을 꾹 눌러 초록 구간에서 손을 떼요.', 'info', 'soft');
      return;
    }
    setMissing(null);
    sound.play('page');
    setStep('decorate');
  };   
  const stepIndex = STEPS.findIndex((x) => x.id === step);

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
    } else if (res.reason === 'order_taken' || res.reason === 'already_completed') {
      // 다른 창이 같은 주문을 먼저 끝내 이 작품은 실제로 저장되지 않았다 — 성공으로 안내하지 않는다
      sound.play('softError');
      setSaved(false);
      setReward(null);
      setCheckOpen(false);
      setToast('이 주문은 다른 곳에서 먼저 마무리돼서 이 작품은 저장되지 않았어요.', 'info', 'soft');
    } else if (res.reason === 'works_limit') {
      sound.play('softError');
      setLimitTried(true);
      setLimitOpen(true);
    } else if (res.reason === 'save_failed') {
      sound.play('softError');
      setSaved(false);
      setReward(null);
    } else if (res.reason === 'slot_conflict') {
      sound.play('softError');
      setCheckOpen(false);
    } else if (res.reason === 'no_shop') {
      sound.play('softError');
      setToast('아직 문을 열지 않은 가게예요. 지어진 가게에서 만들어 봐요!', 'lock', 'soft');
      setCheckOpen(false);
    } else {
      sound.play('softError');
      setToast('잠깐! 조건을 다시 확인해 볼까요?', 'info', 'soft');
      setCheckOpen(false);
    }
  };

  /** 만석 창 — 앨범 정리하러 가기 전에 지금 작업을 임시 초안으로 확실히 남긴다 */
  const limitCleanup = () => {
    setLimitOpen(false);
    setCheckOpen(false);
    if (draftKey) {
      useGame.getState().setActivityDraft(draftKey, 'florist', {
        step, style, flower, leaf, pot, wrap, ribbon, card, trimmedArr, meter: meterRef.current, watered, waterLevel,
      });
    }
    openAlbum({ returnToActivity: true });
  };
  const limitContinue = () => {
    setLimitOpen(false);
    setCheckOpen(false);
  };
  const limitClose = () => {
    setLimitOpen(false);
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
    setLimitOpen(false);
    setLimitTried(false);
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
              <Icon name="arrowLeft" size={15} /> <span>{shopName}{josa(shopName, '으로/로')}</span>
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
        <aside className="order-panel florist-order" data-testid="order-panel">
          {/* 주문 조건 영역(스크롤)과 단계 선택 영역(고정)을 분리해 단계 버튼이 내용 위에 겹치지 않는다 */}
          <div className="order-panel-scroll">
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
          </div>
          <div className="order-panel-foot">
          <div className="baker-steps step-tabs" role="tablist" aria-label="만드는 순서 — 단계를 눌러 언제든 돌아가요">
            {STEPS.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={step === s.id}
                aria-disabled={s.id === 'decorate' && !waterOk}
                className={`bstep step-tab ${step === s.id ? 'now' : ''} ${stepIndex > i ? 'done' : ''} ${s.id === 'decorate' && !waterOk ? 'locked' : ''}`}
                data-testid={`florist-step-${s.id}`}
                title={s.id === 'decorate' && !waterOk ? '물주기를 초록 구간에서 맞춰야 꾸미기로 갈 수 있어요' : undefined}
                onClick={() => goStep(s.id)}
              >
                <b>{i + 1}</b>
                {s.label}
              </button>
            ))}
          </div>
          {data.works.length >= 200 && (
            <div className="works-limit-pill" data-testid="works-limit-pill">
              <Icon name="warn" size={13} /> 앨범 가득 참 ({data.works.length}/200) — 새 작품 저장 전에 하나를 정리해요
            </div>
          )}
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
              <div className="activity-tool-scroll">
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
              </div>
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
              <div className="activity-tool-scroll">
              <div className="tool-group water-group">
                <span className="tool-label">
                  <Icon name="drop" size={13} /> 물주기 <small>{waterUi.guide}</small>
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
                    <Icon name="drop" size={17} /> {waterUi.pourLabel}
                  </button>
                  {watered && (
                    <button
                      className={`btn btn-sm ${waterUi.retryStrong ? 'btn-info water-retry-strong' : 'btn-ghost'}`}
                      data-testid="water-retry-btn"
                      data-level={waterLevel}
                      onClick={retryWater}
                    >
                      <Icon name="refresh" size={14} /> {waterUi.retryLabel}
                    </button>
                  )}
                  <span className="water-trim-info" data-testid="trim-info">
                    시든 잎 {trimmed}/3 정리했어요
                  </span>
                </div>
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
                  disabled={!waterOk}
                  aria-disabled={!waterOk}
                  onClick={goDecorate}
                >
                  꾸미러 가기 <Icon name="arrowRight" size={16} />
                </button>
              </div>
            </div>
          )}

          {step === 'decorate' && (
            <div className="baker-tools activity-tools" data-testid="florist-decorate-tools">
              <div className="activity-tool-scroll">
              {style === 'pot' ? (
                <div className="tool-group scroll-x" data-testid="florist-pot-decorate">
                  <span className="tool-label">
                    화분 색 <small>포장지 대신 리본·카드로 꾸며요</small>
                  </span>
                  <div className="shape-row">
                    {FLORIST_POTS.map((p) => (
                      <button
                        key={p.id}
                        className={`shape-card pick-card ${pot === p.id ? 'on' : ''}`}
                        data-testid={`decor-pot-${p.id}`}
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
              ) : (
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
              )}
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
                {missing.some((m) => m.key === 'water') && (
                  <button
                    className="btn btn-info btn-sm"
                    data-testid="missing-water-retry-btn"
                    onClick={() => {
                      sound.play('tap');
                      setMissing(null);
                      retryWater();
                      setStep('care');
                    }}
                  >
                    <Icon name="drop" size={14} /> 물 다시 주기
                  </button>
                )}
                {missing.some((m) => m.key === 'wrap') && style === 'pot' && (
                  <button
                    className="btn btn-info btn-sm"
                    data-testid="missing-bouquet-btn"
                    onClick={() => {
                      sound.play('snap');
                      setMissing(null);
                      setStyle('bouquet');
                    }}
                  >
                    <Icon name="flower" size={14} /> 꽃다발로 바꾸기
                  </button>
                )}
                {missing.some((m) => ['flower', 'leaf'].includes(m.key) || (m.key === 'style' && style !== 'pot')) && (
                  <button
                    className="btn btn-info btn-sm"
                    data-testid="missing-select-btn"
                    onClick={() => {
                      setMissing(null);
                      setStep('select');
                    }}
                  >
                    <Icon name="flower" size={14} /> 꽃 다시 고르기
                  </button>
                )}
                {missing.some((m) => ['wrap', 'ribbon', 'card'].includes(m.key)) && style !== 'pot' && (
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
        onClose={() => {
          // 저장 완료 창 X → 가게 화면으로 정상 복귀 (뒤에서 이어 꾸민 데이터가 유실되지 않게)
          setCheckOpen(false);
          leaveBaker();
        }}
        onRework={() => {
          const wid = reward?.workId;
          if (wid) void openBaker('free', wid, 'florist');
        }}
        allowClose
        onEditClose={() => setCheckOpen(false)}
      />

      {limitOpen && (
        <WorksLimitModal
          jobLabel="꽃송이 꽃집"
          onClose={limitClose}
          onContinue={limitContinue}
          onCleanup={limitCleanup}
        />
      )}
    </div>
  );
}
