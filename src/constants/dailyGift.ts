// 출석 보상 7일 주기 (서버 claim_daily_gift와 같은 표, 코인 없음, 8일차부터 반복)
export type DailyGiftItem = 'stop' | 'switch' | 'color' | 'heal' | 'hint' | 'flash';

export const DAILY_GIFT_CYCLE: { item: DailyGiftItem; count: number }[] = [
  { item: 'stop', count: 1 },   // 1일차
  { item: 'switch', count: 1 }, // 2일차
  { item: 'color', count: 1 },  // 3일차
  { item: 'heal', count: 1 },   // 4일차
  { item: 'hint', count: 1 },   // 5일차
  { item: 'hint', count: 2 },   // 6일차
  { item: 'flash', count: 1 },  // 7일차
];

// 아이콘이 있는 아이템만 이미지 (HINT·FLASH는 아이콘이 생기기 전까지 글자로 표시)
export const DAILY_GIFT_IMG: Partial<Record<DailyGiftItem, string>> = {
  stop: 'itemStop3sec.png',
  switch: 'itemSwitchBtn.png',
  color: 'itemColor.png',
  heal: 'itemHeal.png',
};

// 이번에 받으면 몇 일째 연속인지 (어제 받았으면 +1, 아니면 1)
export function nextStreak(lastLoginDate: string | null | undefined, currentStreak: number | null | undefined, yesterday: string): number {
  return lastLoginDate === yesterday ? (currentStreak || 0) + 1 : 1;
}

// 연속 일수 → 7일 주기의 몇 일차인지 (1~7)
export function cycleDay(streak: number): number {
  return ((Math.max(1, streak) - 1) % 7) + 1;
}
