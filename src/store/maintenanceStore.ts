import { create } from 'zustand';
import { MaintenanceRequest, TicketStatus, UserRole, MOCK_TICKETS } from '@/types/maintenance';

interface MaintenanceStore {
  tickets: MaintenanceRequest[];
  selectedTicketId: string | null;
  currentRole: UserRole;
  activeTab: 'new-request' | 'statewide' | 'analytics';
  
  // Actions
  setActiveTab: (tab: 'new-request' | 'statewide' | 'analytics') => void;
  setCurrentRole: (role: UserRole) => void;
  selectTicket: (id: string | null) => void;
  addTicket: (ticket: Omit<MaintenanceRequest, 'id' | 'createdAt' | 'updatedAt' | 'status'>) => void;
  updateTicketStatus: (id: string, status: TicketStatus) => void;
  updateTicket: (id: string, updates: Partial<MaintenanceRequest>) => void;
  finalizeTicket: (id: string, data: {
    workDone: string;
    timeSpent: string;
    dateCompleted: Date;
    unableReason?: string;
    assignedTo: string;
  }) => void;
}

export const useMaintenanceStore = create<MaintenanceStore>((set, get) => ({
  tickets: MOCK_TICKETS,
  selectedTicketId: null,
  currentRole: 'property-manager',
  activeTab: 'new-request',
  
  setActiveTab: (tab) => set({ activeTab: tab }),
  
  setCurrentRole: (role) => set({ 
    currentRole: role,
    activeTab: role === 'property-manager' ? 'new-request' : 'statewide'
  }),
  
  selectTicket: (id) => set({ selectedTicketId: id }),
  
  addTicket: (ticketData) => {
    const newTicket: MaintenanceRequest = {
      ...ticketData,
      id: Date.now().toString(),
      status: 'open',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    set((state) => ({ tickets: [newTicket, ...state.tickets] }));
  },
  
  updateTicketStatus: (id, status) => {
    set((state) => ({
      tickets: state.tickets.map((ticket) =>
        ticket.id === id
          ? { ...ticket, status, updatedAt: new Date() }
          : ticket
      ),
    }));
  },
  
  updateTicket: (id, updates) => {
    set((state) => ({
      tickets: state.tickets.map((ticket) =>
        ticket.id === id
          ? { ...ticket, ...updates, updatedAt: new Date() }
          : ticket
      ),
    }));
  },
  
  finalizeTicket: (id, data) => {
    set((state) => ({
      tickets: state.tickets.map((ticket) =>
        ticket.id === id
          ? {
              ...ticket,
              ...data,
              status: 'closed' as TicketStatus,
              updatedAt: new Date(),
            }
          : ticket
      ),
    }));
  },
}));
