import { Languages } from 'lucide-react';
import { useLanguage } from './words';

/** Names the other language in that language, so it can be found by someone who can't read this one. */
export function LanguageSwitch() {
  const [language, choose] = useLanguage();
  const other = language === 'es' ? 'en' : 'es';
  return <button type="button" className="quiet language" lang={other} onClick={() => choose(other)}><Languages aria-hidden /> <span>{other === 'es' ? 'Español' : 'English'}</span></button>;
}
