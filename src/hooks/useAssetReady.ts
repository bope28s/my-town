import { useEffect, useMemo, useRef, useState } from 'react';
import type { ResidentAppearance } from '../domain/types';
import { ensureAssets, hasAllAssets, residentComboPathsFor } from '../assets';

/**
 * 경로들이 메모리에 준비됐는지 돌려주는 훅.
 *  - 없으면 한 번 요청하고, 불러오기가 끝나면 다시 그려서 준비 상태를 반영한다.
 *  - 실패한 경로가 있어도 같은 키로 무한 재시도하지 않는다.
 */
export function useAssetPathsReady(paths: ReadonlyArray<string>): boolean {
  const key = paths.join('|');
  const ready = hasAllAssets(paths);
  const [, setTick] = useState(0);
  const askedRef = useRef<string | null>(null);
  useEffect(() => {
    if (ready || askedRef.current === key) return;
    askedRef.current = key;
    let alive = true;
    void ensureAssets(paths).then(() => {
      if (alive) setTick((t) => t + 1);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);
  return ready;
}

/** 주민 외형(들)의 통짜 인형 조합 이미지가 준비됐는지 — 없으면 지연 로딩한다 */
export function useResidentAssetsReady(appearances: ReadonlyArray<ResidentAppearance>): boolean {
  const key = appearances.map((a) => `${a.hairStyle}-${a.outfitStyle}`).join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const paths = useMemo(() => residentComboPathsFor(appearances), [key]);
  return useAssetPathsReady(paths);
}
