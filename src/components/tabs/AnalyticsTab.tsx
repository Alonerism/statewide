import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BarChart3,
  Building2,
  Clock,
  AlertCircle,
  CheckCircle2,
  Wrench,
  Ticket,
  X,
  Filter,
  Calendar,
  ArrowRight,
  ChevronDown,
} from 'lucide-react';
import { useStore } from '@/hooks/useData';
import { useMaintenanceStore } from '@/store/maintenanceStore';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';

export function AnalyticsTab() {
  const { tickets, ticketsLoading } = useStore();
  const { activityLog } = useMaintenanceStore();

  // Modal state
  const [selectedProperty, setSelectedProperty] = useState<string | null>(null);
  const [showHistoryView, setShowHistoryView] = useState(false);

  // Filter state
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [issueTypeFilter, setIssueTypeFilter] = useState<string>('all');
  const [dateRange, setDateRange] = useState<'week' | 'month' | 'year' | 'all'>('all');

  // Calculate metrics
  const openCount = tickets.filter((t) => t.status === 'open').length;
  const inProgressCount = tickets.filter((t) => t.status === 'in-progress').length;
  const closedCount = tickets.filter((t) => t.status === 'closed').length;
  const totalCount = tickets.length;

  // Issue type breakdown
  const issueBreakdown = tickets.reduce((acc, ticket) => {
    const type = ticket.issueType.split(' - ')[0];
    acc[type] = (acc[type] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const issueData = Object.entries(issueBreakdown)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  // Property breakdown
  const propertyBreakdown = tickets.reduce((acc, ticket) => {
    const key = `${ticket.propertyCode} - ${ticket.propertyAddress}`;
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const propertyData = Object.entries(propertyBreakdown)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);

  // Get unique issue types for filter
  const uniqueIssueTypes = [...new Set(tickets.map(t => t.issueType.split(' - ')[0]))];

  // Filter tickets for history view
  const filteredTickets = useMemo(() => {
    let result = [...tickets];

    // Status filter
    if (statusFilter !== 'all') {
      result = result.filter(t => t.status === statusFilter);
    }

    // Issue type filter
    if (issueTypeFilter !== 'all') {
      result = result.filter(t => t.issueType.startsWith(issueTypeFilter));
    }

    // Date range filter
    const now = new Date();
    if (dateRange !== 'all') {
      const cutoff = new Date();
      if (dateRange === 'week') cutoff.setDate(now.getDate() - 7);
      if (dateRange === 'month') cutoff.setMonth(now.getMonth() - 1);
      if (dateRange === 'year') cutoff.setFullYear(now.getFullYear() - 1);
      result = result.filter(t => new Date(t.createdAt) >= cutoff);
    }

    return result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [tickets, statusFilter, issueTypeFilter, dateRange]);

  // Get property activity
  const getPropertyActivity = (propertyName: string) => {
    const code = propertyName.split(' - ')[0];
    return activityLog.filter(a => a.propertyCode === code).slice(0, 15);
  };

  // Get property tickets
  const getPropertyTickets = (propertyName: string) => {
    const code = propertyName.split(' - ')[0];
    return tickets.filter(t => t.propertyCode === code);
  };

  // Status pie data - use CSS variables with hsl() for proper theming
  const statusData = [
    { name: 'Open', value: openCount, color: 'hsl(var(--status-open))' },
    { name: 'In Progress', value: inProgressCount, color: 'hsl(var(--status-progress))' },
    { name: 'Closed', value: closedCount, color: 'hsl(var(--status-closed))' },
  ];

  // Summary cards configuration
  const summaryCards = [
    {
      label: 'Open',
      value: openCount,
      icon: AlertCircle,
      colorClass: 'text-status-open',
      bgClass: 'bg-status-open/10 border-status-open/20',
    },
    {
      label: 'In Progress',
      value: inProgressCount,
      icon: Clock,
      colorClass: 'text-status-progress',
      bgClass: 'bg-status-progress/10 border-status-progress/20',
    },
    {
      label: 'Closed',
      value: closedCount,
      icon: CheckCircle2,
      colorClass: 'text-status-closed',
      bgClass: 'bg-status-closed/10 border-status-closed/20',
    },
    {
      label: 'Total',
      value: totalCount,
      icon: Ticket,
      colorClass: 'text-primary',
      bgClass: 'bg-primary/10 border-primary/20',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-light text-foreground mb-2">Analytics Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            System-wide maintenance metrics and performance indicators
          </p>
        </div>
        <button
          onClick={() => setShowHistoryView(true)}
          className="btn-secondary"
        >
          <Filter className="w-4 h-4" />
          History View
        </button>
      </div>

      {/* Key Metrics - Fixed proportions with consistent hierarchy */}
      <div className="grid grid-cols-4 gap-4">
        {summaryCards.map((card, index) => (
          <motion.div
            key={card.label}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 + index * 0.05 }}
            className="glass-panel p-5"
          >
            {/* Consistent hierarchy: Icon → Number → Label */}
            <div className={`w-10 h-10 rounded-xl border flex items-center justify-center mb-4 ${card.bgClass}`}>
              <card.icon className={`w-5 h-5 ${card.colorClass}`} />
            </div>
            <p className={`text-4xl font-light ${card.colorClass}`}>{card.value}</p>
            <p className="text-sm text-muted-foreground mt-1">{card.label}</p>
          </motion.div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-2 gap-6">
        {/* Issue Types - Custom Bar Chart */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="glass-panel p-6"
        >
          <div className="flex items-center gap-3 mb-6">
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
              <Wrench className="w-4 h-4 text-primary" />
            </div>
            <div>
              <h3 className="text-sm font-medium text-foreground">Most Common Issues</h3>
              <p className="text-xs text-muted-foreground">By category</p>
            </div>
          </div>

          {/* Custom Horizontal Bar Chart */}
          <div className="space-y-4">
            {issueData.length > 0 ? (
              issueData.map((item, index) => {
                const maxValue = Math.max(...issueData.map(d => d.value));
                const percentage = (item.value / maxValue) * 100;

                return (
                  <div key={item.name} className="group relative">
                    {/* Label Row */}
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm text-foreground font-medium truncate max-w-[180px]" title={item.name}>
                        {item.name}
                      </span>
                      <span className="text-sm font-semibold text-foreground tabular-nums">
                        {item.value}
                      </span>
                    </div>

                    {/* Bar Container */}
                    <div className="relative h-8 bg-muted/30 rounded-lg overflow-hidden border border-border/20">
                      {/* Animated Bar Fill */}
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${percentage}%` }}
                        transition={{ duration: 0.6, delay: 0.1 + index * 0.08, ease: "easeOut" }}
                        className="absolute inset-y-0 left-0 bg-gradient-to-r from-primary to-primary/80 rounded-lg"
                      />

                      {/* Hover Tooltip */}
                      <div className="absolute inset-0 flex items-center justify-end pr-3 opacity-0 group-hover:opacity-100 transition-opacity">
                        <span className="text-xs font-medium text-primary-foreground bg-primary/90 px-2 py-0.5 rounded-md shadow-sm">
                          {((item.value / totalCount) * 100).toFixed(1)}% of total
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="flex items-center justify-center h-48 text-muted-foreground text-sm">
                No issue data available
              </div>
            )}
          </div>

          {/* Summary Footer */}
          {issueData.length > 0 && (
            <div className="mt-6 pt-4 border-t border-border/30 flex items-center justify-between text-xs text-muted-foreground">
              <span>Showing top {issueData.length} categories</span>
              <span className="tabular-nums">{issueData.reduce((sum, d) => sum + d.value, 0)} total tickets</span>
            </div>
          )}
        </motion.div>

        {/* Status Distribution */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="glass-panel p-6"
        >
          <div className="flex items-center gap-3 mb-6">
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
              <BarChart3 className="w-4 h-4 text-primary" />
            </div>
            <div>
              <h3 className="text-sm font-medium text-foreground">Status Distribution</h3>
              <p className="text-xs text-muted-foreground">Current ticket breakdown</p>
            </div>
          </div>

          <div className="flex items-center gap-8">
            <div className="h-48 w-48">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {statusData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--card)',
                      border: '1px solid var(--border)',
                      borderRadius: '8px',
                      boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
                      color: 'var(--foreground)',
                    }}
                    labelStyle={{ color: 'var(--foreground)' }}
                    itemStyle={{ color: 'var(--muted-foreground)' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="flex-1 space-y-3">
              {statusData.map((item) => (
                <div key={item.name} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-sm text-muted-foreground">{item.name}</span>
                  </div>
                  <span className="text-sm font-medium text-foreground">{item.value}</span>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      </div>

      {/* Properties Table - Clickable */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.4 }}
        className="glass-panel p-6"
      >
        <div className="flex items-center gap-3 mb-6">
          <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
            <Building2 className="w-4 h-4 text-primary" />
          </div>
          <div>
            <h3 className="text-sm font-medium text-foreground">Most Active Properties</h3>
            <p className="text-xs text-muted-foreground">Click to view timeline • Ranked by ticket volume</p>
          </div>
        </div>

        <div className="space-y-2">
          {propertyData.length > 0 ? (
            propertyData.map((property, index) => (
              <button
                key={property.name}
                onClick={() => setSelectedProperty(property.name)}
                className="w-full flex items-center justify-between p-3 rounded-lg bg-muted/20 border border-border/30 hover:bg-muted/40 hover:border-primary/30 transition-all text-left group"
              >
                <div className="flex items-center gap-4">
                  <span className="w-6 h-6 rounded-lg bg-primary/10 text-xs font-medium text-primary flex items-center justify-center">
                    {index + 1}
                  </span>
                  <span className="text-sm text-foreground group-hover:text-primary transition-colors">{property.name}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-foreground">{property.value}</span>
                  <span className="text-xs text-muted-foreground">tickets</span>
                  <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
                </div>
              </button>
            ))
          ) : (
            <div className="text-center py-8 text-muted-foreground text-sm">
              No ticket data available
            </div>
          )}
        </div>
      </motion.div>

      {/* Property Timeline Modal */}
      <AnimatePresence>
        {selectedProperty && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={() => setSelectedProperty(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-2xl max-h-[80vh] overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-border/50">
                <div>
                  <h2 className="text-lg font-medium text-foreground">{selectedProperty}</h2>
                  <p className="text-sm text-muted-foreground">
                    {getPropertyTickets(selectedProperty).length} total tickets
                  </p>
                </div>
                <button
                  onClick={() => setSelectedProperty(null)}
                  className="p-2 hover:bg-muted/50 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5 text-muted-foreground" />
                </button>
              </div>

              {/* Property Stats */}
              <div className="px-6 py-4 border-b border-border/50 bg-muted/20">
                <div className="grid grid-cols-3 gap-4">
                  {['open', 'in-progress', 'closed'].map((status) => {
                    const count = getPropertyTickets(selectedProperty).filter(t => t.status === status).length;
                    const colors = {
                      open: 'text-status-open bg-status-open/10',
                      'in-progress': 'text-status-progress bg-status-progress/10',
                      closed: 'text-status-closed bg-status-closed/10',
                    };
                    return (
                      <div key={status} className={`p-3 rounded-lg ${colors[status as keyof typeof colors]}`}>
                        <p className="text-2xl font-light">{count}</p>
                        <p className="text-xs capitalize">{status.replace('-', ' ')}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Activity Timeline */}
              <div className="px-6 py-4 max-h-96 overflow-y-auto">
                <h3 className="text-sm font-medium text-foreground mb-4">Activity Timeline</h3>
                <div className="space-y-3">
                  {getPropertyActivity(selectedProperty).length > 0 ? (
                    getPropertyActivity(selectedProperty).map((activity) => (
                      <div
                        key={activity.id}
                        className="flex items-start gap-3 p-3 rounded-lg bg-muted/20 border border-border/30"
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                          activity.type === 'ticket_created' ? 'bg-status-open/10' :
                          activity.type === 'ticket_finalized' ? 'bg-status-closed/10' :
                          'bg-status-progress/10'
                        }`}>
                          {activity.type === 'ticket_created' && <AlertCircle className="w-4 h-4 text-status-open" />}
                          {activity.type === 'status_changed' && <ArrowRight className="w-4 h-4 text-status-progress" />}
                          {activity.type === 'ticket_finalized' && <CheckCircle2 className="w-4 h-4 text-status-closed" />}
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-medium text-foreground">
                              {activity.type === 'ticket_created' && 'New ticket created'}
                              {activity.type === 'status_changed' && 'Status changed'}
                              {activity.type === 'ticket_finalized' && 'Ticket closed'}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {new Date(activity.timestamp).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            Unit {activity.unit} • {activity.issueType} • {activity.user}
                          </p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-muted-foreground text-center py-4">
                      No activity recorded for this property
                    </p>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* History View Modal */}
      <AnimatePresence>
        {showHistoryView && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={() => setShowHistoryView(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-border/50">
                <div>
                  <h2 className="text-lg font-medium text-foreground">Ticket History</h2>
                  <p className="text-sm text-muted-foreground">
                    {filteredTickets.length} tickets matching filters
                  </p>
                </div>
                <button
                  onClick={() => setShowHistoryView(false)}
                  className="p-2 hover:bg-muted/50 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5 text-muted-foreground" />
                </button>
              </div>

              {/* Filters */}
              <div className="px-6 py-4 border-b border-border/50 bg-muted/20">
                <div className="flex items-center gap-4">
                  {/* Status Filter */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">Status:</span>
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="bg-background border border-border rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                    >
                      <option value="all">All</option>
                      <option value="open">Open</option>
                      <option value="in-progress">In Progress</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>

                  {/* Issue Type Filter */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">Issue:</span>
                    <select
                      value={issueTypeFilter}
                      onChange={(e) => setIssueTypeFilter(e.target.value)}
                      className="bg-background border border-border rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                    >
                      <option value="all">All Types</option>
                      {uniqueIssueTypes.map((type) => (
                        <option key={type} value={type}>{type}</option>
                      ))}
                    </select>
                  </div>

                  {/* Date Range Filter */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">Period:</span>
                    <select
                      value={dateRange}
                      onChange={(e) => setDateRange(e.target.value as any)}
                      className="bg-background border border-border rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                    >
                      <option value="all">All Time</option>
                      <option value="week">Last 7 Days</option>
                      <option value="month">Last 30 Days</option>
                      <option value="year">Last Year</option>
                    </select>
                  </div>

                  {/* Reset button */}
                  <button
                    onClick={() => {
                      setStatusFilter('all');
                      setIssueTypeFilter('all');
                      setDateRange('all');
                    }}
                    className="text-xs text-primary hover:underline ml-auto"
                  >
                    Reset Filters
                  </button>
                </div>
              </div>

              {/* Ticket List */}
              <div className="px-6 py-4 max-h-[50vh] overflow-y-auto">
                {filteredTickets.length > 0 ? (
                  <div className="space-y-2">
                    {filteredTickets.slice(0, 50).map((ticket) => (
                      <div
                        key={ticket.id}
                        className="flex items-center justify-between p-3 rounded-lg bg-muted/20 border border-border/30"
                      >
                        <div className="flex items-center gap-4">
                          <div className={`w-2 h-2 rounded-full ${
                            ticket.status === 'open' ? 'bg-status-open' :
                            ticket.status === 'in-progress' ? 'bg-status-progress' :
                            'bg-status-closed'
                          }`} />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-foreground">{ticket.propertyCode}</span>
                              <span className="text-xs text-muted-foreground">Unit {ticket.unit}</span>
                            </div>
                            <p className="text-xs text-muted-foreground">{ticket.issueType}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className={`text-xs px-2 py-1 rounded ${
                            ticket.status === 'open' ? 'bg-status-open/15 text-status-open' :
                            ticket.status === 'in-progress' ? 'bg-status-progress/15 text-status-progress' :
                            'bg-status-closed/15 text-status-closed'
                          }`}>
                            {ticket.status === 'in-progress' ? 'In Progress' : ticket.status.charAt(0).toUpperCase() + ticket.status.slice(1)}
                          </span>
                          <p className="text-xs text-muted-foreground mt-1">
                            {new Date(ticket.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-12">
                    <Filter className="w-12 h-12 text-muted-foreground/50 mx-auto mb-3" />
                    <p className="text-sm text-muted-foreground">No tickets match your filters</p>
                  </div>
                )}

                {filteredTickets.length > 50 && (
                  <p className="text-xs text-center text-muted-foreground mt-4">
                    Showing first 50 of {filteredTickets.length} tickets
                  </p>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
