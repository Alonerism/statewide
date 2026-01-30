import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { FleetVehicle, FleetVehicleInsert, FleetVehicleUpdate, FleetStatus } from '@/integrations/supabase/types';
import { auditFleetChange } from '@/services/auditService';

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

// Fetch all fleet vehicles for the org
export function useFleet() {
  return useQuery({
    queryKey: ['fleet'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('fleet_vehicles')
        .select('*')
        .order('name', { ascending: true });

      if (error) throw new Error(`Failed to fetch fleet vehicles: ${error.message}`);
      return data as FleetVehicle[];
    },
  });
}

// Fetch a single vehicle
export function useFleetVehicle(vehicleId: string | null) {
  return useQuery({
    queryKey: ['fleet', vehicleId],
    queryFn: async () => {
      if (!vehicleId) return null;

      const { data, error } = await supabase
        .from('fleet_vehicles')
        .select('*')
        .eq('id', vehicleId)
        .single();

      if (error) throw error;
      return data as FleetVehicle;
    },
    enabled: !!vehicleId,
  });
}

// Create fleet vehicle
export function useCreateFleetVehicle() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vehicle: FleetVehicleInsert) => {
      // Ensure org_id is set
      let vehicleData = { ...vehicle };
      if (!vehicleData.org_id) {
        vehicleData.org_id = await getCurrentOrgId();
      }

      const { data, error } = await supabase
        .from('fleet_vehicles')
        .insert(vehicleData)
        .select()
        .single();

      if (error) throw new Error(`Failed to create fleet vehicle: ${error.message}`);

      // Audit log (non-blocking)
      try {
        await auditFleetChange(data.id, 'CREATE', undefined, {
          name: data.name,
          license_plate: data.license_plate,
          status: data.status,
        });
      } catch (auditErr) {
        console.error('Audit log failed (non-blocking):', auditErr);
      }

      return data as FleetVehicle;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['fleet'] });
    },
  });
}

// Update fleet vehicle
export function useUpdateFleetVehicle() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ vehicleId, updates }: { vehicleId: string; updates: FleetVehicleUpdate }) => {
      // Get current state for audit trail
      const { data: current, error: fetchError } = await supabase
        .from('fleet_vehicles')
        .select('*')
        .eq('id', vehicleId)
        .single();

      if (fetchError) throw new Error(`Failed to fetch vehicle: ${fetchError.message}`);

      const { data, error } = await supabase
        .from('fleet_vehicles')
        .update(updates)
        .eq('id', vehicleId)
        .select()
        .single();

      if (error) throw new Error(`Failed to update vehicle: ${error.message}`);

      // Audit log (non-blocking)
      try {
        await auditFleetChange(vehicleId, 'UPDATE', current || undefined, updates);
      } catch (auditErr) {
        console.error('Audit log failed (non-blocking):', auditErr);
      }

      return data as FleetVehicle;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['fleet'] });
    },
  });
}

// Update fleet status
export function useUpdateFleetStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ vehicleId, status }: { vehicleId: string; status: FleetStatus }) => {
      // Get current status for audit
      const { data: current } = await supabase
        .from('fleet_vehicles')
        .select('status')
        .eq('id', vehicleId)
        .single();

      const { data, error } = await supabase
        .from('fleet_vehicles')
        .update({ status })
        .eq('id', vehicleId)
        .select()
        .single();

      if (error) throw error;

      // Audit log
      await auditFleetChange(vehicleId, 'STATUS_CHANGE', { status: current?.status }, { status });

      return data as FleetVehicle;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['fleet'] });
    },
  });
}

// Update mileage
export function useUpdateMileage() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ vehicleId, mileage }: { vehicleId: string; mileage: number }) => {
      const { data: current } = await supabase
        .from('fleet_vehicles')
        .select('current_mileage')
        .eq('id', vehicleId)
        .single();

      const { data, error } = await supabase
        .from('fleet_vehicles')
        .update({ current_mileage: mileage })
        .eq('id', vehicleId)
        .select()
        .single();

      if (error) throw error;

      // Audit log
      await auditFleetChange(vehicleId, 'UPDATE', { current_mileage: current?.current_mileage }, { current_mileage: mileage });

      return data as FleetVehicle;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['fleet'] });
    },
  });
}

// Log service
export function useLogService() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ vehicleId, serviceDate, nextServiceDue }: { vehicleId: string; serviceDate: string; nextServiceDue?: string }) => {
      const { data, error } = await supabase
        .from('fleet_vehicles')
        .update({
          last_service_date: serviceDate,
          next_service_due: nextServiceDue || null,
          status: 'active' as FleetStatus,
        })
        .eq('id', vehicleId)
        .select()
        .single();

      if (error) throw error;

      // Audit log
      await auditFleetChange(vehicleId, 'UPDATE', undefined, {
        last_service_date: serviceDate,
        next_service_due: nextServiceDue,
      });

      return data as FleetVehicle;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['fleet'] });
    },
  });
}

// Assign vehicle to user
export function useAssignVehicle() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ vehicleId, userId }: { vehicleId: string; userId: string | null }) => {
      const { data: current } = await supabase
        .from('fleet_vehicles')
        .select('assigned_to')
        .eq('id', vehicleId)
        .single();

      const { data, error } = await supabase
        .from('fleet_vehicles')
        .update({ assigned_to: userId })
        .eq('id', vehicleId)
        .select()
        .single();

      if (error) throw error;

      // Audit log
      await auditFleetChange(vehicleId, 'ASSIGNMENT_CHANGE', { assigned_to: current?.assigned_to }, { assigned_to: userId });

      return data as FleetVehicle;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['fleet'] });
    },
  });
}

// Delete fleet vehicle
export function useDeleteFleetVehicle() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vehicleId: string) => {
      const { data: current } = await supabase
        .from('fleet_vehicles')
        .select('*')
        .eq('id', vehicleId)
        .single();

      const { error } = await supabase
        .from('fleet_vehicles')
        .delete()
        .eq('id', vehicleId);

      if (error) throw error;

      // Audit log
      if (current) {
        await auditFleetChange(vehicleId, 'DELETE', current, undefined);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['fleet'] });
    },
  });
}

// Get vehicles due for service
export function useVehiclesDueForService() {
  return useQuery({
    queryKey: ['fleet', 'due-for-service'],
    queryFn: async () => {
      const today = new Date().toISOString().split('T')[0];

      const { data, error } = await supabase
        .from('fleet_vehicles')
        .select('*')
        .lte('next_service_due', today)
        .eq('status', 'active');

      if (error) throw error;
      return data as FleetVehicle[];
    },
  });
}
