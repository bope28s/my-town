import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useGame } from '../store/gameStore';
import { Modal } from './common';
import { Icon } from './Icon';
import type { GameData, SlotId } from '../domain/types';
import { parseBackupText, BACKUP_LEGACY_MAX_BYTES, checkBackupTextSize } from '../domain/logic';
import type { SlotExpectation } from '../db/repository';
import { protagonistOf } from '../domain/firstJob';
import { sound } from '../audio/sound';

interface PendingImport {
  text: string;
  villageName: string;
  residentName: string;
  coins: number;
  works: number;
  sourceSlotId: SlotId;
  legacy?: boolean;
  /** 복원 전에 사용자가 보고 선택한 대상 슬롯 상태 — 실행 직전 최신 상태와 대조한다 */
  expected?: SlotExpectation;
}

/** 지금 화면에 보이는 슬롯 목록 기준으로 선택 당시의 슬롯 상태를 기록한다 */
function snapshotOfSlot(id: SlotId, slots: Array<{ slotId: SlotId; exists: boolean; villageId?: string; revision?: number; villageInstanceId?: string }>): SlotExpectation {
  const s = slots.find((x) => x.slotId === id);
  return s?.exists
    ? { slotId: id, exists: true, villageId: s.villageId, revision: s.revision, villageInstanceId: s.villageInstanceId }
    : { slotId: id, exists: false };
}

export default function SettingsModal() {
  const data = useGame((s) => s.data);
  const slots = useGame((s) => s.slots);
  const closeModal = useGame((s) => s.closeModal);
  const updateSettings = useGame((s) => s.updateSettings);
  const exportBackup = useGame((s) => s.exportBackup);
  const importBackup = useGame((s) => s.importBackup);
  const deleteSaveSlot = useGame((s) => s.deleteSaveSlot);
  const requestNewVillage = useGame((s) => s.requestNewVillage);
  const setToast = useGame((s) => s.setToast);
  const openModal = useGame((s) => s.openModal);

  const [music, setMusic] = useState(data ? Math.round(data.settings.musicVolume * 100) : Math.round(sound.musicVolume * 100));
  const [sfx, setSfx] = useState(data ? Math.round(data.settings.sfxVolume * 100) : Math.round(sound.sfxVolume * 100));
  const [muted, setMuted] = useState(data ? data.settings.muted : sound.muted);
  const [reduced, setReduced] = useState(data ? data.settings.reducedMotion : false);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [targetSlot, setTargetSlot] = useState<SlotId>(data?.slot.slotId ?? 1);
  const [confirmDeleteSlot, setConfirmDeleteSlot] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  // 크기 기준을 넘는 이전 버전 백업 파일 — 복구 모드로 불러오기 버튼을 보여 준다
  const [legacyText, setLegacyText] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const commitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (commitTimer.current) clearTimeout(commitTimer.current);
    };
  }, []);

  const scheduleCommit = (partial: { musicVolume?: number; sfxVolume?: number; muted?: boolean; reducedMotion?: boolean }) => {
    if (commitTimer.current) clearTimeout(commitTimer.current);
    commitTimer.current = setTimeout(() => {
      if (useGame.getState().data) void updateSettings(partial);
    }, 220);
  };

  const onMusic = (v: number) => {
    setMusic(v);
    sound.setVolumes({ musicVolume: v / 100 });
    scheduleCommit({ musicVolume: v / 100 });
  };
  const onSfx = (v: number) => {
    setSfx(v);
    sound.setVolumes({ sfxVolume: v / 100 });
    scheduleCommit({ sfxVolume: v / 100 });
  };
  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    sound.setVolumes({ muted: next });
    if (!next) sound.play('select');
    scheduleCommit({ muted: next });
    if (useGame.getState().data) void updateSettings({ muted: next });
  };
  const toggleReduced = () => {
    const next = !reduced;
    setReduced(next);
    sound.play('tap');
    if (useGame.getState().data) void updateSettings({ reducedMotion: next });
    else setToast('움직임 줄이기는 마을에 들어가면 저장돼요.', 'info', 'info');
  };

  const doExport = async () => {
    if (!data || exporting) return;
    setExporting(true);
    const text = await exportBackup();
    if (!text) {
      setExporting(false);
      setToast('백업 파일을 만들지 못했어요.', 'info', 'soft');
      return;
    }
    // 내보낸 파일을 가져오기와 똑같은 크기 기준으로 검사한다 — 넘치면 그림을 가볍게 해서 내보낸다
    let outText = text;
    let compacted = false;
    if (!checkBackupTextSize(outText).ok) {
      const compact = await exportBackup({ compact: true });
      if (!compact || !checkBackupTextSize(compact).ok) {
        setExporting(false);
        setToast('백업 파일이 너무 커요. 작품 일부를 앨범에서 정리한 뒤 다시 내려받아 주세요.', 'warn', 'soft');
        return;
      }
      outText = compact;
      compacted = true;
    }
    setExporting(false);
    try {
      const blob = new Blob([outText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
      a.href = url;
      a.download = `my-town-slot${data.slot.slotId}-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      sound.play('coin');
      setToast(compacted ? '파일이 커서 작품 그림을 가볍게 해서 내려받았어요! (원본 마을은 그대로예요)' : '백업 파일을 내려받았어요!', 'check', 'good');
    } catch {
      setToast('내려받기에 실패했어요. 다시 한 번 눌러 주세요.', 'info', 'soft');
    }
  };

  const preparePending = (text: string, legacy = false) => {
    const res = parseBackupText(text, { targetSlotId: data?.slot.slotId ?? targetSlot, legacySize: legacy });
    if (!res.ok || !res.backup) {
      sound.play('softError');
      setImportErrors(res.errors.length > 0 ? res.errors : ['백업 파일을 읽을 수 없어요.']);
      return false;
    }
    const b = res.backup;
    const player = protagonistOf({ village: b.data.village, residents: b.data.residents } as GameData);
    const slotList = useGame.getState().slots;
    const defaultSlot: SlotId = data ? data.slot.slotId : ((b.slotId as SlotId) || 1);
    const expected: SlotExpectation = data
      ? {
          slotId: data.slot.slotId,
          exists: true,
          villageId: data.slot.villageId ?? data.village.id,
          revision: data.slot.revision ?? 0,
          villageInstanceId: data.slot.villageInstanceId,
        }
      : snapshotOfSlot(defaultSlot, slotList);
    setPending({
      text,
      villageName: b.data.village.name,
      residentName: player?.name ?? '주민',
      coins: b.data.village.coins,
      works: b.data.works.length,
      sourceSlotId: b.slotId,
      legacy,
      expected,
    });
    setLegacyText(null);
    if (!data) setTargetSlot((b.slotId as SlotId) || 1);
    sound.play('select');
    return true;
  };

  const onPickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportErrors([]);
    setPending(null);
    setLegacyText(null);
    // 파일 선택 단계에서는 복구 모드 상한까지만 막는다 — 실제 기준은 가져오기와 같은 checkBackupTextSize
    if (file.size > BACKUP_LEGACY_MAX_BYTES) {
      setImportErrors([`백업 파일이 너무 커요. (${(file.size / 1_000_000).toFixed(1)}MB · 최대 ${(BACKUP_LEGACY_MAX_BYTES / 1_000_000).toFixed(0)}MB)`]);
      return;
    }
    const text = await file.text();
    const size = checkBackupTextSize(text);
    if (!size.ok) {
      // 이전 버전에서 만든 큰 백업 — 바로 거절하지 않고 복구 모드를 안내한다
      const legacyOk = checkBackupTextSize(text, { legacy: true }).ok;
      sound.play('softError');
      setImportErrors([`백업 파일이 너무 커요. (${(size.bytes / 1_000_000).toFixed(1)}MB · 최대 ${(size.maxBytes / 1_000_000).toFixed(0)}MB)`]);
      if (legacyOk) setLegacyText(text);
      return;
    }
    preparePending(text, false);
  };

  const confirmImport = async () => {
    if (!pending || importing) return;
    setImporting(true);
    const slotId: SlotId = data ? data.slot.slotId : targetSlot;
    const expected = pending.expected ?? snapshotOfSlot(slotId, useGame.getState().slots);
    const res = await importBackup(pending.text, slotId, { legacySize: pending.legacy, expected });
    setImporting(false);
    if (res.ok) {
      sound.play('fanfare');
      setToast(`백업을 슬롯 ${slotId}에 불러왔어요!`, 'check', 'good');
      setPending(null);
      setImportErrors([]);
      closeModal();
    } else if (res.conflict) {
      // 그사이 다른 탭에서 슬롯이 바뀌었다 — 덮어쓰지 않고 멈춤 · 최신 목록으로 다시 확인하게 한다
      sound.play('softError');
      setImportErrors(res.errors.length > 0 ? res.errors : ['선택한 슬롯이 그 사이에 바뀌었어요.']);
      setPending({ ...pending, expected: snapshotOfSlot(slotId, useGame.getState().slots) });
    } else {
      sound.play('softError');
      setImportErrors(res.errors.length > 0 ? res.errors : ['가져오지 못했어요.']);
      setPending(null);
    }
  };

  const slotSummaryLine = (id: SlotId) => {
    const s = slots.find((x) => x.slotId === id);
    return s?.exists ? `${s.villageName} (${s.residentName})` : '빈 슬롯';
  };

  return (
    <Modal title="설정 · 백업" icon="settings" onClose={closeModal} className="settings-card" testId="settings-modal">
      <section className="settings-section">
        <h3 className="settings-h">
          <Icon name="music" size={16} /> 소리
        </h3>
        <div className="volume-row">
          <span className="volume-ico">
            <Icon name="music" size={16} />
          </span>
          <label htmlFor="vol-music">배경음</label>
          <input
            id="vol-music"
            type="range"
            min={0}
            max={100}
            value={music}
            data-testid="music-volume"
            style={{ '--val': `${music}%` } as CSSProperties}
            onChange={(e) => onMusic(Number(e.target.value))}
            onPointerUp={() => sound.play('select')}
          />
          <span className="volume-val">{music}</span>
        </div>
        <div className="volume-row">
          <span className="volume-ico">
            <Icon name="bell" size={16} />
          </span>
          <label htmlFor="vol-sfx">효과음</label>
          <input
            id="vol-sfx"
            type="range"
            min={0}
            max={100}
            value={sfx}
            data-testid="sfx-volume"
            style={{ '--val': `${sfx}%` } as CSSProperties}
            onChange={(e) => onSfx(Number(e.target.value))}
            onPointerUp={() => sound.play('pop')}
          />
          <span className="volume-val">{sfx}</span>
        </div>
        <div className="toggle-row">
          <button
            className={`btn btn-sm ${muted ? 'btn-rose' : 'btn-ghost'}`}
            data-testid="mute-toggle"
            aria-pressed={muted}
            onClick={toggleMute}
          >
            <Icon name={muted ? 'soundOff' : 'bell'} size={15} /> {muted ? '소리 꺼짐 (누르면 켜기)' : '소리 켜짐 (누르면 끄기)'}
          </button>
          <button
            className={`btn btn-sm ${reduced ? 'btn-sage' : 'btn-ghost'}`}
            data-testid="reduced-motion-toggle"
            aria-pressed={reduced}
            onClick={toggleReduced}
          >
            <Icon name="leaf" size={15} /> {reduced ? '움직임 줄이는 중' : '움직임 보통'}
          </button>
        </div>
        <p className="settings-help">처음 화면을 한 번 누르면 소리가 켜져요. (휴대폰 브라우저 규칙)</p>
      </section>

      <section className="settings-section">
        <h3 className="settings-h">
          <Icon name="download" size={16} /> 백업 파일 (다른 기기로 옮기기 · 안전하게 보관)
        </h3>
        <p className="settings-help">
          내 마을의 모든 기록(코인·주민·가구 배치·작품)을 JSON 파일 하나로 저장해요. 필요할 때 다시 불러와 되돌릴 수 있어요.
        </p>
        <div className="backup-row">
          <button className="btn btn-sage btn-sm" data-testid="export-backup-btn" onClick={() => void doExport()} disabled={!data || exporting}>
            <Icon name="download" size={15} /> 백업 파일 내려받기
          </button>
          <button className="btn btn-wood btn-sm" data-testid="import-backup-btn" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={15} /> 백업 파일 불러오기
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            data-testid="import-backup-file"
            onChange={(e) => void onPickFile(e)}
          />
        </div>
        {!data && <p className="settings-help">※ 내보내기는 마을에 들어간 뒤에 할 수 있어요. 불러오기는 여기서도 할 수 있어요!</p>}

        {importErrors.length > 0 && (
          <div className="import-errors" role="alert" data-testid="import-errors">
            <b>
              <Icon name="warn" size={15} /> 이 백업 파일은 불러올 수 없어요.
            </b>
            <ul>
              {importErrors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
            {legacyText && (
              <button
                type="button"
                className="btn btn-wood btn-sm"
                data-testid="import-legacy-recover-btn"
                onClick={() => preparePending(legacyText, true)}
              >
                <Icon name="upload" size={14} /> 이전 백업 복구 모드로 불러오기
              </button>
            )}
          </div>
        )}

        {pending && (
          <div className="import-confirm" data-testid="import-confirm">
            <div className="import-summary">
              <b>「{pending.villageName}」</b> — {pending.residentName} · 코인 {pending.coins} · 작품 {pending.works}개
            </div>
            {!data ? (
              <div className="import-slot-pick">
                <span>어느 슬롯에 저장할까요?</span>
                {([1, 2, 3] as SlotId[]).map((id) => (
                  <button
                    key={id}
                    className={`chip sm ${targetSlot === id ? 'on' : ''}`}
                    data-testid={`import-slot-${id}`}
                    onClick={() => {
                      setTargetSlot(id);
                      setPending((p) => (p ? { ...p, expected: snapshotOfSlot(id, useGame.getState().slots) } : p));
                    }}
                  >
                    슬롯 {id}: {slotSummaryLine(id)}
                  </button>
                ))}
              </div>
            ) : (
              <div className="import-warn">
                <Icon name="warn" size={15} /> 지금 슬롯 <b>{data.slot.slotId}번</b>의 마을을 덮어써요. 먼저 [백업 파일 내려받기]로 지금 마을을 보관해 두면 안전해요!
              </div>
            )}
            <div className="modal-actions">
              <button className="btn btn-ghost btn-sm" onClick={() => setPending(null)} data-testid="import-cancel">
                그만두기
              </button>
              <button className="btn btn-primary btn-sm" data-testid="import-confirm-btn" disabled={importing} onClick={() => void confirmImport()}>
                {data ? `슬롯 ${data.slot.slotId}에 덮어쓰기` : `슬롯 ${targetSlot}에 저장하기`}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="settings-section">
        <h3 className="settings-h">
          <Icon name="sprout" size={16} /> 새 마을 시작
        </h3>
        <p className="settings-help">빈터 10곳이 모두 빈터인 새 마을에서 원하는 빈터·첫 가게·내 주민을 골라 시작해요. 가게는 코인을 모아 한 동씩 늘려 가요.</p>
        <button className="btn btn-sage btn-sm" data-testid="settings-new-village" onClick={() => void requestNewVillage()}>
          <Icon name="sprout" size={15} /> 새 마을 시작 (빈 마을 체험)
        </button>
      </section>

      {data && (
        <section className="settings-section">
          <h3 className="settings-h">
            <Icon name="trash" size={16} /> 저장 슬롯
          </h3>
          {!confirmDeleteSlot ? (
            <button className="btn btn-ghost btn-sm" data-testid="settings-delete-slot" onClick={() => setConfirmDeleteSlot(true)}>
              이 마을(슬롯 {data.slot.slotId}) 지우기
            </button>
          ) : (
            <div className="import-warn" data-testid="settings-delete-confirm">
              <p>
                <b>{data.village.name}</b> 마을을 정말 지울까요? 되돌릴 수 없어요.
              </p>
              <div className="modal-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDeleteSlot(false)}>
                  그만두기
                </button>
                <button
                  className="btn btn-rose btn-sm"
                  data-testid="settings-delete-confirm-btn"
                  onClick={async () => {
                    const res = await deleteSaveSlot(data.slot.slotId, {
                      slotId: data.slot.slotId,
                      exists: true,
                      villageId: data.slot.villageId ?? data.village.id,
                      revision: data.slot.revision ?? 0,
                      villageInstanceId: data.slot.villageInstanceId,
                    });
                    setConfirmDeleteSlot(false);
                    if (res.ok) {
                      closeModal();
                      setToast('슬롯을 지웠어요.', 'trash', 'info');
                    } else {
                      sound.play('softError');
                      closeModal();
                      setToast('다른 곳에서 이 슬롯이 바뀌어서 지우지 않았어요. 최신 내용을 확인해 주세요.', 'info', 'soft');
                    }
                  }}
                >
                  <Icon name="trash" size={14} /> 정말 지우기
                </button>
              </div>
            </div>
          )}
          <p className="settings-help">이 기기의 브라우저 저장소(IndexedDB)에만 저장돼요. 브라우저 데이터를 지우면 함께 사라지니 가끔 백업해 두세요.</p>
        </section>
      )}

      {/* v1.3 — 타이틀의 도움말·버전 안내를 설정 안으로 옮겼다 */}
      <section className="settings-section settings-about">
        <h3 className="settings-h">
          <Icon name="help" size={16} /> 도움말 · 버전
        </h3>
        <div className="settings-about-row">
          <button type="button" className="btn btn-sage btn-sm" data-testid="settings-help-btn" onClick={() => openModal('help')}>
            <Icon name="help" size={15} /> 도움말 보기
          </button>
          <span className="settings-version" data-testid="settings-version">
            v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0'} · {typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 'dev'}
          </span>
        </div>
      </section>

      {/* v1.2 — 이용 통계(GA4)와 개인정보 범위를 짧고 투명하게 안내한다 (확인 버튼 옆 한 줄 메모 — 모달 높이를 늘리지 않는다) */}
      <div className="settings-foot">
        <p className="settings-privacy" data-testid="settings-privacy">
          <Icon name="info" size={14} />
          <span>
            익명 방문·버튼 클릭·앱 설치 통계(<b>Google Analytics</b>)만 수집해요. 이름·연락처·작품 내용 같은 개인정보는 수집하지 않고, 모든 마을·작품 데이터는 이 기기 안에만 저장돼요.
          </span>
        </p>
        <button className="btn btn-primary" onClick={closeModal} data-testid="settings-close">
          확인
        </button>
      </div>
    </Modal>
  );
}
