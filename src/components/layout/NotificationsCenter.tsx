import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bell,
  Plus,
  ArrowRight,
  CheckCircle2,
  Edit3,
  Clock,
  Building2,
  X,
  Trash2,
} from 'lucide-react';
import { useMaintenanceStore, ActivityLogEntry } from '@/store/maintenanceStore';

function formatTimeAgo(date: Date): string {
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffInSeconds < 60) return 'Just now';
  if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)}m ago`;
  if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)}h ago`;
  if (diffInSeconds < 604800) return `${Math.floor(diffInSeconds / 86400)}d ago`;
  return date.toLocaleDateString();
}

function getActivityIcon(type: ActivityLogEntry['type']) {
  switch (type) {
    case 'ticket_created':
      return <Plus className="w-3.5 h-3.5 text-status-open" />;
    case 'status_changed':
      return <ArrowRight className="w-3.5 h-3.5 text-status-progress" />;
    case 'ticket_finalized':
      return <CheckCircle2 className="w-3.5 h-3.5 text-status-closed" />;
    case 'ticket_updated':
      return <Edit3 className="w-3.5 h-3.5 text-primary" />;
    default:
      return <Clock className="w-3.5 h-3.5 text-muted-foreground" />;
  }
}

function getActivityLabel(type: ActivityLogEntry['type']): string {
  switch (type) {
    case 'ticket_created':
      return 'New ticket created';
    case 'status_changed':
      return 'Status changed';
    case 'ticket_finalized':
      return 'Ticket closed';
    case 'ticket_updated':
      return 'Ticket updated';
    default:
      return 'Activity';
  }
}

function getStatusBadge(status?: string) {
  if (!status) return null;
  const colors = {
    open: 'bg-status-open/15 text-status-open border-status-open/30',
    'in-progress': 'bg-status-progress/15 text-status-progress border-status-progress/30',
    closed: 'bg-status-closed/15 text-status-closed border-status-closed/30',
  };
  return (
    <span className={`px-2 py-0.5 rounded text-[10px] border ${colors[status as keyof typeof colors] || 'bg-muted text-muted-foreground'}`}>
      {status === 'in-progress' ? 'In Progress' : status?.charAt(0).toUpperCase() + status?.slice(1)}
    </span>
  );
}

export function NotificationsCenter() {
  const { activityLog, clearActivityLog, tickets } = useMaintenanceStore();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Count recent unread (last 24 hours)
  const recentCount = activityLog.filter(
    (entry) => new Date().getTime() - new Date(entry.timestamp).getTime() < 86400000
  ).length;

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 rounded-lg hover:bg-muted/50 transition-colors"
      >
        <Bell className="w-4 h-4 text-muted-foreground" />
        {recentCount > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-status-open text-[10px] font-medium text-white flex items-center justify-center">
            {recentCount > 9 ? '9+' : recentCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="absolute top-full right-0 mt-2 w-96 bg-card border border-border rounded-xl shadow-xl overflow-hidden z-50"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-border/50 bg-muted/30">
              <div>
                <h3 className="text-sm font-medium text-foreground">Notifications</h3>
                <p className="text-xs text-muted-foreground">Activity timeline</p>
              </div>
              {activityLog.length > 0 && (
                <button
                  onClick={() => clearActivityLog()}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear
                </button>
              )}
            </div>

            {/* Activity List */}
            <div className="max-h-96 overflow-y-auto">
              {activityLog.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <Bell className="w-8 h-8 text-muted-foreground/50 mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">No recent activity</p>
                </div>
              ) : (
                <div className="divide-y divide-border/30">
                  {activityLog.slice(0, 20).map((entry) => (
                    <div
                      key={entry.id}
                      className="px-4 py-3 hover:bg-muted/20 transition-colors"
                    >
                      <div className="flex items-start gap-3">
                        {/* Icon */}
                        <div className="w-7 h-7 rounded-lg bg-muted/50 flex items-center justify-center flex-shrink-0 mt-0.5">
                          {getActivityIcon(entry.type)}
                        </div>

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-sm font-medium text-foreground">
                              {getActivityLabel(entry.type)}
                            </span>
                            {entry.type === 'status_changed' && entry.newStatus && (
                              getStatusBadge(entry.newStatus)
                            )}
                          </div>

                          {/* Entity info */}
                          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                            <Building2 className="w-3 h-3" />
                            <span className="font-medium">{entry.propertyCode}</span>
                            <span>•</span>
                            <span>Unit {entry.unit}</span>
                          </div>

                          <div className="flex items-center justify-between">
                            <span className="text-xs text-primary">{entry.issueType}</span>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                              <span>{entry.user}</span>
                              <span>•</span>
                              <span>{formatTimeAgo(new Date(entry.timestamp))}</span>
                            </div>
                          </div>

                          {/* Status change details */}
                          {entry.type === 'status_changed' && entry.oldStatus && entry.newStatus && (
                            <div className="flex items-center gap-2 mt-2 text-xs">
                              {getStatusBadge(entry.oldStatus)}
                              <ArrowRight className="w-3 h-3 text-muted-foreground" />
                              {getStatusBadge(entry.newStatus)}
                            </div>
                          )}

                          {entry.details && (
                            <p className="text-xs text-muted-foreground mt-1 truncate">
                              {entry.details}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            {activityLog.length > 20 && (
              <div className="px-4 py-2 border-t border-border/50 bg-muted/30">
                <p className="text-xs text-center text-muted-foreground">
                  Showing 20 of {activityLog.length} activities
                </p>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
