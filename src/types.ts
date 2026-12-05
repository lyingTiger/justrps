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

// game_configs 테이블의 원격 설정 (src/hooks/useRemoteConfigs.ts)
export interface RemoteConfigs {
  init_signup_coins: number;
  init_signup_item_count: number;
  daily_gift_item_count: number;
  item_drop_rate: number;
  ad_interstitial_freq: number;
  auto_logout_limit: number;
  popup_click_delay: number;
  result_continue_cost: number;
  result_continue_max: number;
  load_save_cost_unit: number;
  multi_limit_time_sec: number;
  shop_ad_cooldown_sec: number;
  shop_ad_reward_coins: number;
  shop_ad_reward_items: number;
  shop_ad_free_hours: number;
  multi_item_stop_sec: number;
  multi_diff_offset: number;
  daily_coin_cap: number; // 게임으로 하루에 받을 수 있는 최대 코인
}

export interface LobbyStats {
  total_games: number;
  multi_win_rate: number;
  best_rank: number;
  best_mode: string;
}
