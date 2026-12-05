import { useEffect, useRef } from 'react';

// 미활동 시(game_configs.auto_logout_limit, 기본 30분) 자동 로그아웃
// 백그라운드에서 돌아온 순간에도 마지막 활동 이후 시간을 확인
export function useIdleLogout(enabled: boolean, limitMs: number, onTimeout: () => void) {
  const lastActivityRef = useRef(Date.now());
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const checkTimeout = () => {
      const gap = Date.now() - lastActivityRef.current;
      if (gap >= limitMs) {
        console.log(`💤 [보안] ${Math.round(gap / 1000)}초간 활동이 없어 로그아웃됩니다.`);
        onTimeoutRef.current();
      }
    };

    const resetTimer = () => {
      lastActivityRef.current = Date.now();
      if (timer) clearTimeout(timer);
      timer = setTimeout(checkTimeout, limitMs);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') checkTimeout();
    };

    const events = ['mousemove', 'click', 'keydown', 'touchstart', 'scroll'];
    events.forEach(event => document.addEventListener(event, resetTimer));
    document.addEventListener('visibilitychange', handleVisibilityChange);
    resetTimer();

    return () => {
      if (timer) clearTimeout(timer);
      events.forEach(event => document.removeEventListener(event, resetTimer));
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled, limitMs]);
}
