import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { InventoryItem, InventoryItemInsert, InventoryItemUpdate } from '@/integrations/supabase/types';
import { auditInventoryChange } from '@/services/auditService';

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

// Fetch all inventory items for the org
export function useInventory() {
  return useQuery({
    queryKey: ['inventory'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('inventory_items')
        .select('*')
        .order('category', { ascending: true })
        .order('name', { ascending: true });

      if (error) throw new Error(`Failed to fetch inventory: ${error.message}`);
      return data as InventoryItem[];
    },
  });
}

// Fetch a single inventory item
export function useInventoryItem(itemId: string | null) {
  return useQuery({
    queryKey: ['inventory', itemId],
    queryFn: async () => {
      if (!itemId) return null;

      const { data, error } = await supabase
        .from('inventory_items')
        .select('*')
        .eq('id', itemId)
        .single();

      if (error) throw error;
      return data as InventoryItem;
    },
    enabled: !!itemId,
  });
}

// Create inventory item
export function useCreateInventoryItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (item: InventoryItemInsert) => {
      // Ensure org_id is set
      let itemData = { ...item };
      if (!itemData.org_id) {
        itemData.org_id = await getCurrentOrgId();
      }

      const { data, error } = await supabase
        .from('inventory_items')
        .insert(itemData)
        .select()
        .single();

      if (error) throw new Error(`Failed to create inventory item: ${error.message}`);
      return data as InventoryItem;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
  });
}

// Update inventory item
export function useUpdateInventoryItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ itemId, updates }: { itemId: string; updates: InventoryItemUpdate }) => {
      const { data, error } = await supabase
        .from('inventory_items')
        .update(updates)
        .eq('id', itemId)
        .select()
        .single();

      if (error) throw error;
      return data as InventoryItem;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
  });
}

// Update inventory quantity with audit logging
export function useUpdateInventoryQuantity() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ itemId, newQuantity, reason }: { itemId: string; newQuantity: number; reason?: string }) => {
      // Get current quantity first for audit trail
      const { data: current, error: fetchError } = await supabase
        .from('inventory_items')
        .select('quantity')
        .eq('id', itemId)
        .single();

      if (fetchError) throw new Error(`Failed to fetch inventory item: ${fetchError.message}`);
      const oldQuantity = current?.quantity || 0;

      const { data, error } = await supabase
        .from('inventory_items')
        .update({ quantity: newQuantity })
        .eq('id', itemId)
        .select()
        .single();

      if (error) throw new Error(`Failed to update inventory quantity: ${error.message}`);

      // Audit log the change (non-blocking)
      try {
        await auditInventoryChange(itemId, oldQuantity, newQuantity, reason);
      } catch (auditErr) {
        console.error('Audit log failed (non-blocking):', auditErr);
      }

      return data as InventoryItem;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
  });
}

// Delete inventory item
export function useDeleteInventoryItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (itemId: string) => {
      const { error } = await supabase
        .from('inventory_items')
        .delete()
        .eq('id', itemId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
  });
}

// Get low stock items
export function useLowStockItems() {
  return useQuery({
    queryKey: ['inventory', 'low-stock'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('inventory_items')
        .select('*')
        .filter('quantity', 'lte', supabase.rpc('get_min_quantity_column'));

      // Alternative approach since we can't do column comparison directly
      const { data: allItems, error: fetchError } = await supabase
        .from('inventory_items')
        .select('*');

      if (fetchError) throw fetchError;

      // Filter items where quantity <= min_quantity
      return (allItems as InventoryItem[]).filter(item => item.quantity <= item.min_quantity);
    },
  });
}
