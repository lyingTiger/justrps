import React from 'react';

interface TutorialPageProps {
  onBack: () => void;
  dailyCoinCap: number; // game_configs.daily_coin_cap
  lang: 'en' | 'ko';
  backLabel: string;
}

// 게임 방법 문구 (한국어/영어)
const TEXT = {
  ko: {
    s1: '화면에 나오는 손의 "순서"를 기억하세요.',
    s1d: '라운드마다 한 개씩 늘어납니다.',
    s2: '다 외웠으면 버튼을 누르세요',
    s2d: '버튼을 누르면 문제가 가려집니다.',
    s2b: 'OK! 기억 완료!',
    s3: '조건에 맞는 손을 "순서"대로 누르세요',
    s3d: '모드와 조건을 확인하며 플레이하세요.',
    s3e: '(예: 승리 모드, 3승 → 이기는 손 3개)',
    s4: '맞힐 때마다 코인 1개',
    s4d: '게임으로 받는 코인은 하루 최대',
    s4c: (n: string) => `${n} 코인 (매일 자정 초기화)`,
    s4w: '매크로·자동 입력 기록은 인정되지 않습니다.',
  },
  en: {
    s1: 'Remember the "order" of the hands shown.',
    s1d: 'One more hand is added every round.',
    s2: 'Press the button when you are ready',
    s2d: 'The hands are hidden once you press it.',
    s2b: 'OK, I got it',
    s3: 'Press the matching hands in "order"',
    s3d: 'Check the mode and the goal while playing.',
    s3e: '(e.g. WIN mode, 3 WIN → 3 winning hands)',
    s4: '1 coin for every correct answer',
    s4d: 'Coins from games are limited to',
    s4c: (n: string) => `${n} coins a day (resets at midnight KST)`,
    s4w: 'Records made with macros or bots are not accepted.',
  },
};

export default function TutorialPage({ onBack, dailyCoinCap, lang, backLabel }: TutorialPageProps) {
  const T = TEXT[lang] ?? TEXT.ko;
  // 공통 스타일 정의
  const titleStyle = "text-sm font-black uppercase italic tracking-tight";
  const descStyle = `${titleStyle} text-zinc-500`; 
  const divider = <div className="w-full h-[1px] bg-zinc-700 my-6" />; 

  return (
    <div className="w-full max-w-[360px] flex flex-col items-center mt-4 animate-in fade-in duration-700 font-sans">

      <div className="w-full flex justify-end mb-0">
        <button onClick={onBack}
            className="px-4 py-1 bg-zinc-900 text-white text-[10px] font-black uppercase border border-zinc-800 rounded-[10px] transition-all hover:bg-[#FF9900] hover:text-black hover:border-[#FF9900] hover:shadow-[0_0_15px_rgba(255,153,0,0.5)] active:bg-[#FF9900] active:text-black active:border-[#FF9900] active:scale-95"
        >
          {backLabel}
        </button>
      </div>

      {/* 단계별 가이드 영역 (커스텀 스크롤바 적용됨) */}
      <div className="w-full overflow-y-auto custom-scrollbar pr-2 mt-4 max-h-[60vh]">
        
        {/* --- 01 단계: 기억하기 --- */}
        <div className="flex flex-col items-center text-center space-y-3 animate-in slide-in-from-top duration-700">
          <h4 className={`${titleStyle} text-white`}>
            <span className="text-[#FF9900] mr-2">01</span>{T.s1}
          </h4>
          <p className={descStyle}>{T.s1d}</p>
          <div className="flex gap-2 mt-1">
            {['rock', 'paper', 'scissor'].map(hand => (
              <div key={hand} className="w-12 h-12  p-2">
                {/* [UPDATE] opacity-30 -> opacity-90 으로 변경하여 밝게 표시 */}
                <img src={`/images/${hand}.png`} className="w-full h-full object-contain opacity-100" />
              </div>
            ))}
          </div>
        </div>

        {divider}

        {/* --- 02 단계: I GOT IT 클릭 --- */}
        <div className="flex flex-col items-center text-center space-y-4 animate-in zoom-in duration-500 delay-300">
          <h4 className={`${titleStyle} text-white`}>
            <span className="text-[#FF9900] mr-2">02</span>{T.s2}
          </h4>
          <p className={descStyle}>{T.s2d}</p>
          <div className="px-8 py-2.5 bg-zinc-900 rounded-full border border-[#ffcc33]/50 text-[#ffcc33] text-xs font-black uppercase italic animate-pulse shadow-[0_0_20px_rgba(255,153,0,0.15)]">
            {T.s2b}
          </div>
          
        </div>

        {divider}

        {/* --- 03 단계: 대응하기 --- */}
        <div className="flex flex-col items-center text-center space-y-3 animate-in slide-in-from-bottom duration-700 delay-500 pb-2">
          <h4 className={`${titleStyle} text-white`}>
            <span className="text-[#FF9900] mr-2">03</span>{T.s3}
          </h4>
          <div className="space-y-0.5">
            <p className={descStyle}>{T.s3d}</p>
            <p className="text-[#FF9900] text-xs font-black uppercase italic">{T.s3e}</p>
          </div>
          <div className="flex gap-2 mt-1">
            {['paper', 'scissor', 'rock'].map(hand => (
              <div key={hand} className="w-12 h-12 bg-zinc-900 border border-[#FF9900] rounded-2xl p-2 shadow-[0_0_15px_rgba(255,153,0,0.2)]">
                <img src={`/images/${hand}.png`} className="w-full h-full object-contain" />
              </div>
            ))}
          </div>
        </div>

        {divider}

        {/* --- 04 단계: 코인 --- */}
        <div className="flex flex-col items-center text-center space-y-3 pb-2">
          <h4 className={`${titleStyle} text-white`}>
            <span className="text-[#FF9900] mr-2">04</span>{T.s4}
          </h4>
          <div className="space-y-0.5">
            <p className={descStyle}>{T.s4d}</p>
            <p className="text-[#FF9900] text-xs font-black uppercase italic">{T.s4c(dailyCoinCap.toLocaleString())}</p>
            <p className={`${descStyle} pt-2`}>{T.s4w}</p>
          </div>
          <img src="/images/coin.png" alt="coin" className="w-10 h-10 object-contain mt-1" />
        </div>
      </div>
    </div>
  );
}