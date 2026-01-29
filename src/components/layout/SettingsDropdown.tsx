import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Settings, Sun, Moon, Globe } from 'lucide-react';
import { useMaintenanceStore } from '@/store/maintenanceStore';
import { useTranslation } from '@/hooks/useTranslation';

export function SettingsDropdown() {
  const { t } = useTranslation();
  const { theme, language, setTheme, setLanguage } = useMaintenanceStore();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="p-2 rounded-lg hover:bg-muted/50 transition-colors"
      >
        <Settings className="w-4 h-4 text-muted-foreground" />
      </button>

      <AnimatePresence>
        {isOpen && (
          <>
            {/* Backdrop */}
            <div
              className="fixed inset-0 z-40"
              onClick={() => setIsOpen(false)}
            />
            
            {/* Dropdown */}
            <motion.div
              initial={{ opacity: 0, y: -10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              className="absolute right-0 top-full mt-2 w-56 glass-card z-50 p-2"
            >
              {/* Theme Toggle */}
              <div className="p-2">
                <p className="text-xs font-medium text-muted-foreground mb-2">{t('settings.theme')}</p>
                <div className="flex gap-1">
                  <button
                    onClick={() => setTheme('light')}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 text-xs rounded-lg transition-all ${
                      theme === 'light'
                        ? 'bg-primary/10 border border-primary/30 text-primary'
                        : 'bg-muted/30 border border-border/50 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    {t('settings.light')}
                  </button>
                  <button
                    onClick={() => setTheme('dark')}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 text-xs rounded-lg transition-all ${
                      theme === 'dark'
                        ? 'bg-primary/10 border border-primary/30 text-primary'
                        : 'bg-muted/30 border border-border/50 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    {t('settings.dark')}
                  </button>
                </div>
              </div>

              <div className="h-px bg-border/50 my-2" />

              {/* Language Toggle */}
              <div className="p-2">
                <p className="text-xs font-medium text-muted-foreground mb-2">{t('settings.language')}</p>
                <div className="flex gap-1">
                  <button
                    onClick={() => setLanguage('en')}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 text-xs rounded-lg transition-all ${
                      language === 'en'
                        ? 'bg-primary/10 border border-primary/30 text-primary'
                        : 'bg-muted/30 border border-border/50 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    {t('settings.english')}
                  </button>
                  <button
                    onClick={() => setLanguage('es')}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 text-xs rounded-lg transition-all ${
                      language === 'es'
                        ? 'bg-primary/10 border border-primary/30 text-primary'
                        : 'bg-muted/30 border border-border/50 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    {t('settings.spanish')}
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
