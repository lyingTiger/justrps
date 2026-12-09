import React from 'react';
import type { FriendEntry } from './hooks/useFriends';

// 인터페이스 이름을 일치시키고 반환 형식을 유연하게 설정합니다.
interface SettingsPageProps {
  userNickname: string;
  onSaveNickname: (newNickname: string) => void | Promise<void>; 
  volume: number;
  setVolume: (v: number) => void;
  isMuted: boolean;
  setIsMuted: (m: boolean) => void;
  onBack: () => void;
  playClickSound: () => void;
  currentLang: 'en' | 'ko';
  onLangChange: (lang: 'en' | 'ko') => void;
  onChangePassword: () => void;
  canChangePassword: boolean; // 이메일 가입자만 (구글·카카오는 비밀번호 없음)
  onDeleteAccount: () => void;
  referralCode: string;
  friends: FriendEntry[];
  pendingReceived: FriendEntry[];
  onSendFriendRequest: (code: string) => Promise<{ ok: boolean; reason?: string }>;
  onAcceptFriendRequest: (requesterId: string) => Promise<boolean>;
  onRemoveFriend: (friendId: string) => Promise<boolean>;
  t: (key: any) => string;
}

export default function SettingsPage({ 
  userNickname, 
  onSaveNickname, 
  volume, 
  setVolume, 
  isMuted, 
  setIsMuted, 
  onBack,
  playClickSound, 
  currentLang, onLangChange, t,
  onChangePassword,
  canChangePassword,
  onDeleteAccount,
  referralCode,
  friends,
  pendingReceived,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onRemoveFriend
}: SettingsPageProps) {
    const [copied, setCopied] = React.useState(false);
    const [friendCodeInput, setFriendCodeInput] = React.useState('');
    const [friendMsg, setFriendMsg] = React.useState<string | null>(null);
    const showFriendMsg = (key: string) => {
      setFriendMsg(key);
      setTimeout(() => setFriendMsg(null), 2000);
    };
    const sendFriendRequest = async () => {
      playClickSound();
      if (!friendCodeInput.trim()) return;
      const result = await onSendFriendRequest(friendCodeInput.trim());
      setFriendCodeInput('');
      showFriendMsg(result.ok ? 'friend_request_sent' : `friend_err_${result.reason}`);
    };
    // 저장 버튼을 누르기 전까지는 헤더 닉네임이 바뀌지 않도록 입력값은 따로 보관
    const [nicknameInput, setNicknameInput] = React.useState(userNickname);
    React.useEffect(() => { setNicknameInput(userNickname); }, [userNickname]);
    const copyCode = async () => {
      playClickSound();
      try { await navigator.clipboard.writeText(referralCode); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {}
    };
    return (
      <div className="w-full max-w-[340px] flex flex-col items-center mt-6 px-4 animate-in fade-in duration-300">

        <div className="w-full flex justify-end mb-0">
          {/* 💉 번역 적용: back -> t('btn_back') */}
          <button onClick={onBack} className="px-4 py-1 bg-zinc-900 text-white text-[10px] font-black uppercase border border-zinc-800 rounded-[10px] transition-all hover:bg-[#FF9900] hover:text-black hover:border-[#FF9900] hover:shadow-[0_0_15px_rgba(255,153,0,0.5)] active:bg-[#FF9900] active:text-black active:border-[#FF9900] active:scale-95">{t('btn_back') || 'back'}</button>
        </div>


        {/* 언어 설정 섹션 */}
        <div className="w-full mb-8">
          <p className="text-[10px] text-zinc-500 font-black uppercase mb-3 tracking-widest">{t('language_label')}</p>
          <div className="flex gap-2 bg-zinc-900/50 p-1 rounded-2xl border border-zinc-800">
            <button 
              onClick={() => { onLangChange('en'); playClickSound(); }}
              className={`flex-1 h-10 rounded-xl font-black text-xs transition-all ${currentLang === 'en' ? 'bg-[#FF9900] text-black' : 'text-zinc-500 hover:text-white'}`}
            >
              ENGLISH
            </button>
            <button 
              onClick={() => { onLangChange('ko'); playClickSound(); }}
              className={`flex-1 h-10 rounded-xl font-black text-xs transition-all ${currentLang === 'ko' ? 'bg-[#FF9900] text-black' : 'text-zinc-500 hover:text-white'}`}
            >
              한국어 
            </button>
          </div>
        </div>

  
        <div className="w-full space-y-0 py-1 px-0 rounded-[32px] ">
          {/* 닉네임 수정 섹션 */}
          <div className="space-y-3">
              <p className="text-[10px] font-black text-zinc-500 uppercase ml-1 tracking-widest">{t('profile_nickname') || 'Nickname'}</p>          
              <input 
              type="text" 
              value={nicknameInput} 
              onChange={(e) => setNicknameInput(e.target.value)}
              maxLength={15}
              className="w-full h-12 bg-black border border-zinc-800 rounded-2xl px-4 text-sm text-white outline-none focus:border-[#FF9900] transition-colors font-bold"
            />
            <button 
              onClick={() => { playClickSound(); onSaveNickname(nicknameInput); }}
              className="w-full h-12 rounded-md font-bold text-lg uppercase tracking-widest transition-all bg-zinc-900 text-white border border-zinc-800 hover:bg-[#FF9900] hover:text-black hover:border-[#FF9900] hover:shadow-[0_0_15px_rgba(255,153,0,0.5)] active:bg-[#FF9900] active:text-black active:border-[#FF9900] active:scale-95"          >
              {t('save_changes') || 'Save Changes'}
            </button>
          </div>

          {/* 내 추천 코드 섹션 */}
          {referralCode && (
            <div className="space-y-3 pt-4 mt-4 border-t border-zinc-800/50">
              <p className="text-[10px] font-black text-zinc-500 uppercase ml-1 tracking-widest">{t('my_referral_code')}</p>
              <div className="flex gap-2">
                <div className="flex-1 h-12 bg-black border border-zinc-800 rounded-2xl px-4 flex items-center text-[#FFcc33] font-mono font-black tracking-[0.3em]">{referralCode}</div>
                <button
                  onClick={copyCode}
                  className="w-20 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 text-white font-bold text-xs uppercase hover:bg-[#FF9900] hover:text-black active:scale-95 transition-all"
                >
                  {copied ? t('copied') : t('copy')}
                </button>
              </div>
              <p className="text-[10px] text-zinc-500 ml-1">{t('referral_desc')}</p>
            </div>
          )}

          {/* 친구 섹션: 코드로 요청 보내기 + 받은 요청 + 친구 목록 */}
          <div className="space-y-3 pt-4 mt-4 border-t border-zinc-800/50">
            <p className="text-[10px] font-black text-zinc-500 uppercase ml-1 tracking-widest">{t('friend_section_title')}</p>
            <div className="flex gap-2">
              <input
                type="text"
                value={friendCodeInput}
                onChange={(e) => setFriendCodeInput(e.target.value)}
                placeholder={t('friend_code_placeholder')}
                maxLength={10}
                className="flex-1 h-12 bg-black border border-zinc-800 rounded-2xl px-4 text-sm text-white outline-none focus:border-[#FF9900] transition-colors font-bold"
              />
              <button
                onClick={sendFriendRequest}
                className="w-28 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 text-white font-bold text-xs uppercase hover:bg-[#FF9900] hover:text-black active:scale-95 transition-all"
              >
                {t('friend_send_request_btn')}
              </button>
            </div>
            {friendMsg && (
              <p className="text-[10px] text-[#FFcc33] ml-1">{t(friendMsg)}</p>
            )}

            {pendingReceived.length > 0 && (
              <div className="space-y-2 pt-2">
                <p className="text-[10px] font-black text-zinc-500 uppercase ml-1 tracking-widest">{t('friend_pending_title')}</p>
                {pendingReceived.map((req) => (
                  <div key={req.userId} className="flex items-center justify-between gap-2 bg-zinc-900/50 border border-zinc-800 rounded-2xl px-4 py-2">
                    <span className="text-sm text-white font-bold truncate">{req.displayName}</span>
                    <div className="flex gap-2 shrink-0">
                      <button
                        onClick={() => { playClickSound(); onAcceptFriendRequest(req.userId); }}
                        className="px-3 h-8 rounded-xl bg-[#FF9900] text-black font-bold text-[10px] uppercase active:scale-95 transition-all"
                      >
                        {t('friend_accept_btn')}
                      </button>
                      <button
                        onClick={() => { playClickSound(); onRemoveFriend(req.userId); }}
                        className="px-3 h-8 rounded-xl bg-zinc-800 text-zinc-300 font-bold text-[10px] uppercase active:scale-95 transition-all"
                      >
                        {t('friend_reject_btn')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2 pt-2">
              <p className="text-[10px] font-black text-zinc-500 uppercase ml-1 tracking-widest">{t('friend_list_title')}</p>
              {friends.length === 0 ? (
                <p className="text-[10px] text-zinc-600 ml-1">{t('friend_empty')}</p>
              ) : (
                friends.map((friend) => (
                  <div key={friend.userId} className="flex items-center justify-between gap-2 bg-zinc-900/50 border border-zinc-800 rounded-2xl px-4 py-2">
                    <span className="text-sm text-white font-bold truncate">{friend.displayName}</span>
                    <button
                      onClick={() => { playClickSound(); onRemoveFriend(friend.userId); }}
                      className="px-3 h-8 rounded-xl bg-red-950/10 border border-red-900 text-red-500 font-bold text-[10px] uppercase hover:bg-red-500 hover:text-white active:scale-95 transition-all shrink-0"
                    >
                      {t('friend_remove_btn')}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 볼륨 조절 섹션 */}
          <div className="space-y-4 pt-4 border-t border-zinc-800/50">
            <div className="flex justify-between items-center px-1">
              <p className="text-[10px] font-black text-zinc-500 uppercase tracking-widest">{t('master_volume') || 'Volume'}</p>            
              <span className="text-[10px] font-mono text-[#FF9900] font-bold">{Math.round(volume * 100)}%</span>
            </div>
            <input 
              type="range" min="0" max="1" step="0.01" 
              value={volume} onChange={(e) => setVolume(parseFloat(e.target.value))}
              className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-[#FF9900]"
            />
            <button 
              onClick={() => setIsMuted(!isMuted)}
              className={`w-full h-12 rounded-md font-bold text-lg uppercase tracking-widest transition-all bg-zinc-900 text-white border border-zinc-800 hover:bg-[#FF9900] hover:text-black hover:border-[#FF9900] hover:shadow-[0_0_15px_rgba(255,153,0,0.5)] active:bg-[#FF9900] active:text-black active:border-[#FF9900] active:scale-95
              ${isMuted ? 'border-red-900/50 text-red-500 bg-red-500/5' : 'border-zinc-800 text-zinc-400 hover:text-black'}`}
              >
                {isMuted ? (t('sound_muted') || 'Sound Muted') : (t('sound_active') || 'Sound Active')}
            </button>
          </div>

          {/* 💉 계정 관리 섹션 */}
          <div className="w-full mt-12 pt-8 border-t border-zinc-800 space-y-4">
            <p className="text-[10px] text-zinc-500 font-black uppercase ml-1 tracking-widest">{t('account_management')}</p>
            
            <div className="flex flex-col gap-3">
              {/* 비밀번호 변경 버튼 (이메일 가입자만) */}
              {canChangePassword && (
              <button 
                onClick={() => { playClickSound(); onChangePassword(); }}
                className="w-full h-12 rounded-2xl bg-zinc-900 border border-zinc-800 text-zinc-300 font-bold text-xs uppercase hover:bg-[#FF9900] hover:text-black active:scale-95 transition-all"
              >
                {t('change_password')}
              </button>
              )}
              
              {/* 회원 탈퇴 버튼 (위험 강조 스타일) */}
              <button 
                onClick={() => { playClickSound(); onDeleteAccount(); }}
                className="w-full h-12 rounded-2xl bg-red-950/10 border border-red-900 text-red-500 font-bold text-xs uppercase hover:bg-red-500 hover:text-white active:scale-95 transition-all"
              >
                {t('delete_account')}
              </button>
            </div>
          </div>


        </div>
      </div>
    );
  }