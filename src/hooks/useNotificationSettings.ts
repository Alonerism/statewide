import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';

export interface NotificationConfig {
  email_recipients: string[];
  send_on_new_ticket: boolean;
  send_on_status_change: boolean;
  send_on_ticket_closed: boolean;
}

const DEFAULT_CONFIG: NotificationConfig = {
  email_recipients: [],
  send_on_new_ticket: true,
  send_on_status_change: true,
  send_on_ticket_closed: true,
};

// Helper to get current user's org_id
async function getCurrentOrgId(): Promise<string> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) throw new Error('Authentication required');

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('org_id')
    .eq('id', user.id)
    .single();

  if (profileError || !profile) throw new Error('User profile not found');
  return profile.org_id;
}

// Fetch notification settings for the current org
export function useNotificationSettings() {
  return useQuery({
    queryKey: ['notification-settings'],
    queryFn: async () => {
      const orgId = await getCurrentOrgId();

      const { data, error } = await supabase
        .from('notification_settings')
        .select('*')
        .eq('org_id', orgId)
        .eq('setting_key', 'email_notifications')
        .single();

      // If no settings exist, return defaults
      if (error?.code === 'PGRST116') {
        return DEFAULT_CONFIG;
      }

      if (error) throw new Error(`Failed to fetch notification settings: ${error.message}`);

      const value = data.setting_value as Record<string, unknown>;
      return {
        email_recipients: (value.email_recipients as string[]) || [],
        send_on_new_ticket: value.send_on_new_ticket !== false,
        send_on_status_change: value.send_on_status_change !== false,
        send_on_ticket_closed: value.send_on_ticket_closed !== false,
      } as NotificationConfig;
    },
  });
}

// Update notification settings
export function useUpdateNotificationSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (config: NotificationConfig) => {
      const orgId = await getCurrentOrgId();

      // Check if settings exist
      const { data: existing } = await supabase
        .from('notification_settings')
        .select('id')
        .eq('org_id', orgId)
        .eq('setting_key', 'email_notifications')
        .single();

      if (existing) {
        // Update existing
        const { data, error } = await supabase
          .from('notification_settings')
          .update({
            setting_value: config as unknown as Json,
          })
          .eq('id', existing.id)
          .select()
          .single();

        if (error) throw new Error(`Failed to update notification settings: ${error.message}`);
        return data;
      } else {
        // Insert new
        const { data, error } = await supabase
          .from('notification_settings')
          .insert({
            org_id: orgId,
            setting_key: 'email_notifications',
            setting_value: config as unknown as Json,
          })
          .select()
          .single();

        if (error) throw new Error(`Failed to create notification settings: ${error.message}`);
        return data;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notification-settings'] });
    },
  });
}

// Fetch ops/admin users who can receive notifications
export function useNotificationRecipientOptions() {
  return useQuery({
    queryKey: ['notification-recipients-options'],
    queryFn: async () => {
      const orgId = await getCurrentOrgId();

      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, name, role')
        .eq('org_id', orgId)
        .in('role', ['admin', 'ops']);

      if (error) throw new Error(`Failed to fetch recipient options: ${error.message}`);
      return data || [];
    },
  });
}

// Update user's email notification preference
export function useUpdateEmailPreference() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ userId, enabled }: { userId: string; enabled: boolean }) => {
      const { data, error } = await supabase
        .from('profiles')
        .update({ email_notifications_enabled: enabled })
        .eq('id', userId)
        .select()
        .single();

      if (error) throw new Error(`Failed to update email preference: ${error.message}`);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
  });
}
