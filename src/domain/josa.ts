/**
 * 한국어 조사 자동 선택 도우미.
 * 받침 여부에 따라 '을/를', '으로/로', '이/가'를 고른다. (예: 케이크 진열대를 열었어요!)
 */

const DIGIT_FINAL: Record<string, boolean> = {
  '0': false, // 영
  '1': true, // 일
  '2': false, // 이
  '3': true, // 삼
  '4': false, // 사
  '5': false, // 오
  '6': true, // 육
  '7': true, // 칠
  '8': true, // 팔
  '9': false, // 구
};

const LETTER_FINAL: Record<string, boolean> = {
  a: false, b: false, c: false, d: false, e: false, f: true, g: false, h: false, i: false,
  j: false, k: false, l: true, m: true, n: true, o: false, p: false, q: false, r: true,
  s: true, t: false, u: false, v: false, w: false, x: true, y: false, z: false,
};

/** 마지막 글자가 받침으로 끝나는지, ㄹ 받침인지 돌려준다. */
function finalKind(word: string): 'none' | 'rieul' | 'other' {
  const cleaned = word.replace(/[\s"'”’」』）)\].,!?~·]+$/u, '');
  const ch = Array.from(cleaned).pop();
  if (!ch) return 'none';
  const code = ch.codePointAt(0) ?? 0;
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28;
    if (jong === 0) return 'none';
    return jong === 8 ? 'rieul' : 'other';
  }
  if (ch >= '0' && ch <= '9') return DIGIT_FINAL[ch] ? 'other' : 'none';
  const lower = ch.toLowerCase();
  if (lower >= 'a' && lower <= 'z') return LETTER_FINAL[lower] ? 'other' : 'none';
  return 'none';
}

export type JosaKind = '을/를' | '으로/로' | '이/가' | '은/는' | '과/와';

/** 단어 끝에 붙일 알맞은 조사만 돌려준다. */
export function josa(word: string, kind: JosaKind = '을/를'): string {
  const f = finalKind(word);
  if (kind === '을/를') return f === 'none' ? '를' : '을';
  if (kind === '이/가') return f === 'none' ? '가' : '이';
  if (kind === '은/는') return f === 'none' ? '는' : '은';
  if (kind === '과/와') return f === 'none' ? '와' : '과';
  // 으로/로: 받침이 없거나 ㄹ 받침이면 '로'
  return f === 'none' || f === 'rieul' ? '로' : '으로';
}

/** 단어 + 조사 문자열 (예: withJosa('케이크 진열대') → '케이크 진열대를') */
export function withJosa(word: string, kind: JosaKind = '을/를'): string {
  return `${word}${josa(word, kind)}`;
}
