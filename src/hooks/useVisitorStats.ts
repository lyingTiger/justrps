import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';

// 방문자 수: 로그인한 유저가 로비에 오면 방문 기록(서버가 하루 1번만 셈), 그리고 최신 통계 불러오기
export function useVisitorStats(view: string, isLoggedIn: boolean, userId: string | null) {
  const [visitorStats, setVisitorStats] = useState({ today: 0, total: 0 });

  useEffect(() => {
    const handleStats = async () => {
      if (view === 'lobby' && isLoggedIn && userId) {
        await supabase.rpc('increment_visitor', { target_user_id: userId });
      }
      const { data } = await supabase.from('site_stats').select('today_count, total_count').eq('id', 'global').maybeSingle();
      if (data) setVisitorStats({ today: data.today_count, total: data.total_count });
    };
    handleStats();
  }, [view, isLoggedIn, userId]);

  return visitorStats;
}
