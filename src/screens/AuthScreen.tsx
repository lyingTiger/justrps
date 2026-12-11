import { useState, type FormEvent } from 'react';
import type { Lang, TFunction } from '../types';
import LegalScreen from './LegalScreen';

// 로그인하지 않은 유저에게 보이는 시작 화면 (로그인 / 회원가입 / 언어 선택)
interface AuthScreenProps {
  t: TFunction;
  lang: Lang;
  onLanguageChange: (lang: Lang) => void;
  isSignUpMode: boolean;
  onToggleSignUpMode: () => void;
  email: string;
  setEmail: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  username: string;
  setUsername: (v: string) => void;
  referrerName: string;
  setReferrerName: (v: string) => void;
  loading: boolean;
  onSubmit: (e: FormEvent) => void;
  onGoogleLogin: () => void;
  onKakaoLogin: () => void;
  onGuestLogin: () => void;
  playClickSound: () => void;
}

export default function AuthScreen({
  t, lang, onLanguageChange, isSignUpMode, onToggleSignUpMode,
  email, setEmail, password, setPassword, username, setUsername, referrerName, setReferrerName,
  loading, onSubmit, onGoogleLogin, onKakaoLogin, onGuestLogin, playClickSound,
}: AuthScreenProps) {
  // 가입 안내의 약관·개인정보처리방침 링크를 누르면 이 화면 위에 띄움
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);
  const legalLink = (kind: 'terms' | 'privacy') => (
    <button type="button" onClick={() => { playClickSound(); setLegal(kind); }} className="underline text-[11px] font-bold text-zinc-300 hover:text-[#FF9900]">
      {t('footer', kind)}
    </button>
  );

  return (
    <div className="min-h-screen bg-black flex items-start justify-center pt-20">
      {legal && (
        <div className="fixed inset-0 z-[200] bg-black flex justify-center overflow-y-auto pt-6">
          <LegalScreen t={t} kind={legal} onBack={() => { playClickSound(); setLegal(null); }} />
        </div>
      )}
      <div className="w-full max-w-[320px]">
        <h1 className="text-5xl font-black mb-8 text-center italic tracking-tighter uppercase">
          <span className="text-[#FF9900]">just</span> <span className="text-[#0099CC]">R</span><span className="text-[#66CC00]">P</span><span className="text-[#FF0066]">S</span>
        </h1>

        <form onSubmit={onSubmit} className="space-y-2">
          {/* 이메일 */}
          <input type="email" placeholder={t('main', 'email_placeholder')} value={email} onChange={(e) => setEmail(e.target.value)}
          className="mt-10 w-full h-12 bg-zinc-900 border border-zinc-800 rounded-lg px-4 text-white outline-none font-bold" required />

          {/* 닉네임 (회원가입 시) */}
          {isSignUpMode && <input type="text" placeholder={t('main', 'nickname_placeholder')} value={username} onChange={(e) => setUsername(e.target.value)}
          className="w-full h-12 bg-zinc-900 border border-zinc-800 rounded-lg px-4 text-white outline-none font-bold" required />}

          {/* 비밀번호 */}
          <input type="password" placeholder={t('main', 'password_placeholder')} value={password} onChange={(e) => setPassword(e.target.value)}
          className="w-full h-12 bg-zinc-900 border border-zinc-800 rounded-lg px-4 text-white outline-none font-bold " required />

          {/* 추천 코드 입력창 (회원가입 시) */}
          {isSignUpMode && (
            <input
              type="text"
              placeholder={t('main', 'referral_placeholder')}
              value={referrerName}
              maxLength={6}
              onChange={(e) => setReferrerName(e.target.value.toUpperCase())}
              className="w-full h-12 bg-zinc-900 border border-zinc-800 rounded-lg px-4 text-[#FFcc33] outline-none font-bold placeholder:text-zinc-600 focus:border-[#FF9900]/50 transition-all"
            />
          )}

          <button
            type="submit"
            onClick={() => playClickSound()}
            className="mt-4 w-full h-12 bg-[#FF9900] text-black font-black text-lg rounded-xl uppercase active:scale-95 transition-all shadow-[0_5px_15px_rgba(255,153,0,0.3)]"
          >
            {loading ? t('main', 'loading_wait') : (isSignUpMode ? t('main', 'join_btn') : t('main','login_btn'))}
          </button>

          {/* 가입 시 약관 동의 안내 */}
          {isSignUpMode && (
            <p className="pt-1 text-center text-[11px] leading-relaxed text-zinc-500 break-keep">
              {lang === 'ko'
                ? <>{t('main', 'agree_notice')} {legalLink('terms')} {t('main', 'agree_and')} {legalLink('privacy')}{t('main', 'agree_suffix')}</>
                : <>{t('main', 'agree_notice')} {legalLink('terms')} {t('main', 'agree_and')} {legalLink('privacy')}.</>}
            </p>
          )}
        </form>

        <div className="flex items-center gap-2 my-2"></div>
        <button
          type="button"
          onClick={() => { playClickSound(); onGoogleLogin(); }}
          className="w-full h-12 bg-white text-black font-black text-lg rounded-xl uppercase active:scale-95 transition-all flex items-center justify-center gap-3 -mt-2"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path d="M23.52 12.29C23.52 11.43 23.45 10.61 23.31 9.82H12V14.45H18.45C18.17 15.93 17.31 17.18 16.03 18.04V21.03H19.9C22.16 18.95 23.52 15.89 23.52 12.29Z" fill="#4285F4"/><path d="M12 24C15.24 24 17.96 22.92 19.9 21.03L16.03 18.04C14.95 18.76 13.58 19.18 12 19.18C8.88 19.18 6.23 17.07 5.29 14.25H1.31V17.34C3.26 21.21 7.29 24 12 24Z" fill="#34A853"/><path d="M5.29 14.25C5.05 13.53 4.92 12.77 4.92 12C4.92 11.23 5.05 10.47 5.29 9.75V6.66H1.31C0.47 8.33 0 10.11 0 12C0 13.89 0.47 15.67 1.31 17.34L5.29 14.25Z" fill="#FBBC05"/><path d="M12 4.82C13.76 4.82 15.34 5.43 16.58 6.61L20.01 3.17C17.95 1.25 15.24 0 12 0C7.29 0 3.26 2.79 1.31 6.66L5.29 9.75C6.23 6.93 8.88 4.82 12 4.82Z" fill="#EA4335"/>
          </svg>
          {t('main', 'google_login')}
        </button>

        <button
          type="button"
          onClick={() => { playClickSound(); onKakaoLogin(); }}
          className="w-full h-12 bg-[#FEE500] text-black font-black text-lg rounded-xl uppercase active:scale-95 transition-all flex items-center justify-center gap-3 mt-2"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 3c-4.97 0-9 3.185-9 7.115 0 2.558 1.707 4.8 4.315 6.091l-1.098 4.035c-.05.184.158.337.311.233l4.752-3.214c.54.079 1.1.121 1.72.121 4.97 0 9-3.186 9-7.115S16.97 3 12 3z"/>
          </svg>
          {t('main', 'kakao_login')}
        </button>

        <button
          type="button"
          onClick={() => { playClickSound(); onToggleSignUpMode(); }}
          className="w-full text-base text-zinc-400 hover:text-[#FF9900] text-center font-bold mt-4 uppercase"
        >
          {isSignUpMode ? t('main', 'back_to_login') : t('main', 'create_acc')}
        </button>

        {/* 비회원으로 시작하기 (로그인 화면에서만 노출) */}
        {!isSignUpMode && (
          <button
            type="button"
            onClick={() => { playClickSound(); onGuestLogin(); }}
            className="w-full text-sm text-zinc-600 hover:text-zinc-400 text-center font-bold mt-2 uppercase"
          >
            {t('main', 'guest_login')}
          </button>
        )}

        {/* 언어 설정 */}
        <div className="flex flex-col items-center mt-12">
          {/* 국기 이미지 버튼 */}
          <div className="flex justify-center gap-10">
            <button
              onClick={() => { playClickSound(); onLanguageChange('en'); }}
              className={`transition-all active:scale-90 ${lang === 'en' ? 'opacity-100 scale-110' : 'opacity-30 hover:opacity-70'}`}
            >
              <img src="/images/eng.png" alt="English" className="w-9 h-9 object-contain drop-shadow-lg" />
            </button>
            <button
              onClick={() => { playClickSound(); onLanguageChange('ko'); }}
              className={`transition-all active:scale-90 ${lang === 'ko' ? 'opacity-100 scale-110' : 'opacity-30 hover:opacity-70'}`}
            >
              <img src="/images/kor.png" alt="Korean" className="w-9 h-9 object-contain drop-shadow-lg" />
            </button>
          </div>

          {/* 텍스트 라벨 버튼 */}
          <div className="flex justify-center gap-10 mt-2">
            <button
              onClick={() => { playClickSound(); onLanguageChange('en'); }}
              className={`-ml-3 text-xs font-black uppercase tracking-[0.2em] transition-colors ${
                lang === 'en' ? 'text-[#FF9900] drop-shadow-[0_0_5px_rgba(255,153,0,0.5)]' : 'text-zinc-600 hover:text-zinc-400'
              }`}
            >
              english
            </button>

            <button
              onClick={() => { playClickSound(); onLanguageChange('ko'); }}
              className={`-ml-4 text-xs font-black uppercase tracking-[0.2em] transition-colors ${
                lang === 'ko' ? 'text-[#FF9900] drop-shadow-[0_0_5px_rgba(255,153,0,0.5)]' : 'text-zinc-600 hover:text-zinc-400'
              }`}
            >
              한국어
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
