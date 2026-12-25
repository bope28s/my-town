// 테스트에서만 쓰는 최소 Node 타입 선언 (@types/node 없이 tsc --noEmit 통과용)
declare module 'node:fs' {
  export function existsSync(path: string): boolean;
  export interface BufferLike {
    readonly length: number;
    readUInt32BE(offset: number): number;
    toString(encoding?: string): string;
    subarray(start: number, end?: number): Uint8Array;
  }
  export function readFileSync(path: string): BufferLike;
}

declare module 'node:path' {
  export function resolve(...parts: string[]): string;
  export function join(...parts: string[]): string;
}

declare module 'node:zlib' {
  export function inflateSync(data: Uint8Array): Uint8Array;
}

declare const process: { cwd(): string };
