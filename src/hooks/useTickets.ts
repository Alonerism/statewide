import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { MaintenanceTicket, MaintenanceTicketInsert, MaintenanceTicketUpdate, TicketStatus } from '@/integrations/supabase/types';
import { auditTicketCreated, auditTicketStatusChange } from '@/services/auditService';
import { notifyNewTicket, notifyStatusChange, notifyTicketClosed } from '@/services/emailService';

// Helper to get current user's org_id and user_id
async function getCurrentUserContext() {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    throw new Error('Authentication required');
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('org_id')
    .eq('id', user.id)
    .single();

  if (profileError || !profile) {
    throw new Error('User profile not found');
  }

  return { userId: user.id, orgId: profile.org_id };
}

// Fetch all tickets for the org
export function useTickets() {
  return useQuery({
    queryKey: ['tickets'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('maintenance_tickets')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw new Error(`Failed to fetch tickets: ${error.message}`);
      return data as MaintenanceTicket[];
    },
  });
}

// Fetch a single ticket by ID
export function useTicket(ticketId: string | null) {
  return useQuery({
    queryKey: ['tickets', ticketId],
    queryFn: async () => {
      if (!ticketId) return null;

      const { data, error } = await supabase
        .from('maintenance_tickets')
        .select('*')
        .eq('id', ticketId)
        .single();

      if (error) throw error;
      return data as MaintenanceTicket;
    },
    enabled: !!ticketId,
  });
}

// Create a new ticket
export function useCreateTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (ticket: MaintenanceTicketInsert) => {
      // Ensure org_id is set
      let ticketData = { ...ticket };
      if (!ticketData.org_id || !ticketData.created_by) {
        const { userId, orgId } = await getCurrentUserContext();
        ticketData.org_id = ticketData.org_id || orgId;
        ticketData.created_by = ticketData.created_by || userId;
      }

      const { data, error } = await supabase
        .from('maintenance_tickets')
        .insert(ticketData)
        .select()
        .single();

      if (error) throw new Error(`Failed to create ticket: ${error.message}`);

      // Audit log (adds semantic context beyond DB trigger's raw logging)
      try {
        await auditTicketCreated(data.id, {
          property_code: data.property_code,
          unit: data.unit,
          issue_type: data.issue_type,
          is_starred: data.is_starred_issue,
        });
      } catch (auditErr) {
        console.error('Audit log failed (non-blocking):', auditErr);
      }

      // Send notification (non-blocking)
      try {
        await notifyNewTicket({
          id: data.id,
          propertyCode: data.property_code,
          propertyAddress: data.property_address,
          unit: data.unit,
          issueType: data.issue_type,
          isStarredIssue: data.is_starred_issue,
          reporterName: data.reporter_name,
          description: data.description,
          bestTimeForRepairs: data.best_time_for_repairs,
        });
      } catch (emailErr) {
        console.error('Email notification failed (non-blocking):', emailErr);
      }

      return data as MaintenanceTicket;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
    },
  });
}

// Update ticket status
export function useUpdateTicketStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ ticketId, status, assignedTo }: { ticketId: string; status: TicketStatus; assignedTo?: string }) => {
      // Get old status first for audit trail
      const { data: oldTicket, error: fetchError } = await supabase
        .from('maintenance_tickets')
        .select('status, property_code, unit, issue_type')
        .eq('id', ticketId)
        .single();

      if (fetchError) throw new Error(`Failed to fetch ticket: ${fetchError.message}`);

      const updates: MaintenanceTicketUpdate = { status };
      if (assignedTo) updates.assigned_to = assignedTo;

      const { data, error } = await supabase
        .from('maintenance_tickets')
        .update(updates)
        .eq('id', ticketId)
        .select()
        .single();

      if (error) throw new Error(`Failed to update ticket status: ${error.message}`);

      // Audit log (non-blocking)
      if (oldTicket) {
        try {
          await auditTicketStatusChange(ticketId, oldTicket.status, status, { assigned_to: assignedTo });
        } catch (auditErr) {
          console.error('Audit log failed (non-blocking):', auditErr);
        }

        // Send notification (non-blocking)
        try {
          await notifyStatusChange({
            id: ticketId,
            propertyCode: oldTicket.property_code,
            unit: oldTicket.unit,
            issueType: oldTicket.issue_type,
            oldStatus: oldTicket.status,
            newStatus: status,
            assignedTo,
          });
        } catch (emailErr) {
          console.error('Email notification failed (non-blocking):', emailErr);
        }
      }

      return data as MaintenanceTicket;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
    },
  });
}

// Finalize/close ticket
export function useFinalizeTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      ticketId,
      workDone,
      timeSpent,
      assignedTo,
      unableReason,
    }: {
      ticketId: string;
      workDone: string;
      timeSpent: string;
      assignedTo: string;
      unableReason?: string;
    }) => {
      // Get old ticket data for audit trail
      const { data: oldTicket, error: fetchError } = await supabase
        .from('maintenance_tickets')
        .select('status, property_code, unit, issue_type')
        .eq('id', ticketId)
        .single();

      if (fetchError) throw new Error(`Failed to fetch ticket: ${fetchError.message}`);

      const { data, error } = await supabase
        .from('maintenance_tickets')
        .update({
          status: 'closed' as TicketStatus,
          work_done: workDone,
          time_spent: timeSpent,
          assigned_to: assignedTo,
          unable_reason: unableReason,
          date_completed: new Date().toISOString(),
        })
        .eq('id', ticketId)
        .select()
        .single();

      if (error) throw new Error(`Failed to close ticket: ${error.message}`);

      // Audit log (non-blocking)
      if (oldTicket) {
        try {
          await auditTicketStatusChange(ticketId, oldTicket.status, 'closed', {
            work_done: workDone,
            time_spent: timeSpent,
            assigned_to: assignedTo,
          });
        } catch (auditErr) {
          console.error('Audit log failed (non-blocking):', auditErr);
        }

        // Send notification (non-blocking)
        try {
          await notifyTicketClosed({
            id: ticketId,
            propertyCode: oldTicket.property_code,
            unit: oldTicket.unit,
            issueType: oldTicket.issue_type,
            workDone,
            timeSpent,
            assignedTo,
          });
        } catch (emailErr) {
          console.error('Email notification failed (non-blocking):', emailErr);
        }
      }

      return data as MaintenanceTicket;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
    },
  });
}

// Update ticket details
export function useUpdateTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ ticketId, updates }: { ticketId: string; updates: MaintenanceTicketUpdate }) => {
      const { data, error } = await supabase
        .from('maintenance_tickets')
        .update(updates)
        .eq('id', ticketId)
        .select()
        .single();

      if (error) throw error;
      return data as MaintenanceTicket;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
    },
  });
}

// Get ticket statistics for analytics
export function useTicketStats() {
  return useQuery({
    queryKey: ['ticket-stats'],
    queryFn: async () => {
      const { data: tickets, error } = await supabase
        .from('maintenance_tickets')
        .select('status, is_starred_issue, issue_type, property_code, created_at, date_completed');

      if (error) throw error;

      const stats = {
        open: 0,
        inProgress: 0,
        closed: 0,
        total: tickets?.length || 0,
        byIssueType: {} as Record<string, number>,
        byProperty: {} as Record<string, number>,
        avgResolutionTime: 0,
      };

      let totalResolutionTime = 0;
      let closedCount = 0;

      tickets?.forEach(ticket => {
        // Status counts
        if (ticket.status === 'open') stats.open++;
        else if (ticket.status === 'in_progress') stats.inProgress++;
        else if (ticket.status === 'closed') stats.closed++;

        // By issue type
        stats.byIssueType[ticket.issue_type] = (stats.byIssueType[ticket.issue_type] || 0) + 1;

        // By property
        stats.byProperty[ticket.property_code] = (stats.byProperty[ticket.property_code] || 0) + 1;

        // Resolution time
        if (ticket.status === 'closed' && ticket.date_completed) {
          const created = new Date(ticket.created_at).getTime();
          const completed = new Date(ticket.date_completed).getTime();
          totalResolutionTime += (completed - created) / (1000 * 60 * 60); // hours
          closedCount++;
        }
      });

      stats.avgResolutionTime = closedCount > 0 ? totalResolutionTime / closedCount : 0;

      return stats;
    },
  });
}
