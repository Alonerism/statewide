import { motion } from 'framer-motion';
import { Bell, Search, User, Clock } from 'lucide-react';
import { useMaintenanceStore } from '@/store/maintenanceStore';
import { useTranslation } from '@/hooks/useTranslation';
import { SettingsDropdown } from './SettingsDropdown';
import { useEffect, useState } from 'react';

export function TopBar() {
  const { t } = useTranslation();
  const { currentRole, tickets } = useMaintenanceStore();
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const interval = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(interval);
  }, []);

  const openTickets = tickets.filter((t) => t.status === 'open').length;
  const inProgressTickets = tickets.filter((t) => t.status === 'in-progress').length;

  return (
    <motion.header
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.4, delay: 0.1, ease: 'easeOut' }}
      className="fixed top-4 left-72 right-4 z-30"
    >
      <div className="floating-bar px-6 py-3 flex items-center justify-between">
        {/* Left: Search */}
        <div className="flex items-center gap-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder={t('topbar.search')}
              className="bg-muted/50 border border-border/50 rounded-lg pl-10 pr-4 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-all w-64"
            />
          </div>
        </div>

        {/* Center: Status */}
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-status-open" />
            <span className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{openTickets}</span> {t('topbar.open')}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-status-progress" />
            <span className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{inProgressTickets}</span> {t('topbar.inProgress')}
            </span>
          </div>
        </div>

        {/* Right: User & Time */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Clock className="w-3.5 h-3.5" />
            <span>{currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          </div>

          <button className="relative p-2 rounded-lg hover:bg-muted/50 transition-colors">
            <Bell className="w-4 h-4 text-muted-foreground" />
            {openTickets > 0 && (
              <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-status-open" />
            )}
          </button>

          <SettingsDropdown />

          <div className="flex items-center gap-3 pl-4 border-l border-border/50">
            <div className="text-right">
              <p className="text-xs font-medium text-foreground">
                {currentRole === 'property-manager' ? t('nav.propertyManager') : t('nav.backOffice')}
              </p>
              <p className="text-xs text-muted-foreground">{t('topbar.stateOps')}</p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
              <User className="w-4 h-4 text-primary" />
            </div>
          </div>
        </div>
      </div>
    </motion.header>
  );
}
