import { useState, useEffect, useRef } from 'react';
import { supabase } from './supabaseClient';
import MultiResultModal from './MultiResultModal'; 
import { makeRound, type MultiSession } from './utils/gameSeed';

interface MultiGameProps {
  roomId: string;
  userNickname: string;
  onSaveRewards: () => Promise<void>;
  playClickSound: () => void;
  playBeepSound: () => void;
  playWhickSound: () => void;
  playTockSound: () => void;
  onEarnCoin: () => void;
  onRoundClear: (nextRound: number) => void;
  onGameOver: (finalRound: number, totalTime: number) => void;
  onBackToLobby: () => void;
  onBackToRoom: () => void;
  sessionCoins: number;
  sessionItems: { stop: number; switch: number; color: number; heal: number };
  isItemMatch: boolean; // 💉 아이템전 여부 추가
  userItems: { stop: number; switch: number; color: number; heal: number };
  onUseItem: (itemType: string) => void; // 아이템 사용 서버 전송용
  playIceSound: () => void;
  configs: any;
  t: (view: string, key: string) => string;
  sessionRef: React.MutableRefObject<MultiSession | null>; // 서버 검증 세션 (App이 끝날 때 보상 정산에 사용)
}



export default function MultiGameEngine({ 
  isItemMatch, // 💉 꺼내기
  userItems,
  onUseItem,
  roomId, 
  userNickname, 
  sessionCoins, 
  sessionItems,
  playClickSound, 
  playBeepSound, 
  playIceSound,
  playWhickSound,
  playTockSound,
  onSaveRewards, 
  onEarnCoin, 
  onRoundClear,
  onGameOver, 
  onBackToLobby,
  onBackToRoom,
  configs,
  t,
  sessionRef,
}: MultiGameProps) {


  // --- 상태 관리 ---
  const [currentRound, setCurrentRound] = useState(1);
  const [playTime, setPlayTime] = useState(0); 
  const [isCleared, setIsCleared] = useState(false); 
  const [isEliminated, setIsEliminated] = useState(false); 
  const [participants, setParticipants] = useState<any[]>([]);
  const [roomData, setRoomData] = useState<any>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showResult, setShowResult] = useState(false);

  const [hasAttackedThisRound, setHasAttackedThisRound] = useState(false);
  const [launchedAttackId, setLaunchedAttackId] = useState<string | null>(null);

  const [isRoundTransition, setIsRoundTransition] = useState(false);
  const [isGameOverTransition, setIsGameOverTransition] = useState(false);

  // 1. ✨ 내 라운드에 해당하는 1등 기록이 있는지 확인
  const myRoundFirstClearAt = roomData?.round_clear_times?.[currentRound];

  // 2. 시간차 계산 (내 라운드 기록이 있을 때만 계산)
  const timeGap = myRoundFirstClearAt ? (playTime - myRoundFirstClearAt) : 0;
  const remainingDeathTime = (configs.multi_limit_time_sec || 30) - timeGap;

  // 3. UI 스위치 (내 라운드 기록이 존재할 때만 작동)
  const showHurryUp = !!myRoundFirstClearAt && !isCleared && !isEliminated && !showResult;
  const isUrgent = showHurryUp && remainingDeathTime <= 5;


  // 1. 기존 useState 삭제 또는 주석 처리
  // const [bufferedEffect, setBufferedEffect] = useState<string | null>(null);

  // 2. 💉 최신 값을 실시간으로 담아둘 Ref 생성
  const bufferedEffectRef = useRef<string | null>(null);

  const [isColorActive, setIsColorActive] = useState(false);

  // 칼라 공격 발동 함수
  const triggerColorEffect = () => {
    console.log("🎨 칼라 공격 발동: 문제 색상 제거!");
    setFlashingItem('color'); // 중앙에 itemColor.png 번쩍임
    setIsColorActive(true);   // 칼라 효과 활성화
    
    if (typeof playBeepSound === 'function') playBeepSound();

    setTimeout(() => {
      setFlashingItem(null);
      // 🔥 [핵심 추가] DB의 공격 신호를 삭제하여 무한 루프 방지
      // 이 작업을 안 해주면 라운드가 바뀔 때마다 리스너가 다시 칼라 공격을 감지합니다.
      supabase.from('room_participants')
        .update({ effect_type: null, effect_at: null })
        .eq('user_id', currentUserId)
        .then(({ error }) => {
          if (!error) console.log("✅ 칼라 공격 신호 처리 완료 및 DB 초기화");
        });
    }, 600);
  };



  // 💉 게임 도중 이탈 시 방장 승계 및 데이터 정리 로직
  const handleExitGame = async () => {
    if (!currentUserId || !roomId) return;

    const isCreator = roomData?.creator_id === currentUserId;

    // 1. 👑 나밖에 없으면 참가 기록을 지움 → DB 트리거가 빈 방 삭제 (방장 위임도 트리거가 처리)
    if (isCreator) {
      const { count } = await supabase
        .from('room_participants')
        .select('user_id', { count: 'exact', head: true })
        .eq('room_id', roomId)
        .neq('user_id', currentUserId);

      if (!count) {
        await supabase.from('room_participants').delete().eq('room_id', roomId).eq('user_id', currentUserId);
        return;
      }
    }

    // 2. 🧼 [수정 포인트] 유령 데이터 세척
    // 'is_dead: true'로 남기면 상대방 화면에 'FAIL'로 고정되어 버립니다.
    // 수치를 1라운드/0초로 닦아내야 다시 들어왔을 때 'LOBBY' 상태로 예쁘게 보입니다.
    supabase.from('room_participants')
      .update({ 
        is_dead: false,      // 🧼 탈락 상태 해제
        is_cleared: false,   // 🧼 클리어 상태 해제
        current_round: 1,    // 🧼 라운드 리셋
        play_time: 0         // 🧼 시간 리셋
      })
      .eq('room_id', roomId)
      .eq('user_id', currentUserId)
      .then(); // 브라우저가 닫히기 전 최대한 빨리 전송
  };




  // 이 코드는 isItemMatch나 userItems 값이 실제로 바뀔 때만 실행됩니다.
  useEffect(() => {
    console.log("✅ [아이템 모드 설정 확인]:", isItemMatch);
    console.log("📦 [현재 인벤토리]:", userItems);
  }, [isItemMatch, userItems]);


  // 1. 공격 상태 관리
  const [isFrozen, setIsFrozen] = useState(false);
  const [flashingItem, setFlashingItem] = useState<string | null>(null);
  const [freezeCount, setFreezeCount] = useState<number>(0);


  // 버튼 순서 상태 추가 (0: scissor, 1: rock, 2: paper)
  const [buttonOrder, setButtonOrder] = useState<number[]>([1, 2, 0]); // 바위, 보, 가위 순서



  useEffect(() => {
    if (!currentUserId || !roomId) return; 

    const channel = supabase.channel(`room_attacks_${roomId}`)
      .on('postgres_changes', { 
        event: 'UPDATE', schema: 'public', table: 'room_participants',
        filter: `user_id=eq.${currentUserId}` 
      }, (payload) => {
        const { effect_type, effect_at } = payload.new;

        if (effect_at && effect_type) {
          console.log("📥 [최신 공격 수신]:", effect_type);
          // 💉 즉시 Ref에 저장하여 함수들이 바로 읽을 수 있게 합니다.
          bufferedEffectRef.current = effect_type; 
        }
      }).subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [roomId, currentUserId]);




  /* 💉 내 존재 여부 감시 (강퇴 감지) */
  useEffect(() => {
    if (!currentUserId || !participants || participants.length === 0) return;

    // 참여자 명단에 내가 있는지 확인
    const amIStillInRoom = participants.some(p => p.user_id === currentUserId);

    // 내가 명단에 없는데, 내가 스스로 나간 게(isExiting) 아니라면 -> 강퇴당한 것!
    if (!amIStillInRoom && !showResult) {
      // 게임 중 강퇴당하면 즉시 종료
      onGameOver(1, 0); 
      onBackToLobby();
    } 
    else if (!amIStillInRoom && showResult) {
      // 결과창에서 강퇴당하면 알림 없이 조용히 로비로 보냄
      onBackToLobby();
    }
  }, [participants, currentUserId, showResult]);
    


  const triggerSwitchEffect = () => {
    console.log("🌪️ 위치 변경 공격 즉시 발동!");

    setFlashingItem('switch'); // 스위치 아이콘 3회 깜빡임

    // 버튼 순서 즉시 셔플
    setButtonOrder(prev => {
      const newOrder = [...prev];
      for (let i = newOrder.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [newOrder[i], newOrder[j]] = [newOrder[j], newOrder[i]];
      }
      return newOrder;
    });

    if (typeof playBeepSound === 'function') playBeepSound();

    setTimeout(() => {
      setFlashingItem(null);
      // 효과 종료 후 DB 초기화 (공통 로직)
      supabase.from('room_participants')
        .update({ effect_type: null, effect_at: null })
        .eq('user_id', currentUserId).then();
    }, 600);
  };


  /* 💉 30초 시간 제한 감시 로직  */
  useEffect(() => {
    // ✨ 내 라운드 전용 기록 확인
    const myRoundFirstClearAt = roomData?.round_clear_times?.[currentRound];

    if (!myRoundFirstClearAt || isCleared || isEliminated) return;

    const limitTime = configs.multi_limit_time_sec || 30;
    const timeGap = playTime - myRoundFirstClearAt;
    

    if (timeGap >= limitTime) {
      console.log(`💀 ${currentRound}라운드 30초 초과로 탈락!`);
      handleElimination("TIME_OVER");
    }
  }, [playTime, roomData?.round_clear_times, currentRound, isCleared, isEliminated]);


  // 💉 5초 멈춤 발동 함수
  const triggerStopEffect = () => {
    console.log('❄️ ${configs.multi_item_stop_sec}초 멈춤 공격 즉시 발동!'); 

    // 1. 모든 상태를 지연 없이 즉시 업데이트
    setFlashingItem('stop');      // 중앙 아이콘 깜빡임 시작
    setFreezeCount(configs.multi_item_stop_sec);        // 빨간색 소수점 카운트다운 즉시 시작 (버튼은 이때 사라짐)
    
    if (typeof playIceSound === 'function') playIceSound();

    // 2. 중앙 아이콘만 연출이 끝난 뒤에 슬쩍 치워줍니다.
    setTimeout(() => {
      setFlashingItem(null); 
    }, 600); 
  };

  // 💉 소수점 타이머 감시자 (10ms 단위 업데이트)
  useEffect(() => {
    if (freezeCount > 0) {
      const timer = setInterval(() => {
        setFreezeCount((prev) => {
          const nextValue = prev - 0.01;
          if (nextValue <= 0) {
            clearInterval(timer);
            // DB 초기화 로직 (기존과 동일)
            supabase.from('room_participants')
              .update({ effect_type: null, effect_at: null })
              .eq('user_id', currentUserId).then();
            return 0;
          }
          return nextValue;
        });
      }, 10); // 0.01초마다 실행
      return () => clearInterval(timer);
    }
  }, [freezeCount, currentUserId]);



  const coinRef = useRef(0);
  


  // 멀티플레이도 '라운드 진입 시간'을 기준으로 기록
  const roundEntryTimeRef = useRef(0);

  // 서버 검증 세션: 서버 시드로 문제를 만들고 입력을 기록 → 끝날 때 서버가 다시 판정해서 보상 지급
  // 방에 혼자 시작한 연습 게임은 탈락 때 혼자 하기 랭킹에도 반영
  const sessionStartRef = useRef<Promise<void> | null>(null); // 초기화가 여러 번 돌아도 세션 시작은 한 번만
  const practiceRecordedRef = useRef(false);



  // 💉 현재 라운드에서 '사용 예약'한 아이템 상태
  const [pendingAttack, setPendingAttack] = useState<string | null>(null);
  const [pendingHeal, setPendingHeal] = useState(false);



  // 💉 아이템 클릭 시 즉시 서버로 발사하는 로직
  const handleItemClick = (type: string) => {
    // 아이템이 없으면 무시
    if (userItems[type as keyof typeof userItems] <= 0) return;

    // 🚀 공격 아이템(힐 제외)을 썼다면 이번 라운드 공격 완료 처리
    if (type === 'heal') {
      // 1. 멈춤 공격 해제: 카운트다운을 즉시 0으로 리셋
      setFreezeCount(0);
      
      // 2. 색상 공격 해제: 이미지 경로의 _g 접미사 제거를 위해 false로 설정
      setIsColorActive(false);
      
      // 3. 버튼 위치 복구: 뒤섞인 순서를 [바위(1), 보(2), 가위(0)] 정위치로 리셋
      setButtonOrder([1, 2, 0]);

      // 4. DB 상태 초기화: 자신에게 걸려있는 공격 신호를 제거하여 리스너 중복 작동 방지
      supabase.from('room_participants')
        .update({ effect_type: null, effect_at: null })
        .eq('user_id', currentUserId)
        .then();

      // 5. 힐 아이템 전용 시각적 피드백 활성화
      setPendingHeal(true);
      setTimeout(() => setPendingHeal(false), 500);

      console.log("힐 아이템 사용: 모든 공격 효과 제거 및 버튼 위치 복구 완료");
    } else {
      // 공격 아이템 사용 로직 (기존 중복 공격 방지 유지)
      if (hasAttackedThisRound) return;
      setHasAttackedThisRound(true);
      setLaunchedAttackId(type);
      
      setPendingAttack(type);
      setTimeout(() => setPendingAttack(null), 500);
    }
    
    // 🚀 [핵심] 즉시 서버 전송 및 차감 
    console.log(`🚀 ${type} 아이템 즉시 발동!`);
    onUseItem(type);

    // 💉 [추가] 시각적으로 어떤 버튼이 눌렸는지 잠시 불이 들어오게 하려면 
    // pendingAttack을 활용하거나 애니메이션을 트리거합니다.
    setPendingAttack(type); 
    setTimeout(() => setPendingAttack(null), 500);

    // 힐(Heal)인 경우 내 로컬에서 추가 연출이 필요하다면 여기에 작성
    if (type === 'heal') {
      // 💉 예: setHp(prev => prev + 1); (필요시)
    }
  };



  // 게임 로직 관련
  const [aiSelect, setAiSelect] = useState<number[]>([]);
  const [targetConditions, setTargetConditions] = useState<string[]>([]);
  const [questionTurn, setQuestionTurn] = useState(0);
  const [isMemoryPhase, setIsMemoryPhase] = useState(true);
  const [solvedIndices, setSolvedIndices] = useState<number[]>([]); 
  const [satisfiedConditions, setSatisfiedConditions] = useState<string[]>([]); 

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const myRoundRef = useRef(1);

  // --- 1. 초기 설정 ---
  useEffect(() => {
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) setCurrentUserId(user.id);
      await fetchRoomAndParticipants();
    };
    init();

    const channel = supabase.channel(`multi_game_${roomId}`, {
      config: { presence: { key: currentUserId || undefined } }
    })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` }, 
        (payload) => { setRoomData(payload.new); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_participants', filter: `room_id=eq.${roomId}` }, 
        () => fetchParticipants())
      


      .on('presence', { event: 'leave' }, ({ leftPresences }) => {
        // 🛡️ 1. 방장만 수행
        if (roomData?.creator_id !== currentUserId) return;

        leftPresences.forEach(async (p: any) => {
          if (!p.user_id) return;

          // 🔥 [안전장치 1] 아주 짧은 지연시간(예: 1초)을 주어 재접속 기회를 줍니다.
          // 새로고침 시 '나감 -> 들어옴'이 거의 동시에 일어나기 때문입니다.
          setTimeout(async () => {
            
            // 🔥 [안전장치 2] 현재 채널의 최신 Presence 상태를 다시 확인합니다.
            const currentPresences = channel.presenceState();
            const isStillGone = !Object.values(currentPresences).some((pres: any) => 
              pres.some((u: any) => u.user_id === p.user_id)
            );

            // 진짜로 아직도 목록에 없을 때만 청소를 집도합니다.
            if (isStillGone) {
              console.log(`🧼 유저 ${p.user_id}가 확실히 떠났습니다. 데이터 정리 중...`);
              
              // 방장만 쓸 수 있는 서버 함수로 탈락 처리 (is_dead, 라운드·시간 리셋)
              const { error } = await supabase.rpc('mark_player_left', {
                p_room_id: roomId,
                p_user_id: p.user_id
              });
              if (error) console.error("🧼 이탈 유저 정리 실패:", error);
            } else {
              console.log(`♻️ 유저 ${p.user_id}가 즉시 복귀했습니다. 청소를 취소합니다.`);
            }
          }, 1000); // 1초의 유예 시간
        });
      })


      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED' && currentUserId) {
          // 💉 [추가] 내 접속 상태 추적 시작
          await channel.track({ user_id: currentUserId });
        }
      });

    // 💉 [추가] 브라우저 종료 시 이탈 로직 연결
    const handleBeforeUnload = () => { handleExitGame(); };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => { 
      if (timerRef.current) clearInterval(timerRef.current);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      supabase.removeChannel(channel); 
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, currentUserId, roomData?.creator_id]);



  /* 💉 [MultiGameEngine.tsx] 라운드 클리어 로직 수정 */
  const handleLocalRoundClear = () => {
    setIsRoundTransition(true); // 🎬 연출 시작!
    
    // 1초(혹은 0.8초) 후에 실제 다음 라운드로 전환
    setTimeout(() => {
      playWhickSound(); //
      setIsRoundTransition(false);
      onRoundClear(currentRound + 1); // 실제 부모(App.tsx)의 라운드 증가 호출
    }, 1000);
  };



  // --- 2. 게임 종료 감지 ---
  useEffect(() => {

    // 0. 기초 검증: 참가자나 방 데이터가 없으면 실행 안 함
    if (!participants || participants.length === 0 || !roomData) return;


    // ✨ [추가] 이미 결과창이 떠 있다면 아래 로직을 더 이상 실행하지 않음
    if (showResult) return;



    // 1. ✨ [모두 종료 확인]
    // 모든 참가자가 죽었거나(is_dead), 클리어했거나(is_cleared), 
    // 혹은 이미 다음 라운드(p.current_round > currentRound)로 넘어갔는지 확인
    const allFinished = participants.every(p => p.is_dead || p.is_cleared || p.current_round > currentRound);
    
    // 2. ✨ [기록 자동 청소] 
    // 방장이고 + 모두가 이번 세그먼트를 끝냈고 + 기록지가 비어있지 않을 때만 실행
    if (allFinished && roomData.creator_id === currentUserId) {
      const hasRecords = roomData.round_clear_times && Object.keys(roomData.round_clear_times).length > 0;
      
      if (hasRecords) {
        console.log("🧼 모든 유저 종료 확인: 다음 판을 위해 기록지를 비웁니다.");
        supabase.from('rooms')
          .update({ 
            round_clear_times: {}, 
            first_cleared_at: null,
            first_cleared_round: null 
          })
          .eq('id', roomId).then();
      }
    }

    // 3. 꼴찌(탈락자) 처리: 죽는 즉시 1초 뒤 결과창 노출
    if (isEliminated && !showResult) {
      const timer = setTimeout(() => setShowResult(true), 1000);
      return () => clearTimeout(timer);
    }

    // 4. 우승자(최후의 생존자) 처리: 나 이외에 생존자가 없고 내가 깼다면 결과창 노출
    const anyoneElseAlive = participants.some(p => p.user_id !== currentUserId && !p.is_dead);
    if (!anyoneElseAlive && isCleared && !showResult) {
      const timer = setTimeout(() => setShowResult(true), 1000);
      return () => clearTimeout(timer);
    }

    // 💉 의존성 배열에 필요한 상태들을 빠짐없이 넣어줍니다.
  }, [participants, isEliminated, isCleared, showResult, currentRound, roomData, currentUserId, roomId]);



  /* 💉 게임 오버 중계 함수 */
  const handleLocalGameOver = () => {
    setIsGameOverTransition(true); // 1. 전광판 띄우기
    playBeepSound();               // 2. 삐빅! 실패 효과음 재생
    
    // 1초 뒤에 실제 게임 오버 처리 실행
    setTimeout(() => {
      setShowResult(true);

      setTimeout(() => {
        setIsGameOverTransition(false); 
      }, 500);

      onGameOver(currentRound, parseFloat(playTime.toFixed(2))); 
    }, 1000);
  };




  const fetchRoomAndParticipants = async () => {
    try {
        const { data: room } = await supabase.from('rooms').select('*').eq('id', roomId).single();
        if (room) {
            setRoomData(room);
            const safeSeed = room.seed || 1234;
            const safeMode = room.mode || 'WIN MODE';
            
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                const { data: me } = await supabase.from('room_participants')
                    .select('*')
                    .eq('room_id', roomId).eq('user_id', user.id).single();
                
                if (me) {
                    const savedRound = me.current_round || 1;
                    myRoundRef.current = savedRound;
                    
                    setPlayTime(me.play_time || 0);
                    // 재접속 시 이전 플레이 타임을 진입 시간으로 복구
                    roundEntryTimeRef.current = me.play_time || 0; 

                    if (me.is_dead) setIsEliminated(true);
                    else {
                      // 처음부터 시작하는 판이면 서버 검증 세션 시작 (혼자면 연습 게임, 여럿이면 방 게임)
                      if (savedRound === 1) {
                        if (!sessionStartRef.current) {
                          sessionStartRef.current = (async () => {
                            sessionRef.current = null;
                            const { count } = await supabase.from('room_participants')
                              .select('user_id', { count: 'exact', head: true }).eq('room_id', roomId);
                            const practice = count === 1;
                            const { data: sess, error: sessError } = await supabase.rpc('start_game_session', practice
                              ? { p_mode: safeMode, p_start: 'new' }
                              : { p_mode: safeMode, p_start: 'multi', p_room_id: roomId });
                            if (!sessError && sess?.ok) {
                              sessionRef.current = { id: sess.id, seed: sess.seed, diffOffset: sess.diff_offset,
                                itemRate: Number(sess.item_rate) || 0, practice, events: [] };
                            } else console.warn("게임 세션 시작 실패 (이번 판은 보상 없음):", sessError || sess?.reason);
                          })();
                        }
                        await sessionStartRef.current;
                      }
                      startNewRound(savedRound, safeSeed, safeMode, true);
                    }
                } else {
                    startNewRound(1, safeSeed, safeMode);
                }
            }
        }
        await fetchParticipants();
    } catch (e) { console.error(e); } 
    finally { setIsLoading(false); }
  };

  const fetchParticipants = async () => {
    const { data } = await supabase.from('room_participants').select('*, profiles(display_name)').eq('room_id', roomId);
    if (data) setParticipants(data);
  };



  /*  startNewRound 함수 내부 */
  const startNewRound = (newRound: number, seed: number, mode: string, isInitialLoad = false) => {      // 🎨 라운드 시작 시 칼라 효과 초기화 (이전 판 공격 복구)
    // 칼라 효과 초기화
    setIsColorActive(false);

      // 다음 라운드가 시작될 때 뒤섞인 버튼을 다시 [가위, 바위, 보] 순으로 정렬합니다.
      setButtonOrder([1, 2, 0]);

      // 🔥 다음 라운드가 되었으므로 공격 권한 복구!
      setHasAttackedThisRound(false);

      // 🔥 새 라운드 시 기록 초기화
      setLaunchedAttackId(null); 

      // 🔥 Ref의 current 값을 확인하여 시차 없이 공격 발동!
      if (bufferedEffectRef.current === 'color') {
          console.log(`🎨 ${newRound}라운드 전환! 칼라 공격 즉시 발동.`);
          triggerColorEffect();
          bufferedEffectRef.current = null; // 사용 후 비우기
      }
    myRoundRef.current = newRound;
    setCurrentRound(newRound);
    
    // ⏱️ 라운드 시작 시점의 시간을 '진입 시간'으로 저장
    if (newRound === 1) roundEntryTimeRef.current = 0;
    else roundEntryTimeRef.current = playTime;

    const sess = sessionRef.current;
    if (sess) {
      const entry = Math.round(roundEntryTimeRef.current * 100) / 100;
      const last = sess.events[sess.events.length - 1];
      // 같은 라운드를 다시 시작하면(재초기화) 그 라운드 입력을 새로 기록
      if (last && last.r === newRound) { last.t = entry; last.a = []; }
      else sess.events.push({ r: newRound, t: entry, a: [] });
      setAiSelect([]);
      makeRound(sess.seed, newRound, mode || 'WIN MODE', sess.diffOffset).then(({ hands, conditions }) => {
        if (myRoundRef.current !== newRound) return;
        setAiSelect(hands);
        setTargetConditions(conditions);
      });
      setQuestionTurn(0);
      setSolvedIndices([]);
      setSatisfiedConditions([]);
      setIsMemoryPhase(true);
      setIsCleared(false);
      return;
    }

    const roundSeed = seed + newRound; 
    const seededRandom = (s: number) => () => {
        s |= 0; s = s + 0x6D2B79F5 | 0;
        let t = Math.imul(s ^ s >>> 15, 1 | s);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
    const rng = seededRandom(roundSeed);
    const questionNum = newRound + configs.multi_diff_offset;
    const newAiSelect = Array.from({ length: questionNum }, () => Math.floor(rng() * 3));
    
    const conditions = ['WIN', 'DRAW', 'LOSE'];
    let newConditions: string[] = [];
    const currentMode = mode || 'WIN MODE'; 

    if (currentMode === 'SHUFFLE MODE' || currentMode === 'EXPERT MODE') {
        newConditions = Array.from({ length: questionNum }, () => conditions[Math.floor(rng() * 3)]);
    } else {
        const target = currentMode.split(' ')[0];
        newConditions = Array(questionNum).fill(target);
    }

    setAiSelect(newAiSelect);
    setTargetConditions(newConditions);
    setQuestionTurn(0);
    setSolvedIndices([]);
    setSatisfiedConditions([]);
    setIsMemoryPhase(true);
    setIsCleared(false);
  };

  const getCounts = (list: string[]) => {
    const counts = { WIN: 0, DRAW: 0, LOSE: 0 };
    list.forEach(c => { if (c in counts) counts[c as keyof typeof counts]++; });
    return counts;
  };
  const mode = roomData?.mode || 'WIN MODE';
  const totalTargetCounts = getCounts(targetConditions);
  const currentSolvedCounts = mode === 'SHUFFLE MODE' ? getCounts(satisfiedConditions) : getCounts(targetConditions.slice(0, questionTurn));

  // 타이머
  useEffect(() => {
  // 1. 로딩 중이거나, 암기 단계거나, 클리어/탈락 상태일 때는 타이머를 정지합니다.
  // (만약 암기 단계(OK 버튼 전)에서도 시간이 흐르길 원하시면 !isMemoryPhase를 제거하세요)
    const shouldStop = isLoading || isCleared || isEliminated|| showResult;

    if (shouldStop) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    } else {
      // 2. 타이머가 중복 생성되지 않도록 조건부 실행
      if (!timerRef.current) {
        timerRef.current = setInterval(() => {
          setPlayTime(prev => prev + 0.01);
        }, 10);
      }
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
    // 💉 [핵심] isLoading과 isMemoryPhase를 추가하여 상태 변화를 즉시 감지하도록 수술함
  }, [isLoading, isCleared, isEliminated, showResult]);

  // 입력 처리
  const handleSelect = async (idx: number) => {
    if (isEliminated || isCleared || showResult) return;
    if (aiSelect.length === 0) return; // 문제 생성 전
    playClickSound();
    const sess = sessionRef.current;
    if (sess) sess.events[sess.events.length - 1]?.a.push(idx);

    let isRoundClear = false;
    let isCorrectAnswer = false; // ✨ 이 변수를 판정의 주인공으로 사용합니다.

    // 1️⃣ [판정 구역] 모드별 정답 체크
    if (mode === 'SHUFFLE MODE') {
      // 💉 [수술 포인트] 루프를 돌지 않고, 시각적으로 오픈될 '가장 앞쪽 인덱스'를 타겟팅합니다.
      const currentIndex = solvedIndices.length; 
      
      if (currentIndex < aiSelect.length) {
        const hand = aiSelect[currentIndex]; // 판정의 주인공 (가장 왼쪽 카드)
        // 주인공 카드와 내가 낸 패를 비교한 결과
        const myResult = idx === hand ? 'DRAW' : ((hand === 0 && idx === 1) || (hand === 1 && idx === 2) || (hand === 2 && idx === 0) ? 'WIN' : 'LOSE');
        
        // 💡 핵심: 이 결과(myResult)가 '전체 남은 조건 리스트' 안에 포함되어 있는지 확인
        const needed = totalTargetCounts[myResult as keyof typeof totalTargetCounts];
        const current = satisfiedConditions.filter(c => c === myResult).length;

        if (needed > current) {
          // ✅ 정답 확인: 주인공 카드를 정답 처리함
          isCorrectAnswer = true; 
          const newSolvedIndices = [...solvedIndices, currentIndex];
          const newSatisfiedConditions = [...satisfiedConditions, myResult];
          
          setSolvedIndices(newSolvedIndices);
          setSatisfiedConditions(newSatisfiedConditions);
          
          if (newSatisfiedConditions.length === aiSelect.length) isRoundClear = true;
        } else {
          // ❌ 오답 확인: 주인공 카드와의 결과가 남은 조건 리스트에 없음
          isCorrectAnswer = false; 
        }
      }

    } else {
      const aiHand = aiSelect[questionTurn];
      const condition = targetConditions[questionTurn];
      let isCorrect = false; // 일반 모드용 지역 변수

      if (condition === 'DRAW') isCorrect = idx === aiHand;
      else if (condition === 'WIN') isCorrect = (aiHand === 0 && idx === 1) || (aiHand === 1 && idx === 2) || (aiHand === 2 && idx === 0);
      else if (condition === 'LOSE') isCorrect = (aiHand === 0 && idx === 2) || (aiHand === 1 && idx === 0) || (aiHand === 2 && idx === 1);

      if (isCorrect) {
        isCorrectAnswer = true; // ✨ 정답 확인
        // 마지막 문제도 넘겨서 주황 테두리가 남지 않게 함 (라운드 클리어 연출 1초 동안)
        if (questionTurn + 1 === aiSelect.length) isRoundClear = true;
        setQuestionTurn(prev => prev + 1);
      } else {
        isCorrectAnswer = false; // ✨ 오답 확인
      }
    }

    // 2️⃣ [결과 처리 구역 - 실패]
    if (!isCorrectAnswer) {
      if (timerRef.current) clearInterval(timerRef.current);
      
      // ✨ 1초간 "GAME OVER" 연출 후 결과창으로 이동
      handleLocalGameOver(); 
      // 탈락 표시(상대 화면·게임 종료 판정용)와 기록 저장
      setIsEliminated(true);
      updateMyStatus(myRoundRef.current, false, roundEntryTimeRef.current, true);
      saveRecordToLeaderboard(myRoundRef.current, roundEntryTimeRef.current);
      return;
    }

    // 3️⃣ [결과 처리 구역 - 정답]
    if (isCorrectAnswer) {
      coinRef.current += 1;
      onEarnCoin();
      playTockSound?.(); // 정답 효과음
    }

    // 4️⃣ [결과 처리 구역 - 라운드 클리어]
    if (isRoundClear) {
      setIsCleared(true);
      if (timerRef.current) clearInterval(timerRef.current);

      // ✨ 1초간 "ROUND CLEAR!" 연출 시작
      handleLocalRoundClear();

      const nextRound = myRoundRef.current + 1;
      const currentClearTimes = roomData?.round_clear_times || {};

      // 1등 기록 로직 (30초 룰 트리거)
      if (!currentClearTimes[currentRound]) {
        const clearTime = Number(playTime.toFixed(2));
        // 서버가 이 라운드 첫 기록일 때만 저장 (참가자만 가능)
        supabase.rpc('record_round_clear', { p_room_id: roomId, p_round: currentRound, p_time: clearTime }).then();
      }

      // 내 상태 업데이트 (DB)
      await updateMyStatus(nextRound, false, playTime, false);
        
      // 연출 시간(1초)에 맞춰 새 라운드 시작
      setTimeout(() => {
        startNewRound(nextRound, roomData?.seed || 1234, roomData?.mode);
      }, 1000); 
    }
  };

  const handleElimination = async (reason: string) => {
    setIsEliminated(true);
    playBeepSound();
    if (timerRef.current) clearInterval(timerRef.current);
    
    // ✨ 탈락하는 즉시 DB에서 is_ready를 false로! (OK 안 눌렀어도 여기서 처리)
    await updateMyStatus(myRoundRef.current, false, roundEntryTimeRef.current, true); 
    saveRecordToLeaderboard(myRoundRef.current, roundEntryTimeRef.current);
  };

  

  const saveRecordToLeaderboard = async (finalRound: number, time: number) => {
      if (!currentUserId) return;
      try {
          // 1. 기본: 멀티플레이 전적(히스토리) 저장 (기존 코드)
          await supabase.from('game_records').insert({
              user_id: currentUserId,
              round: finalRound,
              play_time: time,
              mode: mode
          });

          // 🔥 혼자 시작한 연습 게임이면 서버가 입력을 다시 판정해서 혼자 하기 랭킹에 반영
          const sess = sessionRef.current;
          if (sess?.practice && !practiceRecordedRef.current) {
             practiceRecordedRef.current = true;
             const { data, error } = await supabase.rpc('sync_game_session', {
                p_id: sess.id, p_events: sess.events, p_action: 'record'
             });
             if (error) console.error("연습 게임 기록 실패:", error);
             else if (!data?.ok) console.warn("연습 게임 기록 검증 실패:", data?.reason);
             else if (data.is_new_record) console.log("🎉 멀티 연습게임으로 싱글 랭킹 갱신 완료!");
          } else {
              console.log(`🎮 멀티플레이 종료 (참가자: ${participants.length}명). 공격/수비 전적을 정산합니다.`);
          }

      } catch (err) { console.error("기록 저장 실패:", err); }
  };

  const updateMyStatus = async (round: number, cleared: boolean, time: number, dead: boolean) => {
    if (!currentUserId) return;
    
    const updateData: any = { 
        current_round: round, 
        is_cleared: cleared, 
        play_time: time, 
        is_dead: dead,
        earned_coins: coinRef.current 
    };

    if (dead) updateData.is_ready = false; // ✨ 탈락 시 입장권 강제 반납

    await supabase.from('room_participants')
      .update(updateData)
      .eq('room_id', roomId).eq('user_id', currentUserId);
  };


  /* 방으로 돌아올 때 실행되는 함수 */
  const handleBackToRoom = async () => {
    if (!currentUserId || !roomId) return;

    // 1. 자신의 참여 데이터 초기화 (이중 잠금: 레디 상태 해제)
    await supabase.from('room_participants')
      .update({ 
        current_round: 1, 
        is_cleared: false, 
        is_dead: false, 
        is_ready: false, // ✨ 입장권 반납
        play_time: 0, 
        earned_coins: 0,
        effect_type: null,
        effect_at: null
      })
      .eq('room_id', roomId)
      .eq('user_id', currentUserId);

    // 2. 💉 [복구된 방장 전용 로직] 
    // 방장이 복귀할 때 방 상태를 'waiting'으로 돌려놔야 다른 유저들의 화면에 레디 버튼이 나타납니다.
    if (roomData?.creator_id === currentUserId) {
      console.log("🧹 Host cleanup: Resetting room status to waiting...");
      await supabase.from('rooms')
      .update({ 
        status: 'waiting', 
      })
      .eq('id', roomId);
    }

    // 3. 엔진 종료 및 게임오버 처리
    onGameOver(1, 0); 
  };

  if (isLoading) return <div className="text-white text-center mt-20 animate-pulse">Loading Battle...</div>;



  /* 💉 'OK, I got it' 버튼 클릭 핸들러 */
  const handleStartSolvePhase = (e: React.MouseEvent) => {
    e.stopPropagation(); 
    playClickSound(); 
    
    // 1. 즉시 암기 페이즈 종료 (가위바위보 버튼들이 렌더링될 준비를 함)
    setIsMemoryPhase(false); 

    // ✨ 첫 라운드에서 'OK'를 누른 순간, 내 레디 상태를 서버에서 해제합니다.
    if (currentRound === 1 && currentUserId) {
      supabase.from('room_participants')
        .update({ is_ready: false })
        .eq('room_id', roomId)
        .eq('user_id', currentUserId)
        .then(() => console.log("🎫 레디 입장권 반납 완료"));
    }

    // 2. 🔥 [핵심 수술] 'OK'를 누른 순간, 대기 중인 공격(Stop, Switch)이 있다면 즉시 발동!
    const pendingEffect = bufferedEffectRef.current;
    
    if (pendingEffect) {
      console.log(`🔥 OK 클릭 시점 공격 기습 발동: ${pendingEffect}`);
      
      if (pendingEffect === 'stop') {
        triggerStopEffect(); // 5초 레드 타이머 작동
      } else if (pendingEffect === 'switch') {
        triggerSwitchEffect(); // 버튼 위치 즉시 셔플
      }
      
      // 💉 발동했으므로 버퍼 비우기 (중복 발동 방지)
      bufferedEffectRef.current = null; 
    }
  };



  // 💉아이템 활성/비활성 판정 로직
  // 1. 공격 아이템: 내가 이번 라운드에 아직 공격하지 않았을 때만 활성
  const canAttack = !hasAttackedThisRound; 
  // 2. 힐 아이템: 현재 실시간으로 공격 효과(Stop/Color)가 발동 중일 때만 활성
  const isUnderAttack = 
    freezeCount > 0 || 
    isColorActive || 
    JSON.stringify(buttonOrder) !== JSON.stringify([1, 2, 0]);
  const canHeal = isUnderAttack && userItems.heal > 0;


  // 화면에 뿌려줄 정수형 카운트다운 숫자
  const displayCountdown = Math.floor(Math.max(0, remainingDeathTime));


  return (
    <div className="w-full max-w-[360px] flex flex-col h-[100dvh] justify-start pt-6 pb-10 animate-in fade-in duration-500 overflow-hidden mx-auto relative">

      {/* 🚨 중앙 거대 타이머 & 레드 플래시 오버레이 */}
      {isUrgent && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center pointer-events-none overflow-hidden">
          {/* 1. 배경 붉은 물듦 (애니메이션과 연동) */}
          <div className="absolute inset-0 bg-red-600/30 animate-[death-bg_0.5s_infinite_alternate]" />
          
          {/* 2. 중앙 거대 숫자 (화면의 약 50% 크기 감성, 투명도 적용) */}
          <span className="relative text-[50vw] font-black text-red-600 opacity-20 italic font-mono leading-none select-none animate-[death-text_0.5s_infinite_alternate]">
            {displayCountdown}
          </span>
        </div>
      )}
    
      {/* 1. 헤더 영역 */}
      <div className="w-full flex justify-between items-start flex-none mb-4 px-4">
        {/* [좌측] 로고 및 획득 코인 표시 */}
        <div className="flex flex-col items-start">
          <h2 className="text-3xl font-bold tracking-tighter uppercase italic leading-none">
            <span className="text-[#FF9900]">just</span> <span className="text-[#0099CC]">R</span><span className="text-[#66CC00]">P</span><span className="text-[#FF0066]">S</span>
          </h2>
          
          {/* 💉 획득 코인이 0보다 클 때만 표시하거나, 항상 표시하여 긴장감 유도 */}
          <div className="flex items-center gap-1.5 mt-2 ml-1 ">
            <img src="/images/coin.png" alt="earned coin" className="w-4 h-4 object-contain" />
            <span className="text-white font-black text-sm font-mono">
              +{sessionCoins}
            </span>
          </div>
        </div>
        
        {/* [우측] 정보 영역 */}
        <div className="text-right flex flex-col items-end pt-0">
          <h2 className="text-3xl font-black text-white uppercase italic tracking-tighter leading-none">
            {t('game', 'ROUND')} {currentRound}
          </h2>
          <p className="text-zinc-500 text-[14px] font-mono tracking-tighter mt-1 leading-none">{playTime.toFixed(2)} sec</p>
        </div>
      </div>

      {/* 2. 플레이어 현황판 - 멀티 전용 (고정 높이) */}
      <div className="w-full bg-zinc-900/50 rounded-3xl p-3 mb-4 flex-none space-y-2 mx-4 w-[calc(100%-32px)]">
        <div className="text-[10px] text-zinc-600 font-bold uppercase mb-2">{t('game','OTHER_PLAYERS')}</div>
        {participants.filter(p => p.user_id !== currentUserId).map(p => {
          
          // ✨ [판정] 이 유저가 로비로 복귀했는지 확인
          // 라운드는 1인데 플레이 시간이 0이라면, 게임을 마치고 로비에서 대기 중인 상태입니다.
          const isBackInLobby = p.current_round === 1 && p.play_time === 0 && !p.is_dead;

          return (
            <div key={p.user_id} className="flex justify-between items-center opacity-80">
              <span className={`text-[10px] font-black uppercase flex items-center gap-1 
                ${p.is_dead ? 'text-zinc-600 line-through decoration-red-500' : 'text-zinc-500'}`}>
                {p.profiles?.display_name}
              </span>

              <span className={`text-xs mr-5 font-black 
                ${p.is_dead ? 'text-red-900' : isBackInLobby ? 'text-green-500' : 'text-white'}`}>
                {p.is_dead 
                  ? t('game','FAIL') 
                  : isBackInLobby 
                    ? t('game','IN_LOBBY') 
                    : `Round ${p.current_round || 1}`
                }
              </span>
            </div>
          );
        })}
      </div>



      {/* 3. 💉 문제 영역 확장 */}
      <div className="flex-1 flex flex-col items-center min-h-0 w-full overflow-hidden">
      
        {/* 🅰️ [고정 영역] Hurry Up 및 문제 조건 (스크롤되지 않음) */}
        <div className="w-full flex-none py-4 bg-black/40 backdrop-blur-sm z-10 relative">
          <div className="relative text-center"> 
            {/* Hurry Up 알림 */}
            {showHurryUp && (
              <div className="absolute -top-6 inset-x-0 flex justify-center animate-[blink_0.4s_infinite_alternate] pointer-events-none">
                <span className="text-red-500 text-xl font-black uppercase italic tracking-tighter">
                  {t('game','game.HURRY_UP')}
                </span>
              </div>
            )}

            {/* 모드별 텍스트 (WIN/DRAW/LOSE 등) */}
            {(mode === 'SHUFFLE MODE' || mode === 'EXPERT MODE') ? (
              <div className="select-none">
                <div className="flex justify-center gap-3 text-2xl font-black text-[#FF9900] uppercase italic tracking-tighter">
                  <span>{totalTargetCounts.WIN} {t('game', 'WIN')}</span>
                  <span>{totalTargetCounts.DRAW} {t('game', 'DRAW')}</span>
                  <span>{totalTargetCounts.LOSE} {t('game', 'LOSE')}</span>
                </div>
                <div className="flex justify-center gap-4 text-xl font-bold text-white opacity-80 uppercase tracking-tight mt-1">
                  <span>{currentSolvedCounts.WIN} {t('game', 'WIN')}</span>
                  <span>{currentSolvedCounts.DRAW} {t('game', 'DRAW')}</span>
                  <span>{currentSolvedCounts.LOSE} {t('game', 'LOSE')}</span>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center">
                <p className="text-[#FF9900] text-6xl font-black tracking-tighter uppercase leading-none">
                  {aiSelect.length} {t('game', mode.split(' ')[0])}
                </p>
                <p className="text-white text-2xl font-bold opacity-80 uppercase tracking-tight mt-1">
                  {questionTurn} {t('game', mode.split(' ')[0])}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* 🅱️ [스크롤 영역] 가위바위보 아이콘 리스트 (스와이프 가능) */}
        <div className="w-full flex-1 overflow-y-auto custom-scrollbar px-4 pt-6 pb-10 overscroll-none touch-pan-y antialiased">
          {/* 💉 flex-1과 overflow-y-auto를 통해 이 영역만 스크롤됩니다. */}
          <div className="flex flex-wrap justify-center gap-3">
            {aiSelect.map((hand, i) => {
              const isSolved = mode === 'SHUFFLE MODE' ? solvedIndices.includes(i) : i < questionTurn;
              const isCurrent = (i === questionTurn && !isMemoryPhase && !isCleared);
              const showDetails = isMemoryPhase || isSolved;
              
              return (
                // 라운드마다 새 카드로 그림 (iPhone 사파리에서 이전 라운드 테두리 흔적이 남던 문제)
                <div key={`${currentRound}-${i}`} className="relative flex flex-col items-center">
                  {/* 익스퍼트 모드 조건 UI (고정 영역 아래로 스크롤되도록 z-index 조절) */}
                  {isCurrent && mode === 'EXPERT MODE' && (
                    <span className="w-10 h-10 flex items-center justify-center shrink-0 aspect-square absolute rounded-full bg-black/50 -top-2 text-base font-black text-[#FF9900] -m-7 z-20">
                      {t('game', targetConditions[i])}
                    </span>
                  )}
                  <div className={`w-14 h-14 rounded-2xl transition-all duration-300 bg-zinc-900
                    ${showDetails ? 'shadow-none' : isCurrent ? 'border-2 border-[#FF9900] shadow-[0_0_15px_rgba(255,153,0,0.5)] scale-105' : 'shadow-none'}`}>
                    <img 
                      src={`/images/${['scissor', 'rock', 'paper'][hand]}${(isMemoryPhase && isColorActive) ? '_g' : ''}.png`} 
                      className={`w-full h-full object-cover ${(!isMemoryPhase && !isSolved) ? 'opacity-0' : 'opacity-100'}`} 
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>


      {/* 💉 아이템전일 때만 나타나는 아이템 버튼 영역 */}
      {isItemMatch && !isCleared && !isEliminated && (
        <div className="w-full px-4 mb-4 flex-none animate-in slide-in-from-bottom-2 duration-300">
          <div className="flex items-center justify-between bg-black/60 backdrop-blur-md p-3 rounded-[24px] border border-white/10 shadow-2xl">
            
            {/* 1. 공격 아이템 그룹 (3종) */}
            <div className="flex gap-3">
              {[
                { id: 'stop', img: 'itemStop3sec.png', bg: 'bg-sky-950', border: 'border-sky-500/60' },
                { id: 'switch', img: 'itemSwitchBtn.png', bg: 'bg-violet-950', border: 'border-violet-500/60' },
                { id: 'color', img: 'itemColor.png', bg: 'bg-zinc-800', border: 'border-zinc-400/60' }
              ].map((item) => {
                const count = userItems[item.id as keyof typeof userItems];
                const isLaunched = launchedAttackId === item.id; // 🔥 내가 이번에 쏜 아이템인가?
                const isNoStock = count <= 0;
                const isOtherAttackActive = hasAttackedThisRound && !isLaunched; // 다른 공격이 이미 진행 중인가?

                // 💉 클릭 불가 조건: 개수 0 OR (이미 공격했는데 내가 쏜 게 아님)
                const isBtnDisabled = isNoStock || (hasAttackedThisRound && !isLaunched);

                return (
                  <button
                    key={item.id}
                    onClick={() => !hasAttackedThisRound && !isNoStock && handleItemClick(item.id)}
                    disabled={isBtnDisabled}
                    className={`relative w-14 h-14 rounded-xl flex items-center justify-center transition-all duration-100 border
                      ${isLaunched
                        ? `${item.bg} ${item.border} opacity-60 scale-95 shadow-inner` // ✅ 내가 쏜 것: 컬러 유지 + 눌림 효과
                        : isNoStock
                          ? 'bg-zinc-900/60 border-dashed border-zinc-700' // ❌ 보유 0개: 점선 테두리(+자물쇠)
                          : isOtherAttackActive
                            ? 'bg-zinc-800/50 border-zinc-700 grayscale opacity-50 cursor-not-allowed' // ❌ 이번 라운드엔 못 씀
                            : `${item.bg} ${item.border} opacity-100 hover:scale-125 active:rotate-12` // ✨ 사용 가능
                      }`}
                  >
                    {isNoStock ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#52525b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="5" y="11" width="14" height="10" rx="2"></rect>
                        <path d="M8 11V7a4 4 0 0 1 8 0v4"></path>
                      </svg>
                    ) : (
                      <img src={`/images/${item.img}`} className="w-9 h-9 object-contain" alt={item.id} />
                    )}
                    {!isNoStock && (
                      <div className="absolute -top-1.5 -right-1.5 bg-zinc-800 text-white text-[8px] font-black min-w-[15px] h-[15px] rounded-full flex items-center justify-center border border-zinc-600 px-0.5">
                        {count}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="w-[1px] h-6 bg-zinc-700 mx-1"></div>

            {/* 2. 치유 아이템 (1종) */}
            <button
              onClick={() => canHeal && handleItemClick('heal')}
              disabled={!canHeal}
              className={`relative w-14 h-14 rounded-xl flex items-center justify-center transition-all duration-200 border
                ${userItems.heal <= 0
                  ? 'bg-zinc-900/60 border-dashed border-zinc-700' // ❌ 보유 0개
                  : !canHeal
                    ? 'bg-zinc-800/50 border-zinc-700 grayscale opacity-50 cursor-not-allowed' // ❌ 지금은 쓸 상황이 아님(공격받는 중 아님)
                    : 'bg-green-950 border-green-500/60 opacity-100 hover:scale-125 active:rotate-12 shadow-[0_0_10px_rgba(34,197,94,0.3)]'}
                ${pendingHeal ? 'bg-green-500 border-green-400 scale-110' : ''}
              `}
            >
              {userItems.heal <= 0 ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#52525b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="5" y="11" width="14" height="10" rx="2"></rect>
                  <path d="M8 11V7a4 4 0 0 1 8 0v4"></path>
                </svg>
              ) : (
                <img src="/images/itemHeal.png" className="w-9 h-9 object-contain" alt="heal" />
              )}
              {userItems.heal > 0 && (
                <div className="absolute -top-1.5 -right-1.5 bg-zinc-800 text-white text-[8px] font-black min-w-[15px] h-[15px] rounded-full flex items-center justify-center border border-zinc-600 px-0.5">
                  {userItems.heal}
                </div>
              )}
            </button>
          </div>
        </div>
      )}



      {/*  💉 하단 버튼영역 */}
      
      <div className="w-full flex justify-center mt-auto flex-none px-4 pb-6 relative z-[20]">
        
        {/* 💉 1. 아이콘 3회 깜빡임 오버레이 (가로 50% 크기) */}
        {flashingItem && (
          <div className="fixed inset-0 z-[300] flex items-center justify-center pointer-events-none">
            <img 
              src={
                flashingItem === 'stop' ? "/images/itemStop3sec.png" : 
                flashingItem === 'switch' ? "/images/itemSwitchBtn.png" : 
                flashingItem === 'color' ? "/images/itemColor.png" : ""
              }
              alt="attack effect"
              className="w-1/2 aspect-square object-contain animate-[flash_0.2s_ease-in-out_3]"
              // 🔍 이미지 로드 실패 시 로그 확인용
              onError={(e) => console.error("❌ 이미지 로드 실패:", flashingItem)}
            />
          </div>
        )}



        {(!isEliminated && !isCleared) ? (
          /* 💉 2. 멈춤 공격 카운트다운 상태일 때 (최우선 순위) */
          freezeCount > 0 ? (
            <div className="flex items-center justify-center h-24">
              <span className="text-7xl font-black text-red-600 italic drop-shadow-[0_0_20px_rgba(220,38,38,0.5)] font-mono">
                {freezeCount.toFixed(2)}
              </span>
            </div>
          ) : (
            /* 💉 3. 정상 상태 (기존 로직 보존) */
            isMemoryPhase ? (
              <button 
                onClick={handleStartSolvePhase} 
                className="w-full h-14 rounded-md font-bold uppercase transition-all text-[#ffcc33] text-4xl font-black italic hover:scale-105 transition-transform animate-pulse cursor-pointer pointer-events-auto"
              >
                {t('game', 'OK_GOT_IT')}
              </button>
            ) : (
              /* 가위바위보 버튼 영역 (60% 너비 유지) */
              <div className="flex gap-3 w-[60%] mb-2">
                {buttonOrder.map((idx) => {
                  // idx 기반 타입 매핑 (기존 handleSelect 로직과 호환)
                  const types = ['scissor', 'rock', 'paper'];
                  const type = types[idx];
                  const value = idx === 1 ? 1 : idx === 2 ? 2 : 0; // rock:1, paper:2, scissor:0

                  return (
                    <button 
                      key={type} 
                      onClick={(e) => {
                        e.stopPropagation();
                        if (freezeCount > 0) return;
                        handleSelect(value);
                      }} 
                      className={`flex-1 aspect-square rounded-3xl active:scale-90 transition-all bg-zinc-900 pointer-events-auto ${
                        type === 'rock' ? 'shadow-[0_0_15px_rgba(59,130,246,0.5)]' : 
                        type === 'paper' ? 'shadow-[0_0_15px_rgba(34,197,94,0.5)]' : 
                        'shadow-[0_0_15px_rgba(236,72,153,0.5)]'
                      }`}
                    >
                      <img src={`/images/${type}.png`} className="w-full h-full object-cover" />
                    </button>
                  );
                })}
              </div>
            )
          )
        ) : (
          null 
        )}



       
        {isRoundTransition && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/100 backdrop-blur-sm">
            {/* ❌ animate-in fade-in 삭제, zoom-in 삭제 */}
            <div className="text-center">
              <h2 className="text-3xl font-black text-green-500 uppercase tracking-tighter">
                {t('game','NEXT_ROUND_LOADING')}
              </h2>
              {/* ❌ "Ready for Next?" 텍스트 삭제 */}
            </div>
          </div>
        )}



        {isGameOverTransition && (
          <div className="fixed inset-0 z-[151] flex items-center justify-center bg-black/70 backdrop-blur-md">
            <div className="text-center">
              <h2 className="text-6xl font-black text-red-600 italic uppercase tracking-tighter drop-shadow-[0_0_30px_rgba(220,38,38,0.8)]">
                GAME OVER
              </h2>
            </div>
          </div>
        )}



        {/* 💉 4. 깜빡임 애니메이션 정의 (Tailwind 커스텀 애니메이션 미설정 대비) */}
        <style>{`
          /* 배경 붉은색 깜빡임 */
          @keyframes death-bg {
            0% { opacity: 0; }
            100% { opacity: 1; }
          }

          /* 중앙 숫자 깜빡임 (배경과 엇박자로 작동하도록 설정 가능) */
          @keyframes death-text {
            0% { transform: scale(0.9); opacity: 0.1; }
            100% { transform: scale(1.1); opacity: 0.3; }
          }

          /* HURRY UP 텍스트 깜빡임 */
          @keyframes blink {
            0% { opacity: 0.2; transform: translateY(2px); }
            100% { opacity: 1; transform: translateY(0px); }
          }

          @keyframes flash {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: 0; transform: scale(1.1); }
          }
        `}</style>
      </div>

      <MultiResultModal 
        isOpen={showResult} 
        roomId={roomId} 
        currentUserId={currentUserId}
        sessionCoins={sessionCoins}     
        sessionItems={sessionItems}
        onSaveRewards={onSaveRewards}  
        playClickSound={playClickSound}
        onBackToRoom={async () => {
          await handleBackToRoom(); // 1. DB 정리 (레디 해제 등)
          onBackToRoom();           // 2. 부모 뷰 전환 (setView)
        }}
        onBackToLobby={onBackToLobby}   
        configs={configs}
        t={(viewKey, itemKey) => t(viewKey as any, itemKey)}
      />
    </div>
  );
}