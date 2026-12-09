import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';

export interface FriendEntry {
  userId: string;
  displayName: string;
}

export interface SendFriendRequestResult {
  ok: boolean;
  reason?: string;
}

// 친구 관계(요청/수락/삭제) 조회와 변경을 담당하는 훅
export function useFriends() {
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [pendingReceived, setPendingReceived] = useState<FriendEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setFriends([]);
        setPendingReceived([]);
        return;
      }
      const myId = user.id;

      const { data: rows, error } = await supabase
        .from('friendships')
        .select('requester_id, addressee_id, status')
        .or(`requester_id.eq.${myId},addressee_id.eq.${myId}`);
      if (error) throw error;

      const friendIds: string[] = [];
      const pendingIds: string[] = [];
      for (const row of rows || []) {
        const otherId = row.requester_id === myId ? row.addressee_id : row.requester_id;
        if (row.status === 'accepted') {
          friendIds.push(otherId);
        } else if (row.status === 'pending' && row.addressee_id === myId) {
          pendingIds.push(otherId);
        }
      }

      const allIds = [...friendIds, ...pendingIds];
      let nameById = new Map<string, string>();
      if (allIds.length > 0) {
        const { data: profileRows, error: profileError } = await supabase
          .from('profiles')
          .select('id, display_name')
          .in('id', allIds);
        if (profileError) throw profileError;
        nameById = new Map((profileRows || []).map((p: any) => [p.id, p.display_name || '']));
      }

      setFriends(friendIds.map(id => ({ userId: id, displayName: nameById.get(id) || '' })));
      setPendingReceived(pendingIds.map(id => ({ userId: id, displayName: nameById.get(id) || '' })));
    } finally {
      setLoading(false);
    }
  }, []);

  const sendRequest = useCallback(async (code: string): Promise<SendFriendRequestResult> => {
    const { data, error } = await supabase.rpc('send_friend_request', { p_code: code });
    if (error) return { ok: false, reason: 'error' };
    const result = data as SendFriendRequestResult;
    if (result?.ok) await refresh();
    return result;
  }, [refresh]);

  const acceptRequest = useCallback(async (requesterId: string): Promise<boolean> => {
    const { data, error } = await supabase.rpc('accept_friend_request', { p_requester_user_id: requesterId });
    if (error) return false;
    if (data) await refresh();
    return !!data;
  }, [refresh]);

  const removeFriend = useCallback(async (friendId: string): Promise<boolean> => {
    const { data, error } = await supabase.rpc('remove_friend', { p_friend_user_id: friendId });
    if (error) return false;
    if (data) await refresh();
    return !!data;
  }, [refresh]);

  useEffect(() => { refresh(); }, [refresh]);

  return { friends, pendingReceived, loading, sendRequest, acceptRequest, removeFriend, refresh };
}
