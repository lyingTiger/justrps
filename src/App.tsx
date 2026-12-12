import { supabase } from './supabaseClient';
import GameEngine from './GameEngine';
import SettingsPage from './SettingsPage';
import RankingPage from './RankingPage';
import { useFriends } from './hooks/useFriends';
import ResultModal from './ResultModal';
import MultiplayPage from './MultiplayPage';
import TutorialPage from './TutorialPage';
import WaitingRoom from './WaitingRoom'; 
import MultiGameEngine from './MultiGameEngine'; 
import ShopPage from './ShopPage';
import AdOverlay, { AdLoading } from './AdOverlay';
import { showRewardedAd, configureAds } from './utils/ads';
import InfoPage from './InfoPage';
import AuthScreen from './screens/AuthScreen';
import AppHeader from './screens/AppHeader';
import AppFooter from './screens/AppFooter';
import LobbyScreen from './screens/LobbyScreen';
import ModeSelectScreen from './screens/ModeSelectScreen';
import LegalScreen from './screens/LegalScreen';
import MessagePopup from './screens/MessagePopup';
import { useState, useEffect, useRef } from 'react';
import { useRemoteConfigs } from './hooks/useRemoteConfigs';
import { useLanguage } from './hooks/useLanguage';
import { useSound } from './hooks/useSound';
import { useVersionCheck } from './hooks/useVersionCheck';
import { useRoomParticipants } from './hooks/useRoomParticipants';
import { useIdleLogout } from './hooks/useIdleLogout';
import { useVisitorStats } from './hooks/useVisitorStats';
import { useSessionKickCheck } from './hooks/useSessionKickCheck';
import { DAILY_GIFT_CYCLE, nextStreak, cycleDay } from './constants/dailyGift';
import type { SoloItems } from './types';
import { rollRoundItem, type RoundEvent, type MultiSession } from './utils/gameSeed';

interface UserItems {
  stop: number;
  switch: number;
  color: number;
  heal: number;
}


export default function App() {

  // 💉 원격 설정, 다국어, 효과음 (src/hooks)
  const configs = useRemoteConfigs();
  const { lang, handleLanguageChange, t } = useLanguage();
  const {
    volume, setVolume, isMuted, setIsMuted,
    playClickSound, playStartSound, playTockSound, playWhickSound, playBeepSound, playIceSound,
  } = useSound();
  const updateReady = useVersionCheck();
  const { friends, pendingReceived, sendRequest, acceptRequest, removeFriend, refresh: refreshFriends } = useFriends();

  // ------------------------------------------------------------------
  // 💉 개발자 인증 상태 정의
  // ------------------------------------------------------------------

  // const [isDevAuthorized, setIsDevAuthorized] = useState(false);
  // const [tempCode, setTempCode] = useState('');

  {/* ------------------------------------------------------------------
            ✨ 여기까지 개발자 인증코드- 차후 삭제
  ------------------------------------------------------------------ */}



  // ------------------------------------------------------------------
  // 💉 [상태 관리] 유저 데이터, 게임 뷰, 시스템 상태 변수 정의
  // ------------------------------------------------------------------
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  // 관리자면 PC 메뉴에 운영 대시보드 링크 표시 (권한 확인은 서버 함수 is_admin, 데이터는 admin_dashboard가 다시 확인)
  const [isAdmin, setIsAdmin] = useState(false);
  const [authProvider, setAuthProvider] = useState<string | null>(null); // 'email' | 'google' | 'kakao'
  useEffect(() => {
    if (!currentUserId) { setIsAdmin(false); setAuthProvider(null); return; }
    supabase.rpc('is_admin').then(({ data }) => setIsAdmin(data === true));
    supabase.auth.getSession().then(({ data: { session } }) => setAuthProvider(session?.user.app_metadata?.provider ?? null));
  }, [currentUserId]);
  // 비밀번호 재설정 메일의 링크로 들어오면 새 비밀번호 입력창 표시
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const submitNewPassword = async () => {
    if (newPassword.length < 6) { setMsgPopup({ isOpen: true, title: t('popup', 'title_notice'), desc: t('popup', 'new_password_short') }); return; }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) { setMsgPopup({ isOpen: true, title: t('popup', 'title_error'), desc: t('popup', 'new_password_failed') }); return; }
    setShowNewPassword(false);
    setNewPassword('');
    setMsgPopup({ isOpen: true, title: t('popup', 'title_success'), desc: t('popup', 'new_password_done') });
  };
  const [currentRoomMode, setCurrentRoomMode] = useState<string>('DRAW MODE');
  const [userNickname, setUserNickname] = useState(localStorage.getItem('cached_nickname') || 'Loading...');
  const [userCoins, setUserCoins] = useState(parseInt(localStorage.getItem('cached_coins') || '0'));
  const [showResultModal, setShowResultModal] = useState(false);
  const [showAdOverlay, setShowAdOverlay] = useState(false);
  const lastFetchedId = useRef<string | null>(null);
  const [isSettingsMenuOpen, setIsSettingsMenuOpen] = useState(false);
  const hasCheckedDailyRef = useRef(false); // 💉 일일 보상 체크 여부

  // 💉 방 만들기 아이템전 설정 저장용 상태
  const [isItemMode, setIsItemMode] = useState<boolean>(false);
  
  // App 컴포넌트 내부 상태 선언
  const [userItems, setUserItems] = useState<UserItems>({ stop: 0, switch: 0, color: 0, heal: 0 });
  const [soloItems, setSoloItems] = useState<SoloItems>({ hint: 0, flash: 0 });
  const [sessionItems, setSessionItems] = useState<UserItems>({ stop: 0, switch: 0, color: 0, heal: 0 });


  // 💉 [상태 추가] 이어하기 횟수 관리용
  const [loadCount, setLoadCount] = useState(0);

  // 💉 추천인 입력값 저장을 위한 상태
const [referrerName, setReferrerName] = useState(''); // 회원가입 때 입력하는 추천 코드
  const [myReferralCode, setMyReferralCode] = useState('');

  // 🔗 초대 링크(?ref=): 가입 유도용일 뿐, 링크만으로 친구가 되지는 않음
  // 처음 접속 때 localStorage에 저장해 두면 구글·카카오 로그인 리다이렉트로 ?ref=가 사라져도 남아 있음
  useEffect(() => {
    const urlRef = new URLSearchParams(window.location.search).get('ref')?.trim().toUpperCase();
    if (urlRef) localStorage.setItem('pending_ref_code', urlRef);
    const savedRef = urlRef || localStorage.getItem('pending_ref_code');
    if (savedRef) setReferrerName(savedRef);
  }, []);


  // 비밀번호 변경 핸들러
  const handleChangePassword = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.email) return;

    // Supabase의 비밀번호 재설정 이메일 발송 기능을 활용합니다.
    const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
      redirectTo: window.location.origin,
    });

    if (error) {
      setMsgPopup({ isOpen: true, title: t('popup', 'title_error'), desc: t('popup', 'reset_failed'), onConfirm: null });
    } else {
      setMsgPopup({ isOpen: true, title: t('popup', 'title_success'), desc: t('popup', 'reset_sent'), onConfirm: null });
    }
  };



  // 회원 탈퇴 핸들러
  const handleDeleteAccount = () => {
    setMsgPopup({
      isOpen: true,
      title: t('popup', 'title_danger'),
      desc: t('popup', 'delete_confirm'),
      onConfirm: async () => {
        if (!currentUserId) return;
        
        // 서버 함수가 계정과 모든 기록을 삭제 (방 나가기 포함)
        const { error } = await supabase.rpc('delete_my_account');
        if (error) {
          console.error("회원 탈퇴 실패:", error);
          setMsgPopup({ isOpen: true, title: t('popup', 'title_error'), desc: t('popup', 'delete_failed') });
          return;
        }
        await supabase.auth.signOut({ scope: 'local' });
        window.location.reload(); 
      }
    });
  };



  // ------------------------------------------------------------------
  // 💉 [다국어 지원] 언어 상태 설정 및 번역 헬퍼 함수 (t)
  // ------------------------------------------------------------------



  // ------------------------------------------------------------------
  // 💉 [팝업 시스템] 인게임 메시지 알림창 상태 정의
  // ------------------------------------------------------------------
  const [msgPopup, setMsgPopup] = useState<{
    isOpen: boolean;
    title: string;
    desc: string;
    onConfirm?: (() => void) | null; 
  }>({ 
    isOpen: false, 
    title: '', 
    desc: '', 
    onConfirm: null 
  });



  // ------------------------------------------------------------------
  // 💉 [게임 엔진 제어] 뷰 전환, 라운드, 통계 데이터 관리
  // ------------------------------------------------------------------
  //const [view, setView] = useState<'lobby' | 'modeSelect' | 'battle' | 'settings' | 'ranking' | 'shop' | 'multiplay' | 'waitingRoom' | 'tutorial' | 'multiBattle' | 'info'>('lobby');  
  const [view, setView] = useState<'lobby' | 'modeSelect' | 'battle' | 'settings' | 'ranking' | 'shop' | 'multiplay' | 'waitingRoom' | 'tutorial' | 'multiBattle' | 'info' | 'terms' | 'privacy'>('lobby');

  
  const [currentRoomId, setCurrentRoomId] = useState<string | null>(null); 
  // 💉 [신규 추가] 현재 방에 참여 중인 유저들의 목록을 저장합니다.
  const participants = useRoomParticipants(currentRoomId);
  
  const [selectedOption, setSelectedOption] = useState<string>(
    localStorage.getItem('last_played_mode') || 'DRAW MODE'
  );
  const [round, setRound] = useState(1);
  const [gameKey, setGameKey] = useState(Date.now());

  const [stats, setStats] = useState({ 
    total_games: parseInt(localStorage.getItem('cached_total_games') || '0'), 
    multi_win_rate: parseInt(localStorage.getItem('cached_win_rate') || '0'), 
    best_rank: parseInt(localStorage.getItem('cached_best_rank') || '0'), 
    best_mode: localStorage.getItem('cached_best_mode') || '' 
  });



  // ------------------------------------------------------------------



  // ------------------------------------------------------------------
  // 💉 오디오 설정 상태: 저장된 값이 있으면 불러오고, 없으면 기본값 사용
  // ------------------------------------------------------------------



  // ------------------------------------------------------------------
  // 💉 [인증 & 광고] 로그인 폼, 결과 데이터, 광고 제어 상태
  // ------------------------------------------------------------------
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [isSignUpMode, setIsSignUpMode] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  const [resultData, setResultData] = useState({ round: 0, time: 0, coins: 0, isNewRecord: false });
  const [continueCount, setContinueCount] = useState(3);
  const [sessionCoins, setSessionCoins] = useState(0); 
  const CONTINUE_COST = configs.result_continue_cost;



  // 세션 보상 저장 함수 (아이템 포함)
  const saveSessionRewards = async () => {
    // 혼자 하기: 서버가 입력 기록을 다시 판정해서 코인·아이템 지급 (하루 상한 적용)
    const solo = soloSessionRef.current;
    if (solo && view === 'battle') {
      soloSessionRef.current = null;
      if (solo.id) {
        const { data, error } = await supabase.rpc('sync_game_session', {
          p_id: solo.id, p_events: soloEventsRef.current, p_action: 'finish'
        });
        if (error) console.error("보상 저장 실패:", error);
        else if (!data?.ok) {
          console.warn("기록 검증 실패:", data?.reason);
          setMsgPopup({ isOpen: true, title: t('popup', 'title_notice'), desc: lang === 'ko' ? "기록을 확인할 수 없어\n보상이 지급되지 않았습니다." : "Could not verify this game.\nNo rewards were given." });
        } else if (data.capped) {
          setMsgPopup({ isOpen: true, title: t('popup', 'title_daily_limit'), desc: lang === 'ko'
            ? `오늘 게임 코인 한도(${configs.daily_coin_cap.toLocaleString()})에 도달해\n${data.coins_paid}코인만 지급되었습니다.`
            : `Daily game coin limit (${configs.daily_coin_cap.toLocaleString()}) reached.\nOnly ${data.coins_paid} coins were added.` });
        }
        if (currentUserId) fetchUserData(currentUserId);
      }
      setSessionCoins(0);
      setSessionItems({ stop: 0, switch: 0, color: 0, heal: 0 });
      return;
    }

    // 멀티: 서버가 이번 판 입력 기록을 다시 판정해서 코인·아이템 지급 (하루 상한 적용)
    const ms = multiSessionRef.current;
    multiSessionRef.current = null;
    if (ms) {
      const { data, error } = await supabase.rpc('sync_game_session', {
        p_id: ms.id, p_events: ms.events, p_action: 'finish'
      });
      if (error) console.error("보상 저장 실패:", error);
      else if (!data?.ok) {
        console.warn("멀티 기록 검증 실패:", data?.reason);
        if (data?.reason !== 'finished') setMsgPopup({ isOpen: true, title: t('popup', 'title_notice'), desc: lang === 'ko' ? "기록을 확인할 수 없어\n보상이 지급되지 않았습니다." : "Could not verify this game.\nNo rewards were given." });
      } else if (data.capped) {
        setMsgPopup({ isOpen: true, title: t('popup', 'title_daily_limit'), desc: lang === 'ko'
          ? `오늘 게임 코인 한도(${configs.daily_coin_cap.toLocaleString()})에 도달해\n${data.coins_paid}코인만 지급되었습니다.`
          : `Daily game coin limit (${configs.daily_coin_cap.toLocaleString()}) reached.\nOnly ${data.coins_paid} coins were added.` });
      }
      if (currentUserId) fetchUserData(currentUserId);
    } else if (sessionCoins > 0) {
      console.warn("서버 세션이 없는 판이라 보상이 지급되지 않습니다.");
    }
    setSessionCoins(0);
    setSessionItems({ stop: 0, switch: 0, color: 0, heal: 0 });
  };

  const [adFreeUntil, setAdFreeUntil] = useState<string | null>(null); 
  const [sessionStartTime, setSessionStartTime] = useState(0); 
  // 혼자 하기 서버 세션 (start_game_session) + 서버 검증용 입력 기록
  type SoloSession = { id: string | null; seed: string; diffOffset: number; itemRate: number; mode: string };
  const [soloSession, setSoloSession] = useState<SoloSession | null>(null);
  const soloSessionRef = useRef<SoloSession | null>(null);
  // 멀티 게임 서버 세션 (MultiGameEngine이 채우고, 끝날 때 saveSessionRewards가 정산)
  const multiSessionRef = useRef<MultiSession | null>(null);
  const soloEventsRef = useRef<RoundEvent[]>([]);

  const [canClickPopup, setCanClickPopup] = useState(false);



  // ------------------------------------------------------------------
  // 💉 [유저 상태 초기화] 로그아웃 시 클라이언트 상태 청소
  // ------------------------------------------------------------------
  const resetUserState = () => {
    setIsLoggedIn(false);        
    setCurrentUserId(null);       
    setCurrentRoomId(null);
    setUserNickname(t('lobby', 'loading_status')); 
    setUserCoins(0);
    setStats({ total_games: 0, multi_win_rate: 0, best_rank: 0, best_mode: '' });
    setEmail('');
    setPassword('');
    setView('lobby');            
    setIsUserMenuOpen(false);
  };



  // ------------------------------------------------------------------
  // 💉 [방 관리] DB 방 퇴장 처리 헬퍼 함수 (자동 로그아웃/로고 클릭용)
  // ------------------------------------------------------------------
  const leaveCurrentRoom = async () => {
    if (!currentRoomId || !currentUserId) return;
    try {
      await supabase.from('room_participants').delete().eq('room_id', currentRoomId).eq('user_id', currentUserId);
      setCurrentRoomId(null);
    } catch (e) {
      console.error("자동 퇴장 처리 중 오류:", e);
    }
  };



  // ------------------------------------------------------------------
  // 💉 [공유 기능] Web Share API 및 클립보드 복사 로직
  // ------------------------------------------------------------------
  const handleShare = async () => {
    const shareData = {
      title: 'just RPS',
      text: lang === 'ko' ? '기억해, 보 보 가위 바위 보...\n기억력 & 순발력 대결! \n\n자신의 한계를 극복하고, \n친구들과 대결해 보세요!' : 'Remember, RPS!\nGenius playground!\n\nOvercome your limits,\nand battle your friends!',
      url: window.location.origin,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        const combinedText = `${shareData.url}\n\n${shareData.text}`;
        await navigator.clipboard.writeText(combinedText);
        
        setMsgPopup({
          isOpen: true,
          title: t('popup', 'msg_copy_title'), 
          desc: t('popup', 'msg_copy_desc')
        });
      }
    } catch (err) {
      console.log("Share action cancelled");
    }
  };



  // 💉 아이템 모드 설정 변경 시 Supabase(profiles)에 자동 저장하는 로직
  useEffect(() => {
      const saveUserPreferences = async () => {
          if (!currentUserId) return;

          await supabase
              .from('profiles')
              .update({
                  last_selected_option: selectedOption,
                  last_is_item_mode: isItemMode
              })
              .eq('id', currentUserId);
      };

      saveUserPreferences();
  }, [selectedOption, isItemMode, currentUserId]);



  // ------------------------------------------------------------------
  // 💉 [데이터 로드] Supabase 프로필 및 통계 로드 (자가 치유 기능 포함)
  // ------------------------------------------------------------------
  const fetchUserData = async (userId: string) => {
    if (!userId) return;
    try {
      let { data: profile, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
      
      // 🎁 [A] 신규 가입자: 프로필 생성 및 '가입 선물' 지급
      if (!profile && !error) {
        // 보통은 가입 시 DB 트리거(handle_new_user)가 가입 선물과 함께 만들어 둠. 없을 때만 서버에서 생성
        await supabase.rpc('ensure_profile');
        ({ data: profile, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle());
      }

      if (error || !profile) return;

      // 🔗 [초대 링크] 구글·카카오 가입은 signUp options.data로 추천 코드를 못 넘기므로
      // 로그인 때 localStorage에 남은 ?ref= 값을 서버(set_pending_referral)로 채워 넣음
      // (가입 24시간이 지났거나 이미 추천이 걸린 계정이면 서버가 아무것도 바꾸지 않음)
      if (!profile.pending_referral_code && !profile.referred_by) {
        const savedRefCode = localStorage.getItem('pending_ref_code');
        if (savedRefCode) {
          const { data: setOk } = await supabase.rpc('set_pending_referral', { p_code: savedRefCode });
          localStorage.removeItem('pending_ref_code');
          if (setOk) {
            ({ data: profile } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle());
            if (!profile) return;
          }
        }
      }

      // 🤝 [추천 보상] 가입 때 추천 코드를 넣었다면 메일 인증 후 첫 로그인에서 서버가 지급
      let referralShown = false;
      if (profile.pending_referral_code && !profile.referred_by) {
        const { data: ref } = await supabase.rpc('claim_referral');
        if (ref?.ok) {
          referralShown = true;
          setMsgPopup({
            isOpen: true,
            title: lang === 'ko' ? "추천 보상 증정" : "REFERRAL BONUS",
            desc: lang === 'ko'
              ? `+${ref.coins}코인\n아이템 ${ref.items}세트`
              : `+${ref.coins} Coins\nItem ${ref.items} Sets`,
            onConfirm: async () => {
              setMsgPopup(prev => ({ ...prev, isOpen: false, onConfirm: null }));
              await fetchUserData(userId); // 일일 보상 확인은 이어서
            }
          });
          ({ data: profile } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle());
          if (!profile) return;
        }
      }

      // 📅 [B] 일일 보상 체크 (기존 로직 유지하되 신규 가입자도 포함됨)
      // 한국 시간 기준 날짜 (서버 claim_daily_gift와 같은 기준, 자정 초기화)
      const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().split('T')[0];
      const yesterday = new Date(Date.now() + 9 * 3600 * 1000 - 86400 * 1000).toISOString().split('T')[0];
      const lastLogin = profile.last_login_date;

      // 가입 날짜가 1900-01-01이므로, 신규 가입자도 무조건 이 조건문을 통과하게 됩니다.
      if (!referralShown && !hasCheckedDailyRef.current && lastLogin !== today) {
        hasCheckedDailyRef.current = true;

        // 7일 주기 출석 보상: 받으면 몇 일 연속인지 미리 계산해서 오늘 보상을 보여 줌 (실제 지급은 서버)
        const streak = nextStreak(lastLogin, profile.login_streak, yesterday);
        const day = cycleDay(streak);
        const gift = DAILY_GIFT_CYCLE[day - 1];

        setMsgPopup({
          isOpen: true,
          title: t('popup', 'daily_reward_title'),
          desc: `${t('shop', gift.item.toUpperCase())} ×${gift.count}`,
          dailyGift: { streak, day },
          onConfirm: async () => {
            // 일일 보상: 서버에서 하루 1번만 지급 (날짜 갱신 포함)
            const { error: giftError } = await supabase.rpc('claim_daily_gift');
            if (giftError) console.error("일일 보상 실패:", giftError);
            
            // 최종 데이터 새로고침
            await fetchUserData(userId);
            setMsgPopup(prev => ({ ...prev, isOpen: false, onConfirm: null, dailyGift: null }));
          }
        });
      }
      

      
      const newName = profile.display_name || 'Player';
      const newCoins = profile.coins || 0;
      setUserNickname(newName);
      setMyReferralCode(profile.referral_code || '');
      setUserCoins(newCoins);
      setLoadCount(profile.load_count || 0);
      setAdFreeUntil(profile.ad_free_until);

      // 💉 DB에서 마지막으로 선택했던 모드 설정을 가져와 상태에 주입합니다.
      if (typeof setSelectedOption === 'function') {
        const savedMode = profile.last_selected_option;
        const validModes = ['WIN MODE', 'DRAW MODE', 'LOSE MODE', 'SHUFFLE MODE', 'EXPERT MODE'];
        
        // 저장된 값이 없거나, 유효한 리스트에 없는 값(예: 'normal')이면 'DRAW MODE' 선택
        if (!savedMode || !validModes.includes(savedMode)) {
          setSelectedOption('DRAW MODE');
        } else {
          setSelectedOption(savedMode);
        }
      }


      if (typeof setIsItemMode === 'function') {
        setIsItemMode(profile.last_is_item_mode ?? false);
      }

      // 💉 DB에서 가져온 아이템 보유량을 상태값에 저장합니다.
      setUserItems({
        stop: profile.item_stop || 0,
        switch: profile.item_switch || 0,
        color: profile.item_color || 0,
        heal: profile.item_heal || 0
      });
      // 혼자 하기 전용 아이템 (출석 보상 5~7일차로만 획득)
      setSoloItems({ hint: profile.item_hint || 0, flash: profile.item_flash || 0 });


      localStorage.setItem('cached_nickname', newName);
      localStorage.setItem('cached_coins', newCoins.toString());  

      const { data: statsData, error: statsError } = await supabase.rpc('get_user_stats', { target_user_id: userId });
      if (!statsError) {
        const winRate = profile.multi_games > 0 ? Math.round((profile.multi_score / profile.multi_games) * 100) : 0;
        const newStats = { total_games: statsData?.[0]?.total_games || 0, multi_win_rate: winRate, best_rank: statsData?.[0]?.best_rank || 0, best_mode: statsData?.[0]?.best_mode || '' };
        setStats(newStats);
        localStorage.setItem('cached_total_games', newStats.total_games.toString());
        localStorage.setItem('cached_win_rate', newStats.multi_win_rate.toString());
        localStorage.setItem('cached_best_rank', newStats.best_rank.toString());
        localStorage.setItem('cached_best_mode', newStats.best_mode);
      };
    } catch (err: any) { console.error(err); }
  };





  // ------------------------------------------------------------------
  // 💉 보안 시스템: 독립된 useEffect로 완벽 분리
  // ------------------------------------------------------------------
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isDevKey = 
        e.key === 'F12' || 
        (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'J' || e.key === 'C')) ||
        (e.ctrlKey && e.key === 'u');

      if (isDevKey) {
        e.preventDefault();
        e.stopPropagation();
        console.log("🛠️ DevTools access is restricted."); 
        return false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []); // 🏁 최초 1회만 실행


  // ------------------------------------------------------------------
  // 💉 히스토리 제어: 뒤로 가기 제스처 시 의도치 않은 이동 방지
  // ------------------------------------------------------------------
  useEffect(() => {
  // 1. 히스토리 스택 쌓기
  // 로비에서도 pushState를 사용하여 뒤로 가기 제스처를 '낚아챌' 수 있는 지점을 만듭니다.
    window.history.pushState({ view }, '', '');

    const handlePopState = async (event: PopStateEvent) => {
        // [A] 결과창 모달이 열려있는 경우 (싱글 모드)
        if (showResultModal) {
          setShowResultModal(false);
          resetGameSession();
          setView('modeSelect');
          return;
        }

        // [B] 현재 뷰에 따른 커스텀 뒤로 가기 액션
        switch (view) {
          case 'lobby':
            // 💉 로비에서 뒤로 가기 시 새로고침 실행
            console.log("🔄 Lobby swipe detected: Refreshing page...");
            handleLeaveAllRooms();
            window.location.reload();
            break;

          case 'modeSelect':
            // 셀렉트 모드 -> 로비
            setView('lobby');
            break;

          case 'multiplay':
            // 멀티플레이 페이지 -> 셀렉트 모드
            handleLeaveAllRooms();
            setView('modeSelect');
            break;

          case 'waitingRoom':
            // 웨이팅룸 -> 방 퇴장 후 멀티플레이 페이지
            handleLeaveAllRooms();
            setView('multiplay');
            break;

          case 'multiBattle':
            // 멀티 게임 중/결과창 -> 방(waitingRoom)으로 복귀
            // if (currentUserId) fetchUserData(currentUserId);
            // setView('waitingRoom'); 
           
            setView('multiplay');
            handleLeaveAllRooms();

            break;

          case 'battle':
            // 싱글 게임 중 -> 셀렉트 모드
            setView('modeSelect');
            break;

          default:
            if (event.state && event.state.view) {
              setView(event.state.view);
            } else {
              setView('lobby');
            }
            break;
        }
      };

      // 이벤트 리스너 등록
      window.addEventListener('popstate', handlePopState);
      
      return () => {
        window.removeEventListener('popstate', handlePopState);
      };
  }, [view, showResultModal, currentRoomId, currentUserId]);



  // ------------------------------------------------------------------
  // 💉 [보안] 미활동 시 자동 로그아웃 (src/hooks/useIdleLogout)
  // ------------------------------------------------------------------
  useIdleLogout(isLoggedIn, configs.auto_logout_limit, () => handleLogout());




  // ------------------------------------------------------------------
  // 💉 [UI 인터랙션] 팝업 오픈 시 버튼 클릭 지연 (실수 방지)
  // ------------------------------------------------------------------
  useEffect(() => {
    if (msgPopup.isOpen) {
      setCanClickPopup(false); 
      const timer = setTimeout(() => { setCanClickPopup(true); }, 500); 
      return () => clearTimeout(timer);
    }
  }, [msgPopup.isOpen]);


  // 💉 방문자 통계 (src/hooks/useVisitorStats)
  const visitorStats = useVisitorStats(view, isLoggedIn, currentUserId);


  // 💉 인증 및 초기 설정 (방문자 로직 분리됨)
  useEffect(() => {
    document.title = "just RPS";

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'PASSWORD_RECOVERY') setShowNewPassword(true);
      if (event === 'SIGNED_OUT' || !session) {
        // ✨ [추가] 로그아웃 시 현재 참여 중인 모든 방에서 퇴장 처리
        handleLeaveAllRooms(); 
        
        lastFetchedId.current = null;
        resetUserState();
        refreshFriends();
      }
      else if (session?.user) {
        const userId = session.user.id;
        // 구글·카카오 로그인 후 돌아왔을 때 다른 곳의 기존 접속 끊기 (콜백 안에서 바로 부르면 멈출 수 있어 setTimeout)
        if (localStorage.getItem('pending_signout_others')) {
          localStorage.removeItem('pending_signout_others');
          setTimeout(() => { supabase.auth.signOut({ scope: 'others' }).catch(() => {}); }, 0);
        }
        if (currentUserId !== userId) {
            setCurrentUserId(userId);
            setIsLoggedIn(true);
            playStartSound();
        }
        if (lastFetchedId.current === userId) return;
        lastFetchedId.current = userId;
        fetchUserData(userId);
        refreshFriends();
      }
    });



    // 💉 [추가] 브라우저 탭을 닫거나 새로고침할 때 방 퇴장 처리
    const handleBeforeUnload = () => {
      handleLeaveAllRooms();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      subscription.unsubscribe();
      // 💉 클린업 시 이벤트 제거
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [currentUserId]);



  // 🎁 모르고 앱을 닫았다 다시 돌아와도(백그라운드 복귀·탭 재방문), 그날 아직 못 받은 출석 보상 팝업이 다시 뜨게
  // (hasCheckedDailyRef는 한 번 뜨면 계속 막아 두는 플래그라서, 앱이 다시 보일 때마다 풀어 주고 재확인)
  useEffect(() => {
    const handleVisible = () => {
      if (document.visibilityState === 'visible' && currentUserId) {
        hasCheckedDailyRef.current = false;
        fetchUserData(currentUserId);
      }
    };
    document.addEventListener('visibilitychange', handleVisible);
    return () => document.removeEventListener('visibilitychange', handleVisible);
  }, [currentUserId]);


  // ------------------------------------------------------------------
  // 💉 [유저 기능] 닉네임 변경 및 DB 업데이트 핸들러
  // ------------------------------------------------------------------
  const handleSaveNickname = async (newNickname: string) => {
 if (!currentUserId) return;
    newNickname = newNickname.trim();
    if (!newNickname) { setMsgPopup({ isOpen: true, title: t('popup', 'title_notice'), desc: t('settings', 'nickname_empty') }); return; }
    if (newNickname.length > 15) return;
    const { error } = await supabase.from('profiles').update({ display_name: newNickname }).eq('id', currentUserId);
    if (error) { setMsgPopup({ isOpen: true, title: t('popup', 'title_error'), desc: t('settings', 'nickname_failed') }); return; }
    { 
      setUserNickname(newNickname); 
      setMsgPopup({
        isOpen: true,
        title: t('popup', 'msg_nick_updated'),
        desc: `"${newNickname}"`
      });
    }
  };



  // ------------------------------------------------------------------
  // 💉 [인증 로직] 이메일/비밀번호 로그인 및 회원가입 제출
  // ------------------------------------------------------------------
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (isSignUpMode) {

        const { data, error } = await supabase.auth.signUp({ 
          email, 
          password, 
          // 추천 코드는 계정 정보에 보관 → 메일 인증 후 첫 로그인 때 서버(claim_referral)가 보상 지급
          options: { data: { display_name: username, referral_code: referrerName.trim().toUpperCase() || undefined } } 
        });

        if (error) throw error;

        if (data.user) {
          // 1. 기본 프로필은 DB 트리거(handle_new_user)가 가입 선물과 함께 생성
          // 추천 코드는 서버(profiles.pending_referral_code)에 이미 저장되었으니 로컬 값은 정리
          localStorage.removeItem('pending_ref_code');

          setMsgPopup({
            isOpen: true,
            title: t('popup', 'title_welcome'),
            desc: referrerName.trim()
              ? (lang === 'ko' ? "메일 인증 후 로그인하면\n추천 보상이 지급됩니다." : "Verify your email and sign in\nto get the referral bonus.")
              : t('popup', 'msg_signin_to_start')
          });
        }
        setIsSignUpMode(false); 
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        // 앞서 실패해서 떠 있던 인증 오류 팝업은 닫기
        setMsgPopup(prev => (prev.title === t('popup', 'auth_error_title') ? { ...prev, isOpen: false } : prev));
        // 한 계정은 한 곳에서만: 다른 기기·탭의 기존 접속 끊기
        supabase.auth.signOut({ scope: 'others' }).catch(() => {});
        // 프로필이 없으면 fetchUserData에서 서버 함수 ensure_profile로 생성
      }
    } catch (err: any) {
      // 💉 에러 메시지에 따른 분기 처리
      let errorDesc = lang === 'ko' ? "인증에 실패했습니다." : "Auth failed.";
      
      // 비밀번호가 너무 짧은 경우 (Supabase 기본 에러 메시지 키워드 체크)
      if (err.message.includes("weak_password") || err.message.includes("at least 6 characters")) {
        errorDesc = lang === 'ko' 
          ? "비밀번호가 너무 짧습니다.\n(최소 6자 이상)" 
          : "Password is too short.\n(Min 6 characters)";
      } 
      // 이메일·비밀번호가 틀린 경우
      else if (err.message.includes("Invalid login credentials")) {
        errorDesc = lang === 'ko'
          ? "이메일 또는 비밀번호가\n맞지 않습니다."
          : "Wrong email or password.";
      }
      // 메일 인증을 아직 안 한 경우
      else if (err.message.includes("Email not confirmed")) {
        errorDesc = lang === 'ko'
          ? "메일 인증을 마친 뒤\n로그인해 주세요."
          : "Please verify your email first.";
      }
      // 이미 가입된 이메일인 경우
      else if (err.message.includes("already registered")) {
        errorDesc = lang === 'ko'
          ? "이미 가입된 이메일입니다."
          : "Email already registered.";
      }

      setMsgPopup({
        isOpen: true,
        title: t('popup', 'auth_error_title'),
        desc: errorDesc,
        onConfirm: null
      });
    } finally {
      setLoading(false);
    }
  };



  // 💉 새 버전이 배포되면 게임 중이 아닐 때(로비 등) 자동 새로고침 → 예전 코드로 계속 쓰는 일 방지
  useEffect(() => {
    const safeViews = ['lobby', 'modeSelect', 'ranking', 'tutorial', 'info', 'terms', 'privacy'];
    if (updateReady && safeViews.includes(view) && !msgPopup.isOpen) window.location.reload();
  }, [updateReady, view, msgPopup.isOpen]);



  // ------------------------------------------------------------------
  // 💉 [히스토리 제어] 뒤로 가기 버튼 감지 및 뷰 전환 동기화
  // ------------------------------------------------------------------
  useEffect(() => {
    if (view !== 'lobby') window.history.pushState({ view }, '', '');
    else window.history.replaceState({ view: 'lobby' }, '', '');

    const handlePopState = (event: PopStateEvent) => {
      if (event.state && event.state.view) setView(event.state.view);
      else setView('lobby');
    };
    window.addEventListener('popstate', handlePopState);
    return () => { window.removeEventListener('popstate', handlePopState); };
  }, [view]);
  


  // 💉 멀티플레이 페이지에서 뒤로가기(스와이프) 시 모드 선택 화면으로 이동
  useEffect(() => {
    if (view === 'multiplay') {
      // 1. 현재 히스토리에 가짜 지점을 하나 밀어넣어 '뒤로가기'가 가능하게 만듭니다.
      window.history.pushState(null, '', window.location.href);

      const handlePopState = () => {
        // 2. 사용자가 스와이프(뒤로가기)를 하면 'modeSelect'로 뷰를 전환합니다.
        setView('modeSelect');
      };

      // 브라우저 뒤로가기 이벤트 감시 시작
      window.addEventListener('popstate', handlePopState);

      return () => {
        // 3. 멀티플레이 페이지를 벗어나면 감시를 중단합니다 (메모리 누수 방지)
        window.removeEventListener('popstate', handlePopState);
      };
    }
  }, [view, setView]);



  // ------------------------------------------------------------------
  // 💉 새로운 효과음을 위한 Ref 추가
  // ------------------------------------------------------------------
  // ------------------------------------------------------------------
  // 💉 [인증] 구글 계정 간편 로그인 핸들러
  // ------------------------------------------------------------------
  const handleGoogleLogin = async () => {
    localStorage.setItem('pending_signout_others', '1');
    try { await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin, queryParams: { access_type: 'offline', prompt: 'consent' } } });
    } catch (error: any) { console.error(error.message); }
  };



  // ------------------------------------------------------------------
  // 💉 [카카오 계정 간편 로그인 핸들러 (handleGoogleLogin 아래에 추가)
  // ------------------------------------------------------------------
  const handleKakaoLogin = async () => {
    try {
      // 💉 Supabase에 설정한 Kakao Provider를 호출합니다.
      localStorage.setItem('pending_signout_others', '1');
      await supabase.auth.signInWithOAuth({ 
        provider: 'kakao', 
        options: { 
          redirectTo: window.location.origin, // 로그인 완료 후 현재 도메인으로 복귀
          queryParams: { access_type: 'offline', prompt: 'consent' } 
        } 
      });
    } catch (error: any) { 
      console.error("Kakao Login Error:", error.message); 
    }
  };


  // ------------------------------------------------------------------
  // 💉 모든 방에서 나가기
  // ------------------------------------------------------------------
  const handleLeaveAllRooms = async () => {
    if (currentUserId) {
      try {
        await supabase
          .from('room_participants')
          .delete()
          .eq('user_id', currentUserId);
        
        console.log("🧹 모든 방에서 퇴장 처리가 완료되었습니다.");
      } catch (e) {
        console.error("방 퇴장 처리 중 오류 발생:", e);
      }
    }
  }



  // ------------------------------------------------------------------
  // 💉 [세션 종료] 로그아웃 및 로컬 캐시 전체 삭제
  // ------------------------------------------------------------------
  const handleLogout = async () => {

    // if (currentRoomId) await leaveCurrentRoom();
    // 💉 현재 유저 ID가 있다면 DB의 모든 참여 목록 삭제
    // if (currentUserId) {
    //   try {
    //     await supabase
    //       .from('room_participants')
    //       .delete()
    //       .eq('user_id', currentUserId);
        
    //     console.log("🧹 모든 방에서 퇴장 처리가 완료되었습니다.");
    //   } catch (e) {
    //     console.error("방 퇴장 처리 중 오류 발생:", e);
    //   }
    // }
    handleLeaveAllRooms(); // 💉 방 퇴장 로직을 별도의 함수로 분리하여 재사용


    // 💉 [백업] 삭제 전 보존해야 할 설정값들을 수집합니다.
    const savedLang = localStorage.getItem('app_lang');
    const savedVol = volume.toString();
    const savedMute = isMuted.toString();
    const savedMode = localStorage.getItem('last_played_mode');
    // const currentLang = localStorage.getItem('app_lang');
    localStorage.clear();

    // 💉 [복구] 챙겨두었던 설정값들만 다시 저장합니다.
    if (savedLang) localStorage.setItem('app_lang', savedLang);
    localStorage.setItem('app_volume', savedVol);
    localStorage.setItem('app_isMuted', savedMute);
    if (savedMode) localStorage.setItem('last_played_mode', savedMode);

    supabase.auth.signOut({ scope: 'local' }).catch(err => console.warn(err)); // 이 기기만 로그아웃 (다른 기기는 유지)
    resetUserState();
    setTimeout(() => { window.location.reload(); }, 100);
  };



  // 💉 다른 곳에서 로그인해서 이 접속이 끊겼는지 확인 (src/hooks/useSessionKickCheck)
  // 게임 중에는 바로 끊지 않고, 게임이 끝나 다른 화면으로 가면 로그아웃
  const { kicked: sessionKicked, clearKicked } = useSessionKickCheck(isLoggedIn);

  useEffect(() => {
    if (!sessionKicked || view === 'battle' || view === 'multiBattle') return;
    clearKicked();
    // scope 'local': 이 기기만 로그아웃 (새로 로그인한 곳은 유지)
    supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    setMsgPopup({
      isOpen: true,
      title: lang === 'ko' ? "로그아웃됨" : "SIGNED OUT",
      desc: lang === 'ko' ? "다른 곳에서 로그인해서\n이 접속이 끊겼습니다." : "Signed in somewhere else.\nThis session has ended.",
      onConfirm: () => handleLogout()
    });
  }, [sessionKicked, view]);



  // ------------------------------------------------------------------
  // 💉 [내비게이션] 메뉴 이동 전 세션 유효성 강제 검사
  // ------------------------------------------------------------------
  const handleLobbyNavigation = async (targetView: 'modeSelect' | 'ranking' | 'shop' | 'tutorial') => {
    const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        setMsgPopup({
        isOpen: true,
        title: t('popup', 'session_expired_title'),
        desc: t('popup', 'msg_session_expired'),
        onConfirm: () => handleLogout() // 확인 누르면 로그아웃 실행
      });

      return;
    }
    if (targetView === 'modeSelect') resetGameSession();
    setView(targetView);
  };



  // ------------------------------------------------------------------
  // 💉 [게임 초기화] 라운드 및 소요 시간 세팅 초기화
  // ------------------------------------------------------------------
  const resetGameSession = () => {
    soloSessionRef.current = null;
    setSoloSession(null);
    setSessionCoins(0);
    setContinueCount(3);
  };

  // 혼자 하기 시작: 서버가 시드와 시작 라운드·시간을 정함 ('best' 최고 기록부터, 'load' 저장 불러오기)
  const startSoloGame = async (startType: 'new' | 'best' | 'load' = 'new') => {
    let sess: SoloSession;
    let startRound = 1;
    let startTime = 0;
    if (currentUserId) {
      const { data, error } = await supabase.rpc('start_game_session', { p_mode: selectedOption, p_start: startType });
      if (error || !data?.ok) {
        console.error("게임 시작 실패:", error || data?.reason);
        setMsgPopup({ isOpen: true, title: t('popup', 'title_error'), desc: lang === 'ko' ? "게임을 시작하지 못했습니다.\n잠시 후 다시 시도해 주세요." : "Could not start the game." });
        return;
      }
      sess = { id: data.id, seed: data.seed, diffOffset: data.diff_offset, itemRate: Number(data.item_rate), mode: data.mode };
      startRound = data.start_round;
      startTime = Number(data.start_time);
    } else {
      // 비로그인: 기록·보상 없이 로컬 시드로 플레이
      sess = { id: null, seed: crypto.randomUUID(), diffOffset: configs.multi_diff_offset || 2, itemRate: configs.item_drop_rate, mode: selectedOption };
    }
    soloSessionRef.current = sess;
    soloEventsRef.current = [];
    setSoloSession(sess);
    if (sess.mode !== selectedOption) setSelectedOption(sess.mode);
    setRound(startRound);
    setSessionStartTime(startTime);
    setSessionCoins(0);
    setContinueCount(3);
    setGameKey(Date.now());
    setView('battle');
  };




  // ------------------------------------------------------------------
  // 💉 [오디오] 버튼 클릭 사운드 재생
  // ------------------------------------------------------------------



  // ------------------------------------------------------------------
  // 💉 [게임 로직] 결과 처리 및 신기록 DB 업서트 핸들러
  // ------------------------------------------------------------------
  const handleGameOver = async (finalRound: number, entryTime: number) => {
    setResultData({ round: finalRound, time: entryTime, coins: sessionCoins, isNewRecord: false });
    setRound(finalRound); 
    setShowResultModal(true); 
    if (!currentUserId) return;
    try {
      // 서버가 입력 기록을 다시 판정해서 최고 기록·게임 기록 저장
      const solo = soloSessionRef.current;
      if (solo?.id) {
        const { data, error: syncError } = await supabase.rpc('sync_game_session', {
          p_id: solo.id, p_events: soloEventsRef.current, p_action: 'record'
        });
        if (syncError) throw syncError;
        if (!data?.ok) console.warn("기록 검증 실패:", data?.reason);
        else if (data.is_new_record) setResultData(prev => ({ ...prev, isNewRecord: true }));
      }
    } catch (err) { console.error(err); }
    // N판마다 광고는 결과 화면 버튼(checkAndShowAd)에서 처리
  };



  // ------------------------------------------------------------------
  // 💉 [플레이 로직] 최고 기록 지점부터 시작 (코인 차감 or 광고 시청)
  // ------------------------------------------------------------------
  const handlePlayFromBest = async () => {
    if (!currentUserId) return;
    const { data: record } = await supabase.from('mode_records').select('best_round, best_time').eq('user_id', currentUserId)
                                                    .eq('mode', selectedOption).maybeSingle();
    if (!record) {
      setMsgPopup({ isOpen: true, title: t('popup', 'title_notice'), desc: t('popup', 'no_best_record') });
      return;
    }
    const bestRound = record.best_round || 1;
    const bestInfo = t('popup', 'play_from_best_desc')
      .replace('{{mode}}', t('modeSelect', `mode_${selectedOption.split(' ')[0].toLowerCase()}`))
      .replace('{{round}}', String(bestRound));

    if (userCoins >= 100) {
      setMsgPopup({
        isOpen: true,
        title: t('popup', 'msg_continue_title'),
        desc: `${bestInfo}###-100`,
        onConfirm: async () => {
          const { data: spent, error: spendError } = await supabase.rpc('spend_coins', { p_reason: 'play_from_best' });
          if (spendError || !spent?.ok) {
            if (spendError) console.error(spendError);
            fetchUserData(currentUserId);
            setMsgPopup(prev => ({ ...prev, isOpen: false, onConfirm: null }));
            return;
          }
          setUserCoins(spent.coins);
          setMsgPopup(prev => ({ ...prev, isOpen: false, onConfirm: null }));
          await startSoloGame('best');
          setMsgPopup(prev => ({ ...prev, isOpen: false, onConfirm: null }));
        }
      });
    } else {
      setMsgPopup({
        isOpen: true,
        title: t('popup', 'msg_ad_start_title'),
        desc: t('popup', 'msg_watch_ad'),
        onConfirm: () => {
          setMsgPopup(prev => ({ ...prev, isOpen: false, onConfirm: null }));
          startRewardedAd('play_from_best', () => startSoloGame('best'));
        }
      });
    }
  };



  /* 💉 공통 세이브 함수 추가 */
  const handleSaveGame = async (gameMode: string, gameRound: number, gameTime: number) => {
    if (!currentUserId) return;

    try {
      // 1. 서버가 지금까지의 입력을 다시 판정해서 저장 + 불러오기 비용 카운트 리셋
      const solo = soloSessionRef.current;
      if (!solo?.id) throw new Error('no game session');
      const { data, error: saveError } = await supabase.rpc('sync_game_session', {
        p_id: solo.id, p_events: soloEventsRef.current, p_action: 'save'
      });
      if (saveError) throw saveError;
      if (!data?.ok) throw new Error(`save rejected: ${data?.reason}`);

      // 3. 성공 알림 및 데이터 갱신
      fetchUserData(currentUserId);
      setMsgPopup({ isOpen: true, title: t('popup', 'title_success'), desc: t('popup', 'save_done') });

    } catch (e) {
      console.error("Save Error:", e);
      setMsgPopup({ isOpen: true, title: t('popup', 'title_error'), desc: t('popup', 'save_failed') });
    }
  };


  // ------------------------------------------------------------------
  // 💉 [플레이 로직] 저장된 기록에서 이어하기 (비용 점증 로직 포함)
  // ------------------------------------------------------------------
  const handleLoadGame = async () => {
    if (!currentUserId) return;
    
    // 1. 저장된 데이터 확인
    const { data: save } = await supabase
      .from('game_saves')
      .select('*')
      .eq('user_id', currentUserId)
      .maybeSingle();

    if (!save) {
      setMsgPopup({ isOpen: true, title: t('popup', 'title_notice'), desc: t('popup', 'no_save') });
      return;
    }

    // ✨ 해당 모드의 내 최고 기록 가져오기
    const { data: bestRecord } = await supabase
      .from('mode_records')
      .select('best_round, best_time')
      .eq('user_id', currentUserId)
      .eq('mode', save.mode)
      .maybeSingle();

    // 2. 비용 계산 (0, 100, 200...)
    const cost = loadCount * 100;

    if (userCoins < cost) {
      setMsgPopup({ isOpen: true, title: t('popup', 'title_not_enough'), desc: t('popup', 'need_coins').replace('{{cost}}', String(cost)) });
      return;
    }

    // 3. 확인 팝업 - 현재 기록 정보 추가
    // 기록 정보만 구성 (UI의 info 영역)
    const modeName = t('modeSelect', `mode_${save.mode.split(' ')[0].toLowerCase()}`);
    const formattedSaveTime = Number(save.entry_time).toFixed(2);
    const formattedBestTime = bestRecord ? Number(bestRecord.best_time).toFixed(2) : "0.00";
    const bestRound = bestRecord?.best_round || 0;

    // 🚨 최고기록(best)과 저장기록(save) 정보를 모두 포함하여 구성
    const recordInfo = lang === 'ko' 
      ? `${modeName}\n저장기록@@@${save.round}라운드 ${formattedSaveTime}초\n내 최고기록@@@${bestRound}라운드 ${formattedBestTime}초`
      : `${modeName}\nSaved@@@Round ${save.round}, ${formattedSaveTime}s\nMy best@@@Round ${bestRound}, ${formattedBestTime}s`;

    // 2. ✨ 비용 정보만 구성 (UI의 desc 영역)
    const costText = cost === 0 
      ? t('popup', 'msg_save_load_free') 
      : `-${cost}`; // 강조를 위해 숫자만 표시

    setMsgPopup({
      isOpen: true,
      title: t('popup', 'msg_save_load_title'),
      // 구분자로 데이터 분리 전달
      desc: `${recordInfo}###${costText}`,


      onConfirm: async () => {
        // 코인 차감 및 카운트 증가 (비용은 서버에서 다시 계산)
        const { data: spent, error: spendError } = await supabase.rpc('spend_coins', { p_reason: 'load_save' });
        if (spendError || !spent?.ok) {
          if (spendError) console.error(spendError);
          fetchUserData(currentUserId);
          setMsgPopup(prev => ({ ...prev, isOpen: false, onConfirm: null }));
          return;
        }
        setUserCoins(spent.coins);
        
        // 게임 세팅 및 시작 (시작 라운드·시간은 서버가 저장 기록에서 가져옴)
        setMsgPopup(prev => ({ ...prev, isOpen: false, onConfirm: null }));
        await startSoloGame('load');
        
        // 로컬 데이터 갱신
        fetchUserData(currentUserId);
        setMsgPopup(prev => ({ ...prev, isOpen: false, onConfirm: null }));
      }
    });
  };



  // ------------------------------------------------------------------
  // 💉 [광고 로직] 보상형 광고 시청 완료 후 이어하기 처리 핸들러
  // ------------------------------------------------------------------
  // 보상형 광고: 실제 광고를 먼저 시도하고, 볼 수 있는 광고가 없으면(승인 전·앱 등) 대체 화면(AdOverlay)으로 보상
  // 광고 소리는 효과음 음소거 설정을 따름
  useEffect(() => { configureAds(isMuted); }, [isMuted]);

  const adFallbackRewardRef = useRef<(() => void) | null>(null);
  const [isAdLoading, setIsAdLoading] = useState(false);
  const adLoadingRef = useRef(false);
  const startRewardedAd = async (name: string, onReward: () => void) => {
    if (adLoadingRef.current) return; // 두 번 눌림 방지
    adLoadingRef.current = true;
    setIsAdLoading(true);
    const result = await showRewardedAd(name);
    adLoadingRef.current = false;
    setIsAdLoading(false);
    if (result === 'viewed') onReward();
    else if (result === 'unavailable') {
      adFallbackRewardRef.current = onReward;
      setShowAdOverlay(true);
    }
    // dismissed: 중간에 닫으면 보상 없음
  };

  // 광고 보고 이어하기
  const handleAdContinueSuccess = () => {
    setContinueCount(prev => prev - 1);
    setShowResultModal(false);
  };



  // ------------------------------------------------------------------
  // 💉 [인증 화면] 로그인하지 않은 유저에게 노출되는 시작 페이지
  // ------------------------------------------------------------------
  if (!isLoggedIn) {
    return (
      <AuthScreen
        t={t}
        lang={lang}
        onLanguageChange={handleLanguageChange}
        isSignUpMode={isSignUpMode}
        onToggleSignUpMode={() => setIsSignUpMode(!isSignUpMode)}
        email={email} setEmail={setEmail}
        password={password} setPassword={setPassword}
        username={username} setUsername={setUsername}
        referrerName={referrerName} setReferrerName={setReferrerName}
        loading={loading}
        onSubmit={handleAuthSubmit}
        onGoogleLogin={handleGoogleLogin}
        onKakaoLogin={handleKakaoLogin}
        playClickSound={playClickSound}
      />
    );
  }


  return (
    // 💉 메인 앱 화면: 드래그 방지(select-none) 및 모바일 최적화 스타일 추가
    // ------------------------------------------------------------------
    <div 
    
      className="min-h-[100dvh] bg-black text-white flex flex-col font-sans select-none overflow-x-hidden" 
       onContextMenu={(e) => e.preventDefault()}
      style={{ 
        WebkitUserSelect: 'none',    /* Safari/Chrome 드래그 방지 */
        WebkitTouchCallout: 'none', /* 모바일 롱프레스 메뉴(복사 등) 방지 */
        userSelect: 'none',          /* 표준 드래그 방지 */
        touchAction: 'manipulation'  /* 더블탭 줌 지연 방지 (게임성 향상) */
      }}
      onClick={() => { setIsUserMenuOpen(false); setIsSettingsMenuOpen(false); }}
    >
      
      
      {/* 💉 상단 헤더 섹션 (로고, 설정, 재화 표시) */}
      {!(view === 'battle' || view === 'multiBattle') && (
        <AppHeader
          t={t}
          isSettingsMenuOpen={isSettingsMenuOpen}
          onToggleSettingsMenu={() => setIsSettingsMenuOpen(!isSettingsMenuOpen)}
          isUserMenuOpen={isUserMenuOpen}
          onToggleUserMenu={() => setIsUserMenuOpen(!isUserMenuOpen)}
          onOpenSettings={() => { handleLeaveAllRooms(); playClickSound(); setView('settings'); }}
          onOpenInfo={() => { handleLeaveAllRooms(); playClickSound(); setView('info'); }}
          onLogoClick={() => { handleLeaveAllRooms(); playClickSound(); if(currentRoomId) leaveCurrentRoom(); setView('lobby'); }}
          onLogout={handleLogout}
          isAdmin={isAdmin}
          visitorStats={visitorStats}
          userNickname={userNickname}
          userCoins={userCoins}
          playClickSound={playClickSound}
        />
      )}


      {/* 💉 메인 메인 콘텐츠 렌더링 영역 */}
     
      <main className={`flex-1 flex flex-col items-center justify-start p-0 min-h-0 h-full pb-10 ${
        (view === 'battle' || view === 'multiBattle') ? 'overflow-hidden' : ''
      }`}>

        {view === 'settings' && (
          <SettingsPage 
            userNickname={userNickname} onSaveNickname={(nick: string) => handleSaveNickname(nick)} 
            volume={volume} setVolume={setVolume} isMuted={isMuted} setIsMuted={setIsMuted} 
            onBack={() => setView('lobby')} playClickSound={playClickSound} currentLang={lang} onLangChange={handleLanguageChange} 
            t={(key: string) => t('settings', key)} 
            onChangePassword={handleChangePassword} 
            canChangePassword={authProvider === 'email'}
            onDeleteAccount={handleDeleteAccount}
            referralCode={myReferralCode}
            friends={friends}
            pendingReceived={pendingReceived}
            onSendFriendRequest={sendRequest}
            onAcceptFriendRequest={acceptRequest}
            onRemoveFriend={removeFriend}
          />
        )}


        


        {view === 'lobby' && (
          <LobbyScreen
            t={t}
            stats={stats}
            onShare={handleShare}
            onNavigate={(target) => { handleLeaveAllRooms(); playClickSound(); handleLobbyNavigation(target); }}
            playClickSound={playClickSound}
          />
        )}

        {view === 'modeSelect' && (
          <ModeSelectScreen
            t={t}
            selectedOption={selectedOption}
            onSelectMode={(opt) => { playClickSound(); setSelectedOption(opt); localStorage.setItem('last_played_mode', opt); }}
            onBack={() => { handleLeaveAllRooms(); playClickSound(); setView('lobby'); }}
            onStartSingle={() => { handleLeaveAllRooms(); playClickSound(); startSoloGame('new'); }}
            onStartMulti={() => { handleLeaveAllRooms(); playClickSound(); setView('multiplay'); }}
            onPlayFromBest={() => { handleLeaveAllRooms(); playClickSound(); handlePlayFromBest(); }}
            onLoadGame={() => { handleLeaveAllRooms(); playClickSound(); handleLoadGame(); }}
          />
        )}


        {view === 'multiplay' && 
          <MultiplayPage 
          setCurrentRoomMode={setCurrentRoomMode}

          isItemMode={isItemMode}           // 💉 현재 값 전달
          setIsItemMode={setIsItemMode}     // 💉 값을 바꾸는 함수 전달

          selectedMode={selectedOption} 
          onBack={() => { playClickSound(); setView('modeSelect'); }} 

          // 💉 [수술 시작] 기존 한 줄을 아래와 같이 async 블록으로 확장합니다.
          onJoin={async (roomId) => { 
            playClickSound(); 

            // 1. Supabase에서 해당 방의 아이템 모드 여부를 확인합니다.
            const { data: room } = await supabase
              .from('rooms')
              .select('is_item_mode')
              .eq('id', roomId)
              .single();

            if (room) {
              // 2. 방 정보를 바탕으로 현재 모드 저장
              // (App.tsx 상단에 setCurrentRoomMode가 정의되어 있어야 합니다)
              setCurrentRoomMode(room.is_item_mode ? 'item' : 'normal');
            }

            setCurrentRoomId(roomId); 
            setView('waitingRoom'); 
          }}

          playClickSound={playClickSound}
          t={(key: string) => t('multiplay', key)}
          tAll={t}
          // 🔥 [핵심 추가] 게임 내 팝업을 띄우기 위한 함수 전달
          onShowPopup={(title: string, desc: string) => {
            setMsgPopup({ isOpen: true, title, desc, onConfirm: null });
          }}
        />}

        {view === 'waitingRoom' && currentRoomId && (
          <WaitingRoom 
            roomId={currentRoomId} 
            t={(viewKey, itemKey) => t(viewKey as any, itemKey)}
            lang={lang}
            onLeave={async () => { playClickSound(); await leaveCurrentRoom(); setView('multiplay'); }} 
            onStartGame={() => { playClickSound(); setView('multiBattle'); }}
            // ✨ [추가] 팝업 제어 함수를 props로 내려줍니다.
            onShowPopup={(title: string, desc: string) => {
              setMsgPopup({ isOpen: true, title, desc, onConfirm: null });
            }}
          />
        )}


        {/* 멀티플레이 게임 엔진 */}
        {view === 'multiBattle' && currentRoomId && 
          <MultiGameEngine 
            roomId={currentRoomId} 
            sessionRef={multiSessionRef}
            userNickname={userNickname} 
            sessionCoins={sessionCoins} 
            sessionItems={sessionItems}
            isItemMatch={currentRoomMode === 'item' || currentRoomMode === 'ITEM'} 
            userItems={userItems || { stop: 0, switch: 0, color: 0, heal: 0 }}
            configs={configs}
            t={(viewKey, itemKey) => t(viewKey as any, itemKey)}


            // 💉 아이템 사용 시 실제 차감 로직
            // 차감·공격 대상 선정·효과 기록은 서버 함수 use_item이 한 번에 처리
            // (1등이면 나머지 전원, 아니면 1등만 공격 / 상대가 없으면 공격 아이템은 차감 안 함)
            onUseItem={async (itemType) => {
              if (!currentUserId || !currentRoomId) return;

              // 공격 아이템은 상대가 있을 때만 (힐은 혼자여도 사용 가능)
              const hasOpponent = (participants?.length || 0) >= 2;
              if (itemType !== 'heal' && !hasOpponent) {
                console.warn("⚠️ 공격 중단: 상대방이 명단에 없거나 혼자 있습니다.");
                return;
              }

              // 1. 즉시 로컬 UI 차감
              setUserItems(prev => ({
                ...prev,
                [itemType]: Math.max(0, prev[itemType as keyof UserItems] - 1)
              }));

              // 2. 서버에서 차감 + 공격
              const { data, error } = await supabase.rpc('use_item', {
                p_room_id: currentRoomId,
                p_item_type: itemType
              });

              if (error || data?.used === false) {
                if (error) console.error("🏥 아이템 처리 중 오류 발생:", error);
                fetchUserData(currentUserId); // 실제 보유 수량으로 되돌리기
              } else {
                console.log(`✅ ${itemType} 사용 완료:`, data);
              }
            }}


            playIceSound={playIceSound}
            playClickSound={playClickSound} 
            playBeepSound={playBeepSound}
            playWhickSound={playWhickSound}
            playTockSound={playTockSound}
            onSaveRewards={saveSessionRewards}
            onEarnCoin={() => setSessionCoins(prev => prev + 1)} // 💉 수정: 세션 코인만 증가

            // 💉 멀티플레이 라운드 클리어 시 아이템 주사위 굴리기
            onRoundClear={(next) => {
              // 서버와 같은 시드 계산으로 아이템 추첨 (실제 지급은 끝날 때 서버가 판정)
              const ms = multiSessionRef.current;
              if (!ms) return;
              rollRoundItem(ms.seed, next - 1, ms.itemRate).then(newItem => {
                if (newItem) {
                  setSessionItems(prev => ({ ...prev, [newItem]: prev[newItem] + 1 }));
                  console.log(`🎁 멀티플레이 아이템 획득: ${newItem}`);
                }
              });
            }}

            onGameOver={(finalRound, totalTime) => { 
              // 💉 뷰 전환(setView) 코드를 삭제하여 결과창 모달이 유지되도록 함
              if (currentUserId) fetchUserData(currentUserId); 
              
              // 필요하다면 여기서 게임 로그 기록 등 비동기 로직만 수행
              console.log(`🏁 Game Finished: Round ${finalRound}`);
            }}

            onBackToRoom={() => {
              setView('waitingRoom');
            }}

            onBackToLobby={async () => {
              playClickSound();
              await saveSessionRewards(); 
              if (currentUserId) fetchUserData(currentUserId); 
              if (currentRoomId) leaveCurrentRoom();
              setView('multiplay'); 
            }} 
          />
        }

        {view === 'tutorial' && 
          <TutorialPage onBack={() => { playClickSound(); setView('lobby'); }} dailyCoinCap={configs.daily_coin_cap} lang={lang} backLabel={t('modeSelect', 'btn_back')} />}

        {view === 'battle' && soloSession &&
          <GameEngine 
            key={gameKey} 
            seed={soloSession.seed}
            diffOffset={soloSession.diffOffset}
            onRoundStart={(r, entry) => {
              const events = soloEventsRef.current;
              const last = events[events.length - 1];
              if (last && last.r === r) { if (last.a.length === 0) last.t = entry; return; }
              events.push({ r, t: entry, a: [] });
            }}
            onAnswer={(idx) => {
              const events = soloEventsRef.current;
              events[events.length - 1]?.a.push(idx);
            }}
            round={round} 
            mode={selectedOption} 
            initialTime={sessionStartTime} 
            configs={configs}
            
            // 💉 추가된 세션 코인 값 (UI 표시용)
            sessionCoins={sessionCoins} 
            
            playClickSound={playClickSound}
            playTockSound={playTockSound}
            playWhickSound={playWhickSound}
            playBeepSound={playBeepSound}
            
            // 💉 즉시 서버에 저장하지 않고, 세션 상태값만 올림
            onEarnCoin={() => setSessionCoins(prev => prev + 1)} 
            
            onExecuteSave={handleSaveGame}

            onRoundClear={(next) => { 
              playWhickSound(); 
              setRound(next);
              
              // 💉 라운드 클리어 시 아이템 추첨 (서버와 같은 시드 계산, 실제 지급은 서버가 판정)
              rollRoundItem(soloSession.seed, next - 1, soloSession.itemRate).then(newItem => {
                if (newItem) {
                  setSessionItems(prev => ({ ...prev, [newItem]: prev[newItem] + 1 }));
                  console.log(`🎁 아이템 획득: ${newItem}`);
                }
              });
            }}


            onGameOver={(r, t) => { playBeepSound(); handleGameOver(r, t); }}
            
            // 💉 로고 클릭 시 로비로 가기 전 서버에 저장
            onBackToLobby={async () => {
              await saveSessionRewards(); 
              setView('lobby');
            }}
            
            isModalOpen={showResultModal} 
            t={(key: string) => t('game', key)} 
          />
        }

        {view === 'ranking' && 
          <RankingPage onBack={() => { playClickSound(); setView('lobby'); }} 
          playClickSound={playClickSound} userNickname={userNickname} t={(key) => t('ranking', key)} />}



        {/* 💉 ShopPage 호출부 수정 */}
        {view === 'shop' && 
          <ShopPage 
            onBack={() => { playClickSound(); setView('lobby'); }} 
            userCoins={userCoins} 
            userItems={userItems} 
            configs={configs}
            currentUserId={currentUserId} 
            t={(viewKey, itemKey) => t(viewKey as any, itemKey)}
            onUpdateCoins={(newAmount) => { 
              setUserCoins(newAmount); 
              localStorage.setItem('cached_coins', newAmount.toString()); 
            }}
            // 광고 보상 아이템 (DB 지급은 서버 함수 claim_ad_reward가 처리)
            onItemsUpdated={(items) => setUserItems(items)}
            soloItems={soloItems}
          />
        }


        {view === 'info' && <InfoPage onBack={() => { playClickSound(); setView('lobby'); }} backLabel={t('modeSelect', 'btn_back')} />}
        

        {/* 이용약관 및 개인정보처리방침 */}
        {(view === 'terms' || view === 'privacy') && (
          <LegalScreen t={t} kind={view} onBack={() => { playClickSound(); setView('lobby'); }} />
        )}


      </main>



      {/* 💉 웹 전용 푸터: 게임 중에는 숨기고, 평소에는 스크롤해야 보임 */}
      {!(view === 'battle' || view === 'multiBattle') && (
        <AppFooter t={t} onNavigate={setView} playClickSound={playClickSound} />
      )}


      {/* 💉 오버레이 모달 및 시스템 팝업 렌더링 */}
      <AdOverlay 
        isOpen={showAdOverlay} 
        onClose={() => { setShowAdOverlay(false); adFallbackRewardRef.current = null; }}
        onReward={() => { const reward = adFallbackRewardRef.current; adFallbackRewardRef.current = null; reward?.(); }}
        lang={lang}
      />
      <AdLoading isOpen={isAdLoading} lang={lang} />


      <ResultModal 
        isOpen={showResultModal} 
        mode={selectedOption} 
        round={resultData.round} 
        time={resultData.time} 
        earnedCoins={sessionCoins}
        sessionItems={sessionItems} // 💉 기존 resultData.coins 대신 현재 세션 코인 전달
        userCoins={userCoins} 
        isNewRecord={resultData.isNewRecord} 
        continueCount={continueCount} 
        continueCost={configs.result_continue_cost} 
        configs={configs}
        onSaveGame={handleSaveGame}
        
        // 💉 [신규 추가] 잃어버린 도구들을 여기서 쥐어줍니다.
        playClickSound={playClickSound}
        onSaveRewards={saveSessionRewards} 
        
        onContinue={async () => { 
          if (userCoins < CONTINUE_COST || !currentUserId) return;
          const { data: spent, error: spendError } = await supabase.rpc('spend_coins', { p_reason: 'continue' });
          if (spendError || !spent?.ok) {
            if (spendError) console.error(spendError);
            fetchUserData(currentUserId);
            return;
          }
          setUserCoins(spent.coins); 
          setContinueCount(prev => prev - 1); 
          setShowResultModal(false); 
        }} 
        onRetry={() => { 
          setShowResultModal(false); 
          startSoloGame('new'); 
        }} 
        onLobby={() => { 
          setShowResultModal(false); 
          resetGameSession(); 
          setView('modeSelect'); 
        }} 
        onShop={() => { 
          setShowResultModal(false); 
          setView('shop'); 
        }} 
        onWatchAd={() => startRewardedAd('continue', handleAdContinueSuccess)} 
        t={(key: string) => t('resultModal', key)}
      />


      <MessagePopup
        t={t}
        lang={lang}
        popup={msgPopup}
        canClick={canClickPopup}
        onClose={() => setMsgPopup(prev => ({ ...prev, isOpen: false, onConfirm: null }))}
        playClickSound={playClickSound}
      />

      {/* 비밀번호 재설정 메일 링크로 들어왔을 때: 새 비밀번호 입력 */}
      {showNewPassword && (
        <div className="fixed inset-0 z-[390] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-[280px] bg-zinc-900 border-2 border-[#FF9900] rounded-[40px] p-8 flex flex-col items-center text-center">
            <h3 className="text-2xl font-black text-white italic uppercase tracking-tighter mb-5">{t('popup', 'new_password_title')}</h3>
            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoFocus
              placeholder={t('popup', 'new_password_placeholder')}
              className="w-full h-12 bg-black border border-zinc-700 rounded-2xl px-4 text-sm text-white outline-none focus:border-[#FF9900] font-bold mb-5" />
            <div className="flex gap-3 w-full">
              <button onClick={() => { playClickSound(); submitNewPassword(); }} className="flex-1 h-10 rounded-2xl font-bold text-sm bg-[#FF9900] text-black">{t('settings', 'confirm')}</button>
              <button onClick={() => { playClickSound(); setShowNewPassword(false); setNewPassword(''); }} className="flex-1 h-10 rounded-2xl font-bold text-sm bg-zinc-800 text-white border border-zinc-600">{t('settings', 'cancel')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
