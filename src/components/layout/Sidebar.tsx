import { motion, AnimatePresence } from 'framer-motion';
import { FileText, LayoutGrid, BarChart3, Building2, ChevronRight, User, Briefcase, Settings, PanelLeftClose, PanelLeft } from 'lucide-react';
import { useStore } from '@/hooks/useData';
import { useMaintenanceStore } from '@/store/maintenanceStore';
import { useTranslation } from '@/hooks/useTranslation';
import { cn } from '@/lib/utils';

import { UserRole } from '@/types/maintenance';

type TabType = 'new-request' | 'statewide' | 'analytics' | 'portfolio' | 'profile' | 'settings';

type NavItem = {
  id: TabType;
  labelKey: string;
  icon: typeof FileText;
  roles: UserRole[];
};

const navItems: NavItem[] = [
  { id: 'new-request', labelKey: 'nav.newRequest', icon: FileText, roles: ['property-manager'] },
  { id: 'profile', labelKey: 'nav.profile', icon: User, roles: ['property-manager'] },
  { id: 'statewide', labelKey: 'nav.statewide', icon: LayoutGrid, roles: ['back-office'] },
  { id: 'portfolio', labelKey: 'nav.portfolio', icon: Briefcase, roles: ['back-office'] },
  { id: 'analytics', labelKey: 'nav.analytics', icon: BarChart3, roles: ['back-office'] },
  { id: 'settings', labelKey: 'nav.settings', icon: Settings, roles: ['back-office'] },
];

// Tooltip component for collapsed state
function Tooltip({ children, label, show }: { children: React.ReactNode; label: string; show: boolean }) {
  if (!show) return <>{children}</>;

  return (
    <div className="relative group">
      {children}
      <div className="absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2 py-1 bg-popover border border-border rounded-md text-xs text-foreground whitespace-nowrap opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50 shadow-lg">
        {label}
        <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-popover" />
      </div>
    </div>
  );
}

export function Sidebar() {
  const { t } = useTranslation();
  const { activeTab, setActiveTab, currentRole, setCurrentRole } = useStore();
  const { sidebarCollapsed, toggleSidebar } = useMaintenanceStore();

  const visibleItems = navItems.filter((item) =>
    item.roles.includes(currentRole)
  );

  // Width values
  const expandedWidth = 224; // 14rem = 224px (reduced from 256px/16rem)
  const collapsedWidth = 64; // 4rem = 64px

  return (
    <motion.aside
      initial={{ x: -20, opacity: 0 }}
      animate={{
        x: 0,
        opacity: 1,
        width: sidebarCollapsed ? collapsedWidth : expandedWidth,
      }}
      transition={{
        x: { duration: 0.4, ease: 'easeOut' },
        opacity: { duration: 0.4, ease: 'easeOut' },
        width: { duration: 0.3, ease: [0.4, 0, 0.2, 1] }
      }}
      className="fixed left-0 top-0 bottom-0 bg-sidebar border-r border-sidebar-border z-40 flex flex-col overflow-hidden"
    >
      {/* Logo */}
      <div className={cn(
        "border-b border-sidebar-border transition-all duration-300",
        sidebarCollapsed ? "p-3" : "p-5"
      )}>
        <div className="flex items-center gap-3">
          <div className={cn(
            "rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center flex-shrink-0 transition-all duration-300",
            sidebarCollapsed ? "w-9 h-9" : "w-10 h-10"
          )}>
            <Building2 className={cn(
              "text-primary transition-all duration-300",
              sidebarCollapsed ? "w-4 h-4" : "w-5 h-5"
            )} />
          </div>
          <AnimatePresence mode="wait">
            {!sidebarCollapsed && (
              <motion.div
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: 'auto' }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <h1 className="text-sm font-semibold text-foreground tracking-tight whitespace-nowrap">Maintenance</h1>
                <p className="text-xs text-muted-foreground whitespace-nowrap">Operations Portal</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Collapse Toggle */}
      <div className={cn(
        "px-2 pt-2",
        sidebarCollapsed ? "flex justify-center" : ""
      )}>
        <Tooltip label={sidebarCollapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')} show={sidebarCollapsed}>
          <motion.button
            onClick={toggleSidebar}
            className={cn(
              "flex items-center gap-2 px-3 py-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors",
              sidebarCollapsed ? "justify-center w-10 h-10 px-0" : "w-full"
            )}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            {sidebarCollapsed ? (
              <PanelLeft className="w-4 h-4" />
            ) : (
              <>
                <PanelLeftClose className="w-4 h-4" />
                <span className="text-xs">Collapse</span>
              </>
            )}
          </motion.button>
        </Tooltip>
      </div>

      {/* Navigation */}
      <nav className={cn(
        "flex-1 space-y-1 transition-all duration-300",
        sidebarCollapsed ? "p-2" : "p-3"
      )}>
        <AnimatePresence mode="wait">
          {!sidebarCollapsed && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="section-title px-3 mb-2"
            >
              {t('nav.navigation')}
            </motion.p>
          )}
        </AnimatePresence>
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <Tooltip key={item.id} label={t(item.labelKey as any)} show={sidebarCollapsed}>
              <motion.button
                onClick={() => setActiveTab(item.id)}
                className={cn(
                  'nav-item w-full relative transition-all duration-300',
                  isActive && 'active',
                  sidebarCollapsed ? 'justify-center px-0 py-2.5' : ''
                )}
                whileHover={{ x: sidebarCollapsed ? 0 : 4 }}
                whileTap={{ scale: 0.98 }}
              >
                <Icon className="w-4 h-4 flex-shrink-0" />
                <AnimatePresence mode="wait">
                  {!sidebarCollapsed && (
                    <motion.span
                      initial={{ opacity: 0, width: 0 }}
                      animate={{ opacity: 1, width: 'auto' }}
                      exit={{ opacity: 0, width: 0 }}
                      transition={{ duration: 0.15 }}
                      className="flex-1 text-left overflow-hidden whitespace-nowrap"
                    >
                      {t(item.labelKey as any)}
                    </motion.span>
                  )}
                </AnimatePresence>
                {isActive && !sidebarCollapsed && (
                  <motion.div
                    layoutId="nav-indicator"
                    className="absolute right-3"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                  >
                    <ChevronRight className="w-4 h-4 text-primary" />
                  </motion.div>
                )}
              </motion.button>
            </Tooltip>
          );
        })}
      </nav>

      {/* Role Switcher (for demo) */}
      <div className={cn(
        "border-t border-sidebar-border transition-all duration-300",
        sidebarCollapsed ? "p-2" : "p-3"
      )}>
        <AnimatePresence mode="wait">
          {!sidebarCollapsed && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="section-title px-3 mb-2"
            >
              {t('nav.demoRole')}
            </motion.p>
          )}
        </AnimatePresence>
        <div className="space-y-1">
          <Tooltip label={t('nav.propertyManager')} show={sidebarCollapsed}>
            <button
              onClick={() => setCurrentRole('property-manager')}
              className={cn(
                'nav-item w-full text-xs transition-all duration-300',
                currentRole === 'property-manager' && 'active',
                sidebarCollapsed ? 'justify-center px-0 py-2.5' : ''
              )}
            >
              <User className="w-4 h-4 flex-shrink-0" />
              <AnimatePresence mode="wait">
                {!sidebarCollapsed && (
                  <motion.span
                    initial={{ opacity: 0, width: 0 }}
                    animate={{ opacity: 1, width: 'auto' }}
                    exit={{ opacity: 0, width: 0 }}
                    transition={{ duration: 0.15 }}
                    className="overflow-hidden whitespace-nowrap"
                  >
                    {t('nav.propertyManager')}
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          </Tooltip>
          <Tooltip label={t('nav.backOffice')} show={sidebarCollapsed}>
            <button
              onClick={() => setCurrentRole('back-office')}
              className={cn(
                'nav-item w-full text-xs transition-all duration-300',
                currentRole === 'back-office' && 'active',
                sidebarCollapsed ? 'justify-center px-0 py-2.5' : ''
              )}
            >
              <Briefcase className="w-4 h-4 flex-shrink-0" />
              <AnimatePresence mode="wait">
                {!sidebarCollapsed && (
                  <motion.span
                    initial={{ opacity: 0, width: 0 }}
                    animate={{ opacity: 1, width: 'auto' }}
                    exit={{ opacity: 0, width: 0 }}
                    transition={{ duration: 0.15 }}
                    className="overflow-hidden whitespace-nowrap"
                  >
                    {t('nav.backOffice')}
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          </Tooltip>
        </div>
      </div>

      {/* System Status */}
      <div className={cn(
        "border-t border-sidebar-border transition-all duration-300",
        sidebarCollapsed ? "p-2" : "p-3"
      )}>
        <Tooltip label={t('nav.systemOnline')} show={sidebarCollapsed}>
          <div className={cn(
            "glass-card transition-all duration-300",
            sidebarCollapsed ? "p-2 flex justify-center" : "p-3"
          )}>
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-status-closed animate-pulse flex-shrink-0" />
              <AnimatePresence mode="wait">
                {!sidebarCollapsed && (
                  <motion.span
                    initial={{ opacity: 0, width: 0 }}
                    animate={{ opacity: 1, width: 'auto' }}
                    exit={{ opacity: 0, width: 0 }}
                    transition={{ duration: 0.15 }}
                    className="text-xs text-muted-foreground whitespace-nowrap overflow-hidden"
                  >
                    {t('nav.systemOnline')}
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          </div>
        </Tooltip>
      </div>
    </motion.aside>
  );
}
