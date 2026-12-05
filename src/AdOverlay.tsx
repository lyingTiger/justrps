import { useState, useEffect } from 'react';

// 실제 광고를 볼 수 없을 때(광고 승인 전, 앱 등) 보여 주는 대체 화면
// 5초를 기다리면 보상 받기 버튼이 나옴
interface AdOverlayProps {
  isOpen: boolean;
  onClose: () => void;       // 중간에 닫음 (보상 X)
  onReward: () => void;      // 끝까지 기다림 (보상 O)
  lang?: 'ko' | 'en';
}

const WAIT_SEC = 5;

const TEXT = {
  ko: { title: '잠시만 기다려 주세요', desc: '지금 볼 수 있는 광고가 없어\n잠시 후 보상을 드려요', wait: (s: number) => `${s}초 후 보상`, get: '보상 받기', close: '보상 없이 닫기' },
  en: { title: 'Please wait', desc: 'No ad is available right now.\nYour reward is coming shortly.', wait: (s: number) => `Reward in ${s}s`, get: 'Get Reward', close: 'Close without reward' },
};

export default function AdOverlay({ isOpen, onClose, onReward, lang = 'ko' }: AdOverlayProps) {
  const [timeLeft, setTimeLeft] = useState(WAIT_SEC);
  const tx = TEXT[lang] || TEXT.ko;

  useEffect(() => {
    if (!isOpen) { setTimeLeft(WAIT_SEC); return; }
    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) { clearInterval(timer); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[200] bg-black flex flex-col items-center justify-center animate-in fade-in">
      <div className="text-center space-y-4 flex flex-col items-center px-6">
        <h2 className="text-2xl font-black text-[#FF9900] italic uppercase">{tx.title}</h2>
        <p className="text-zinc-300 text-sm whitespace-pre-line">{tx.desc}</p>

        <div className="w-[200px] h-2 bg-zinc-800 rounded-full overflow-hidden mt-4 mx-auto">
          <div
            className="h-full bg-[#FF9900] transition-all duration-1000 ease-linear"
            style={{ width: `${((WAIT_SEC - timeLeft) / WAIT_SEC) * 100}%` }}
          />
        </div>

        {timeLeft === 0 ? (
          <button
            onClick={() => { onReward(); onClose(); }}
            className="mt-4 bg-[#FF9900] text-black font-black px-8 py-3 rounded-2xl active:scale-95"
          >
            {tx.get}
          </button>
        ) : (
          <div className="mt-4 h-12 flex items-center text-zinc-500 font-bold text-sm">{tx.wait(timeLeft)}</div>
        )}
      </div>

      <button onClick={onClose} className="absolute bottom-10 text-zinc-600 text-xs underline">
        {tx.close}
      </button>
    </div>
  );
}

// 광고를 불러오는 동안(최대 몇 초) 보여 주는 안내
export function AdLoading({ isOpen, lang = 'ko' }: { isOpen: boolean; lang?: 'ko' | 'en' }) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[190] bg-black/70 flex items-center justify-center animate-in fade-in">
      <p className="text-[#FF9900] font-black text-sm animate-pulse">
        {lang === 'en' ? 'Loading ad...' : '광고 불러오는 중...'}
      </p>
    </div>
  );
}
