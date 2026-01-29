import { motion } from 'framer-motion';
import { FileText, LayoutGrid, BarChart3, Building2, ChevronRight } from 'lucide-react';
import { useMaintenanceStore } from '@/store/maintenanceStore';
import { cn } from '@/lib/utils';

import { UserRole } from '@/types/maintenance';

type NavItem = {
  id: 'new-request' | 'statewide' | 'analytics';
  label: string;
  icon: typeof FileText;
  roles: UserRole[];
};

const navItems: NavItem[] = [
  { id: 'new-request', label: 'New Request', icon: FileText, roles: ['property-manager'] },
  { id: 'statewide', label: 'Statewide', icon: LayoutGrid, roles: ['back-office', 'property-manager'] },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, roles: ['back-office'] },
];

export function Sidebar() {
  const { activeTab, setActiveTab, currentRole } = useMaintenanceStore();

  const visibleItems = navItems.filter((item) =>
    item.roles.includes(currentRole)
  );

  return (
    <motion.aside
      initial={{ x: -20, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
      className="fixed left-0 top-0 bottom-0 w-64 bg-sidebar border-r border-sidebar-border z-40 flex flex-col"
    >
      {/* Logo */}
      <div className="p-6 border-b border-sidebar-border">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center">
            <Building2 className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-foreground tracking-tight">Maintenance</h1>
            <p className="text-xs text-muted-foreground">Operations Portal</p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-4 space-y-1">
        <p className="section-title px-4">Navigation</p>
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <motion.button
              key={item.id}
              onClick={() => setActiveTab(item.id as typeof activeTab)}
              className={cn('nav-item w-full relative', isActive && 'active')}
              whileHover={{ x: 4 }}
              whileTap={{ scale: 0.98 }}
            >
              <Icon className="w-4 h-4" />
              <span className="flex-1 text-left">{item.label}</span>
              {isActive && (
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
          );
        })}
      </nav>

      {/* Role Switcher (for demo) */}
      <div className="p-4 border-t border-sidebar-border">
        <p className="section-title px-4">Demo Role</p>
        <div className="space-y-1">
          <button
            onClick={() => useMaintenanceStore.getState().setCurrentRole('property-manager')}
            className={cn(
              'nav-item w-full text-xs',
              currentRole === 'property-manager' && 'active'
            )}
          >
            Property Manager
          </button>
          <button
            onClick={() => useMaintenanceStore.getState().setCurrentRole('back-office')}
            className={cn(
              'nav-item w-full text-xs',
              currentRole === 'back-office' && 'active'
            )}
          >
            Back Office
          </button>
        </div>
      </div>

      {/* System Status */}
      <div className="p-4 border-t border-sidebar-border">
        <div className="glass-card p-3">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-status-closed animate-pulse" />
            <span className="text-xs text-muted-foreground">System Online</span>
          </div>
        </div>
      </div>
    </motion.aside>
  );
}
