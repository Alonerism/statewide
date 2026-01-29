import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Building2,
  MapPin,
  User,
  Phone,
  Wrench,
  Clock,
  FileText,
  CheckCircle2,
  AlertCircle,
  Circle,
  Send,
  ChevronRight,
  Calendar,
  Timer,
  UserCheck,
  X,
} from 'lucide-react';
import { MaintenanceRequest, TicketStatus } from '@/types/maintenance';
import { useMaintenanceStore } from '@/store/maintenanceStore';
import { format } from 'date-fns';

function StatusBadge({ status }: { status: TicketStatus }) {
  const config = {
    open: { label: 'Open', className: 'status-open', icon: Circle },
    'in-progress': { label: 'In Progress', className: 'status-progress', icon: AlertCircle },
    closed: { label: 'Closed', className: 'status-closed', icon: CheckCircle2 },
  };

  const { label, className, icon: Icon } = config[status];

  return (
    <span className={`status-badge ${className}`}>
      <Icon className="w-3 h-3 mr-1" />
      {label}
    </span>
  );
}

function TicketListItem({
  ticket,
  isSelected,
  onClick,
}: {
  ticket: MaintenanceRequest;
  isSelected: boolean;
  onClick: () => void;
}) {
  return (
    <motion.button
      onClick={onClick}
      whileHover={{ x: 4 }}
      whileTap={{ scale: 0.99 }}
      className={`w-full p-4 text-left rounded-xl border transition-all ${
        isSelected
          ? 'bg-primary/5 border-primary/30'
          : 'bg-card/50 border-border/50 hover:bg-card/80 hover:border-border'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-medium text-primary">{ticket.propertyCode}</span>
            <span className="text-xs text-muted-foreground">Unit {ticket.unit}</span>
          </div>
          <p className="text-sm font-medium text-foreground truncate">{ticket.issueType}</p>
          <p className="text-xs text-muted-foreground mt-1 truncate">{ticket.reporterName}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <StatusBadge status={ticket.status} />
          <span className="text-xs text-muted-foreground">
            {format(new Date(ticket.createdAt), 'MMM d, h:mm a')}
          </span>
        </div>
      </div>
    </motion.button>
  );
}

function TicketInspector({ ticket }: { ticket: MaintenanceRequest }) {
  const { updateTicketStatus, finalizeTicket, selectTicket } = useMaintenanceStore();
  const [workDone, setWorkDone] = useState(ticket.workDone || '');
  const [timeSpent, setTimeSpent] = useState(ticket.timeSpent || '');
  const [unableReason, setUnableReason] = useState(ticket.unableReason || '');
  const [assignedTo, setAssignedTo] = useState(ticket.assignedTo || '');

  const handleStatusChange = (status: TicketStatus) => {
    updateTicketStatus(ticket.id, status);
  };

  const handleFinalize = () => {
    if (!workDone || !timeSpent || !assignedTo) return;

    finalizeTicket(ticket.id, {
      workDone,
      timeSpent,
      dateCompleted: new Date(),
      unableReason: unableReason || undefined,
      assignedTo,
    });
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20 }}
      className="h-full flex flex-col"
    >
      {/* Header */}
      <div className="flex items-center justify-between p-6 border-b border-border/50">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center">
            <FileText className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-medium text-foreground">
              {ticket.propertyCode} – Unit {ticket.unit}
            </h2>
            <p className="text-sm text-muted-foreground">{ticket.issueType}</p>
          </div>
        </div>
        <button
          onClick={() => selectTicket(null)}
          className="p-2 rounded-lg hover:bg-muted/50 transition-colors"
        >
          <X className="w-4 h-4 text-muted-foreground" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* Original Request */}
        <div className="p-6 border-b border-border/50">
          <h3 className="section-title">Original Request</h3>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="glass-card p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Building2 className="w-4 h-4 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">Property</span>
                </div>
                <p className="text-sm font-medium text-foreground">{ticket.propertyAddress}</p>
              </div>
              <div className="glass-card p-4">
                <div className="flex items-center gap-2 mb-2">
                  <MapPin className="w-4 h-4 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">Unit</span>
                </div>
                <p className="text-sm font-medium text-foreground">{ticket.unit}</p>
              </div>
            </div>

            <div className="glass-card p-4">
              <div className="flex items-center gap-2 mb-2">
                <User className="w-4 h-4 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">Reporter</span>
              </div>
              <p className="text-sm font-medium text-foreground">{ticket.reporterName}</p>
              <div className="flex gap-4 mt-2 text-xs text-muted-foreground">
                {ticket.phoneHome && (
                  <span className="flex items-center gap-1">
                    <Phone className="w-3 h-3" />
                    {ticket.phoneHome} (H)
                  </span>
                )}
                {ticket.phoneWork && (
                  <span className="flex items-center gap-1">
                    <Phone className="w-3 h-3" />
                    {ticket.phoneWork} (W)
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="glass-card p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Wrench className="w-4 h-4 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">Issue Type</span>
                </div>
                <p className="text-sm font-medium text-foreground">{ticket.issueType}</p>
              </div>
              <div className="glass-card p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Clock className="w-4 h-4 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">Best Time</span>
                </div>
                <p className="text-sm font-medium text-foreground">{ticket.bestTimeForRepairs}</p>
              </div>
            </div>

            <div className="glass-card p-4">
              <div className="flex items-center gap-2 mb-2">
                <FileText className="w-4 h-4 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">Description</span>
              </div>
              <p className="text-sm text-foreground leading-relaxed">{ticket.description}</p>
            </div>

            {/* Status Controls */}
            <div className="glass-card p-4">
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xs text-muted-foreground">Status</span>
                <StatusBadge status={ticket.status} />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => handleStatusChange('open')}
                  disabled={ticket.status === 'open'}
                  className={`flex-1 px-3 py-2 text-xs rounded-lg border transition-all ${
                    ticket.status === 'open'
                      ? 'bg-status-open/10 border-status-open/30 text-status-open'
                      : 'bg-muted/30 border-border/50 text-muted-foreground hover:border-border hover:text-foreground'
                  }`}
                >
                  Open
                </button>
                <button
                  onClick={() => handleStatusChange('in-progress')}
                  disabled={ticket.status === 'in-progress'}
                  className={`flex-1 px-3 py-2 text-xs rounded-lg border transition-all ${
                    ticket.status === 'in-progress'
                      ? 'bg-status-progress/10 border-status-progress/30 text-status-progress'
                      : 'bg-muted/30 border-border/50 text-muted-foreground hover:border-border hover:text-foreground'
                  }`}
                >
                  In Progress
                </button>
                <button
                  onClick={() => handleStatusChange('closed')}
                  disabled={ticket.status === 'closed'}
                  className={`flex-1 px-3 py-2 text-xs rounded-lg border transition-all ${
                    ticket.status === 'closed'
                      ? 'bg-status-closed/10 border-status-closed/30 text-status-closed'
                      : 'bg-muted/30 border-border/50 text-muted-foreground hover:border-border hover:text-foreground'
                  }`}
                >
                  Closed
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Management Section */}
        <div className="p-6">
          <div className="flex items-center gap-2 mb-4">
            <div className="flex-1 h-px bg-border/50" />
            <span className="text-xs font-medium uppercase tracking-widest text-muted-foreground px-2">
              For Management Use Only
            </span>
            <div className="flex-1 h-px bg-border/50" />
          </div>

          <div className="space-y-4">
            <div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground mb-1.5">
                <FileText className="w-3 h-3" />
                Work Done
              </label>
              <textarea
                value={workDone}
                onChange={(e) => setWorkDone(e.target.value)}
                placeholder="Describe the work completed..."
                rows={3}
                className="input-field resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground mb-1.5">
                  <Timer className="w-3 h-3" />
                  Time Spent
                </label>
                <input
                  type="text"
                  value={timeSpent}
                  onChange={(e) => setTimeSpent(e.target.value)}
                  placeholder="e.g., 2 hours"
                  className="input-field"
                />
              </div>
              <div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground mb-1.5">
                  <UserCheck className="w-3 h-3" />
                  Assigned To
                </label>
                <input
                  type="text"
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  placeholder="Technician name"
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground mb-1.5">
                <AlertCircle className="w-3 h-3" />
                Unable to Complete Reason (Optional)
              </label>
              <input
                type="text"
                value={unableReason}
                onChange={(e) => setUnableReason(e.target.value)}
                placeholder="If applicable, explain why work couldn't be completed"
                className="input-field"
              />
            </div>

            <button
              onClick={handleFinalize}
              disabled={!workDone || !timeSpent || !assignedTo}
              className={`w-full btn-primary py-4 text-base mt-6 ${
                !workDone || !timeSpent || !assignedTo ? 'opacity-50 cursor-not-allowed' : ''
              }`}
            >
              <Send className="w-4 h-4" />
              FINALIZE & SEND
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export function StatewideTab() {
  const { tickets, selectedTicketId, selectTicket } = useMaintenanceStore();
  const [statusFilter, setStatusFilter] = useState<TicketStatus | 'all'>('all');

  const filteredTickets =
    statusFilter === 'all' ? tickets : tickets.filter((t) => t.status === statusFilter);

  const selectedTicket = tickets.find((t) => t.id === selectedTicketId);

  return (
    <div className="flex gap-6 h-[calc(100vh-8rem)]">
      {/* Ticket List */}
      <div className="w-96 flex flex-col">
        <div className="mb-4">
          <h1 className="text-2xl font-light text-foreground mb-2">Statewide Operations</h1>
          <p className="text-sm text-muted-foreground">
            {filteredTickets.length} ticket{filteredTickets.length !== 1 ? 's' : ''} in queue
          </p>
        </div>

        {/* Filters */}
        <div className="flex gap-2 mb-4">
          {(['all', 'open', 'in-progress', 'closed'] as const).map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs rounded-lg border transition-all ${
                statusFilter === status
                  ? 'bg-primary/10 border-primary/30 text-primary'
                  : 'bg-muted/30 border-border/50 text-muted-foreground hover:border-border hover:text-foreground'
              }`}
            >
              {status === 'all' ? 'All' : status === 'in-progress' ? 'In Progress' : status.charAt(0).toUpperCase() + status.slice(1)}
            </button>
          ))}
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-2">
          {filteredTickets.map((ticket) => (
            <TicketListItem
              key={ticket.id}
              ticket={ticket}
              isSelected={ticket.id === selectedTicketId}
              onClick={() => selectTicket(ticket.id)}
            />
          ))}
        </div>
      </div>

      {/* Inspector Panel */}
      <div className="flex-1 glass-panel overflow-hidden">
        <AnimatePresence mode="wait">
          {selectedTicket ? (
            <TicketInspector key={selectedTicket.id} ticket={selectedTicket} />
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="h-full flex items-center justify-center"
            >
              <div className="text-center">
                <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-muted/30 border border-border/50 flex items-center justify-center">
                  <ChevronRight className="w-6 h-6 text-muted-foreground" />
                </div>
                <p className="text-muted-foreground">Select a ticket to view details</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
