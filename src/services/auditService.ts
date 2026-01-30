import { supabase } from '@/integrations/supabase/client';
import type { AuditLogInsert, Json } from '@/integrations/supabase/types';

export type AuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'STATUS_CHANGE'
  | 'QUANTITY_CHANGE'
  | 'LOCATION_CHANGE'
  | 'ASSIGNMENT_CHANGE';

export type EntityType =
  | 'maintenance_ticket'
  | 'property'
  | 'inventory_item'
  | 'tracked_asset'
  | 'fleet_vehicle'
  | 'profile';

interface AuditLogParams {
  action: AuditAction;
  entityType: EntityType;
  entityId: string;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  metadata?: Record<string, unknown>;
}

export async function createAuditLog(params: AuditLogParams): Promise<void> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      console.warn('No authenticated user for audit log');
      return;
    }

    // Get user profile for org_id and email
    const { data: profile } = await supabase
      .from('profiles')
      .select('org_id, email')
      .eq('id', user.id)
      .single();

    if (!profile) {
      console.warn('No profile found for audit log');
      return;
    }

    const auditEntry: AuditLogInsert = {
      org_id: profile.org_id,
      user_id: user.id,
      user_email: profile.email,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId,
      old_values: params.oldValues as Json,
      new_values: params.newValues as Json,
      metadata: params.metadata as Json,
    };

    const { error } = await supabase
      .from('audit_logs')
      .insert(auditEntry);

    if (error) {
      console.error('Failed to create audit log:', error);
    }
  } catch (err) {
    console.error('Audit log error:', err);
  }
}

// Convenience functions for common audit scenarios
export async function auditTicketCreated(ticketId: string, ticketData: Record<string, unknown>): Promise<void> {
  await createAuditLog({
    action: 'CREATE',
    entityType: 'maintenance_ticket',
    entityId: ticketId,
    newValues: ticketData,
    metadata: { trigger: 'ticket_submission' },
  });
}

export async function auditTicketStatusChange(
  ticketId: string,
  oldStatus: string,
  newStatus: string,
  additionalData?: Record<string, unknown>
): Promise<void> {
  await createAuditLog({
    action: 'STATUS_CHANGE',
    entityType: 'maintenance_ticket',
    entityId: ticketId,
    oldValues: { status: oldStatus },
    newValues: { status: newStatus, ...additionalData },
  });
}

export async function auditInventoryChange(
  itemId: string,
  oldQuantity: number,
  newQuantity: number,
  reason?: string
): Promise<void> {
  await createAuditLog({
    action: 'QUANTITY_CHANGE',
    entityType: 'inventory_item',
    entityId: itemId,
    oldValues: { quantity: oldQuantity },
    newValues: { quantity: newQuantity },
    metadata: { reason, change: newQuantity - oldQuantity },
  });
}

export async function auditAssetLocationChange(
  assetId: string,
  oldLocation: string | null,
  newLocation: string | null,
  ticketId?: string
): Promise<void> {
  await createAuditLog({
    action: 'LOCATION_CHANGE',
    entityType: 'tracked_asset',
    entityId: assetId,
    oldValues: { current_location: oldLocation },
    newValues: { current_location: newLocation },
    metadata: { assigned_to_ticket_id: ticketId },
  });
}

export async function auditFleetChange(
  vehicleId: string,
  action: AuditAction,
  oldValues?: Record<string, unknown>,
  newValues?: Record<string, unknown>
): Promise<void> {
  await createAuditLog({
    action,
    entityType: 'fleet_vehicle',
    entityId: vehicleId,
    oldValues,
    newValues,
  });
}

// Fetch audit logs for an entity
export async function getAuditLogs(entityType: EntityType, entityId: string) {
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Failed to fetch audit logs:', error);
    return [];
  }

  return data;
}

// Fetch recent activity for dashboard
export async function getRecentActivity(limit: number = 50) {
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('Failed to fetch recent activity:', error);
    return [];
  }

  return data;
}
