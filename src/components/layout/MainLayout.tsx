import { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { useMaintenanceStore } from '@/store/maintenanceStore';

interface MainLayoutProps {
  children: ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  const { sidebarCollapsed } = useMaintenanceStore();

  // Match sidebar widths
  const expandedWidth = 224; // 14rem
  const collapsedWidth = 64; // 4rem

  return (
    <div className="min-h-screen bg-background blueprint-grid">
      <Sidebar />
      <TopBar />

      {/* Main Content */}
      <motion.main
        animate={{
          marginLeft: sidebarCollapsed ? collapsedWidth : expandedWidth,
        }}
        transition={{
          duration: 0.3,
          ease: [0.4, 0, 0.2, 1]
        }}
        className="pt-24 min-h-screen"
      >
        <div className="p-6">
          {children}
        </div>
      </motion.main>
    </div>
  );
}
