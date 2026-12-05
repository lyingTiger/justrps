import { useState } from 'react';
import { translations } from '../constants/translations';
import type { Lang, TranslationView } from '../types';

// 언어 상태(localStorage 'app_lang')와 번역 함수 t(view, key)
export function useLanguage() {
  const [lang, setLang] = useState<Lang>(
    (localStorage.getItem('app_lang') as Lang) || (navigator.language?.toLowerCase().startsWith('ko') ? 'ko' : 'en')
  );

  const handleLanguageChange = (newLang: Lang) => {
    setLang(newLang);
    localStorage.setItem('app_lang', newLang);
  };

  const t = (view: TranslationView, key: string) => {
    // @ts-ignore
    return translations[lang][view]?.[key] || key;
  };

  return { lang, handleLanguageChange, t };
}
