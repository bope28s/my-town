/**
 * v2.3 (Phase 2 · 축 3) — 교사의 ‘이야기 게시판’ 3컷 미리보기 모달.
 *
 * 마을의 학교 앞 이야기 게시판(최신 동화책 표지·제목 카드)을 누르면 열린다.
 * 3컷(시작 · 사건 · 결말)을 `drawTeacherCut` 으로 그대로 그려 보여 준다 — 표지·제목·3컷 문장까지 한눈에.
 */
import { useEffect, useRef } from 'react';
import { Modal } from './common';
import { Icon } from './Icon';
import type { TeacherWorkPayload, Work } from '../domain/types';
import { buildTeacherStoryLines, sanitizeTeacherPayload, suggestTeacherTitle } from '../data/teacher';
import { drawTeacherCut } from '../render/teacher';

const CUT_LABELS = ['1컷 · 시작', '2컷 · 사건', '3컷 · 결말'] as const;
const CUT_SIZE = 240;
/** 캔버스 장치 픽셀 배율 — 모달 한 장에 3컷을 그려도 메모리 부담이 작게 1.5배로 그린다(충분히 선명) */
const CUT_DPR = 1.5;

export default function StoryBoardModal({ work, onClose }: { work: Work; onClose: () => void }) {
  const payload = sanitizeTeacherPayload((work.payload ?? {}) as Partial<TeacherWorkPayload>);
  const title = (work.title ?? '').trim() || suggestTeacherTitle(payload);
  const lines = buildTeacherStoryLines(payload);
  const refs = [useRef<HTMLCanvasElement | null>(null), useRef<HTMLCanvasElement | null>(null), useRef<HTMLCanvasElement | null>(null)];

  useEffect(() => {
    const cuts: Array<0 | 1 | 2> = [0, 1, 2];
    for (const cut of cuts) {
      const cv = refs[cut].current;
      if (!cv) continue;
      const dpr = CUT_DPR;
      cv.width = Math.round(CUT_SIZE * dpr);
      cv.height = Math.round(CUT_SIZE * dpr);
      const ctx = cv.getContext('2d');
      if (!ctx) continue;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, CUT_SIZE, CUT_SIZE);
      drawTeacherCut(ctx, payload, cut, 0, 0, CUT_SIZE, { label: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [work.id, work.updatedAt, work.title, work.payload]);

  return (
    <Modal
      title={
        <span className="story-board-modal-title">
          이야기 게시판 · 「{title}」
        </span>
      }
      icon="book"
      onClose={onClose}
      className="confirm-card story-board-modal"
      testId="story-board-modal"
    >
      <p className="story-board-lead">학교 앞 이야기 게시판에 붙은 새 동화래요! 세 컷을 차례로 읽어 볼까요?</p>
      <div className="story-board-cuts" data-testid="story-board-cuts">
        {[0, 1, 2].map((i) => (
          <figure key={i} className="story-board-cut">
            <canvas
              ref={refs[i]}
              className="story-board-cut-canvas"
              data-testid={`story-board-cut-${i}`}
              aria-label={`${CUT_LABELS[i]} 그림`}
            />
            <figcaption className="story-board-cut-caption">
              <b>{CUT_LABELS[i]}</b>
              <span>{lines[i] ?? ''}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-primary" data-testid="story-board-close" onClick={onClose}>
          <Icon name="check" size={15} /> 다 읽었어요
        </button>
      </div>
    </Modal>
  );
}
