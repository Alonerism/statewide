import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { TrackedAsset, TrackedAssetInsert, TrackedAssetUpdate, AssetStatus } from '@/integrations/supabase/types';
import { auditAssetLocationChange } from '@/services/auditService';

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

// Fetch all tracked assets for the org
export function useTrackedAssets() {
  return useQuery({
    queryKey: ['tracked-assets'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('tracked_assets')
        .select('*')
        .order('category', { ascending: true })
        .order('name', { ascending: true });

      if (error) throw new Error(`Failed to fetch tracked assets: ${error.message}`);
      return data as TrackedAsset[];
    },
  });
}

// Fetch a single tracked asset
export function useTrackedAsset(assetId: string | null) {
  return useQuery({
    queryKey: ['tracked-assets', assetId],
    queryFn: async () => {
      if (!assetId) return null;

      const { data, error } = await supabase
        .from('tracked_assets')
        .select('*')
        .eq('id', assetId)
        .single();

      if (error) throw error;
      return data as TrackedAsset;
    },
    enabled: !!assetId,
  });
}

// Create tracked asset
export function useCreateTrackedAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (asset: TrackedAssetInsert) => {
      // Ensure org_id is set
      let assetData = { ...asset };
      if (!assetData.org_id) {
        assetData.org_id = await getCurrentOrgId();
      }

      const { data, error } = await supabase
        .from('tracked_assets')
        .insert(assetData)
        .select()
        .single();

      if (error) throw new Error(`Failed to create tracked asset: ${error.message}`);
      return data as TrackedAsset;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tracked-assets'] });
    },
  });
}

// Update tracked asset
export function useUpdateTrackedAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ assetId, updates }: { assetId: string; updates: TrackedAssetUpdate }) => {
      const { data, error } = await supabase
        .from('tracked_assets')
        .update(updates)
        .eq('id', assetId)
        .select()
        .single();

      if (error) throw error;
      return data as TrackedAsset;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tracked-assets'] });
    },
  });
}

// Update asset location (with audit logging)
export function useUpdateAssetLocation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ assetId, newLocation, ticketId }: { assetId: string; newLocation: string | null; ticketId?: string }) => {
      // Get current location first for audit trail
      const { data: current, error: fetchError } = await supabase
        .from('tracked_assets')
        .select('current_location')
        .eq('id', assetId)
        .single();

      if (fetchError) throw new Error(`Failed to fetch asset: ${fetchError.message}`);
      const oldLocation = current?.current_location || null;

      const updates: TrackedAssetUpdate = {
        current_location: newLocation,
      };
      if (ticketId !== undefined) {
        updates.assigned_to_ticket_id = ticketId || null;
      }

      const { data, error } = await supabase
        .from('tracked_assets')
        .update(updates)
        .eq('id', assetId)
        .select()
        .single();

      if (error) throw new Error(`Failed to update asset location: ${error.message}`);

      // Audit log the location change (non-blocking)
      try {
        await auditAssetLocationChange(assetId, oldLocation, newLocation, ticketId);
      } catch (auditErr) {
        console.error('Audit log failed (non-blocking):', auditErr);
      }

      return data as TrackedAsset;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tracked-assets'] });
    },
  });
}

// Assign asset to ticket
export function useAssignAssetToTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ assetId, ticketId, location }: { assetId: string; ticketId: string; location: string }) => {
      // Get current state for audit trail
      const { data: current, error: fetchError } = await supabase
        .from('tracked_assets')
        .select('current_location, assigned_to_ticket_id')
        .eq('id', assetId)
        .single();

      if (fetchError) throw new Error(`Failed to fetch asset: ${fetchError.message}`);

      const { data, error } = await supabase
        .from('tracked_assets')
        .update({
          assigned_to_ticket_id: ticketId,
          current_location: location,
          status: 'in_use' as AssetStatus,
        })
        .eq('id', assetId)
        .select()
        .single();

      if (error) throw new Error(`Failed to assign asset to ticket: ${error.message}`);

      // Audit the change (non-blocking)
      try {
        await auditAssetLocationChange(assetId, current?.current_location || null, location, ticketId);
      } catch (auditErr) {
        console.error('Audit log failed (non-blocking):', auditErr);
      }

      return data as TrackedAsset;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tracked-assets'] });
    },
  });
}

// Release asset from ticket
export function useReleaseAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ assetId, returnLocation }: { assetId: string; returnLocation: string }) => {
      // Get current state for audit trail
      const { data: current, error: fetchError } = await supabase
        .from('tracked_assets')
        .select('current_location, assigned_to_ticket_id')
        .eq('id', assetId)
        .single();

      if (fetchError) throw new Error(`Failed to fetch asset: ${fetchError.message}`);

      const { data, error } = await supabase
        .from('tracked_assets')
        .update({
          assigned_to_ticket_id: null,
          current_location: returnLocation,
          status: 'available' as AssetStatus,
        })
        .eq('id', assetId)
        .select()
        .single();

      if (error) throw new Error(`Failed to release asset: ${error.message}`);

      // Audit the change (non-blocking)
      try {
        await auditAssetLocationChange(assetId, current?.current_location || null, returnLocation, undefined);
      } catch (auditErr) {
        console.error('Audit log failed (non-blocking):', auditErr);
      }

      return data as TrackedAsset;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tracked-assets'] });
    },
  });
}

// Delete tracked asset
export function useDeleteTrackedAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (assetId: string) => {
      const { error } = await supabase
        .from('tracked_assets')
        .delete()
        .eq('id', assetId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tracked-assets'] });
    },
  });
}

// Get assets assigned to a ticket
export function useAssetsForTicket(ticketId: string | null) {
  return useQuery({
    queryKey: ['tracked-assets', 'ticket', ticketId],
    queryFn: async () => {
      if (!ticketId) return [];

      const { data, error } = await supabase
        .from('tracked_assets')
        .select('*')
        .eq('assigned_to_ticket_id', ticketId);

      if (error) throw error;
      return data as TrackedAsset[];
    },
    enabled: !!ticketId,
  });
}
