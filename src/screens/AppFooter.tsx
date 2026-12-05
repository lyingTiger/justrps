import type { TFunction, View } from '../types';

// 웹 전용 푸터 (게임 중에는 App에서 숨김)
interface AppFooterProps {
  t: TFunction;
  onNavigate: (view: Extract<View, 'terms' | 'privacy' | 'info'>) => void;
  playClickSound: () => void;
}

export default function AppFooter({ t, onNavigate, playClickSound }: AppFooterProps) {
  return (
    <footer className="w-full py-10 bg-black border-t border-zinc-800 flex flex-col items-center justify-center gap-3 flex-none">
      <div className="max-w-[360px] w-full text-center px-6">
        <p className="text-zinc-500 text-[10px] font-black uppercase tracking-[0.2em] mb-4">
          © 2026 just RPS. All Rights Reserved.
        </p>
        <div className="flex justify-center gap-6 text-zinc-500 font-bold uppercase tracking-widest mb-4">
          <button onClick={() => { playClickSound(); onNavigate('terms'); }} className="text-[12px] hover:text-white transition-colors">
            {t('footer', 'terms') || 'Terms'}
          </button>
          <button onClick={() => { playClickSound(); onNavigate('privacy'); }} className="text-[12px] hover:text-white transition-colors">
            {t('footer', 'privacy') || 'Privacy'}
          </button>
          <button onClick={() => { playClickSound(); onNavigate('info'); }} className="text-[12px] hover:text-white transition-colors">
            {t('footer', 'contact') || 'Contact'}
          </button>
        </div>
        <p className="text-zinc-500 text-[12px] font-mono tracking-tighter opacity-100">
          Powered by 2H soft
        </p>
      </div>
    </footer>
  );
}
