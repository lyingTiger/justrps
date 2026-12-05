import { translations } from './constants/translations';

export type Lang = 'en' | 'ko';

export type TranslationView = keyof typeof translations['en'];

// App.tsx의 t(view, key) 번역 함수 형태
export type TFunction = (view: TranslationView, key: string) => string;

export type View =
  | 'lobby'
  | 'modeSelect'
  | 'battle'
  | 'settings'
  | 'ranking'
  | 'shop'
  | 'multiplay'
  | 'waitingRoom'
  | 'tutorial'
  | 'multiBattle'
  | 'info'
  | 'terms'
  | 'privacy';

export interface UserItems {
  stop: number;
  switch: number;
  color: number;
  heal: number;
}

export interface MsgPopupState {
  isOpen: boolean;
  title: string;
  desc: string;
  onConfirm?: (() => void) | null;
}

export interface LobbyStats {
  total_games: number;
  multi_win_rate: number;
  best_rank: number;
  best_mode: string;
}
