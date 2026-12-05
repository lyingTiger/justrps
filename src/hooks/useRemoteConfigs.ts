import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import type { RemoteConfigs } from '../types';

// 초기 로드 전까지 사용할 기본값 (DB game_configs의 config_key와 이름이 일치해야 함)
const DEFAULT_CONFIGS: RemoteConfigs = {
  init_signup_coins: 300,
  init_signup_item_count: 3,
  daily_gift_item_count: 1,
  item_drop_rate: 0.02,
  ad_interstitial_freq: 5,
  auto_logout_limit: 1800000, // 30분
  popup_click_delay: 500,
  result_continue_cost: 50,
  result_continue_max: 3,
  load_save_cost_unit: 100,
  multi_limit_time_sec: 30,
  shop_ad_cooldown_sec: 180,
  shop_ad_reward_coins: 1000,
  shop_ad_reward_items: 5,
  shop_ad_free_hours: 50,
  multi_item_stop_sec: 3,
  multi_diff_offset: 0,
  daily_coin_cap: 1000,
};

// game_configs 테이블을 불러오고, 값이 바뀌면 실시간으로 반영
export function useRemoteConfigs() {
  const [configs, setConfigs] = useState<RemoteConfigs>(DEFAULT_CONFIGS);

  useEffect(() => {
    const fetchAndSyncConfigs = async () => {
      // 1. 초기 데이터 로드
      const { data, error } = await supabase.from('game_configs').select('config_key, value');
      if (!error && data) {
        const configObj = data.reduce((acc: any, cur) => {
          acc[cur.config_key] = Number(cur.value);
          return acc;
        }, {});
        setConfigs(prev => ({ ...prev, ...configObj }));
        console.log("📡 Remote Configs Loaded:", configObj);
      }

      // 2. 실시간 감시(Realtime) 설정
      const channel = supabase.channel('remote_config_sync')
        .on('postgres_changes', {
          event: 'UPDATE',
          schema: 'public',
          table: 'game_configs'
        }, (payload) => {
          const { config_key, value } = payload.new;
          setConfigs(prev => ({ ...prev, [config_key]: Number(value) }));
          console.log(`✨ Config Updated: ${config_key} -> ${value}`);
        })
        .subscribe();

      return channel;
    };

    let channel: any;
    fetchAndSyncConfigs().then(res => channel = res);
    return () => { if (channel) supabase.removeChannel(channel); };
  }, []);

  return configs;
}
