import type { Lang, MsgPopupState, TFunction } from '../types';
import { DAILY_GIFT_CYCLE, DAILY_GIFT_IMG } from '../constants/dailyGift';

// 시스템 알림 팝업 (일반 알림, 확인/취소, 이어하기, 세이브 불러오기, 출석 보상)
interface MessagePopupProps {
  t: TFunction;
  lang: Lang;
  popup: MsgPopupState;
  canClick: boolean;
  onClose: () => void;
  playClickSound: () => void;
}

export default function MessagePopup({ t, lang, popup, canClick, onClose, playClickSound }: MessagePopupProps) {
  if (!popup.isOpen) return null;

  const isDailyGift = popup.title === t('popup', 'daily_reward_title');
  const isSaveLoad = popup.title === t('popup', 'msg_save_load_title');
  // 확인 + 취소 두 버튼을 보여주는 선택 팝업인지
  const isChoice = !!popup.onConfirm && !isDailyGift;

  // 세이브 불러오기 팝업 desc 형식: "모드\n저장기록A@@@저장기록B\n최고기록A@@@최고기록B###금액"
  const saveLines = isSaveLoad ? popup.desc.split('###')[0].split('\n') : [];
  // 이어하기(최고 기록부터) 팝업 desc 형식: "설명###금액" (설명이 없으면 금액만)
  const isContinue = popup.title === t('popup', 'msg_continue_title');
  const continueInfo = isContinue && popup.desc.includes('###') ? popup.desc.split('###')[0] : t('popup', 'msg_best_record_info');
  const mainText = (isSaveLoad || (isContinue && popup.desc.includes('###'))) ? popup.desc.split('###')[1] : popup.desc;

  return (
    // 전체 화면 배경: 뒷배경을 어둡고 흐리게
    <div className="fixed inset-0 z-[400] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">

      {/* 모달 본체 */}
      <div className="w-full max-w-[280px] bg-zinc-900 border-2 border-[#FF9900] rounded-[40px] p-8 flex flex-col items-center text-center shadow-[0_0_50px_rgba(255,153,0,0.2)] animate-in zoom-in-95 duration-200">

        <h3 className="text-3xl font-black text-white italic uppercase tracking-tighter mb-3">
          {popup.title}
        </h3>

        {/* 이어하기·광고 팝업일 때만 보조 텍스트 */}
        {(popup.title === t('popup', 'msg_continue_title') || popup.title === t('popup', 'msg_ad_start_title')) && (
          <p className="text-base font-bold text-zinc-500 uppercase tracking-tight mb-6">
            {isContinue ? continueInfo : t('popup', 'msg_best_record_info')}
          </p>
        )}

        {/* 세이브 불러오기 팝업 전용 레이아웃 */}
        {isSaveLoad && (
          <>
            <p className="text-base font-bold text-zinc-500 uppercase tracking-tight mb-10 whitespace-pre-line">
              {t('popup', 'load_game_info')}
            </p>

            <div className="text-base font-black italic uppercase tracking-tight mb-10 whitespace-pre-line leading-tight">
              {/* 모드 이름 */}
              <span className="text-[#FF9900] text-[18px] block mb-2 underline decoration-zinc-700">
                {saveLines[0]}
              </span>

              <div className="flex flex-col gap-1.5 ">

                {/* 저장 기록 */}
                  <div className="flex flex-col items-center">
                    <span className="text-white">
                      {saveLines[1].split('@@@')[0]}
                    </span>
                    <span className="text-white">
                      {saveLines[1].split('@@@')[1]}
                    </span>
                  </div>

                {/* 최고 기록 */}
                <div className="flex flex-col items-center  opacity-40">
                  <span className="text-white">
                    {saveLines[2].split('@@@')[0]}
                  </span>
                  <span className="text-white ">
                    {saveLines[2].split('@@@')[1]}
                  </span>
                </div>

              </div>
            </div>
          </>
        )}

        {/* 출석 보상: 연속 출석 일수 + 7일 주기 진행 (오늘 칸 강조) */}
        {isDailyGift && popup.dailyGift && (
          <>
            <p className="text-base font-black text-[#FF9900] italic uppercase tracking-tight mb-4">
              {t('popup', 'daily_streak').replace('{{n}}', String(popup.dailyGift.streak))}
            </p>
            <div className="grid grid-cols-7 gap-1 w-full mb-6">
              {DAILY_GIFT_CYCLE.map((g, i) => {
                const dayNum = i + 1;
                const isToday = dayNum === popup.dailyGift!.day;
                const isPast = dayNum < popup.dailyGift!.day;
                const img = DAILY_GIFT_IMG[g.item];
                return (
                  <div
                    key={dayNum}
                    className={`relative flex flex-col items-center justify-center rounded-lg py-1 border
                      ${isToday ? 'border-[#FF9900] bg-[#FF9900]/20' : 'border-zinc-700 bg-zinc-800/60'}
                      ${isPast ? 'opacity-30' : ''}`}
                  >
                    <span className={`text-[8px] font-black ${isToday ? 'text-[#FF9900]' : 'text-zinc-500'}`}>
                      {isToday ? t('popup', 'daily_today') : `D${dayNum}`}
                    </span>
                    {img
                      ? <img src={`/images/${img}`} alt={g.item} className="w-6 h-6 object-contain" />
                      : <span className="h-6 flex items-center text-[7px] font-black text-[#ffcc33] leading-none">{t('shop', g.item.toUpperCase())}</span>}
                    {g.count > 1 && (
                      <span className="text-[8px] font-black text-white leading-none">×{g.count}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* 메인 설명 및 코인 아이콘 */}
        <div className="flex items-center justify-center gap-3 mb-10">
          {((popup.title === t('popup', 'msg_continue_title')) ||
            (isSaveLoad && !popup.desc.includes(t('popup', 'msg_save_load_free')))) && (
            <img src="/images/coin.png" alt="coin" className="w-6 h-6 object-contain" />
          )}

          <p className="text-2xl text-zinc-300 font-black italic uppercase tracking-tighter whitespace-pre-line">
            {/* 세이브 팝업일 때는 구분자 뒤의 금액만 출력 */}
            {mainText}
          </p>
        </div>

        {/* 하단 버튼 */}
        <div className="flex gap-3 w-full">

          {/* 왼쪽 '확인' 버튼: 선택 팝업에서만 */}
          {isChoice && (
            <button
              onClick={() => { if(canClick) { playClickSound(); popup.onConfirm?.(); } }}
              disabled={!canClick}
              className={`flex-1 h-10 rounded-2xl font-bold text-sm uppercase tracking-widest transition-all bg-zinc-800 text-white border border-zinc-600
                ${canClick ? "hover:bg-[#FF9900] hover:text-black hover:border-[#FF9900] active:scale-90" : "opacity-50"}`}
            >
              {t('settings', 'confirm')}
            </button>
          )}

          {/* 오른쪽 버튼:
              1. 일반 팝업: '확인' (닫기)
              2. 출석 보상: '확인' (onConfirm 실행 = 수령)
              3. 선택 팝업: '취소' (닫기)
          */}
          <button
            onClick={() => {
              if(canClick) {
                playClickSound();
                if (isDailyGift) {
                  popup.onConfirm?.();
                } else {
                  onClose();
                }
              }
            }}
            disabled={!canClick}
            className={`flex-1 h-10 rounded-2xl font-bold text-sm uppercase tracking-widest transition-all border border-zinc-600 hover:bg-[#FF9900] hover:text-black hover:border-[#FF9900] active:scale-90
              ${isChoice
                ? "bg-zinc-800 text-white" // 선택 팝업의 '취소' 스타일
                : "w-full bg-[#FF9900] text-black" // 단독 '확인' 스타일
              }
              ${canClick ? "hover:opacity-90 active:scale-95" : "opacity-50"}`}
          >
            {isChoice ? t('settings', 'cancel') : t('settings', 'confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
