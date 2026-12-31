import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useGame } from '../store/gameStore';
import { Icon } from './Icon';

/**
 * 화면 오류 안내 — 직업 화면 청크(React.lazy)를 받지 못했거나 화면을 그리다 오류가 나면
 * 빈 화면에 멈추지 않고 "화면을 다시 불러와 주세요" 안내와 다시 시도·새로고침·마을로 돌아가기 버튼을 보여 준다.
 */
function ScreenErrorNotice({ onRetry, showReload = true }: { onRetry: () => void; showReload?: boolean }) {
  const goVillage = useGame((s) => s.goVillage);
  return (
    <div className="screen gate-fail-screen" data-testid="screen-error-fallback" role="alert">
      <div className="gate-fail-card">
        <span className="gate-fail-ico" aria-hidden="true">
          <Icon name="warn" size={30} />
        </span>
        <h2 className="gate-fail-title">화면을 다시 불러와 주세요</h2>
        <p className="gate-fail-text">
          화면을 준비하는 중에 문제가 생겼어요. 인터넷이 잠깐 끊겼거나 새 버전을 받는 중일 수 있어요.
          <br />
          만든 작품과 마을은 그대로 안전하게 남아 있어요.
        </p>
        <div className="gate-fail-actions">
          <button type="button" className="btn btn-primary" data-testid="screen-error-retry" onClick={onRetry}>
            <Icon name="refresh" size={15} /> 다시 시도
          </button>
          {showReload && (
            <button
              type="button"
              className="btn btn-ghost"
              data-testid="screen-error-reload"
              onClick={() => {
                try {
                  window.location.reload();
                } catch {
                  /* noop */
                }
              }}
            >
              <Icon name="refresh" size={15} /> 새로고침
            </button>
          )}
          <button type="button" className="btn btn-ghost" data-testid="screen-error-village" onClick={() => goVillage()}>
            <Icon name="home" size={15} /> 마을로 돌아가기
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
}

export class ScreenErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): Partial<State> {
    return { hasError: true };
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
    if (this.state.hasError) return <ScreenErrorNotice onRetry={this.retry} />;
    return this.props.children;
  }
}

export default ScreenErrorBoundary;
