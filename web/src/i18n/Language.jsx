import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { initialLocale, languages, localeKey, translator, validLocale } from './locale.js';

const Context = createContext(null);
export const useI18n = () => useContext(Context).tr;

export function LanguageProvider({children}) {
  const [locale,setLocale] = useState(initialLocale);
  const tr = useMemo(()=>translator(locale), [locale]);
  useEffect(()=>{
    document.documentElement.lang = locale;
    document.title = 'GenPlay — ' + tr('创作工坊');
    const sync = e=>{ if(e.key === localeKey) setLocale(validLocale(e.newValue)); };
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[locale,tr]);
  function change(value) {
    const next = validLocale(value);
    setLocale(next);
    try { localStorage.setItem(localeKey,next); } catch { /* In-memory preference */ }
  }
  return <Context.Provider value={{tr,change}}>{children}</Context.Provider>;
}

export function LanguagePicker() {
  const {tr,change} = useContext(Context);
  return <label className="gp-language" title={tr('语言')}>
    <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.25" ry="9.5"/><path d="M2.5 12h19"/>
    </svg>
    <span aria-hidden="true">{tr.locale === 'zh-CN' ? '中文' : tr.locale.toUpperCase()}</span>
    <select aria-label={tr('语言')} value={tr.locale} onChange={e=>change(e.target.value)}>
      {Object.entries(languages).map(([key,name])=><option key={key} lang={key} value={key}>{name}</option>)}
    </select>
  </label>;
}
