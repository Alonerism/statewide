import { AnimatePresence, motion } from 'framer-motion';
import { MainLayout } from '@/components/layout/MainLayout';
import { NewRequestTab } from '@/components/tabs/NewRequestTab';
import { StatewideTab } from '@/components/tabs/StatewideTab';
import { AnalyticsTab } from '@/components/tabs/AnalyticsTab';
import { useMaintenanceStore } from '@/store/maintenanceStore';

const Index = () => {
  const { activeTab } = useMaintenanceStore();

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
        </motion.div>
      </AnimatePresence>
    </MainLayout>
  );
};

export default Index;
