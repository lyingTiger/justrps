import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';

// 현재 방 참가자 명단을 불러오고, room_participants가 바뀔 때마다 다시 불러옴
export function useRoomParticipants(roomId: string | null) {
  const [participants, setParticipants] = useState<any[]>([]);

  useEffect(() => {
    if (!roomId) return;

    const fetchParticipants = async () => {
      const { data } = await supabase.from('room_participants').select('*').eq('room_id', roomId);
      if (data) setParticipants(data);
    };
    fetchParticipants();

    // 누군가 라운드를 올리거나 아이템을 쓰면 명단 갱신
    const channel = supabase
      .channel(`room_sync_${roomId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_participants', filter: `room_id=eq.${roomId}` },
        () => { fetchParticipants(); })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [roomId]);

  return participants;
}
