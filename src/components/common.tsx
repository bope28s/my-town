import { Fragment, useEffect, useMemo, type ReactNode } from 'react';
import type { AnyWorkPayload, JobProgress, ResidentAppearance } from '../domain/types';
import {
  RESIDENT_H,
  RESIDENT_W,
  getResidentSprite,
  mergeThumbAppearance,
  residentThumbUrl,
  type ResidentThumbPart,
  type WornLook,
} from '../render/resident';
import { renderWorkDataUrl, workImagesForPayload, workPlacedJobIds } from '../render/works';
import { jobAssetPaths } from '../assets';
import { useGame } from '../store/gameStore';
import { useAssetPathsReady, useResidentAssetsReady } from '../hooks/useAssetReady';
import { xpInfo } from '../domain/logic';
import { sound } from '../audio/sound';
import { Icon, type IconName } from './Icon';

export function AvatarImg({
  appearance,
  happy = false,
  size = 96,
  className = '',
  worn = null,
}: {
  appearance: ResidentAppearance;
  happy?: boolean;
  size?: number;
  className?: string;
  /** v3 3단계: 입고 있는 부티크 옷 작품 — 미리보기에도 그대로 보여 준다 */
  worn?: WornLook | null;
}) {
  // 통짜 인형 조합(char-v032/char-<hair>-<outfit>)을 지연 로딩 — 준비되면 다시 그린다
  const ready = useResidentAssetsReady([appearance]);
  // 입고 있는 부티크 옷 작품을 합성할 때는 패션 에셋도 함께 준비돼야 한다
  const wornPaths = useMemo(() => (worn && worn.payload ? jobAssetPaths('fashion') : []), [worn]);
  const wornReady = useAssetPathsReady(wornPaths);
  const canDraw = ready && wornReady;
  const sprite = useMemo(() => (canDraw ? getResidentSprite(appearance, happy, worn) : null), [appearance, happy, worn, canDraw]);
  const url = useMemo(() => (sprite ? sprite.canvas.toDataURL('image/png') : ''), [sprite]);
  const ratio = RESIDENT_H / RESIDENT_W;
  const width = Math.min(size, size / ratio);
  if (!sprite) {
    return (
      <span
        className={`avatar-img avatar-loading ${className}`}
        style={{ width, height: width * ratio }}
        aria-hidden="true"
        data-avatar-loading="true"
      />
    );
  }
  return (
    <img
      src={url}
      alt="내 주민"
      draggable={false}
      className={`avatar-img ${className}`}
      style={{ width, height: width * ratio }}
    />
  );
}

export function WorkImg({ payload, size = 140, className = '' }: { payload: AnyWorkPayload; size?: number | string; className?: string }) {
  const works = useGame((s) => s.data?.works);
  // 호텔리어 객실처럼 다른 작품을 진열한 작품은 그 직업 에셋도 함께 준비해야 실제 작품이 보인다
  const placedKey = workPlacedJobIds(payload).join(',');
  const paths = useMemo(() => {
    const ids = new Set<string>([payload.kind, ...workPlacedJobIds(payload)]);
    return [...ids].flatMap((id) => jobAssetPaths(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload.kind, placedKey]);
  const ready = useAssetPathsReady(paths);
  const placedImages = useMemo(
    () => (ready ? workImagesForPayload(payload, works, 220) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [payload, ready, works],
  );
  const url = useMemo(() => (ready ? renderWorkDataUrl(payload, 240, placedImages) : ''), [payload, ready, placedImages]);
  if (!ready) return <span className={`work-img work-loading ${className}`} style={{ width: size, height: size }} aria-hidden="true" />;
  return <img src={url} alt="만든 작품" draggable={false} className={`work-img ${className}`} style={{ width: size, height: size }} />;
}

/** 드레싱 룸 썸네일 — patch 를 합친 외형의 인형 조합이 준비될 때까지 자리만 잡아 둔다 */
export function ResidentThumb({
  appearance,
  part,
  size = 112,
  patch,
}: {
  appearance: ResidentAppearance;
  part: ResidentThumbPart;
  size?: number;
  patch?: Partial<ResidentAppearance>;
}) {
  const merged = mergeThumbAppearance(appearance, patch);
  const ready = useResidentAssetsReady([merged]);
  if (!ready) return <span className="thumb-loading" aria-hidden="true" />;
  return <img src={residentThumbUrl(appearance, part, size, patch)} alt="" draggable={false} />;
}

export function CoinPill({ coins, bump }: { coins: number; bump?: boolean }) {
  return (
    <span className={`pill coin-pill ${bump ? 'bump' : ''}`} data-testid="coin-pill" aria-label={`코인 ${coins}개`}>
      <Icon name="coin" size={15} />
      <span className="pill-val">{coins}</span>
    </span>
  );
}

export function XpPill({ progress, compact = false }: { progress: JobProgress | undefined; compact?: boolean }) {
  const xp = progress?.xp ?? 0;
  const info = xpInfo(xp);
  return (
    <span className="pill xp-pill" data-testid="xp-pill" aria-label={`그 직업 레벨 ${info.level}, 경험치 ${xp}`} title={`그 직업의 레벨 — 마을 성장 Lv.과는 달라요 (경험치 ${xp})`}>
      <Icon name="star" size={14} />
      <span className="pill-val">직업 Lv.{info.level}</span>
      {!compact && (
        <span className="xp-bar" aria-hidden="true">
          <span className="xp-fill" style={{ width: `${Math.round(info.ratio * 100)}%` }} />
        </span>
      )}
    </span>
  );
}

export function Modal({
  title,
  icon,
  onClose,
  children,
  className = '',
  lockBackdrop = false,
  testId,
  embedded = false,
}: {
  title: ReactNode;
  icon?: IconName;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
  lockBackdrop?: boolean;
  testId?: string;
  /** v1.3 수첩처럼 다른 Modal 안에 본문만 넣을 때 — 바깥 배경·제목줄을 그리지 않는다 */
  embedded?: boolean;
}) {
  useEffect(() => {
    if (embedded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, embedded]);
  if (embedded) {
    return (
      <div className={`modal-embedded ${className}`} data-testid={testId}>
        {children}
      </div>
    );
  }
  return (
    <div
      className="modal-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !lockBackdrop) onClose?.();
      }}
    >
      <div className={`modal-card ${className}`} role="dialog" aria-modal="true" data-testid={testId}>
        <div className="modal-head">
          {icon && (
            <span className="modal-ico">
              <Icon name={icon} size={20} />
            </span>
          )}
          <h2 className="modal-title">{title}</h2>
          {onClose && (
            <button className="btn btn-ghost btn-round modal-close" onClick={onClose} aria-label="닫기" data-testid="modal-close">
              <Icon name="close" size={16} />
            </button>
          )}
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function TopBar({
  left,
  center,
  right,
}: {
  left?: ReactNode;
  center?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <header className="hud">
      <div className="hud-left">{left}</div>
      <div className="hud-center">{center}</div>
      <div className="hud-right">{right}</div>
    </header>
  );
}

export function BackButton({ label, onClick, testId }: { label: string; onClick: () => void; testId?: string }) {
  return (
    <button
      className="btn btn-ghost btn-sm back-btn"
      data-testid={testId}
      onClick={() => {
        sound.play('tap');
        onClick();
      }}
    >
      <Icon name="arrowLeft" size={15} /> <span>{label}</span>
    </button>
  );
}

export function formatShortDate(ts: number): string {
  try {
    const d = new Date(ts);
    return `${d.getMonth() + 1}월 ${d.getDate()}일`;
  } catch {
    return '';
  }
}

/**
 * v2.2-fix3 — 닫는 괄호 ‘」’ 뒤의 넓은 빈칸을 좁혀 조사와 붙여 읽히게 한다.
 * 본문 글꼴(Gowun Dodum)에는 「」 글리프가 없어 대체 글꼴의 전각 괄호로 그려지는데,
 * 그 오른쪽 여백 때문에 ‘「달콤 베이커리」에’가 ‘「달콤 베이커리」 에’처럼 벌어져 보인다.
 * 글자(문자열)는 그대로 두고 닫는 괄호에만 음수 여백(.ko-br-close)을 준다.
 */
export function KoText({ text }: { text: string }) {
  if (!text.includes('」')) return <span className="ko-text">{text}</span>;
  const parts = text.split('」');
  return (
    <span className="ko-text">
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part}
          {i < parts.length - 1 && <span className="ko-br-close">」</span>}
        </Fragment>
      ))}
    </span>
  );
}
