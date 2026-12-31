import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useGame } from '../store/gameStore';
import { Icon } from './Icon';

/**
 * 화면 오류 안내 — 화면을 그리다 오류가 나면 빈 화면에 멈추지 않고 안내와 버튼을 보여 준다.
 *  - 이미지·화면 준비 실패(kind='other'): [다시 시도] · [새로고침해서 다시 열기] · [마을로 돌아가기] · [타이틀로 돌아가기]
 *  - JS 청크(React.lazy) 로드 실패(kind='chunk'): React.lazy 가 실패를 기억해 [다시 시도]는 소용없으므로
 *    실제로 작동하는 [새로고침해서 다시 열기] · [마을로 돌아가기] · [타이틀로 돌아가기]만 보여 준다.
 *    (자동 새로고침은 하지 않는다 — 저장하지 않은 작업을 잃지 않게 사용자가 직접 누른다)
 */
export function isChunkLoadError(error: unknown): boolean {
  const msg = String((error as { message?: unknown } | null)?.message ?? error ?? '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk [\w-]+ failed|ChunkLoadError|Unable to preload CSS/i.test(
    msg,
  );
}

function ScreenErrorNotice({ onRetry, kind = 'other' }: { onRetry: () => void; kind?: 'chunk' | 'other' }) {
  const goVillage = useGame((s) => s.goVillage);
  const backToTitle = useGame((s) => s.backToTitle);
  const chunk = kind === 'chunk';
  return (
    <div className="screen gate-fail-screen" data-testid="screen-error-fallback" role="alert" data-kind={kind}>
      <div className="gate-fail-card">
        <span className="gate-fail-ico" aria-hidden="true">
          <Icon name="warn" size={30} />
        </span>
        <h2 className="gate-fail-title">{chunk ? '화면을 새로 불러와야 해요' : '화면을 다시 불러와 주세요'}</h2>
        <p className="gate-fail-text">
          {chunk
            ? '가게 화면을 받지 못했어요. 인터넷이 잠깐 끊겼거나 새 버전을 받는 중일 수 있어요.'
            : '화면을 준비하는 중에 문제가 생겼어요. 인터넷이 잠깐 끊겼거나 새 버전을 받는 중일 수 있어요.'}
          <br />
          {chunk ? (
            <>
              <b>새로고침해서 다시 열기</b>를 누르면 다시 열려요. <b>저장하지 않은 작업은 사라질 수 있어요.</b>
              <br />
              만든 작품과 마을은 그대로 안전하게 남아 있어요.
            </>
          ) : (
            '만든 작품과 마을은 그대로 안전하게 남아 있어요.'
          )}
        </p>
        <div className="gate-fail-actions">
          {!chunk && (
            <button type="button" className="btn btn-primary" data-testid="screen-error-retry" onClick={onRetry}>
              <Icon name="refresh" size={15} /> 다시 시도
            </button>
          )}
          <button
            type="button"
            className={`btn ${chunk ? 'btn-primary' : 'btn-ghost'}`}
            data-testid="screen-error-reload"
            onClick={() => {
              try {
                window.location.reload();
              } catch {
                /* noop */
              }
            }}
          >
            <Icon name="refresh" size={15} /> 새로고침해서 다시 열기
          </button>
          <button type="button" className="btn btn-ghost" data-testid="screen-error-village" onClick={() => goVillage()}>
            <Icon name="home" size={15} /> 마을로 돌아가기
          </button>
          <button type="button" className="btn btn-ghost" data-testid="screen-error-title" onClick={() => void backToTitle()}>
            <Icon name="arrowLeft" size={15} /> 타이틀로 돌아가기
          </button>
        </div>
      </div>
    </div>
  );
}

interface Props {
  children: ReactNode;
  /** 이 값이 바뀌면 오류 상태를 풀고 다시 그린다 (예: 화면 이름) */
  resetKey?: string;
}

interface State {
  hasError: boolean;
  resetKey?: string;
  kind?: 'chunk' | 'other';
}

export class ScreenErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { hasError: true, kind: isChunkLoadError(error) ? 'chunk' : 'other' };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (state.hasError && state.resetKey !== props.resetKey) return { hasError: false, resetKey: props.resetKey };
    if (state.resetKey !== props.resetKey) return { resetKey: props.resetKey };
    return null;
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.warn('[screen] 화면을 그리지 못했어요', error, info?.componentStack);
  }

  private retry = () => {
    this.setState({ hasError: false });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      // 청크 실패는 React.lazy 가 실패한 약속을 기억해 「다시 시도」로 풀리지 않는다 — 재시도 버튼 없이 새로고침을 안내
      return <ScreenErrorNotice onRetry={this.retry} kind={this.state.kind ?? 'other'} />;
    }
    return this.props.children;
  }
}

export default ScreenErrorBoundary;
