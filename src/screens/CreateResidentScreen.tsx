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
  ACCESSORY_SLOTS,
  applyAccessories,
  toggleAccessoryForSlot,
  residentThumbUrl,
  normalizeAppearance,
} from '../render/resident';
import { RESIDENT_NAME_SUGGESTIONS, JOB_BY_ID } from '../data/jobs';
import { AvatarImg } from '../components/common';
import { Icon, jobIcon, type IconName } from '../components/Icon';
import { StepDots } from './CreateVillageScreen';
import type { AccessoryId, AccessorySlot, OutfitStyleId, ResidentAppearance } from '../domain/types';
import { sound } from '../audio/sound';
import { DEFAULT_RESIDENT_NAME } from '../domain/firstJob';

type DressTab = 'face' | 'hair' | 'outfit' | 'accessory';

const DRESS_TABS: Array<{ id: DressTab; label: string; icon: IconName; hint: string }> = [
  { id: 'face', label: '얼굴', icon: 'user', hint: '피부·머리색·표정' },
  { id: 'hair', label: '헤어', icon: 'stars', hint: '8종' },
  { id: 'outfit', label: '의상', icon: 'hanger', hint: '10종 · 색 7종' },
  { id: 'accessory', label: '소품', icon: 'gift', hint: '부위별 하나씩' },
];

export default function CreateResidentScreen() {
  const draft = useGame((s) => s.draft);
  const updateDraft = useGame((s) => s.updateDraft);
  const backToVillageStep = useGame((s) => s.backToVillageStep);
  const backToTitle = useGame((s) => s.backToTitle);
  const createGame = useGame((s) => s.createGame);
  const confirmBuildShop = useGame((s) => s.confirmBuildShop);
  const confirmProtagonistEdit = useGame((s) => s.confirmProtagonistEdit);
  const cancelProtagonistEdit = useGame((s) => s.cancelProtagonistEdit);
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
  const name = draft.residentName.trim() || DEFAULT_RESIDENT_NAME;
  // v3 5단계: 새 마을 시작은 직업에 묶이지 않은 '마을 주인공'을 만든다(특정 가게 직업 없음)
  const isNewVillage = (draft.mode ?? 'new-village') === 'new-village';
  // 새 가게 짓기 모드: 빈터에 지을 가게의 전담 크루 — 이미 지은 가게는 다시 고를 수 없다
  const isNewShop = draft.mode === 'new-shop';
  // 주인공 상시 꾸미기 모드(v3 2단계): 이름·외형만 바꾸고 직업은 그대로 — 저장하면 마을/실내로 돌아간다
  const isEdit = draft.mode === 'edit-protagonist';
  // 직업 없는 '마을 주인공'(새 마을 시작·그 주인공 상시 꾸미기) — 직업 배지 대신 '마을 주인공'으로 보여 준다
  const isFreeHero = isNewVillage || (isEdit && !!draft.freeHero);
  const roleLabel = isFreeHero ? '마을 주인공' : job.name;
  const roleIcon: IconName = isFreeHero ? 'user' : jobIcon(job.id);
  const roleTagline = isFreeHero ? '어떤 가게든 자유롭게 돌아다니며 꾸며요' : job.tagline;

  const setApp = (patch: Partial<ResidentAppearance>) => {
    updateDraft({ appearance: { ...app, ...patch } });
  };

  const randomize = () => {
    const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const outfitStyle = pick(OUTFIT_STYLE_OPTIONS).id;
    // 부위별 소품 — 각 부위는 '없음'을 포함해 하나만 고른다
    const set: Partial<Record<AccessorySlot, AccessoryId>> = {};
    for (const slot of ACCESSORY_SLOTS) {
      const opts: Array<{ id: AccessoryId }> = ACCESSORY_OPTIONS.filter((o) => o.slot === slot.id);
      const choice = pick<{ id: AccessoryId } | null>([null, ...opts]);
      if (choice) set[slot.id] = choice.id;
    }
    setApp({
      ...applyAccessories(set),
      skin: pick(SKIN_OPTIONS).id,
      hairStyle: pick(HAIR_STYLE_OPTIONS).id,
      hairColor: pick(HAIR_COLOR_OPTIONS).id,
      outfitStyle,
      // 의사 가운은 원본 흰 가운 톤인 하양(크림 화이트)으로 시작한다
      outfitColor: outfitStyle === 'vet_coat' ? OUTFIT_WHITE_COLOR : pick(OUTFIT_COLOR_OPTIONS).id,
      expression: pick(EXPRESSION_OPTIONS).id,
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
    if (isEdit) {
      // 주인공 꾸미기 저장 — store 가 saveGame(revision 검사) 결과까지 확인하고 성공하면 화면을 넘긴다
      await confirmProtagonistEdit();
      return;
    }
    const ok = isNewShop ? await confirmBuildShop() : await createGame();
    if (!ok) setToast(isNewShop ? '가게를 짓지 못했어요. 다시 한 번 눌러 주세요.' : '마을을 만들지 못했어요. 다시 한 번 눌러 주세요.', 'info', 'soft');
  };

  const thumb = (part: 'hair' | 'outfit' | 'accessory' | 'expression', patch: Partial<ResidentAppearance>) =>
    residentThumbUrl(app, part, 112, patch);

  return (
    <div
      className={`screen create-screen create-resident ${isEdit ? 'is-protagonist-edit' : ''}`}
      data-testid="create-resident-screen"
      data-mode={draft.mode ?? 'new-village'}
    >
      <header className="hud">
        <div className="hud-left">
          <button
            className="btn btn-ghost btn-sm back-btn"
            onClick={() => {
              sound.play('tap');
              if (isEdit) cancelProtagonistEdit();
              else backToVillageStep();
            }}
            data-testid={isEdit ? 'protagonist-edit-cancel' : 'back-to-village-step'}
          >
            <Icon name="arrowLeft" size={15} /> <span>{isEdit ? '그만두기' : '이전'}</span>
          </button>
        </div>
        <div className="hud-center">
          {isEdit ? (
            <span className="hud-badge edit-mode-badge" data-testid="protagonist-edit-badge">
              <Icon name="mirror" size={14} /> 내 캐릭터 꾸미기
            </span>
          ) : (
            <StepDots step={2} />
          )}
        </div>
        <div className="hud-right">
          <span className="hud-badge">
            <Icon name={roleIcon} size={14} /> {roleLabel}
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
              <Icon name={roleIcon} size={13} /> {roleLabel}
            </span>
            <span className="resident-name">{name}</span>
          </div>
        </section>

        {/* 오른쪽: 4탭 + 그림 썸네일 드레싱 룸 */}
        <section className="dress-panel">
          <div className="dress-jobbar locked" role="group" aria-label="고른 가게" data-testid="dress-jobbar" data-job={isNewVillage ? 'protagonist' : draft.jobId}>
            <span className="opt-label">
              <Icon name={roleIcon} size={15} /> {roleLabel}
            </span>
            <span className="dress-job-fixed" data-testid="dress-job-fixed">
              {isEdit
                ? '내 주인공의 가게예요 · 직업은 그대로 유지돼요'
                : isNewVillage
                  ? roleTagline
                  : `${job.buildingName} · 앞에서 고른 가게예요`}
            </span>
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
              <div className="dress-face-sections accessory-sections" data-testid="accessory-sections">
                <span className="accessory-guide">
                  <Icon name="info" size={13} /> 부위마다 <b>하나씩</b> 골라요 — 여러 부위를 함께 착용할 수 있어요. 같은 소품을 다시 누르면 벗어요.
                </span>
                {ACCESSORY_SLOTS.map((slot) => {
                  const items = ACCESSORY_OPTIONS.filter((o) => o.slot === slot.id);
                  const current = norm.accessories[slot.id] ?? 'none';
                  const previewFor = (id: AccessoryId): Partial<ResidentAppearance> => {
                    const set = { ...norm.accessories };
                    if (id === 'none') delete set[slot.id];
                    else set[slot.id] = id;
                    return applyAccessories(set);
                  };
                  const choices: Array<{ id: AccessoryId; name: string }> = [{ id: 'none', name: '없음' }, ...items];
                  return (
                    <div className="accessory-section" key={slot.id} data-testid={`accessory-slot-${slot.id}`} data-worn={current}>
                      <span className="opt-label">
                        <Icon name={slot.icon as IconName} size={13} /> {slot.name}
                        <small> · {slot.hint}</small>
                      </span>
                      <div className="accessory-row" role="group" aria-label={`${slot.name} 소품 고르기`}>
                        {choices.map((o) => (
                          <button
                            key={o.id}
                            className={`thumb-card small ${current === o.id ? 'on' : ''}`}
                            data-testid={`accessory-${slot.id}-${o.id}`}
                            aria-pressed={current === o.id}
                            aria-label={`${slot.name} 소품 ${o.name}`}
                            onClick={() => {
                              const nextSet = toggleAccessoryForSlot(norm.accessories, slot.id, o.id);
                              sound.play(o.id === 'none' || current === o.id ? 'remove' : 'select');
                              setApp(applyAccessories(nextSet));
                            }}
                          >
                            <span className="thumb-img">
                              <img src={thumb('accessory', previewFor(o.id))} alt="" draggable={false} />
                            </span>
                            <span className="thumb-label">{o.name}</span>
                            {current === o.id && (
                              <span className="thumb-check" aria-hidden="true">
                                <Icon name="check" size={12} strokeWidth={2.4} />
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="create-foot">
        <span className="foot-note">
          <Icon name="info" size={15} />{' '}
          {isEdit
            ? '이름과 외모는 마을·가게·앨범에 바로 나타나요 · 언제든 다시 바꿀 수 있어요'
            : isNewShop
              ? '이 가게의 전담 크루가 돼요 · 마을에서 가게 이름이나 크루는 나중에 다시 바꿀 수 없어요'
              : '마을 주인공의 이름과 외모는 마을에서 거울 버튼(꾸미기)으로 언제든 다시 바꿀 수 있어요'}
        </span>
        <button
          className="btn btn-primary btn-lg"
          data-testid={isEdit ? 'save-protagonist-btn' : 'enter-village-btn'}
          onClick={enter}
          disabled={busy}
        >
          <Icon name={isEdit ? 'check' : 'home'} size={17} /> {isEdit ? '이 모습으로 저장!' : isNewShop ? '새 가게 열기!' : '마을에 입장!'}
        </button>
      </footer>
    </div>
  );
}
