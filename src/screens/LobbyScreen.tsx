import type { LobbyStats, TFunction } from '../types';

type LobbyTarget = 'modeSelect' | 'ranking' | 'shop' | 'tutorial';

// 로비 화면 (공유 버튼, 메뉴 버튼, 내 통계)
interface LobbyScreenProps {
  t: TFunction;
  stats: LobbyStats;
  onShare: () => void;
  onNavigate: (target: LobbyTarget) => void;
  playClickSound: () => void;
}

const MENU_BUTTON_CLASS = "w-full h-14 rounded-md font-bold text-lg uppercase tracking-widest transition-all bg-zinc-900 text-white border border-zinc-800 hover:bg-[#FF9900] hover:text-black hover:border-[#FF9900] hover:shadow-[0_0_15px_rgba(255,153,0,0.5)] active:bg-[#FF9900] active:text-black active:border-[#FF9900] active:scale-95";

const MENU: { target: LobbyTarget; labelKey: string }[] = [
  { target: 'tutorial', labelKey: 'btn_tutorial' },
  { target: 'ranking', labelKey: 'btn_ranking' },
  { target: 'shop', labelKey: 'btn_inventory' },
  { target: 'modeSelect', labelKey: 'btn_play' },
];

export default function LobbyScreen({ t, stats, onShare, onNavigate, playClickSound }: LobbyScreenProps) {
  return (
    <div className="w-full max-w-[360px] flex flex-col items-center mt-4 space-y-3 px-4 pb-10">
        <div className="w-full flex justify-end mb-0">
          <button
            onClick={() => { playClickSound(); onShare(); }}
            className="px-4 py-1 bg-zinc-800 text-white text-[10px] font-black uppercase rounded-xl hover:bg-[#ffcc33] hover:text-black active:scale-95 transition-all border border-zinc-700 active:bg-[#ffcc33] active:text-black"
          >
            {t('lobby', 'btn_share')}
          </button>
        </div>
       <div className="flex gap-3 mb-12 mt-10 ">
         {['rock', 'paper', 'scissor'].map(img => <div key={img} className="w-16 h-16 rounded-2xl bg-zinc-900 border border-zinc-800  shadow-xl"><img src={`/images/${img}.png`} className="w-full h-full object-cover" /></div>)}
       </div>
       <div className="w-full flex flex-col gap-3">
         {MENU.map(({ target, labelKey }) => (
           <button key={target} onClick={() => onNavigate(target)} className={MENU_BUTTON_CLASS}>
             {t('lobby', labelKey)}
           </button>
         ))}
       </div>

       {/* 내 통계 */}
       <div className="mt-10 p-6 rounded-3xl  shadow-xl w-full text-center">
          <div className="grid grid-cols-3 w-full mb-1">
            <p className="text-[10px] text-zinc-500 uppercase font-bold">{t('lobby', 'stats_total_play')}</p>
            <p className="text-[10px] text-zinc-500 uppercase font-bold">{t('lobby', 'stats_win_rate')}</p>
            <p className="text-[10px] text-zinc-500 uppercase font-bold">{t('lobby', 'stats_best_rank')}</p>
          </div>
          <div className="grid grid-cols-3 w-full mb-1 items-center font-mono">
            <p className="text-2xl font-bold">{stats.total_games}</p>
            <p className="text-2xl font-bold text-green-400">{stats.multi_win_rate > 0 ? `${stats.multi_win_rate}%` : '-'}</p>
            <p className="text-2xl font-bold text-[#FF9900]">#{stats.best_rank > 0 ? stats.best_rank : '-'}</p>
          </div>
          <div className="grid grid-cols-3 w-full"><div /><div /><p className="text-[10px] text-white uppercase font-bold">{stats.best_mode ? t('ranking', stats.best_mode.split(' ')[0]) : ''}</p></div>
       </div>
    </div>
  );
}
