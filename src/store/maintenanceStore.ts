import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { MaintenanceRequest, TicketStatus, UserRole, MOCK_TICKETS, Property, MOCK_PROPERTIES } from '@/types/maintenance';

export interface ManagerProfile {
  id: string;
  name: string;
  email: string;
  phoneHome: string;
  phoneWork: string;
  assignedPropertyIds: string[];
}

export interface PropertyWithManager extends Property {
  managerId?: string;
  units: string[];
  photos: { [unitId: string]: string[] }; // unit -> photo URLs
}

type TabType = 'new-request' | 'statewide' | 'analytics' | 'portfolio' | 'profile';
type ThemeType = 'dark' | 'light';
type LanguageType = 'en' | 'es';

interface MaintenanceStore {
  tickets: MaintenanceRequest[];
  selectedTicketId: string | null;
  currentRole: UserRole;
  activeTab: TabType;
  properties: PropertyWithManager[];
  managerProfile: ManagerProfile | null;
  theme: ThemeType;
  language: LanguageType;
  
  // Actions
  setActiveTab: (tab: TabType) => void;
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
  
  // Property management
  updateProperty: (id: string, updates: Partial<PropertyWithManager>) => void;
  addProperty: (property: Omit<PropertyWithManager, 'id' | 'photos'>) => void;
  deleteProperty: (id: string) => void;
  addUnitPhotos: (propertyId: string, unitId: string, photoUrls: string[]) => void;
  removeUnitPhoto: (propertyId: string, unitId: string, photoUrl: string) => void;
  
  // Manager profile
  setManagerProfile: (profile: ManagerProfile) => void;
  updateManagerProfile: (updates: Partial<ManagerProfile>) => void;
  
  // Theme & Language
  setTheme: (theme: ThemeType) => void;
  setLanguage: (language: LanguageType) => void;
}

// Convert MOCK_PROPERTIES to PropertyWithManager
const initialProperties: PropertyWithManager[] = MOCK_PROPERTIES.map(p => ({
  ...p,
  units: ['1A', '1B', '2A', '2B', '3A', '3B'],
  photos: {},
}));

export const useMaintenanceStore = create<MaintenanceStore>()(
  persist(
    (set, get) => ({
      tickets: MOCK_TICKETS,
      selectedTicketId: null,
      currentRole: 'property-manager',
      activeTab: 'new-request',
      properties: initialProperties,
      managerProfile: null,
      theme: 'dark',
      language: 'en',
      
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
      
      // Property management
      updateProperty: (id, updates) => {
        set((state) => ({
          properties: state.properties.map((p) =>
            p.id === id ? { ...p, ...updates } : p
          ),
        }));
      },
      
      addProperty: (property) => {
        const newProperty: PropertyWithManager = {
          ...property,
          id: Date.now().toString(),
          photos: {},
        };
        set((state) => ({ properties: [...state.properties, newProperty] }));
      },
      
      deleteProperty: (id) => {
        set((state) => ({
          properties: state.properties.filter((p) => p.id !== id),
        }));
      },
      
      addUnitPhotos: (propertyId, unitId, photoUrls) => {
        set((state) => ({
          properties: state.properties.map((p) =>
            p.id === propertyId
              ? {
                  ...p,
                  photos: {
                    ...p.photos,
                    [unitId]: [...(p.photos[unitId] || []), ...photoUrls],
                  },
                }
              : p
          ),
        }));
      },
      
      removeUnitPhoto: (propertyId, unitId, photoUrl) => {
        set((state) => ({
          properties: state.properties.map((p) =>
            p.id === propertyId
              ? {
                  ...p,
                  photos: {
                    ...p.photos,
                    [unitId]: (p.photos[unitId] || []).filter((url) => url !== photoUrl),
                  },
                }
              : p
          ),
        }));
      },
      
      // Manager profile
      setManagerProfile: (profile) => set({ managerProfile: profile }),
      
      updateManagerProfile: (updates) => {
        set((state) => ({
          managerProfile: state.managerProfile
            ? { ...state.managerProfile, ...updates }
            : null,
        }));
      },
      
      // Theme & Language
      setTheme: (theme) => {
        set({ theme });
        if (theme === 'light') {
          document.documentElement.classList.add('light');
          document.documentElement.classList.remove('dark');
        } else {
          document.documentElement.classList.add('dark');
          document.documentElement.classList.remove('light');
        }
      },
      
      setLanguage: (language) => set({ language }),
    }),
    {
      name: 'maintenance-store',
      partialize: (state) => ({
        managerProfile: state.managerProfile,
        theme: state.theme,
        language: state.language,
        properties: state.properties,
      }),
    }
  )
);
