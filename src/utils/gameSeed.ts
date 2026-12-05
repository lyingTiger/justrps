// 혼자 하기 문제 생성 (서버 sync_game_session과 같은 계산)
// 서버가 준 seed로 라운드별 가위바위보·조건·아이템을 만들어서, 끝난 뒤 서버가 똑같이 다시 판정할 수 있게 함
// 손 모양: 0 가위, 1 바위, 2 보

import type { UserItems } from '../types';

// SHA-256(seed:key)의 앞 2바이트 → 0~65535 (서버 public._seed_hash와 동일)
export async function seedHash(seed: string, key: string): Promise<number> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${seed}:${key}`));
  const bytes = new Uint8Array(digest);
  return bytes[0] * 256 + bytes[1];
}

export async function makeRound(seed: string, round: number, mode: string, diffOffset: number) {
  const n = Math.max(1, round + diffOffset);
  const idx = Array.from({ length: n }, (_, i) => i);
  const hands = await Promise.all(idx.map(i => seedHash(seed, `r${round}h${i}`).then(v => v % 3)));
  let conditions: string[];
  if (mode === 'SHUFFLE MODE' || mode === 'EXPERT MODE') {
    const names = ['WIN', 'DRAW', 'LOSE'];
    conditions = await Promise.all(idx.map(i => seedHash(seed, `r${round}c${i}`).then(v => names[v % 3])));
  } else {
    conditions = Array(n).fill(mode.split(' ')[0]);
  }
  return { hands, conditions };
}

// 라운드 클리어 시 아이템 추첨 (확률 itemRate)
export async function rollRoundItem(seed: string, round: number, itemRate: number): Promise<keyof UserItems | null> {
  const hit = await seedHash(seed, `r${round}i`);
  if (hit >= itemRate * 65536) return null;
  const types: (keyof UserItems)[] = ['stop', 'switch', 'color', 'heal'];
  return types[(await seedHash(seed, `r${round}t`)) % 4];
}

// 서버로 보내는 입력 기록: 라운드마다 시작 시간과 누른 버튼
export interface RoundEvent {
  r: number;
  t: number;
  a: number[];
}

// 멀티 게임 서버 세션 (방 게임은 방 시드, 방에 혼자면 연습 게임 시드)
export interface MultiSession {
  id: string;
  seed: string;
  diffOffset: number;
  itemRate: number;
  practice: boolean; // 혼자 연습 게임이면 탈락 때 혼자 하기 랭킹에도 반영
  events: RoundEvent[];
}
