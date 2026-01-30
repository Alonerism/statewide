import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { MaintenanceRequest, TicketStatus, UserRole, MOCK_TICKETS, Property, MOCK_PROPERTIES, IssueType, ISSUE_TYPES } from '@/types/maintenance';

export interface ManagerProfile {
  id: string;
  name: string;
  email: string;
  phoneHome: string;
  phoneWork: string;
  assignedPropertyIds: string[];
}

export interface LocalTicketPhoto {
  id: string;
  ticketId: string;
  photoUrl: string;
  fileName: string;
  uploadedAt: Date;
}

export interface PropertyWithManager extends Property {
  managerId?: string;
  units: string[];
  photos: { [unitId: string]: string[] }; // unit -> photo URLs
}

// Activity log for notifications timeline
export interface ActivityLogEntry {
  id: string;
  type: 'ticket_created' | 'status_changed' | 'ticket_finalized' | 'ticket_updated';
  ticketId: string;
  propertyCode: string;
  unit: string;
  issueType: string;
  oldStatus?: TicketStatus;
  newStatus?: TicketStatus;
  user: string;
  timestamp: Date;
  details?: string;
}

// Email/Notification settings
export interface NotificationSettings {
  emailRecipients: string[];
  sendOnNewTicket: boolean;
  sendOnStatusChange: boolean;
  sendOnTicketClosed: boolean;
  senderName: string;
  senderEmail: string;
  distributionLists: { name: string; emails: string[] }[];
}

type TabType = 'new-request' | 'statewide' | 'analytics' | 'portfolio' | 'profile' | 'settings';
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
  ticketPhotos: LocalTicketPhoto[];
  issueTypes: IssueType[];
  activityLog: ActivityLogEntry[];
  notificationSettings: NotificationSettings;
  sidebarCollapsed: boolean;

  // Actions
  setActiveTab: (tab: TabType) => void;
  setCurrentRole: (role: UserRole) => void;
  selectTicket: (id: string | null) => void;
  addTicket: (ticket: Omit<MaintenanceRequest, 'id' | 'createdAt' | 'updatedAt' | 'status'>) => MaintenanceRequest;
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

  // Ticket photos (local UI state - deprecated, use Supabase hooks instead)
  addTicketPhoto: (ticketId: string, photo: Omit<LocalTicketPhoto, 'id' | 'ticketId' | 'uploadedAt'>) => LocalTicketPhoto;
  removeTicketPhoto: (photoId: string) => void;
  getTicketPhotos: (ticketId: string) => LocalTicketPhoto[];

  // Manager profile
  setManagerProfile: (profile: ManagerProfile) => void;
  updateManagerProfile: (updates: Partial<ManagerProfile>) => void;

  // Theme & Language
  setTheme: (theme: ThemeType) => void;
  setLanguage: (language: LanguageType) => void;

  // Issue types management
  addIssueType: (name: string) => void;
  toggleIssueStarred: (id: string) => void;
  removeIssueType: (id: string) => void;

  // Activity log
  addActivityLog: (entry: Omit<ActivityLogEntry, 'id' | 'timestamp'>) => void;
  clearActivityLog: () => void;

  // Notification settings
  updateNotificationSettings: (settings: Partial<NotificationSettings>) => void;
  addDistributionList: (name: string, emails: string[]) => void;
  removeDistributionList: (name: string) => void;

  // Sidebar
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
}

// Convert MOCK_PROPERTIES to PropertyWithManager
const initialProperties: PropertyWithManager[] = MOCK_PROPERTIES.map(p => ({
  ...p,
  units: ['1A', '1B', '2A', '2B', '3A', '3B'],
  photos: {},
}));

// Placeholder photos for local UI state (not used in production - photos come from Supabase)
const MOCK_TICKET_PHOTOS: LocalTicketPhoto[] = [
  {
    id: 'photo-1',
    ticketId: '1',
    photoUrl: 'https://images.unsplash.com/photo-1585704032915-c3400ca199e7?w=400&h=300&fit=crop',
    fileName: 'leaky-faucet.jpg',
    uploadedAt: new Date('2024-01-15T10:30:00'),
  },
  {
    id: 'photo-2',
    ticketId: '1',
    photoUrl: 'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?w=400&h=300&fit=crop',
    fileName: 'water-damage.jpg',
    uploadedAt: new Date('2024-01-15T10:31:00'),
  },
  {
    id: 'photo-3',
    ticketId: '2',
    photoUrl: 'https://images.unsplash.com/photo-1631545806609-e5e0b09fc4b6?w=400&h=300&fit=crop',
    fileName: 'hvac-unit.jpg',
    uploadedAt: new Date('2024-01-14T14:00:00'),
  },
  {
    id: 'photo-4',
    ticketId: '3',
    photoUrl: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=400&h=300&fit=crop',
    fileName: 'broken-outlet.jpg',
    uploadedAt: new Date('2024-01-13T09:00:00'),
  },
  {
    id: 'photo-5',
    ticketId: '3',
    photoUrl: 'https://images.unsplash.com/photo-1621905252507-b35492cc74b4?w=400&h=300&fit=crop',
    fileName: 'electrical-panel.jpg',
    uploadedAt: new Date('2024-01-13T09:05:00'),
  },
  {
    id: 'photo-6',
    ticketId: '3',
    photoUrl: 'https://images.unsplash.com/photo-1545259741-2ea3ebf61fa3?w=400&h=300&fit=crop',
    fileName: 'switch-damage.jpg',
    uploadedAt: new Date('2024-01-13T09:10:00'),
  },
];

// Initial issue types from constants (excluding "Other")
const initialIssueTypes: IssueType[] = ISSUE_TYPES.filter(i => i.name !== 'Other');

// Mock activity log entries
const MOCK_ACTIVITY_LOG: ActivityLogEntry[] = [
  {
    id: '1',
    type: 'ticket_created',
    ticketId: '1',
    propertyCode: '670',
    unit: '2A',
    issueType: 'Plumbing - Leak',
    user: 'John Smith',
    timestamp: new Date('2024-01-28T09:00:00'),
  },
  {
    id: '2',
    type: 'status_changed',
    ticketId: '2',
    propertyCode: '671',
    unit: '5B',
    issueType: 'HVAC - No Heat',
    oldStatus: 'open',
    newStatus: 'in-progress',
    user: 'Mike Thompson',
    timestamp: new Date('2024-01-28T08:00:00'),
    details: 'Assigned to technician',
  },
  {
    id: '3',
    type: 'ticket_finalized',
    ticketId: '3',
    propertyCode: '672',
    unit: '1C',
    issueType: 'Appliance - Refrigerator',
    oldStatus: 'in-progress',
    newStatus: 'closed',
    user: 'Dave Wilson',
    timestamp: new Date('2024-01-27T16:00:00'),
    details: 'Replaced compressor motor',
  },
];

// Default notification settings
const defaultNotificationSettings: NotificationSettings = {
  emailRecipients: [],
  sendOnNewTicket: true,
  sendOnStatusChange: true,
  sendOnTicketClosed: true,
  senderName: 'Maintenance Portal',
  senderEmail: 'noreply@yourdomain.com',
  distributionLists: [],
};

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
      ticketPhotos: MOCK_TICKET_PHOTOS,
      issueTypes: initialIssueTypes,
      activityLog: MOCK_ACTIVITY_LOG,
      notificationSettings: defaultNotificationSettings,
      sidebarCollapsed: false,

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

        // Add activity log entry
        get().addActivityLog({
          type: 'ticket_created',
          ticketId: newTicket.id,
          propertyCode: newTicket.propertyCode,
          unit: newTicket.unit,
          issueType: newTicket.issueType,
          user: newTicket.reporterName,
        });

        return newTicket;
      },

      updateTicketStatus: (id, status) => {
        const ticket = get().tickets.find((t) => t.id === id);
        const oldStatus = ticket?.status;

        set((state) => ({
          tickets: state.tickets.map((ticket) =>
            ticket.id === id
              ? { ...ticket, status, updatedAt: new Date() }
              : ticket
          ),
        }));

        // Add activity log entry
        if (ticket && oldStatus !== status) {
          get().addActivityLog({
            type: 'status_changed',
            ticketId: id,
            propertyCode: ticket.propertyCode,
            unit: ticket.unit,
            issueType: ticket.issueType,
            oldStatus,
            newStatus: status,
            user: 'Back Office',
          });
        }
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
        const ticket = get().tickets.find((t) => t.id === id);
        const oldStatus = ticket?.status;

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

        // Add activity log entry
        if (ticket) {
          get().addActivityLog({
            type: 'ticket_finalized',
            ticketId: id,
            propertyCode: ticket.propertyCode,
            unit: ticket.unit,
            issueType: ticket.issueType,
            oldStatus,
            newStatus: 'closed',
            user: data.assignedTo,
            details: data.workDone,
          });
        }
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

      // Ticket photos (local UI state - deprecated, use Supabase hooks instead)
      addTicketPhoto: (ticketId, photo) => {
        const newPhoto: LocalTicketPhoto = {
          ...photo,
          id: `photo-${Date.now()}`,
          ticketId,
          uploadedAt: new Date(),
        };
        set((state) => ({
          ticketPhotos: [...state.ticketPhotos, newPhoto],
        }));
        return newPhoto;
      },

      removeTicketPhoto: (photoId) => {
        set((state) => ({
          ticketPhotos: state.ticketPhotos.filter((p) => p.id !== photoId),
        }));
      },

      getTicketPhotos: (ticketId) => {
        return get().ticketPhotos.filter((p) => p.ticketId === ticketId);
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

      // Issue types management
      addIssueType: (name) => {
        const newIssue: IssueType = {
          id: Date.now().toString(),
          name: name.trim(),
          starred: false,
        };
        set((state) => ({
          issueTypes: [...state.issueTypes, newIssue].sort((a, b) => {
            // Starred items first, then alphabetical
            if (a.starred && !b.starred) return -1;
            if (!a.starred && b.starred) return 1;
            return a.name.localeCompare(b.name);
          }),
        }));
      },

      toggleIssueStarred: (id) => {
        set((state) => ({
          issueTypes: state.issueTypes
            .map((issue) =>
              issue.id === id ? { ...issue, starred: !issue.starred } : issue
            )
            .sort((a, b) => {
              if (a.starred && !b.starred) return -1;
              if (!a.starred && b.starred) return 1;
              return a.name.localeCompare(b.name);
            }),
        }));
      },

      removeIssueType: (id) => {
        set((state) => ({
          issueTypes: state.issueTypes.filter((issue) => issue.id !== id),
        }));
      },

      // Activity log
      addActivityLog: (entry) => {
        const newEntry: ActivityLogEntry = {
          ...entry,
          id: Date.now().toString(),
          timestamp: new Date(),
        };
        set((state) => ({
          activityLog: [newEntry, ...state.activityLog].slice(0, 100), // Keep last 100 entries
        }));
      },

      clearActivityLog: () => set({ activityLog: [] }),

      // Notification settings
      updateNotificationSettings: (settings) => {
        set((state) => ({
          notificationSettings: { ...state.notificationSettings, ...settings },
        }));
      },

      addDistributionList: (name, emails) => {
        set((state) => ({
          notificationSettings: {
            ...state.notificationSettings,
            distributionLists: [
              ...state.notificationSettings.distributionLists,
              { name, emails },
            ],
          },
        }));
      },

      removeDistributionList: (name) => {
        set((state) => ({
          notificationSettings: {
            ...state.notificationSettings,
            distributionLists: state.notificationSettings.distributionLists.filter(
              (list) => list.name !== name
            ),
          },
        }));
      },

      // Sidebar
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
    }),
    {
      name: 'maintenance-store',
      partialize: (state) => ({
        managerProfile: state.managerProfile,
        theme: state.theme,
        language: state.language,
        properties: state.properties,
        issueTypes: state.issueTypes,
        notificationSettings: state.notificationSettings,
        sidebarCollapsed: state.sidebarCollapsed,
      }),
    }
  )
);
