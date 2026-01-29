import { useMaintenanceStore } from '@/store/maintenanceStore';
import { translations, TranslationKey } from '@/lib/translations';

export function useTranslation() {
  const language = useMaintenanceStore((state) => state.language);
  
  const t = (key: TranslationKey): string => {
    return translations[language]?.[key] || translations.en[key] || key;
  };
  
  return { t, language };
}
