import { motion } from 'framer-motion';
import {
  BarChart3,
  Building2,
  Clock,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Wrench,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';
import { useMaintenanceStore } from '@/store/maintenanceStore';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';

export function AnalyticsTab() {
  const { tickets } = useMaintenanceStore();

  // Calculate metrics
  const openCount = tickets.filter((t) => t.status === 'open').length;
  const inProgressCount = tickets.filter((t) => t.status === 'in-progress').length;
  const closedCount = tickets.filter((t) => t.status === 'closed').length;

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

  // Status pie data
  const statusData = [
    { name: 'Open', value: openCount, color: 'hsl(38 92% 55%)' },
    { name: 'In Progress', value: inProgressCount, color: 'hsl(227 89% 63%)' },
    { name: 'Closed', value: closedCount, color: 'hsl(142 52% 45%)' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-light text-foreground mb-2">Analytics Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          System-wide maintenance metrics and performance indicators
        </p>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-4 gap-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="metric-card"
        >
          <div className="relative z-10">
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 rounded-xl bg-status-open/10 border border-status-open/20 flex items-center justify-center">
                <AlertCircle className="w-5 h-5 text-status-open" />
              </div>
              <span className="flex items-center text-xs text-status-open">
                <ArrowUpRight className="w-3 h-3" />
                +2
              </span>
            </div>
            <p className="text-3xl font-light text-foreground">{openCount}</p>
            <p className="text-xs text-muted-foreground mt-1">Open Tickets</p>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="metric-card"
        >
          <div className="relative z-10">
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 rounded-xl bg-status-progress/10 border border-status-progress/20 flex items-center justify-center">
                <Clock className="w-5 h-5 text-status-progress" />
              </div>
            </div>
            <p className="text-3xl font-light text-foreground">{inProgressCount}</p>
            <p className="text-xs text-muted-foreground mt-1">In Progress</p>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="metric-card"
        >
          <div className="relative z-10">
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 rounded-xl bg-status-closed/10 border border-status-closed/20 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5 text-status-closed" />
              </div>
              <span className="flex items-center text-xs text-status-closed">
                <ArrowUpRight className="w-3 h-3" />
                +5
              </span>
            </div>
            <p className="text-3xl font-light text-foreground">{closedCount}</p>
            <p className="text-xs text-muted-foreground mt-1">Closed This Week</p>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="metric-card"
        >
          <div className="relative z-10">
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center">
                <TrendingUp className="w-5 h-5 text-primary" />
              </div>
              <span className="flex items-center text-xs text-status-closed">
                <ArrowDownRight className="w-3 h-3" />
                -12%
              </span>
            </div>
            <p className="text-3xl font-light text-foreground">2.4h</p>
            <p className="text-xs text-muted-foreground mt-1">Avg. Resolution Time</p>
          </div>
        </motion.div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-2 gap-6">
        {/* Issue Types */}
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

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={issueData} layout="vertical">
                <XAxis type="number" hide />
                <YAxis
                  type="category"
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'hsl(220 10% 55%)', fontSize: 12 }}
                  width={100}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'hsl(225 12% 11%)',
                    border: '1px solid hsl(225 10% 18%)',
                    borderRadius: '8px',
                    boxShadow: '0 8px 32px hsl(225 14% 4% / 0.4)',
                  }}
                  labelStyle={{ color: 'hsl(220 13% 91%)' }}
                />
                <Bar dataKey="value" fill="hsl(227 89% 63%)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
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
                      backgroundColor: 'hsl(225 12% 11%)',
                      border: '1px solid hsl(225 10% 18%)',
                      borderRadius: '8px',
                      boxShadow: '0 8px 32px hsl(225 14% 4% / 0.4)',
                    }}
                    labelStyle={{ color: 'hsl(220 13% 91%)' }}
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

      {/* Properties Table */}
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
            <p className="text-xs text-muted-foreground">Ranked by ticket volume</p>
          </div>
        </div>

        <div className="space-y-2">
          {propertyData.map((property, index) => (
            <div
              key={property.name}
              className="flex items-center justify-between p-3 rounded-lg bg-muted/20 border border-border/30"
            >
              <div className="flex items-center gap-4">
                <span className="w-6 h-6 rounded-lg bg-primary/10 text-xs font-medium text-primary flex items-center justify-center">
                  {index + 1}
                </span>
                <span className="text-sm text-foreground">{property.name}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-foreground">{property.value}</span>
                <span className="text-xs text-muted-foreground">tickets</span>
              </div>
            </div>
          ))}
        </div>
      </motion.div>
    </div>
  );
}
