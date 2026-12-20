import { useEffect, useState } from 'react';
import { useGame } from '../store/gameStore';
import {
  SKIN_OPTIONS,
  HAIR_COLOR_OPTIONS,
  OUTFIT_COLOR_OPTIONS,
  HAIR_STYLE_OPTIONS,
  OUTFIT_STYLE_OPTIONS,
  residentThumbUrl,
} from '../render/resident';
import { RESIDENT_NAME_SUGGESTIONS, JOB_BY_ID } from '../data/jobs';
import { AvatarImg } from '../components/common';
import { Icon, jobIcon, type IconName } from '../components/Icon';
import { StepDots } from './CreateVillageScreen';
import type { ResidentAppearance } from '../domain/types';
import { sound } from '../audio/sound';

type DressTab = 'face' | 'hair' | 'outfit';

const DRESS_TABS: Array<{ id: DressTab; label: string; icon: IconName; hint: string }> = [
  { id: 'face', label: '얼굴', icon: 'user', hint: '피부색 · 머리색' },
  { id: 'hair', label: '헤어', icon: 'stars', hint: '머리 모양 5종' },
  { id: 'outfit', label: '의상', icon: 'hanger', hint: '옷 4종 · 옷 색' },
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

  useEffect(() => {
    if (!draft) void backToTitle();
  }, [draft, backToTitle]);

  if (!draft) return null;
  const app = draft.appearance;
  const job = JOB_BY_ID[draft.jobId];
  const name = draft.residentName.trim() || '하늘이';

  const setApp = (patch: Partial<ResidentAppearance>) => {
    updateDraft({ appearance: { ...app, ...patch } });
  };

  const randomize = () => {
    const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
    setApp({
      skin: pick(SKIN_OPTIONS).id,
      hairStyle: pick(HAIR_STYLE_OPTIONS).id,
      hairColor: pick(HAIR_COLOR_OPTIONS).id,
      outfitStyle: pick(OUTFIT_STYLE_OPTIONS).id,
      outfitColor: pick(OUTFIT_COLOR_OPTIONS).id,
    });
    updateDraft({ residentName: pick(RESIDENT_NAME_SUGGESTIONS) });
    sound.play('pop');
    setHappy(true);
    setTimeout(() => setHappy(false), 900);
  };

  const enter = async () => {
    if (busy) return;
    sound.play('whoosh');
    const ok = await createGame();
    if (!ok) setToast('마을을 만들지 못했어요. 다시 한 번 눌러 주세요.', 'info', 'soft');
  };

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
            {/* 구석의 작은 아이콘 버튼으로 옮긴 '랜덤으로 정하기' */}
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

        {/* 오른쪽: 탭 + 그림 썸네일 드레싱 룸 */}
        <section className="dress-panel">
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

          <div className="dress-tabs" role="tablist" aria-label="꾸미기 종류">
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
              <div className="dress-face-grid">
                <div className="opt-block">
                  <span className="opt-label">
                    <Icon name="drop" size={15} /> 피부색
                  </span>
                  <div className="swatch-row big">
                    {SKIN_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        className={`swatch ${app.skin === o.id ? 'on' : ''}`}
                        style={{ background: o.id }}
                        aria-label={`피부색 ${o.name}`}
                        aria-pressed={app.skin === o.id}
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
              </div>
            )}

            {tab === 'hair' && (
              <div className="thumb-grid hair-grid" role="group" aria-label="헤어 고르기">
                {HAIR_STYLE_OPTIONS.map((o) => (
                  <button
                    key={o.id}
                    className={`thumb-card ${app.hairStyle === o.id ? 'on' : ''}`}
                    data-testid={`hair-${o.id}`}
                    aria-pressed={app.hairStyle === o.id}
                    aria-label={`헤어 ${o.name}`}
                    onClick={() => { sound.play('select'); setApp({ hairStyle: o.id }); }}
                  >
                    <span className="thumb-img">
                      <img src={residentThumbUrl({ ...app, hairStyle: o.id }, 'hair', 120)} alt="" draggable={false} />
                    </span>
                    <span className="thumb-label">{o.name}</span>
                    {app.hairStyle === o.id && (
                      <span className="thumb-check" aria-hidden="true">
                        <Icon name="check" size={12} strokeWidth={2.4} />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {tab === 'outfit' && (
              <>
                <div className="thumb-grid outfit-grid" role="group" aria-label="의상 고르기">
                  {OUTFIT_STYLE_OPTIONS.map((o) => (
                    <button
                      key={o.id}
                      className={`thumb-card ${app.outfitStyle === o.id ? 'on' : ''}`}
                      data-testid={`outfit-${o.id}`}
                      aria-pressed={app.outfitStyle === o.id}
                      aria-label={`의상 ${o.name}`}
                      onClick={() => { sound.play('select'); setApp({ outfitStyle: o.id }); }}
                    >
                      <span className="thumb-img">
                        <img src={residentThumbUrl({ ...app, outfitStyle: o.id }, 'outfit', 120)} alt="" draggable={false} />
                      </span>
                      <span className="thumb-label">{o.name}</span>
                      {app.outfitStyle === o.id && (
                        <span className="thumb-check" aria-hidden="true">
                          <Icon name="check" size={12} strokeWidth={2.4} />
                        </span>
                      )}
                    </button>
                  ))}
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
                        onClick={() => { sound.play('select'); setApp({ outfitColor: o.id }); }}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      </main>

      <footer className="create-foot">
        <span className="foot-note">
          <Icon name="info" size={15} /> 이름과 외모는 나중에 언제든 바꿀 수 있어요
        </span>
        <button className="btn btn-primary btn-lg" data-testid="enter-village-btn" onClick={enter} disabled={busy}>
          <Icon name="home" size={17} /> 마을에 입장!
        </button>
      </footer>
    </div>
  );
}
