import { useEffect, useMemo, type ReactNode } from 'react';
import type { AnyWorkPayload, JobProgress, ResidentAppearance } from '../domain/types';
import { getResidentSprite, type WornLook } from '../render/resident';
import { renderWorkDataUrl } from '../render/works';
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
  const sprite = useMemo(() => getResidentSprite(appearance, happy, worn), [appearance, happy, worn]);
  const url = useMemo(() => sprite.canvas.toDataURL('image/png'), [sprite]);
  const ratio = sprite.h / Math.max(1, sprite.w);
  const width = Math.min(size, size / ratio);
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

export function WorkImg({ payload, size = 140, className = '' }: { payload: AnyWorkPayload; size?: number; className?: string }) {
  const url = useMemo(() => renderWorkDataUrl(payload, 240), [payload]);
  return <img src={url} alt="만든 작품" draggable={false} className={`work-img ${className}`} style={{ width: size, height: size }} />;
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
    <span className="pill xp-pill" data-testid="xp-pill" aria-label={`레벨 ${info.level}, 경험치 ${xp}`}>
      <Icon name="star" size={14} />
      <span className="pill-val">Lv.{info.level}</span>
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
}: {
  title: ReactNode;
  icon?: IconName;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
  lockBackdrop?: boolean;
  testId?: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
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
