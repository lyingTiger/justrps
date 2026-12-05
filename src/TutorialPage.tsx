import React from 'react';

interface TutorialPageProps {
  onBack: () => void;
  dailyCoinCap: number; // game_configs.daily_coin_cap
}

export default function TutorialPage({ onBack, dailyCoinCap }: TutorialPageProps) {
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
          Back
        </button>
      </div>

      {/* 단계별 가이드 영역 (커스텀 스크롤바 적용됨) */}
      <div className="w-full overflow-y-auto custom-scrollbar pr-2 mt-4 max-h-[60vh]">
        
        {/* --- 01 단계: 기억하기 --- */}
        <div className="flex flex-col items-center text-center space-y-3 animate-in slide-in-from-top duration-700">
          <h4 className={`${titleStyle} text-white`}>
            <span className="text-[#FF9900] mr-2">01</span>AI가 제시하는 손의 "순서"를 기억하세요.
          </h4>
          <p className={descStyle}>라운드마다 한 문제씩 늘어납니다.</p>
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
            <span className="text-[#FF9900] mr-2">02</span>"순서"를 외우고 버튼 클릭
          </h4>
          <p className={descStyle}>제시된 문제의 순서를 외우고 버튼을 클릭하세요.</p>
          <div className="px-8 py-2.5 bg-zinc-900 rounded-full border border-[#ffcc33]/50 text-[#ffcc33] text-xs font-black uppercase italic animate-pulse shadow-[0_0_20px_rgba(255,153,0,0.15)]">
            "ok, 기억완료!"
          </div>
          
        </div>

        {divider}

        {/* --- 03 단계: 대응하기 --- */}
        <div className="flex flex-col items-center text-center space-y-3 animate-in slide-in-from-bottom duration-700 delay-500 pb-2">
          <h4 className={`${titleStyle} text-white`}>
            <span className="text-[#FF9900] mr-2">03</span>기억한 "순서"대로 조건에 맞게 "순서"대로 클릭
          </h4>
          <div className="space-y-0.5">
            <p className={descStyle}>모드와 조건을 확인하며 플레이하세요.</p>
            <p className="text-[#FF9900] text-xs font-black uppercase italic">(예: 승리모드, 3승)</p>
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
            <span className="text-[#FF9900] mr-2">04</span>맞힐 때마다 코인 1개
          </h4>
          <div className="space-y-0.5">
            <p className={descStyle}>게임으로 받는 코인은 하루 최대</p>
            <p className="text-[#FF9900] text-xs font-black uppercase italic">{dailyCoinCap.toLocaleString()} 코인 (매일 자정 초기화)</p>
            <p className={`${descStyle} pt-2`}>AI 기록은 인정되지 않습니다.</p>
          </div>
          <img src="/images/coin.png" alt="coin" className="w-10 h-10 object-contain mt-1" />
        </div>
      </div>
    </div>
  );
}