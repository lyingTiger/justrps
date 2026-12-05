import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';

// 다른 곳에서 로그인해서 이 접속이 끊겼는지 확인 (서버에서 세션이 지워지면 getUser가 실패)
// 1분마다, 그리고 탭으로 돌아올 때 확인. 끊겼으면 kicked = true (실제 로그아웃 시점은 App이 정함)
export function useSessionKickCheck(isLoggedIn: boolean) {
  const [kicked, setKicked] = useState(false);

  useEffect(() => {
    if (!isLoggedIn) return;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      const { error } = await supabase.auth.getUser();
      if (error && (error.status === 401 || error.status === 403 || (error as any).code === 'session_not_found')) {
        setKicked(true);
      }
    };
    check();
    const timer = window.setInterval(check, 60 * 1000);
    document.addEventListener('visibilitychange', check);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [isLoggedIn]);

  return { kicked, clearKicked: () => setKicked(false) };
}
