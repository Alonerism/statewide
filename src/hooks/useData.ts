/**
 * Data hooks that use Supabase for all operations.
 * This is production-only code - no local storage fallbacks.
 */

import { useCallback, useMemo } from 'react';
import { useMaintenanceStore, type PropertyWithManager } from '@/store/maintenanceStore';
import { useTickets, useCreateTicket, useUpdateTicketStatus, useFinalizeTicket, useTicketStats } from './useTickets';
import { useProperties, usePropertiesWithPhotos, useCreateProperty, useUpdateProperty, useDeleteProperty, useAddUnitPhoto, useRemoveUnitPhoto } from './useProperties';
import { useInventory, useCreateInventoryItem, useUpdateInventoryItem, useUpdateInventoryQuantity, useDeleteInventoryItem } from './useInventory';
import { useTrackedAssets, useCreateTrackedAsset, useUpdateTrackedAsset, useUpdateAssetLocation, useDeleteTrackedAsset } from './useTrackedAssets';
import { useFleet, useCreateFleetVehicle, useUpdateFleetVehicle, useUpdateFleetStatus, useDeleteFleetVehicle } from './useFleet';
import { supabase } from '@/integrations/supabase/client';
import type { MaintenanceRequest, TicketStatus, Property } from '@/types/maintenance';

/**
 * Unified ticket hook that uses Supabase
 */
export function useDataTickets() {
  // Local store for UI state only
  const localStore = useMaintenanceStore();

  // Supabase hooks
  const supabaseTickets = useTickets();
  const supabaseCreateTicket = useCreateTicket();
  const supabaseUpdateStatus = useUpdateTicketStatus();
  const supabaseFinalize = useFinalizeTicket();

  // Normalize tickets to local format
  const tickets = useMemo(() => {
    if (supabaseTickets?.data) {
      return supabaseTickets.data.map(t => ({
        id: t.id,
        propertyId: t.property_id,
        propertyCode: t.property_code,
        propertyAddress: t.property_address,
        unit: t.unit,
        reporterName: t.reporter_name,
        phoneHome: t.phone_home || undefined,
        phoneWork: t.phone_work || undefined,
        issueType: t.issue_type,
        isStarredIssue: t.is_starred_issue,
        bestTimeForRepairs: t.best_time_for_repairs,
        description: t.description,
        status: t.status.replace('_', '-') as TicketStatus,
        createdAt: new Date(t.created_at),
        updatedAt: new Date(t.updated_at),
        workDone: t.work_done || undefined,
        timeSpent: t.time_spent || undefined,
        dateCompleted: t.date_completed ? new Date(t.date_completed) : undefined,
        unableReason: t.unable_reason || undefined,
        assignedTo: t.assigned_to || undefined,
      })) as MaintenanceRequest[];
    }
    return [];
  }, [supabaseTickets?.data]);

  // Add ticket function
  const addTicket = useCallback(async (ticket: Omit<MaintenanceRequest, 'id' | 'createdAt' | 'updatedAt' | 'status'>) => {
    // Get org_id from profile
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Authentication required');

    const { data: profile } = await supabase
      .from('profiles')
      .select('org_id')
      .eq('id', user.id)
      .single();

    if (!profile) throw new Error('User profile not found');

    const result = await supabaseCreateTicket.mutateAsync({
      org_id: profile.org_id,
      property_id: ticket.propertyId,
      property_code: ticket.propertyCode,
      property_address: ticket.propertyAddress,
      unit: ticket.unit,
      reporter_name: ticket.reporterName,
      phone_home: ticket.phoneHome,
      phone_work: ticket.phoneWork,
      issue_type: ticket.issueType,
      is_starred_issue: ticket.isStarredIssue,
      best_time_for_repairs: ticket.bestTimeForRepairs,
      description: ticket.description,
      created_by: user.id,
    });

    return result ? { id: result.id } : null;
  }, [supabaseCreateTicket]);

  // Update status function
  const updateTicketStatus = useCallback(async (ticketId: string, status: TicketStatus) => {
    const dbStatus = status.replace('-', '_') as 'open' | 'in_progress' | 'closed';
    await supabaseUpdateStatus.mutateAsync({ ticketId, status: dbStatus });
  }, [supabaseUpdateStatus]);

  // Finalize ticket function
  const finalizeTicket = useCallback(async (ticketId: string, data: {
    workDone: string;
    timeSpent: string;
    dateCompleted: Date;
    unableReason?: string;
    assignedTo: string;
  }) => {
    await supabaseFinalize.mutateAsync({
      ticketId,
      workDone: data.workDone,
      timeSpent: data.timeSpent,
      assignedTo: data.assignedTo,
      unableReason: data.unableReason,
    });
  }, [supabaseFinalize]);

  return {
    tickets,
    isLoading: supabaseTickets?.isLoading ?? false,
    error: supabaseTickets?.error ?? null,
    addTicket,
    updateTicketStatus,
    finalizeTicket,
    selectedTicketId: localStore.selectedTicketId,
    selectTicket: localStore.selectTicket,
  };
}

/**
 * Unified properties hook
 */
export function useDataProperties() {
  const localStore = useMaintenanceStore();

  const supabaseProperties = usePropertiesWithPhotos();
  const supabaseCreate = useCreateProperty();
  const supabaseUpdate = useUpdateProperty();
  const supabaseDelete = useDeleteProperty();
  const supabaseAddPhoto = useAddUnitPhoto();
  const supabaseRemovePhoto = useRemoveUnitPhoto();

  const properties = useMemo(() => {
    if (supabaseProperties?.data) {
      return supabaseProperties.data.map(p => ({
        id: p.id,
        code: p.code,
        address: p.address,
        managerId: p.manager_id || undefined,
        units: p.units || [],
        photos: (p as any).photos || {},
      })) as PropertyWithManager[];
    }
    return [];
  }, [supabaseProperties?.data]);

  const addProperty = useCallback(async (property: Omit<PropertyWithManager, 'id' | 'photos'>) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Authentication required');

    const { data: profile } = await supabase
      .from('profiles')
      .select('org_id')
      .eq('id', user.id)
      .single();

    if (!profile) throw new Error('User profile not found');

    await supabaseCreate.mutateAsync({
      org_id: profile.org_id,
      code: property.code,
      address: property.address,
      manager_id: property.managerId,
      units: property.units,
    });
  }, [supabaseCreate]);

  const updateProperty = useCallback(async (propertyId: string, updates: Partial<PropertyWithManager>) => {
    await supabaseUpdate.mutateAsync({
      propertyId,
      updates: {
        code: updates.code,
        address: updates.address,
        manager_id: updates.managerId,
        units: updates.units,
      },
    });
  }, [supabaseUpdate]);

  const deleteProperty = useCallback(async (propertyId: string) => {
    await supabaseDelete.mutateAsync(propertyId);
  }, [supabaseDelete]);

  const addUnitPhotos = useCallback(async (propertyId: string, unitId: string, photoUrls: string[]) => {
    for (const url of photoUrls) {
      await supabaseAddPhoto.mutateAsync({ propertyId, unitId, photoUrl: url });
    }
  }, [supabaseAddPhoto]);

  const removeUnitPhoto = useCallback(async (propertyId: string, unitId: string, photoUrl: string) => {
    await supabaseRemovePhoto.mutateAsync({ propertyId, unitId, photoUrl });
  }, [supabaseRemovePhoto]);

  return {
    properties,
    isLoading: supabaseProperties?.isLoading ?? false,
    error: supabaseProperties?.error ?? null,
    addProperty,
    updateProperty,
    deleteProperty,
    addUnitPhotos,
    removeUnitPhoto,
  };
}

/**
 * Combined store hook for easy access to all data + UI state
 */
export function useStore() {
  const localStore = useMaintenanceStore();
  const ticketData = useDataTickets();
  const propertyData = useDataProperties();

  return {
    // Tickets
    tickets: ticketData.tickets,
    ticketsLoading: ticketData.isLoading,
    addTicket: ticketData.addTicket,
    updateTicketStatus: ticketData.updateTicketStatus,
    finalizeTicket: ticketData.finalizeTicket,
    selectedTicketId: ticketData.selectedTicketId,
    selectTicket: ticketData.selectTicket,

    // Properties
    properties: propertyData.properties,
    propertiesLoading: propertyData.isLoading,
    addProperty: propertyData.addProperty,
    updateProperty: propertyData.updateProperty,
    deleteProperty: propertyData.deleteProperty,
    addUnitPhotos: propertyData.addUnitPhotos,
    removeUnitPhoto: propertyData.removeUnitPhoto,

    // UI State (always from local store)
    currentRole: localStore.currentRole,
    setCurrentRole: localStore.setCurrentRole,
    activeTab: localStore.activeTab,
    setActiveTab: localStore.setActiveTab,
    managerProfile: localStore.managerProfile,
    setManagerProfile: localStore.setManagerProfile,
    updateManagerProfile: localStore.updateManagerProfile,
    theme: localStore.theme,
    setTheme: localStore.setTheme,
    language: localStore.language,
    setLanguage: localStore.setLanguage,
  };
}
