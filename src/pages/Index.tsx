import { AnimatePresence, motion } from 'framer-motion';
import { MainLayout } from '@/components/layout/MainLayout';
import { NewRequestTab } from '@/components/tabs/NewRequestTab';
import { StatewideTab } from '@/components/tabs/StatewideTab';
import { AnalyticsTab } from '@/components/tabs/AnalyticsTab';
import { PortfolioTab } from '@/components/tabs/PortfolioTab';
import { ProfileTab } from '@/components/tabs/ProfileTab';
import { SettingsTab } from '@/components/tabs/SettingsTab';
import { useMaintenanceStore } from '@/store/maintenanceStore';
import { useEffect } from 'react';

const Index = () => {
  const { activeTab, theme } = useMaintenanceStore();

  // Apply theme on mount
  useEffect(() => {
    if (theme === 'light') {
      document.documentElement.classList.add('light');
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    }
  }, [theme]);

  return (
    <MainLayout>
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
        >
          {activeTab === 'new-request' && <NewRequestTab />}
          {activeTab === 'statewide' && <StatewideTab />}
          {activeTab === 'analytics' && <AnalyticsTab />}
          {activeTab === 'portfolio' && <PortfolioTab />}
          {activeTab === 'profile' && <ProfileTab />}
          {activeTab === 'settings' && <SettingsTab />}
        </motion.div>
      </AnimatePresence>
    </MainLayout>
  );
};

export default Index;
