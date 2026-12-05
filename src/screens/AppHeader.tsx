import type { TFunction } from '../types';

// 상단 헤더 (설정 메뉴, 로고, 방문자 수, 닉네임 메뉴, 코인)
interface AppHeaderProps {
  t: TFunction;
  isSettingsMenuOpen: boolean;
  onToggleSettingsMenu: () => void;
  isUserMenuOpen: boolean;
  onToggleUserMenu: () => void;
  onOpenSettings: () => void;
  onOpenInfo: () => void;
  onLogoClick: () => void;
  onLogout: () => void;
  isAdmin: boolean;
  visitorStats: { today: number; total: number };
  userNickname: string;
  userCoins: number;
  playClickSound: () => void;
}

export default function AppHeader({
  t, isSettingsMenuOpen, onToggleSettingsMenu, isUserMenuOpen, onToggleUserMenu,
  onOpenSettings, onOpenInfo, onLogoClick, onLogout, isAdmin, visitorStats, userNickname, userCoins, playClickSound,
}: AppHeaderProps) {
  return (
    <header className="w-full h-14 border-b border-zinc-800 bg-black sticky top-0 z-50 flex-none animate-in fade-in duration-300">
      <div className="max-w-[800px] w-full mx-auto px-6 pt-3 pb-2 flex justify-between items-center">

        <div className="flex items-center gap-1">
          <div className="relative">
            <button
              onClick={(e) => { e.stopPropagation(); playClickSound(); onToggleSettingsMenu(); }}
              className="w-5 h-5 flex items-center justify-center transition-transform active:scale-90 -ml-2"
            >
              <img src="/images/menu.png" alt="Settings" className={`w-full h-full object-contain transition-opacity ${isSettingsMenuOpen ? 'opacity-100' : 'opacity-50 hover:opacity-100'}`} />
            </button>
            {isSettingsMenuOpen && (
              <div className="absolute left-0 mt-3 w-30 bg-zinc-900 border border-zinc-800 rounded-lg py-0 z-[100] shadow-2xl">
                <button onClick={onOpenSettings} className="w-full text-left px-4 py-2 text-xs hover:bg-zinc-800 font-bold uppercase">{t('settings', 'language')}</button>
                <button onClick={onOpenInfo} className="w-full text-left px-4 py-2 text-xs hover:bg-zinc-800 font-bold uppercase text-zinc-300 hover:text-white">{t('settings', 'game_info')}</button>
                {/* 관리자 전용, PC(넓은 화면)에서만 */}
                {isAdmin && (
                  <a href="/dashboard" target="_blank" rel="noopener" onClick={() => playClickSound()}
                     className="hidden lg:block w-full text-left px-4 py-2 text-xs hover:bg-zinc-800 font-bold uppercase text-[#0099CC] hover:text-white whitespace-nowrap">DASHBOARD</a>
                )}
              </div>
            )}
          </div>

          {/* 로고 */}
          <h2 className="ml-2 text-2xl font-bold tracking-tighter cursor-pointer uppercase italic leading-none"
              onClick={onLogoClick}>
            <span className="text-[#FF9900]">just</span> <span className="text-[#0099CC]">R</span><span className="text-[#66CC00]">P</span><span className="text-[#FF0066]">S</span>
          </h2>

          {/* 방문자 통계 */}
          <div className="ml-3 pb-0.5 select-none leading-none mt-2">
            <span className="text-[10px] text-zinc-500 font-mono font-bold tracking-tighter">
              {visitorStats.today.toLocaleString()} / {visitorStats.total.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-5 mt-1">
          <div className="relative">
            <button onClick={(e) => { e.stopPropagation(); playClickSound(); onToggleUserMenu(); }} className="font-bold text-sm tracking-tight text-zinc-300 hover:text-white transition-colors">
              {userNickname.length > 10 ? userNickname.substring(0, 10) + '...' : userNickname}
            </button>
            {isUserMenuOpen && (
              <div className="absolute left-0 mt-2 w-24 bg-zinc-900 border border-zinc-800 rounded-lg py-0 z-[100] shadow-2xl">
                <button onClick={() => { playClickSound(); onLogout(); }} className="w-full text-left px-4 py-2 text-xs text-red-500 font-bold hover:bg-zinc-800 uppercase">Logout</button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 ml-1">
            <img src="/images/coin.png" alt="coin" className="w-4 h-4 object-contain" />
            <span className="text-[#FF9900] font-bold text-sm tracking-tighter font-mono">{userCoins.toLocaleString()}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
