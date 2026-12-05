import { useEffect, useState } from 'react';

// 새 버전 배포 확인: 지금 실행 중인 JS 파일 이름(index-해시.js)과 서버 index.html이 가리키는 이름을 비교
// 다르면 updateReady = true (게임 중에는 새로고침하지 않도록, 실제 새로고침 시점은 App이 정함)
// 개발 서버(npm run dev)에서는 해시 파일이 없어서 동작하지 않음
const CHECK_INTERVAL_MS = 5 * 60 * 1000;
const BUNDLE_RE = /\/assets\/index-[\w-]+\.js/;

export function useVersionCheck() {
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    const script = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]');
    const current = script?.getAttribute('src')?.match(BUNDLE_RE)?.[0];
    if (!current) return;

    let stopped = false;
    const check = async () => {
      if (stopped || document.visibilityState !== 'visible') return;
      try {
        const res = await fetch('/', { cache: 'no-store' });
        if (!res.ok) return;
        const latest = (await res.text()).match(BUNDLE_RE)?.[0];
        if (latest && latest !== current) {
          stopped = true;
          setUpdateReady(true);
        }
      } catch { /* 네트워크 오류는 다음 확인 때 다시 시도 */ }
    };

    const timer = window.setInterval(check, CHECK_INTERVAL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return updateReady;
}
