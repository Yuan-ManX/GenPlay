import { messages } from './messages.js';

export const languages = { en:'English', 'zh-CN':'简体中文', ja:'日本語', ko:'한국어', es:'Español' };
const columns = ['en','ja','ko','es'];
export const localeKey = 'genplay.language';
export const validLocale = code => Object.hasOwn(languages, code) ? code : 'en';

// Studio links only select a built-in idea. They never submit a request.
export function studioLink() {
  const hash = globalThis.location?.hash ?? '';
  return new URLSearchParams(hash.startsWith('#/create?') ? hash.slice(9) : '');
}

export function initialLocale() {
  const language = studioLink().get('lang');
  if (Object.hasOwn(languages, language)) return language;
  try { return validLocale(localStorage.getItem(localeKey)); }
  catch { return 'en'; }
}

// Only UI strings go through this function. Never translate arbitrary user input.
export function translator(code) {
  const locale = validLocale(code);
  const column = columns.indexOf(locale);
  const tr = (source, params) => {
    if (typeof source !== 'string') return source;
    let value = source;
    if (locale !== 'zh-CN') {
      const prefix = source.match(/^[\p{Extended_Pictographic}\uFE0F↩↶↷✓▶❤♪✦＋]+\s*/u)?.[0] || '';
      const entry = messages[source] || messages[source.slice(prefix.length)];
      if (Array.isArray(entry)) value = (messages[source] ? '' : prefix) + (entry[column] || entry[0]);
    }
    return params ? value.replace(/\{(\w+)\}/g, (match,key)=>params[key] ?? match) : value;
  };
  tr.locale = locale;
  return tr;
}
