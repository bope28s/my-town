import { useEffect, useState } from 'react';
import { useGame } from '../store/gameStore';
import {
  SKIN_OPTIONS,
  HAIR_COLOR_OPTIONS,
  OUTFIT_COLOR_OPTIONS,
  OUTFIT_WHITE_COLOR,
  OUTFIT_DEFAULT_COLOR,
  HAIR_STYLE_OPTIONS,
  OUTFIT_STYLE_OPTIONS,
  EXPRESSION_OPTIONS,
  ACCESSORY_OPTIONS,
  residentThumbUrl,
  normalizeAppearance,
} from '../render/resident';
import { RESIDENT_NAME_SUGGESTIONS, JOB_BY_ID, FIRST_JOBS, OPEN_JOB_IDS } from '../data/jobs';
import { AvatarImg } from '../components/common';
import { Icon, jobIcon, type IconName } from '../components/Icon';
import { StepDots } from './CreateVillageScreen';
import type { OutfitStyleId, ResidentAppearance } from '../domain/types';
import { sound } from '../audio/sound';

type DressTab = 'face' | 'hair' | 'outfit' | 'accessory';

const DRESS_TABS: Array<{ id: DressTab; label: string; icon: IconName; hint: string }> = [
  { id: 'face', label: '얼굴', icon: 'user', hint: '피부·머리색·표정' },
  { id: 'hair', label: '헤어', icon: 'stars', hint: '5종' },
  { id: 'outfit', label: '의상', icon: 'hanger', hint: '7종 · 색 7종' },
  { id: 'accessory', label: '소품', icon: 'gift', hint: '모자·화관·청진기·브로치' },
];

export default function CreateResidentScreen() {
  const draft = useGame((s) => s.draft);
  const updateDraft = useGame((s) => s.updateDraft);
  const backToVillageStep = useGame((s) => s.backToVillageStep);
  const backToTitle = useGame((s) => s.backToTitle);
  const createGame = useGame((s) => s.createGame);
  const setToast = useGame((s) => s.setToast);
  const busy = useGame((s) => s.busy);
  const [happy, setHappy] = useState(false);
  const [tab, setTab] = useState<DressTab>('face');
  // 의사 가운을 고를 때 '자동으로' 맞춰 준 하양인지 — 사용자가 하양 칩을 직접 고른 경우와 구분한다
  const [autoWhite, setAutoWhite] = useState<boolean>(() => {
    const a = draft?.appearance;
    return !!a && a.outfitStyle === 'vet_coat' && a.outfitColor.toUpperCase() === OUTFIT_WHITE_COLOR;
  });

  useEffect(() => {
    if (!draft) void backToTitle();
  }, [draft, backToTitle]);

  if (!draft) return null;
  const app = draft.appearance;
  const norm = normalizeAppearance(app);
  const job = JOB_BY_ID[draft.jobId];
  const name = draft.residentName.trim() || '하늘이';

  const setApp = (patch: Partial<ResidentAppearance>) => {
    updateDraft({ appearance: { ...app, ...patch } });
  };

  const randomize = () => {
    const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const outfitStyle = pick(OUTFIT_STYLE_OPTIONS).id;
    setApp({
      skin: pick(SKIN_OPTIONS).id,
      hairStyle: pick(HAIR_STYLE_OPTIONS).id,
      hairColor: pick(HAIR_COLOR_OPTIONS).id,
      outfitStyle,
      // 의사 가운은 원본 흰 가운 톤인 하양(크림 화이트)으로 시작한다
      outfitColor: outfitStyle === 'vet_coat' ? OUTFIT_WHITE_COLOR : pick(OUTFIT_COLOR_OPTIONS).id,
      expression: pick(EXPRESSION_OPTIONS).id,
      accessory: pick(ACCESSORY_OPTIONS).id,
    });
    setAutoWhite(outfitStyle === 'vet_coat');
    updateDraft({ residentName: pick(RESIDENT_NAME_SUGGESTIONS) });
    sound.play('pop');
    setHappy(true);
    setTimeout(() => setHappy(false), 900);
  };

  // 의사 가운을 고르면 기본색을 하양(크림 화이트)으로 맞춘다 — 다른 색 칩을 누르면 언제든 바꿀 수 있고,
  // 의사 가운에서 다른 의상으로 넘어갈 때 자동으로 맞췄던 하양만 기본 분홍으로 되돌린다
  const pickOutfit = (id: OutfitStyleId) => {
    if (id === norm.outfitStyle) return;
    if (id === 'vet_coat') {
      setApp({ outfitStyle: id, outfitColor: OUTFIT_WHITE_COLOR });
      setAutoWhite(true);
    } else if (norm.outfitStyle === 'vet_coat' && autoWhite && app.outfitColor.toUpperCase() === OUTFIT_WHITE_COLOR) {
      // 의사 가운 기본값으로 자동으로 맞춰 둔 하양만 기본 분홍으로 되돌린다
      setApp({ outfitStyle: id, outfitColor: OUTFIT_DEFAULT_COLOR });
      setAutoWhite(false);
    } else {
      // 사용자가 직접 고른 색(하양 포함)은 그대로 옮겨 간다
      setApp({ outfitStyle: id });
      setAutoWhite(false);
    }
  };

  const enter = async () => {
    if (busy) return;
    sound.play('whoosh');
    const ok = await createGame();
    if (!ok) setToast('마을을 만들지 못했어요. 다시 한 번 눌러 주세요.', 'info', 'soft');
  };

  const thumb = (part: 'hair' | 'outfit' | 'accessory' | 'expression', patch: Partial<ResidentAppearance>) =>
    residentThumbUrl(app, part, 112, patch);

  return (
    <div className="screen create-screen create-resident" data-testid="create-resident-screen">
      <header className="hud">
        <div className="hud-left">
          <button className="btn btn-ghost btn-sm back-btn" onClick={() => { sound.play('tap'); backToVillageStep(); }} data-testid="back-to-village-step">
            <Icon name="arrowLeft" size={15} /> <span>이전</span>
          </button>
        </div>
        <div className="hud-center">
          <StepDots step={2} />
        </div>
        <div className="hud-right">
          <span className="hud-badge">
            <Icon name={jobIcon(job.id)} size={14} /> {job.name}
          </span>
        </div>
      </header>

      <main className="resident-body dressing">
        {/* 왼쪽: 전용 무대 (캐릭터가 넉넉히 서 있는 공간) */}
        <section className="dress-stage" aria-label="내 주민 무대">
          <div className="dress-stage-inner">
            <span className="dress-rug" aria-hidden="true" />
            <span className="avatar-sparkle sp1">
              <Icon name="sparkle" size={17} />
            </span>
            <span className="avatar-sparkle sp2">
              <Icon name="stars" size={16} />
            </span>
            <span className="avatar-sparkle sp3">
              <Icon name="heart" size={15} />
            </span>
            <div className="dress-avatar">
              <AvatarImg appearance={app} size={236} happy={happy} />
            </div>
            <button
              className="dress-random"
              onClick={randomize}
              data-testid="random-resident"
              aria-label="랜덤으로 정하기"
              title="랜덤으로 정하기"
            >
              <Icon name="dice" size={19} />
            </button>
          </div>
          <div className="dress-nameplate">
            <span className="resident-job">
              <Icon name={jobIcon(job.id)} size={13} /> {job.name}
            </span>
            <span className="resident-name">{name}</span>
          </div>
        </section>

        {/* 오른쪽: 4탭 + 그림 썸네일 드레싱 룸 */}
        <section className="dress-panel">
          <div className="dress-jobbar" role="group" aria-label="직업 고르기" data-testid="dress-jobbar">
            <span className="opt-label">
              <Icon name="star" size={15} /> 직업
            </span>
            <div className="chip-row inline">
              {FIRST_JOBS.map((j) => (
                <button
                  key={j.id}
                  className={`chip sm ${draft.jobId === j.id ? 'on' : ''}`}
                  data-testid={`dress-job-${j.id}`}
                  aria-pressed={draft.jobId === j.id}
                  onClick={() => {
                    if (!OPEN_JOB_IDS.includes(j.id)) return;
                    // 이미 고른 같은 직업을 다시 눌러도 입력해 둔 가게 이름은 유지한다
                    if (draft.jobId === j.id) return;
                    sound.play('select');
                    updateDraft({ jobId: j.id, shopName: '' });
                  }}
                >
                  <Icon name={jobIcon(j.id)} size={13} /> {j.name}
                </button>
              ))}
            </div>
          </div>
          <div className="dress-namebar">
            <label className="opt-label" htmlFor="resident-name-input">
              <Icon name="pencil" size={15} /> 이름
            </label>
            <div className="name-field">
              <input
                id="resident-name-input"
                className="text-input"
                data-testid="resident-name-input"
                value={draft.residentName}
                maxLength={10}
                placeholder="예: 하늘이"
                onChange={(e) => updateDraft({ residentName: e.target.value })}
              />
              <div className="chip-row inline">
                {RESIDENT_NAME_SUGGESTIONS.map((n) => (
                  <button
                    key={n}
                    className={`chip sm ${draft.residentName === n ? 'on' : ''}`}
                    onClick={() => {
                      sound.play('select');
                      updateDraft({ residentName: n });
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="dress-tabs four" role="tablist" aria-label="꾸미기 종류">
            {DRESS_TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                className={`dress-tab ${tab === t.id ? 'on' : ''}`}
                data-testid={`dress-tab-${t.id}`}
                onClick={() => {
                  sound.play('tap');
                  setTab(t.id);
                }}
              >
                <span className="dress-tab-ico">
                  <Icon name={t.icon} size={18} />
                </span>
                <span className="dress-tab-text">
                  <b>{t.label}</b>
                  <small>{t.hint}</small>
                </span>
              </button>
            ))}
          </div>

          <div className="dress-tab-body" data-testid={`dress-body-${tab}`}>
            {tab === 'face' && (
              <div className="dress-face-sections">
                <div className="opt-block">
                  <span className="opt-label">
                    <Icon name="drop" size={15} /> 피부색
                  </span>
                  <div className="swatch-row big">
                    {SKIN_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        className={`swatch ${norm.skin === o.id ? 'on' : ''}`}
                        style={{ background: o.id }}
                        aria-label={`피부색 ${o.name}`}
                        aria-pressed={norm.skin === o.id}
                        title={o.name}
                        onClick={() => { sound.play('select'); setApp({ skin: o.id }); }}
                      />
                    ))}
                  </div>
                </div>
                <div className="opt-block">
                  <span className="opt-label">
                    <Icon name="palette" size={15} /> 머리색
                  </span>
                  <div className="swatch-row big">
                    {HAIR_COLOR_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        className={`swatch ${app.hairColor === o.id ? 'on' : ''}`}
                        style={{ background: o.id }}
                        aria-label={`머리색 ${o.name}`}
                        aria-pressed={app.hairColor === o.id}
                        title={o.name}
                        onClick={() => { sound.play('select'); setApp({ hairColor: o.id }); }}
                      />
                    ))}
                  </div>
                </div>
                <div className="opt-block">
                  <span className="opt-label">
                    <Icon name="heart" size={15} /> 표정
                  </span>
                  <div className="thumb-grid mini-grid expression-grid" role="group" aria-label="표정 고르기">
                    {EXPRESSION_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        className={`thumb-card small ${norm.expression === o.id ? 'on' : ''}`}
                        data-testid={`expr-${o.id}`}
                        aria-pressed={norm.expression === o.id}
                        aria-label={`표정 ${o.name}`}
                        onClick={() => { sound.play('select'); setApp({ expression: o.id }); }}
                      >
                        <span className="thumb-img">
                          <img src={thumb('expression', { expression: o.id })} alt="" draggable={false} />
                        </span>
                        <span className="thumb-label">{o.name}</span>
                        {norm.expression === o.id && (
                          <span className="thumb-check" aria-hidden="true">
                            <Icon name="check" size={12} strokeWidth={2.4} />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'hair' && (
              <>
                <div className="thumb-grid hair-grid" role="group" aria-label="헤어 고르기">
                  {HAIR_STYLE_OPTIONS.map((o) => (
                    <button
                      key={o.id}
                      className={`thumb-card ${norm.hairStyle === o.id ? 'on' : ''}`}
                      data-testid={`hair-${o.id}`}
                      aria-pressed={norm.hairStyle === o.id}
                      aria-label={`헤어 ${o.name}`}
                      onClick={() => { sound.play('select'); setApp({ hairStyle: o.id }); }}
                    >
                      <span className="thumb-img">
                        <img src={thumb('hair', { hairStyle: o.id })} alt="" draggable={false} />
                      </span>
                      <span className="thumb-label">{o.name}</span>
                      {norm.hairStyle === o.id && (
                        <span className="thumb-check" aria-hidden="true">
                          <Icon name="check" size={12} strokeWidth={2.4} />
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}

            {tab === 'outfit' && (
              <>
                <div className="thumb-grid outfit-grid" role="group" aria-label="의상 고르기">
                  {OUTFIT_STYLE_OPTIONS.map((o) => {
                    // 의사 가운 썸네일은 고르기 전에도 흰 가운 모습으로 미리 보여 준다
                    const preview: Partial<ResidentAppearance> =
                      o.id === 'vet_coat' && norm.outfitStyle !== 'vet_coat'
                        ? { outfitStyle: o.id, outfitColor: OUTFIT_WHITE_COLOR }
                        : { outfitStyle: o.id };
                    return (
                      <button
                        key={o.id}
                        className={`thumb-card ${o.job ? 'job-outfit' : ''} ${norm.outfitStyle === o.id ? 'on' : ''}`}
                        data-testid={`outfit-${o.id}`}
                        aria-pressed={norm.outfitStyle === o.id}
                        aria-label={`의상 ${o.name}`}
                        onClick={() => { sound.play('select'); pickOutfit(o.id); }}
                      >
                        <span className="thumb-img">
                          <img src={thumb('outfit', preview)} alt="" draggable={false} />
                        </span>
                        <span className="thumb-label">{o.name}</span>
                        {o.job && <span className="thumb-job-tag">{o.jobTag ?? '제빵사'}</span>}
                        {norm.outfitStyle === o.id && (
                          <span className="thumb-check" aria-hidden="true">
                            <Icon name="check" size={12} strokeWidth={2.4} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="opt-block outfit-colors">
                  <span className="opt-label">
                    <Icon name="heart" size={15} /> 옷 색
                  </span>
                  <div className="swatch-row big">
                    {OUTFIT_COLOR_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        className={`swatch ${app.outfitColor === o.id ? 'on' : ''}`}
                        style={{ background: o.id }}
                        aria-label={`옷 색 ${o.name}`}
                        aria-pressed={app.outfitColor === o.id}
                        title={o.name}
                        onClick={() => { sound.play('select'); setApp({ outfitColor: o.id }); setAutoWhite(false); }}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}

            {tab === 'accessory' && (
              <div className="thumb-grid accessory-grid" role="group" aria-label="소품 고르기">
                {ACCESSORY_OPTIONS.map((o) => (
                  <button
                    key={o.id}
                    className={`thumb-card ${norm.accessory === o.id ? 'on' : ''}`}
                    data-testid={`accessory-${o.id}`}
                    aria-pressed={norm.accessory === o.id}
                    aria-label={`소품 ${o.name}`}
                    onClick={() => { sound.play('select'); setApp({ accessory: o.id }); }}
                  >
                    <span className="thumb-img">
                      <img src={thumb('accessory', { accessory: o.id })} alt="" draggable={false} />
                    </span>
                    <span className="thumb-label">{o.name}</span>
                    {norm.accessory === o.id && (
                      <span className="thumb-check" aria-hidden="true">
                        <Icon name="check" size={12} strokeWidth={2.4} />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="create-foot">
        <span className="foot-note">
          <Icon name="info" size={15} /> 이름과 외모는 마음에 드는지 잘 살펴보고 정해요 · 나중에 바꿀 수 없어요
        </span>
        <button className="btn btn-primary btn-lg" data-testid="enter-village-btn" onClick={enter} disabled={busy}>
          <Icon name="home" size={17} /> 마을에 입장!
        </button>
      </footer>
    </div>
  );
}
