import React, { useState, useEffect } from 'react';
import { supabase } from './supabaseClient';
import AdOverlay, { AdLoading } from './AdOverlay';
import { showRewardedAd } from './utils/ads';
import type { RemoteConfigs } from './types';

interface ShopPageProps {
  userCoins: number;
  userItems: { stop: number; switch: number; color: number; heal: number };
  onItemsUpdated: (items: { stop: number; switch: number; color: number; heal: number }) => void;
  soloItems?: { hint: number; flash: number }; // 혼자 하기 전용 (출석 보상으로만 획득)
  onBack: () => void;
  currentUserId: string | null;
  onUpdateCoins: (newAmount: number) => void;
  playClickSound?: () => void; // 💉 사운드 프롭 추가됨
  configs: RemoteConfigs;
  t: (view: string, key: string) => string;
  lang?: 'ko' | 'en';
  }



export default function ShopPage({ 
  userCoins, 
  userItems, 
  onItemsUpdated, 
  soloItems,
  onBack, 
  currentUserId,
  onUpdateCoins,
  playClickSound,
  configs,
  t,
  lang = 'ko'
}: ShopPageProps) {

  const [infoTarget, setInfoTarget] = useState<string | null>(null);

  // 💉 광고 관련 상태
  const [isAdOpen, setIsAdOpen] = useState(false);
  const [adType, setAdType] = useState<'stop' | 'switch' | 'color' | 'heal' | 'coins' | 'remove_ads'>('coins');
  const [adCooldown, setAdCooldown] = useState(0);
  const [adFreeTimeLeft, setAdFreeTimeLeft] = useState(0);

  const [rewardPopup, setRewardPopup] = useState<{ isOpen: boolean; title: string; desc: string; icon: string }>({
    isOpen: false, title: '', desc: '', icon: ''
  });

  useEffect(() => {
    checkStatus();
    const interval = setInterval(() => {
      setAdCooldown((prev) => (prev > 0 ? prev - 1 : 0));
      setAdFreeTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const checkStatus = async () => {
    if (!currentUserId) return;
    const { data } = await supabase.from('profiles').select('last_ad_watched_at, ad_free_until').eq('id', currentUserId).single();
    if (data) {
      if (data.last_ad_watched_at) {
        const diff = Math.floor((Date.now() - new Date(data.last_ad_watched_at).getTime()) / 1000);
        if (diff < configs.shop_ad_cooldown_sec) setAdCooldown(configs.shop_ad_cooldown_sec - diff);
      }
      if (data.ad_free_until) {
        const diff = Math.floor((new Date(data.ad_free_until).getTime() - Date.now()) / 1000);
        if (diff > 0) setAdFreeTimeLeft(diff);
      }
    }
  };

  const [isAdLoading, setIsAdLoading] = useState(false);
  const startAd = async (type: typeof adType) => {
    if (adCooldown > 0 || isAdLoading) return;
    setAdType(type);
    // 실제 광고를 먼저 시도, 볼 수 있는 광고가 없으면 대체 화면(AdOverlay)
    setIsAdLoading(true);
    const result = await showRewardedAd(`shop_${type}`);
    setIsAdLoading(false);
    if (result === 'viewed') handleAdReward(type);
    else if (result === 'unavailable') setIsAdOpen(true);
  };

  const itemNames = { 
    stop: `STOP ${configs.multi_item_stop_sec} sec`, 
    switch: 'SWITCH Btns', 
    color: 'Kill COLORS', 
    heal: 'HEAL now' 
  };


  const handleAdReward = async (type: typeof adType = adType) => {
    if (!currentUserId) return;

    // 보상 지급과 쿨타임 확인은 서버 함수 claim_ad_reward에서 처리
    const { data, error } = await supabase.rpc('claim_ad_reward', { p_type: type });
    if (error || !data?.ok) {
      if (error) console.error("광고 보상 실패:", error);
      if (data?.reason === 'cooldown') setAdCooldown(data.wait_sec);
      setRewardPopup({ isOpen: true, title: t('shop', 'WAIT_TITLE'), desc: data?.reason === 'cooldown' ? t('shop', 'TRY_AGAIN_IN').replace('{{sec}}', String(data.wait_sec)) : t('shop', 'TRY_AGAIN'), icon: "/images/coin.png" });
      return;
    }
    setAdCooldown(configs.shop_ad_cooldown_sec);
    onUpdateCoins(data.coins);

    if (type === 'coins') {
        const bonus = configs.shop_ad_reward_coins;
        setRewardPopup({ isOpen: true, title: `+${bonus.toLocaleString()}`, desc: t('shop', 'COINS_ADDED'), icon: "/images/coin.png" });
    } else if (type === 'remove_ads') {
        if (data.ad_free_until) {
          setAdFreeTimeLeft(Math.max(0, Math.floor((new Date(data.ad_free_until).getTime() - Date.now()) / 1000)));
        }
        setRewardPopup({ 
          isOpen: true, 
          title: `${configs.shop_ad_free_hours} ${t('shop', 'HOURS')} ${t('shop', 'NO_AD_FREE')}`, 
          desc: t('shop', 'AD_FREE_ADDED'), 
          icon: "/images/icon_noAd.png" 
        });
    } else {
        // 🎁 아이템 보상 파트 (서버에서 지급된 수량으로 화면 갱신)
        onItemsUpdated({ stop: data.item_stop, switch: data.item_switch, color: data.item_color, heal: data.item_heal });
        
        // 💉 [수술 포인트] adType에 따른 정확한 파일명 매핑
        // adType이 'color'여도 이미지는 'itemColor.png'를 보여줘야 함
        let iconName = "";
        if (type === 'stop') iconName = "itemStop3sec.png";
        else if (type === 'switch') iconName = "itemSwitchBtn.png";
        else if (type === 'color') iconName = "itemColor.png"; 
        else if (type === 'heal') iconName = "itemHeal.png";

        setRewardPopup({ 
          isOpen: true, 
          title: `${t('shop', type.toUpperCase())} +${configs.shop_ad_reward_items}`, 
          desc: t('shop', 'REWARD_DESC'), 
          icon: `/images/${iconName}` // ✨ 매핑된 정확한 파일명 사용
        });
    }
  };

  return (
    <div className="w-full max-w-[360px] flex flex-col items-center mt-4 gap-2 px-4 pb-10 select-none">
      <div className={isAdOpen ? "relative z-[2000]" : ""}>
        <AdOverlay 
          isOpen={isAdOpen} 
          onClose={() => setIsAdOpen(false)} 
          onReward={() => handleAdReward()} 
          lang={lang}
        />
        <AdLoading isOpen={isAdLoading} lang={lang} />
      </div>

      {/* 💉 [신규] 외부 클릭 감지용 투명 레이어: 인벤토리 아이템 안내창이 열려있을 때만 활성화 */}
      {infoTarget && (
        <div 
          className="fixed inset-0 z-[350] bg-transparent" 
          onClick={() => setInfoTarget(null)} 
        />
      )}

      <div className="w-full flex justify-end mb-2">
        <button onClick={onBack} className="px-4 py-1 bg-zinc-800 hover:bg-[#ff9900] text-white hover:text-black text-[10px] font-black uppercase border border-zinc-600 rounded-[10px]">
          {t('shop', 'BACK')}
        </button>
      </div>

      <div className="w-full mb-1 ml-1 text-left">
        <span className="text-[10px] font-black text-[#ffcc33] uppercase tracking-widest italic">
          {t('shop', 'INVENTORY')}
        </span>
      </div>

      {/* 💉 1. 보유 아이템 인벤토리 (구조 정상화) */}
      <div className="w-full grid grid-cols-4 gap-2 mb-8 p-3 rounded-[12px] bg-zinc-900/50 relative">
        {[
          { id: 'stop', img: 'itemStop3sec.png', count: userItems.stop, label: 'STOP' },
          { id: 'switch', img: 'itemSwitchBtn.png', count: userItems.switch, label: 'SWITCH' },
          { id: 'color', img: 'itemColor.png', count: userItems.color, label: 'COLOR' },
          { id: 'heal', img: 'itemHeal.png', count: userItems.heal, label: 'HEAL' }
        ].map((item) => (
          <div 
            key={item.id} 
            className="relative flex flex-col items-center cursor-pointer z-[360]"
            onClick={(e) => {
              e.stopPropagation();
              setInfoTarget(infoTarget === item.id ? null : item.id);
              if (playClickSound) playClickSound();
            }}
          >
            <img src={`/images/${item.img}`} alt={item.id} className="w-14 h-14 object-contain" />

            {/* 💉 [신규] 아이템 이름 라벨 추가 */}
            <span className="text-[9px] font-black text-[#ffcc33] mt-1 uppercase tracking-tighter">
              {t('shop', item.id.toUpperCase())}
            </span>

            <div className="absolute -top-1 -right-1 bg-red-600 text-white text-[10px] font-black min-w-[18px] h-[18px] rounded-full flex items-center justify-center border-2 border-zinc-900 px-1 shadow-lg">
              {item.count}
            </div>

            {/* 💉 안내창 UI */}
            {infoTarget === item.id && (
              <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 z-[400] w-40 animate-in fade-in zoom-in-95 duration-150">

                {/* 💉 h-20(80px) 또는 h-[90px] 정도로 높이를 고정하고, flex-col justify-center로 중앙 정렬합니다. */}
                  <div className="bg-zinc-900 border-2 border-[#FF9900] rounded-xl p-3 shadow-[0_10px_30px_rgba(0,0,0,0.8)] text-center relative h-24 flex flex-col justify-center">

                  <div className="absolute -top-[10px] left-1/2 -translate-x-1/2 border-l-[8px] border-l-transparent border-r-[8px] border-r-transparent border-b-[8px] border-b-[#FF9900]"></div>
                  <h4 className="text-[#FF9900] text-[11px] font-black uppercase mb-1">
                    {t('shop', item.id.toUpperCase())}
                  </h4>
                  <p className="text-zinc-200 text-[10px] font-bold leading-tight whitespace-pre-line break-keep">
                    {item.id === 'stop' && t('shop', 'DESC_STOP').replace('{{sec}}', configs.multi_item_stop_sec.toString())}
                    {item.id === 'switch' && t('shop', 'DESC_SWITCH')}
                    {item.id === 'color' && t('shop', 'DESC_COLOR')} 
                    {item.id === 'heal' && t('shop', 'DESC_HEAL')}
                  </p>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* 혼자 하기 전용 아이템 (HINT·FLASH): 하나라도 있을 때만 표시. 아이콘이 생기기 전까지 글자로 */}
      {soloItems && (soloItems.hint > 0 || soloItems.flash > 0) && (
        <div className="w-full -mt-6 mb-8 px-3 py-2 rounded-[12px] bg-zinc-900/50 flex items-center justify-between">
          <div className="flex gap-4">
            {(['hint', 'flash'] as const).map(id => (
              <span key={id} className="text-[11px] font-black text-[#ffcc33] uppercase tracking-tighter">
                {t('shop', id.toUpperCase())} <span className="text-white">×{soloItems[id]}</span>
              </span>
            ))}
          </div>
          <span className="text-[9px] font-bold text-zinc-500">{t('shop', 'SOLO_ONLY')}</span>
        </div>
      )}

      <div className="w-full mb-1 ml-1 flex justify-between items-baseline">
        <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest italic">
          {t('shop', 'ADS_FOR_REWARDS')}
        </span>
        {adFreeTimeLeft > 0 && (
          <span className="text-[10px] font-bold text-[#66CC00] mr-1">
            {t('shop', 'AD_FREE_LEFT').replace('{{h}}', String(Math.floor(adFreeTimeLeft / 3600))).replace('{{m}}', String(Math.floor((adFreeTimeLeft % 3600) / 60)))}
          </span>
        )}
      </div>

      {/* 💉 2. 광고 그리드 영역 */}
      <div className="relative w-full mb-8">
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'stop', img: 'itemStop3sec.png', label: `+${configs.shop_ad_reward_items} ${t('shop', 'EA')}` },
            { id: 'switch', img: 'itemSwitchBtn.png', label: `+${configs.shop_ad_reward_items} ${t('shop', 'EA')}` },
            { id: 'color', img: 'itemColor.png', label: `+${configs.shop_ad_reward_items} ${t('shop', 'EA')}` },
            { id: 'heal', img: 'itemHeal.png', label: `+${configs.shop_ad_reward_items} ${t('shop', 'EA')}` },
            { id: 'remove_ads', img: 'icon_noAd.png', label: `No Ad ${configs.shop_ad_free_hours} ${t('shop', 'HOURS')}` },
            { id: 'coins', img: 'coins.png', label: `+${configs.shop_ad_reward_coins?.toLocaleString()}` }
          ].map((item: any) => (
            <button 
              key={item.id}
              disabled={adCooldown > 0}
              onClick={() => { if(playClickSound) playClickSound(); startAd(item.id); }}
              className={`flex flex-col items-center py-5 border rounded-[12px] transition-all active:scale-95 shadow-lg
                ${adCooldown > 0 ? 'bg-zinc-900/50 border-zinc-800 opacity-50' : 'bg-zinc-800 border-zinc-700 hover:border-[#FF9900]'}`}
            >
              <span className="text-[12px] font-black text-[#FF9900] uppercase leading-none mb-3">
                {item.id === 'remove_ads' 
                  ? `${configs.shop_ad_free_hours} ${t('shop', 'HOURS')} ${t('shop', 'NO_AD_FREE')} ` 
                  : item.label}
              </span>
              <img src={`/images/${item.img}`} className="w-12 h-12 object-contain" alt={item.id} />
            </button>
          ))}
        </div>

        {/* 쿨타임 오버레이 */}
        {adCooldown > 0 && (
          <div className="absolute inset-0 z-10 bg-black/70 backdrop-blur-sm rounded-[12px] flex flex-col items-center justify-center border border-zinc-800 animate-in fade-in duration-300">
            <img src="/images/icon_houseglass.png" alt="cooldown" className="w-10 h-10 object-contain mb-2" />
            <span className="text-3xl font-black text-red-500 font-mono italic">{Math.floor(adCooldown / 60)}:{(adCooldown % 60).toString().padStart(2, '0')}</span>
            <span className="text-[10px] font-bold text-red-500 uppercase tracking-widest mt-1">
              {t('shop', 'WAIT_AD')}
            </span>
          </div>
        )}
      </div>

      {/* 보상 팝업 */}
      {rewardPopup.isOpen && (
        <div className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-[280px] bg-zinc-900 border-2 border-[#FF9900] rounded-[40px] px-8 pb-8 pt-12 flex flex-col items-center text-center animate-in zoom-in-95">
            <img src={rewardPopup.icon} alt="reward" className="w-16 h-16 mb-6 object-contain animate-bounce" />
            <h3 className="text-xl font-black text-white italic uppercase mb-2">
              {rewardPopup.title}
            </h3>
            <p className="text-[11px] text-zinc-400 font-bold uppercase mb-8">
              {rewardPopup.desc}
            </p>
            <button onClick={() => setRewardPopup(prev => ({ ...prev, isOpen: false }))} className="w-full h-12 bg-[#FF9900] text-black font-black text-sm rounded-2xl uppercase">
              {t('shop', 'CONFIRM')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}