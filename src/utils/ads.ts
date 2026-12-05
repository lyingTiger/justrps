// 구글 H5 게임 광고(Ad Placement API: adBreak) 도우미
// - index.html에서 adsbygoogle.js를 불러오고 window.adBreak / adConfig를 정의함
// - 로컬 개발 서버에서는 vite.config.ts가 data-adbreak-test="on"을 붙여 테스트 광고만 나옴
// - 앱(Capacitor)에서는 웹 광고를 쓰지 않음 (앱은 나중에 AdMob으로 연결)

declare global {
  interface Window {
    adBreak?: (o: any) => void;
    adConfig?: (o: any) => void;
    Capacitor?: { isNativePlatform?: () => boolean };
  }
}

export const isNativeApp = () => !!window.Capacitor?.isNativePlatform?.();

const canUseAds = () => !isNativeApp() && typeof window.adBreak === 'function';

// 효과음 음소거 여부에 맞춰 광고 소리 설정
export const configureAds = (muted: boolean) => {
  if (isNativeApp() || typeof window.adConfig !== 'function') return;
  window.adConfig({ preloadAdBreaks: 'on', sound: muted ? 'off' : 'on' });
};

// 광고 요청 후 이 시간 안에 광고가 시작되지 않으면 "광고 없음"으로 처리
// (애드센스에서 H5 게임 광고가 승인·활성화되지 않으면 구글이 아무 응답도 하지 않음)
const START_TIMEOUT_MS = 3000;

// 전면 광고 (게임 사이). 광고가 없거나 빈도 제한이면 바로 onDone
export const showInterstitialAd = (name: string, onDone: () => void) => {
  if (!canUseAds()) { onDone(); return; }
  let finished = false;
  let started = false;
  const done = () => { if (!finished) { finished = true; onDone(); } };
  setTimeout(() => { if (!started) done(); }, START_TIMEOUT_MS);
  try {
    window.adBreak!({
      type: 'next',
      name,
      beforeAd: () => { started = true; },
      adBreakDone: done,
    });
  } catch (e) {
    console.error('광고 오류:', e);
    done();
  }
};

export type RewardedResult = 'viewed' | 'dismissed' | 'unavailable';

// 보상형 광고. viewed = 끝까지 봄(보상 지급), dismissed = 중간에 닫음, unavailable = 지금 볼 수 있는 광고 없음
export const showRewardedAd = (name: string): Promise<RewardedResult> =>
  new Promise(resolve => {
    if (!canUseAds()) { resolve('unavailable'); return; }
    let result: RewardedResult | null = null;
    const finish = (r: RewardedResult) => { if (!result) { result = r; resolve(r); } };
    let started = false;
    const timer = setTimeout(() => { if (!started) finish('unavailable'); }, START_TIMEOUT_MS);
    try {
      window.adBreak!({
        type: 'reward',
        name,
        beforeReward: (showAdFn: () => void) => {
          if (result) return; // 이미 "광고 없음"으로 처리했으면 늦게 온 광고는 보여 주지 않음
          started = true;
          clearTimeout(timer);
          showAdFn(); // 사용자가 이미 "광고 보기"를 눌렀으므로 바로 재생
        },
        adViewed: () => finish('viewed'),
        adDismissed: () => finish('dismissed'),
        adBreakDone: () => finish('unavailable'), // 위 둘이 먼저 오지 않았으면 광고가 없었던 것
      });
    } catch (e) {
      console.error('광고 오류:', e);
      finish('unavailable');
    }
  });
