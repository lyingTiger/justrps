import type { TFunction } from '../types';

const MODES = ['WIN MODE', 'DRAW MODE', 'LOSE MODE', 'SHUFFLE MODE', 'EXPERT MODE'];

// 모드 선택 화면 (모드 라디오, 혼자/멀티/최고기록부터/저장부터 시작)
interface ModeSelectScreenProps {
  t: TFunction;
  selectedOption: string;
  onSelectMode: (mode: string) => void;
  onBack: () => void;
  onStartSingle: () => void;
  onStartMulti: () => void;
  onPlayFromBest: () => void;
  onLoadGame: () => void;
}

export default function ModeSelectScreen({
  t, selectedOption, onSelectMode, onBack, onStartSingle, onStartMulti, onPlayFromBest, onLoadGame,
}: ModeSelectScreenProps) {
  return (
    <div className="w-full max-w-[360px] flex flex-col items-center mt-4 gap-3 px-4 pb-15">
      <div className="w-full flex justify-end mb-0">
        <button
          onClick={onBack}
          className="px-4 py-1 bg-zinc-900 text-white text-[10px] font-black uppercase border border-zinc-800 rounded-[10px] transition-all hover:bg-[#FF9900] hover:text-black hover:border-[#FF9900] hover:shadow-[0_0_15px_rgba(255,153,0,0.5)] active:bg-[#FF9900] active:text-black active:border-[#FF9900] active:scale-95"
        >
          {t('modeSelect', 'btn_back')}
        </button>
      </div>
      <p className="w-full text-left text-base font-black text-[#ffcc33] uppercase ml-1">{t('modeSelect', 'title_select_mode')}</p>
      <div className="flex flex-col gap-3 bg-zinc-900/50 p-4 rounded-xl border border-zinc-800 w-full mt-0">
        {MODES.map(opt => (
          <label key={opt} className="flex items-center gap-2 cursor-pointer text-[14px] font-bold">
            <input type="radio" checked={selectedOption === opt} onChange={() => onSelectMode(opt)} className="accent-[#FF9900]" />
            <span className={selectedOption === opt ? 'text-[#FF9900]' : 'text-zinc-500'}>
              {t('modeSelect', `mode_${opt.split(' ')[0].toLowerCase()}`)}
            </span>
          </label>
        ))}
      </div>

      <p className="w-full text-left text-base font-black text-[#ffcc33] uppercase ml-1 mt-4">
        {t('modeSelect', 'title_start_with')}
      </p>

      <button
        onClick={onStartSingle}
        className="w-full h-14 rounded-md font-bold text-lg uppercase tracking-widest transition-all bg-zinc-800 text-white border border-zinc-600 hover:bg-[#3399cc] hover:text-black hover:border-[#3399cc] hover:shadow-[0_0_15px_rgba(59,130,246,0.5)] active:bg-[#3399cc] active:text-black active:border-[#3399cc] active:scale-95"
      >
        {t('modeSelect', 'btn_single')}
      </button>

      <button
        onClick={onStartMulti}
        className="w-full h-14 rounded-md font-bold text-lg uppercase tracking-widest transition-all bg-zinc-800 text-white border border-zinc-600 hover:bg-[#66cc33] hover:text-black hover:border-[#66cc33] hover:shadow-[0_0_15px_rgba(255,153,0,0.5)] active:bg-[#66cc33] active:text-black active:border-[#66cc33] active:scale-95"
      >
        {t('modeSelect', 'btn_multi')}
      </button>

      <button
        onClick={onPlayFromBest}
        className="w-full h-14 rounded-md font-bold text-lg uppercase tracking-widest transition-all bg-zinc-800 text-white border border-zinc-600  hover:bg-[#ff3366] hover:text-black hover:border-[#ff3366] hover:shadow-[0_0_15px_rgba(255,153,0,0.5)] active:bg-[#ff3366] active:text-black active:border-[#ff3366] active:scale-95"
      >
        {t('modeSelect', 'btn_play_from_best')}
      </button>

      <button
        onClick={onLoadGame}
        className="w-full h-14 rounded-md font-bold text-lg uppercase tracking-widest transition-all bg-zinc-800 text-white border border-zinc-600 hover:bg-[#ff9933] hover:text-black hover:border-[#ff9933] hover:shadow-[0_0_15px_rgba(255,51,102,0.4)] active:bg-[#ff9933] active:text-black active:scale-95"
      >
        {t('modeSelect', 'btn_play_from_save')}
      </button>
    </div>
  );
}
