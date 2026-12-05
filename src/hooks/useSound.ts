import { useEffect, useRef, useState } from 'react';

// 효과음: Web Audio 버퍼 미리 로드 + 볼륨/음소거(localStorage 'app_volume', 'app_isMuted')
export function useSound() {
  const [volume, setVolume] = useState(
    parseFloat(localStorage.getItem('app_volume') || '0.5')
  );
  const [isMuted, setIsMuted] = useState(
    localStorage.getItem('app_isMuted') === 'true'
  );

  const audioCtxRef = useRef<AudioContext | null>(null);
  const clickBufferRef = useRef<AudioBuffer | null>(null);   // 버튼 클릭 (mouseClick.mp3)
  const startBufferRef = useRef<AudioBuffer | null>(null);   // 게임 시작 (startSound.mp3)
  const tockBufferRef = useRef<AudioBuffer | null>(null);    // 정답 (tock.mp3)
  const whickBufferRef = useRef<AudioBuffer | null>(null);   // 라운드 클리어 (whick.mp3)
  const beepBufferRef = useRef<AudioBuffer | null>(null);    // 게임오버 (beepbeep.mp3)

  // 오디오 컨텍스트 준비 및 파일 사전 로드
  useEffect(() => {
    const initAudio = async () => {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      audioCtxRef.current = new AudioContextClass();
      try {
        const [clickRes, startRes, tockRes, whickRes, beepRes] = await Promise.all([
          fetch('/sound/mouseClick.mp3'),
          fetch('/sound/startSound.mp3'),
          fetch('/sound/tock.mp3'),
          fetch('/sound/whick.mp3'),
          fetch('/sound/beepbeep.mp3')
        ]);

        const buffers = await Promise.all([
          clickRes.arrayBuffer(),
          startRes.arrayBuffer(),
          tockRes.arrayBuffer(),
          whickRes.arrayBuffer(),
          beepRes.arrayBuffer()
        ]);

        clickBufferRef.current = await audioCtxRef.current.decodeAudioData(buffers[0]);
        startBufferRef.current = await audioCtxRef.current.decodeAudioData(buffers[1]);
        tockBufferRef.current = await audioCtxRef.current.decodeAudioData(buffers[2]);
        whickBufferRef.current = await audioCtxRef.current.decodeAudioData(buffers[3]);
        beepBufferRef.current = await audioCtxRef.current.decodeAudioData(buffers[4]);
      } catch (e) {
        console.error("Audio Load Error:", e);
      }
    };
    initAudio();
  }, []);

  // 음소거가 아니면 현재 볼륨으로 버퍼 재생
  const playSound = (buffer: AudioBuffer | null) => {
    if (isMuted || !audioCtxRef.current || !buffer) return;
    if (audioCtxRef.current.state === 'suspended') audioCtxRef.current.resume();
    const source = audioCtxRef.current.createBufferSource();
    const gainNode = audioCtxRef.current.createGain();
    source.buffer = buffer;
    gainNode.gain.value = volume;
    source.connect(gainNode);
    gainNode.connect(audioCtxRef.current.destination);
    source.start(0);
  };

  const playClickSound = () => playSound(clickBufferRef.current);
  const playStartSound = () => playSound(startBufferRef.current);
  const playTockSound = () => playSound(tockBufferRef.current);
  const playWhickSound = () => playSound(whickBufferRef.current);
  const playBeepSound = () => playSound(beepBufferRef.current);

  // 멀티 얼음(스톱) 효과음
  // ⚠️ '/sounds/' 폴더는 없어서(실제 폴더는 public/sound) 지금은 재생되지 않음 — 기존 동작 그대로 유지
  const playIceSound = () => {
    try {
      const audio = new Audio('/sounds/beepbeep.mp3');
      audio.volume = 0.5;
      audio.play().catch(e => console.log("사운드 재생 차단됨:", e));
    } catch (e) {
      console.error("사운드 파일 로드 실패:", e);
    }
  };

  return {
    volume, setVolume, isMuted, setIsMuted,
    playClickSound, playStartSound, playTockSound, playWhickSound, playBeepSound, playIceSound,
  };
}
