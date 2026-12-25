import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { CoinPill, Modal, XpPill, TopBar } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import { josa } from '../domain/josa';
import type { OrderCheck, RewardResult, VetAnimalId, VetCardId, VetWorkPayload } from '../domain/types';
import {
  ANIMAL_BY_ID,
  SYMPTOM_BY_ID,
  VET_ANIMALS,
  VET_CARDS,
  VET_TOOLS,
  animalDisplayName,
  evaluateVetOrder,
  suggestVetTitle,
} from '../data/vet';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
import { renderVetTransparentCanvas } from '../render/vet';
import { assetUrl } from '../assets';
import { sound } from '../audio/sound';

type Step = 'clue' | 'match' | 'card';

interface VetDraftData {
  step: Step;
  animal: VetAnimalId;
  matched: boolean[];
  autoFilled: boolean[];
  selectedClue: number;
  card: VetCardId;
  attempts: number;
}
const STEPS: Array<{ id: Step; label: string }> = [
  { id: 'clue', label: '단서' },
  { id: 'match', label: '짝 찾기' },
  { id: 'card', label: '케어 카드' },
];

export default function VetScreen() {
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
      if (w && w.payload && (w.payload as { kind?: string }).kind === 'vet') return w.payload as unknown as VetWorkPayload;
    }
    return null;
  }, [session, data]);

  const isFree = session?.mode === 'free';
  const draftKey = activityDraftKey('vet', session);
  // 앨범·설정을 잠깐 다녀와도 진료 진행이 그대로 남도록 메모리 초안에서 복원한다
  const [initialDraft] = useState<VetDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as VetDraftData | undefined) ?? null;
  });
  const [step, setStep] = useState<Step>(initialDraft?.step ?? (seedWork ? 'card' : 'clue'));
  const [animal, setAnimalState] = useState<VetAnimalId>(initialDraft?.animal ?? seedWork?.animal ?? 'dog');
  const [matched, setMatched] = useState<boolean[]>(initialDraft?.matched ?? (seedWork ? [true, true, true] : [false, false, false]));
  // '빠른 완성'으로 의도적으로 건너뛴 짝 (실제로 맞힌 짝과 구분)
  const [autoFilled, setAutoFilled] = useState<boolean[]>(initialDraft?.autoFilled ?? [false, false, false]);
  const [selectedClue, setSelectedClue] = useState(initialDraft?.selectedClue ?? (seedWork ? -1 : 0));
  const [card, setCard] = useState<VetCardId>(initialDraft?.card ?? seedWork?.card ?? 'heart');
  const [wrongMsg, setWrongMsg] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(initialDraft?.attempts ?? 0);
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

  const stateRef = useRef({ step, animal, matched, autoFilled, selectedClue, card, attempts });
  stateRef.current = { step, animal, matched, autoFilled, selectedClue, card, attempts };

  useEffect(() => {
    if (session?.mode === 'order' && !mission) void ensureJobMission('vet');
  }, [session, mission, ensureJobMission]);

  const missionAnimal = !isFree ? (mission?.concreteConditions.find((c) => c.key === 'animal')?.value as VetAnimalId | undefined) : undefined;
  const missionAnimalInit = useRef(true);
  useEffect(() => {
    if (missionAnimalInit.current) {
      missionAnimalInit.current = false;
      // 작업 초안에서 복원한 경우에는 진행 상태를 덮어쓰지 않는다
      if (initialDraft) return;
    }
    if (missionAnimal && ANIMAL_BY_ID[missionAnimal]) {
      setAnimalState(missionAnimal);
      setMatched([false, false, false]);
      setAutoFilled([false, false, false]);
      setSelectedClue(0);
      setStep('clue');
    }
  }, [missionAnimal, initialDraft]);

  useEffect(() => {
    (window as unknown as { __MT_VET__?: unknown }).__MT_VET__ = {
      getState: () => {
        const s = stateRef.current;
        return {
          step: s.step,
          animal: s.animal,
          matchedCount: s.matched.filter(Boolean).length,
          autoFilled: s.autoFilled,
          selectedClue: s.selectedClue,
          card: s.card,
          attempts: s.attempts,
        };
      },
    };
  }, []);

  // 작업 초안 저장 (완료·저장된 작품은 제외)
  useEffect(() => {
    if (!draftKey || saved) return;
    useGame.getState().setActivityDraft(draftKey, 'vet', { step, animal, matched, autoFilled, selectedClue, card, attempts });
  }, [draftKey, saved, step, animal, matched, autoFilled, selectedClue, card, attempts]);

  if (!data || !session) return null;

  const animalDef = ANIMAL_BY_ID[animal];
  const pairs = animalDef.pairs;
  const payload: VetWorkPayload = {
    kind: 'vet',
    animal,
    pairs: pairs.map((p) => ({ ...p })),
    card,
  };
  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const checks = conditions.length > 0 ? evaluateVetOrder(conditions, payload) : [];
  // 도구 조건은 '자동 정답'이 아니라 플레이어가 실제로 맞힌 짝 기준으로 표시한다.
  // (오답·미시도는 미완료, 정답 선택 시 체크, '빠른 완성'은 의도적 건너뛰기로 구분)
  const toolIndex = (key: string) => {
    if (!key.startsWith('tool:')) return -1;
    const tool = key.slice('tool:'.length);
    return pairs.findIndex((p) => p.tool === tool);
  };
  const sidebarChecks: OrderCheck[] = checks.map((c) => {
    const idx = toolIndex(c.key);
    if (idx < 0) return c;
    if (autoFilled[idx]) return { ...c, met: false, skipped: true };
    return { ...c, met: !!matched[idx] };
  });
  const resultChecks: OrderCheck[] = checks.map((c) => {
    const idx = toolIndex(c.key);
    if (idx >= 0 && autoFilled[idx]) return { ...c, met: true, skipped: true };
    return c;
  });
  const suggested = suggestVetTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const building = data.buildings.find((b) => b.jobId === 'vet');
  const shopName = getShopName(building);
  const jobProgress = data.jobProgress.find((p) => p.jobId === 'vet');
  const previewUrl = useMemo(() => renderVetTransparentCanvas(payload, 240).toDataURL('image/png'), [animal, card]);
  const orderTitle = isFree ? '자유 창작' : mission?.orderTitle ?? '주문';
  const orderFrom = isFree ? '나의 상상' : `${mission?.fromName ?? '친구'}의 부탁`;
  const matchedCount = matched.filter(Boolean).length;
  const canPickAnimal = isFree || !missionAnimal;
  const activeIdx = selectedClue >= 0 && !matched[selectedClue] ? selectedClue : matched.findIndex((m) => !m);
  const activePair = activeIdx >= 0 ? pairs[activeIdx] : null;
  const allMatched = matched.every(Boolean);

  const chooseAnimal = (id: VetAnimalId) => {
    if (!canPickAnimal) return;
    setAnimalState(id);
    setMatched([false, false, false]);
    setAutoFilled([false, false, false]);
    setSelectedClue(0);
    setWrongMsg(null);
    setCard(ANIMAL_BY_ID[id].card);
    sound.play('select');
  };

  const pickClue = (i: number) => {
    if (matched[i]) return;
    setSelectedClue(i);
    setWrongMsg(null);
    sound.play('tap');
  };

  const pickTool = (toolId: string) => {
    if (step !== 'match') return;
    if (!activePair) return;
    if (toolId === activePair.tool) {
      const next = matched.map((m, i) => (i === activeIdx ? true : m));
      setMatched(next);
      setAutoFilled((a) => a.map((v, i) => (i === activeIdx ? false : v)));
      setWrongMsg(null);
      setAttempts((a) => a + 1);
      sound.play(toolId === 'thermometer' ? 'stetho' : 'sparkle');
      const nextIdx = next.findIndex((m) => !m);
      setSelectedClue(nextIdx);
      if (next.every(Boolean)) {
        sound.play('heal');
        setTimeout(() => setStep('card'), 520);
      }
    } else {
      setAttempts((a) => a + 1);
      sound.play('softError');
      const sym = SYMPTOM_BY_ID[activePair.symptom];
      setWrongMsg(`앗, 아직 아니에요! "${sym?.label ?? '아픈 곳'}"에는 다른 도구가 알맞아요. 천천히 다시 찾아봐요.`);
    }
  };

  const onComplete = () => {
    if (!allMatched) return;
    if (!isFree) {
      const cks = evaluateVetOrder(conditions, payload);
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
    if (step === 'clue' || step === 'match') {
      // 아직 맞히지 않은 짝을 '빠른 완성'으로 건너뛴 것으로 표시해 둔다
      setAutoFilled(matched.map((m) => !m));
      setMatched([true, true, true]);
      setSelectedClue(-1);
      setWrongMsg(null);
      sound.play('heal');
      setStep('card');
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
      useGame.getState().setActivityDraft(draftKey, 'vet', { step, animal, matched, autoFilled, selectedClue, card, attempts });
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
    setStep('clue');
    setAnimalState('dog');
    setMatched([false, false, false]);
    setAutoFilled([false, false, false]);
    setSelectedClue(0);
    setCard('heart');
    setWrongMsg(null);
    setAttempts(0);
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
    else await openBaker('order', null, 'vet');
  };

  const hasWork = step !== (seedWork ? 'card' : 'clue') || matched.some(Boolean) || attempts > 0;
  const onBack = () => {
    if (!saved && hasWork) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    sound.play('whoosh');
    leaveBaker();
  };

  return (
    <div className="screen baker-screen activity-screen vet-screen" data-testid="vet-screen" data-step={step}>
      <TopBar
        left={
          <>
            <button className="btn btn-ghost btn-sm back-btn" data-testid="vet-back-btn" onClick={onBack}>
              <Icon name="arrowLeft" size={15} /> <span>{shopName}{josa(shopName, '으로/로')}</span>
            </button>
            <span className="hud-village">
              <Icon name={isFree ? 'palette' : 'paw'} size={16} /> {isFree ? '자유 창작' : '수의사 진료'}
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
            <button className="btn btn-hud btn-sage" data-testid="vet-album-btn" onClick={() => openAlbum()}>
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
        <aside className="order-panel florist-order vet-order" data-testid="order-panel">
          {/* 주문 조건 영역(스크롤)과 진료 순서(고정)를 분리해 작은 화면에서도 단계 표시가 내용 위에 겹치지 않는다 */}
          <div className="order-panel-scroll">
          <div className="order-head">
            <span className="order-icon" data-testid="order-icon">
              <Icon name={isFree ? 'palette' : 'paw'} size={26} strokeWidth={1.4} />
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
                {sidebarChecks.map((c) => (
                  <li
                    key={c.key}
                    className={`cond-item ${c.met ? 'ok' : ''} ${c.skipped ? 'skipped' : ''}`}
                    data-testid={`cond-${c.key}`}
                    data-met={c.met ? 'true' : 'false'}
                    data-skipped={c.skipped ? 'true' : 'false'}
                  >
                    <span className="cond-mark" aria-hidden="true">
                      {c.met ? <Icon name="check" size={12} strokeWidth={2.2} /> : null}
                    </span>
                    <span className="cond-ico" aria-hidden="true">
                      <Icon name={conditionIcon(c.key, condDefByKey.get(c.key)?.value)} size={17} />
                    </span>
                    <span className="cond-text">
                      <b>{c.label}</b>
                      <small>{c.met ? '했어요!' : c.skipped ? '빠른 완성으로 건너뛰었어요' : c.hint}</small>
                    </span>
                  </li>
                ))}
              </ul>
              <div className="free-ribbon">
                <Icon name="heart" size={16} />
                <span>
                  나머지는 <b>마음대로!</b>
                  <small>케어 카드와 이름도 내 마음대로 고를 수 있어요</small>
                </span>
              </div>
            </>
          )}
          {isFree && (
            <div className="free-ribbon big">
              <Icon name="palette" size={20} />
              <span>
                무엇이든 <b>마음대로!</b>
                <small>돌볼 동물 친구와 케어 카드를 골라요.</small>
              </span>
            </div>
          )}
          </div>
          <div className="order-panel-foot">
          <div className="baker-steps" aria-label="진료 순서">
            {STEPS.map((s, i) => (
              <span key={s.id} className={`bstep ${step === s.id ? 'now' : ''} ${STEPS.findIndex((x) => x.id === step) > i ? 'done' : ''}`}>
                <b>{i + 1}</b>
                {s.label}
              </span>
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
          <div className="activity-stage vet-stage" style={{ backgroundImage: `url(${assetUrl('img/stage-vet.jpg')})` }}>
            <div className="vet-stage-inner">
              {step !== 'card' && (
                <div className="vet-speech" data-testid="vet-speech">
                  {step === 'match' && activePair
                    ? `${SYMPTOM_BY_ID[activePair.symptom]?.label} — 어떤 도구가 알맞을까?`
                    : `${animalDisplayName(animal)}가 병원에 왔어요. 그림 단서를 살펴봐요!`}
                </div>
              )}
              {step !== 'card' ? (
                <>
                  <div className={`vet-animal ${step === 'match' ? 'talking' : ''}`}>
                    <img src={assetUrl(`vet/animal-${animal}.png`)} alt={animalDisplayName(animal)} data-testid="vet-animal-img" draggable={false} />
                  </div>
                  <div className="vet-clue-row" data-testid="vet-clue-row">
                    {pairs.map((p, i) => {
                      const sym = SYMPTOM_BY_ID[p.symptom];
                      const isDone = matched[i];
                      const isSel = i === selectedClue && !isDone;
                      return (
                        <button
                          key={p.symptom}
                          className={`vet-clue-card ${isDone ? 'done' : ''} ${isSel ? 'on' : ''}`}
                          title={`${sym?.label}`}
                          data-testid={`vet-clue-${p.symptom}`}
                          data-matched={isDone ? 'true' : 'false'}
                          aria-pressed={isSel}
                          disabled={step === 'clue' || isDone}
                          onClick={() => pickClue(i)}
                        >
                          <span className="vet-clue-ico">
                            <img src={assetUrl(`vet/clue-${p.symptom}.png`)} alt="" draggable={false} />
                          </span>
                          <span className="vet-clue-label">{sym?.label}</span>
                          {isDone ? (
                            <span className="vet-clue-check" aria-hidden="true">
                              <Icon name="check" size={12} strokeWidth={2.4} />
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="vet-recovered-wrap">
                  <div className="vet-recovered" data-testid="vet-recovered">
                    <span className="vet-happy-hearts" aria-hidden="true">
                      <Icon name="heart" size={22} />
                      <Icon name="heart" size={15} />
                      <Icon name="sparkle" size={18} />
                    </span>
                    <img src={assetUrl(`vet/animal-${animal}.png`)} alt={animalDisplayName(animal)} draggable={false} />
                    <span className="vet-happy-note">고마워요! 금방 낫겠어요!</span>
                  </div>
                  <div className="vet-card-preview">
                    <img src={previewUrl} alt="케어 카드 미리보기" data-testid="vet-preview" draggable={false} />
                  </div>
                </div>
              )}
            </div>
          </div>

          {step === 'clue' && (
            <div className="baker-tools activity-tools" data-testid="vet-clue-tools">
              <div className="activity-tool-scroll">
              {canPickAnimal && (
                <div className="tool-group scroll-x">
                  <span className="tool-label">돌볼 동물 친구</span>
                  <div className="shape-row">
                    {VET_ANIMALS.map((a) => (
                      <button
                        key={a.id}
                        className={`shape-card pick-card wide ${animal === a.id ? 'on' : ''}`}
                        data-testid={`vet-animal-${a.id}`}
                        aria-pressed={animal === a.id}
                        onClick={() => chooseAnimal(a.id)}
                      >
                        <span className="pick-thumb">
                          <img src={assetUrl(`vet/animal-${a.id}.png`)} alt="" draggable={false} />
                        </span>
                        <span className="shape-name">
                          {a.kind} {a.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="vet-clue-guide">
                <Icon name="search" size={15} /> 아픈 곳 그림 단서 3가지를 확인하고, 알맞은 돌봄 도구를 짝지어 줘요!
              </div>
              </div>
              <div className="tool-actions">
                <button className="btn btn-ghost" data-testid="vet-quick-btn" onClick={quickComplete}>
                  <Icon name="sparkle" size={15} /> 빠른 완성
                </button>
                <button
                  className="btn btn-primary btn-lg tool-next"
                  data-testid="vet-next-btn"
                  data-step="clue"
                  onClick={() => {
                    sound.play('page');
                    setStep('match');
                    setSelectedClue(0);
                  }}
                >
                  살펴보고 치료하기 <Icon name="arrowRight" size={16} />
                </button>
              </div>
            </div>
          )}

          {step === 'match' && (
            <div className="baker-tools activity-tools" data-testid="vet-match-tools">
              <div className="activity-tool-scroll">
              <div className="tool-group scroll-x">
                <span className="tool-label">
                  <Icon name="search" size={13} /> 알맞은 돌봄 도구 <small>그림 단서를 누르고, 알맞은 도구를 눌러 짝지어요 · {matchedCount}/3</small>
                </span>
                <div className="vet-tool-row">
                  {VET_TOOLS.map((t) => (
                    <button
                      key={t.id}
                      className="shape-card pick-card vet-tool-card"
                      data-testid={`vet-tool-${t.id}`}
                      title={t.hint}
                      onClick={() => pickTool(t.id)}
                    >
                      <span className="pick-thumb">
                        <img src={assetUrl(`vet/tool-${t.id}.png`)} alt="" draggable={false} />
                      </span>
                      <span className="shape-name">{t.name}</span>
                    </button>
                  ))}
                </div>
              </div>
              </div>
              {/* 오답 안내와 액션 버튼을 한 줄에 나란히 둔다 — 도구 목록(.activity-tool-scroll)이 가로로 좁아지지 않는다 */}
              <div className="vet-match-footer">
                <div className={`vet-wrong-hint ${wrongMsg ? 'show' : ''}`} data-testid="vet-wrong-hint" aria-live="polite">
                  {wrongMsg ? (
                    <>
                      <Icon name="info" size={14} /> <span>{wrongMsg}</span>
                    </>
                  ) : (
                    <span className="vet-wrong-placeholder">그림 단서에 알맞은 도구를 눌러 짝지어 봐요!</span>
                  )}
                </div>
                <div className="tool-actions">
                  <button className="btn btn-ghost" data-testid="vet-quick-btn" onClick={quickComplete}>
                    <Icon name="sparkle" size={15} /> 빠른 완성
                  </button>
                  {allMatched ? (
                    <button className="btn btn-primary btn-lg tool-next" data-testid="vet-next-btn" data-step="match" onClick={() => setStep('card')}>
                      케어 카드 고르기 <Icon name="arrowRight" size={16} />
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          )}

          {step === 'card' && (
            <div className="baker-tools activity-tools" data-testid="vet-card-tools">
              <div className="activity-tool-scroll">
              <div className="tool-group scroll-x">
                <span className="tool-label">기념 케어 카드</span>
                <div className="shape-row">
                  {VET_CARDS.map((c) => (
                    <button
                      key={c.id}
                      className={`shape-card pick-card ${card === c.id ? 'on' : ''}`}
                      data-testid={`vet-card-${c.id}`}
                      aria-pressed={card === c.id}
                      title={c.hint}
                      onClick={() => {
                        setCard(c.id);
                        sound.play('snap');
                      }}
                    >
                      <span className="pick-thumb">
                        <img src={assetUrl(`vet/card-${c.id}.png`)} alt="" draggable={false} />
                      </span>
                      <span className="shape-name">{c.name.replace(' 케어 카드', '')}</span>
                    </button>
                  ))}
                </div>
              </div>
              </div>
              <div className="tool-actions">
                <button className="btn btn-ghost" data-testid="vet-quick-btn" onClick={quickComplete}>
                  <Icon name="sparkle" size={15} /> 빠른 완성
                </button>
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="vet-complete-btn" onClick={onComplete}>
                  {isFree ? '작품 완성!' : '케어 카드 완성!'} <Icon name="sparkle" size={16} />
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
                {missing.some((m) => m.key === 'card') && (
                  <button className="btn btn-info btn-sm" onClick={() => setMissing(null)}>
                    <Icon name="heart" size={14} /> 카드 다시 고르기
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

      <WorkResultModal
        open={checkOpen}
        jobId="vet"
        isFree={!!isFree}
        mission={mission}
        checks={resultChecks}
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
          // 저장 완료 창 X → 가게 화면으로 정상 복귀
          setCheckOpen(false);
          leaveBaker();
        }}
        onRework={() => {
          const wid = reward?.workId;
          if (wid) void openBaker('free', wid, 'vet');
        }}
        allowClose
        onEditClose={() => setCheckOpen(false)}
      />

      {limitOpen && (
        <WorksLimitModal
          jobLabel="몽글 동물병원"
          onClose={limitClose}
          onContinue={limitContinue}
          onCleanup={limitCleanup}
        />
      )}

      {exitConfirm && (
        <Modal
          title="진료를 그만둘까요?"
          icon="paw"
          onClose={() => setExitConfirm(false)}
          className="confirm-card"
          testId="work-exit-confirm"
        >
          <p className="modal-text">지금 나가면 지금까지 짝지은 단서·돌봄 기록이 사라져요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="work-exit-cancel" onClick={() => setExitConfirm(false)}>
              계속 진료하기
            </button>
            <button
              className="btn btn-rose"
              data-testid="work-exit-confirm-btn"
              onClick={() => {
                setExitConfirm(false);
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
    </div>
  );
}
