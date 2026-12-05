import type { TFunction } from '../types';

// 이용약관 / 개인정보처리방침 공용 화면
interface LegalScreenProps {
  t: TFunction;
  kind: 'terms' | 'privacy';
  onBack: () => void;
}

export default function LegalScreen({ t, kind, onBack }: LegalScreenProps) {
  return (
    <div className="w-full max-w-[340px] flex flex-col items-center mt-6 px-4 animate-in fade-in slide-in-from-bottom-5 duration-300">
      <div className="w-full flex justify-between items-center mb-6">
        <h2 className="text-xl font-black text-[#FF9900] italic uppercase tracking-tighter">
          {t('legal', kind === 'terms' ? 'terms_title' : 'privacy_title')}
        </h2>
        <button
          onClick={onBack}
          className="px-4 py-1 bg-zinc-900 text-white text-[10px] font-black uppercase border border-zinc-800 rounded-[10px] hover:bg-zinc-800 transition-all"
        >
          {t('modeSelect', 'btn_back')}
        </button>
      </div>

      <div className="w-full bg-zinc-900/50 border border-zinc-800 rounded-[24px] p-5 h-[50vh] overflow-y-auto custom-scrollbar">
        <p className="text-zinc-400 text-[11px] leading-relaxed whitespace-pre-line font-medium">
          {t('legal', kind === 'terms' ? 'terms_content' : 'privacy_content')}
        </p>
      </div>

      <p className="mt-4 text-zinc-600 text-[9px] font-bold uppercase tracking-widest italic">
        Last Updated: 2026.02.18
      </p>
    </div>
  );
}
