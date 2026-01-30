export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type UserRole = 'admin' | 'ops' | 'property_manager';
export type TicketStatus = 'open' | 'in_progress' | 'closed';
export type AssetStatus = 'available' | 'in_use' | 'maintenance' | 'retired';
export type FleetStatus = 'active' | 'maintenance' | 'inactive';

export interface Database {
  public: {
    Tables: {
      organizations: {
        Row: {
          id: string
          name: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          created_at?: string
          updated_at?: string
        }
      }
      profiles: {
        Row: {
          id: string
          org_id: string
          email: string
          name: string
          phone_home: string | null
          phone_work: string | null
          role: UserRole
          assigned_property_ids: string[]
          email_notifications_enabled: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          org_id: string
          email: string
          name: string
          phone_home?: string | null
          phone_work?: string | null
          role?: UserRole
          assigned_property_ids?: string[]
          email_notifications_enabled?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          email?: string
          name?: string
          phone_home?: string | null
          phone_work?: string | null
          role?: UserRole
          assigned_property_ids?: string[]
          email_notifications_enabled?: boolean
          created_at?: string
          updated_at?: string
        }
      }
      properties: {
        Row: {
          id: string
          org_id: string
          code: string
          address: string
          manager_id: string | null
          units: string[]
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          org_id: string
          code: string
          address: string
          manager_id?: string | null
          units?: string[]
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          code?: string
          address?: string
          manager_id?: string | null
          units?: string[]
          created_at?: string
          updated_at?: string
        }
      }
      unit_photos: {
        Row: {
          id: string
          property_id: string
          unit_id: string
          photo_url: string
          created_at: string
        }
        Insert: {
          id?: string
          property_id: string
          unit_id: string
          photo_url: string
          created_at?: string
        }
        Update: {
          id?: string
          property_id?: string
          unit_id?: string
          photo_url?: string
          created_at?: string
        }
      }
      maintenance_tickets: {
        Row: {
          id: string
          org_id: string
          property_id: string
          property_code: string
          property_address: string
          unit: string
          reporter_name: string
          phone_home: string | null
          phone_work: string | null
          issue_type: string
          is_starred_issue: boolean
          best_time_for_repairs: string
          description: string
          status: TicketStatus
          work_done: string | null
          time_spent: string | null
          date_completed: string | null
          unable_reason: string | null
          assigned_to: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          org_id: string
          property_id: string
          property_code: string
          property_address: string
          unit: string
          reporter_name: string
          phone_home?: string | null
          phone_work?: string | null
          issue_type: string
          is_starred_issue?: boolean
          best_time_for_repairs: string
          description: string
          status?: TicketStatus
          work_done?: string | null
          time_spent?: string | null
          date_completed?: string | null
          unable_reason?: string | null
          assigned_to?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          property_id?: string
          property_code?: string
          property_address?: string
          unit?: string
          reporter_name?: string
          phone_home?: string | null
          phone_work?: string | null
          issue_type?: string
          is_starred_issue?: boolean
          best_time_for_repairs?: string
          description?: string
          status?: TicketStatus
          work_done?: string | null
          time_spent?: string | null
          date_completed?: string | null
          unable_reason?: string | null
          assigned_to?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      inventory_items: {
        Row: {
          id: string
          org_id: string
          name: string
          description: string | null
          category: string
          quantity: number
          min_quantity: number
          unit: string
          location: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          org_id: string
          name: string
          description?: string | null
          category: string
          quantity?: number
          min_quantity?: number
          unit?: string
          location?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          name?: string
          description?: string | null
          category?: string
          quantity?: number
          min_quantity?: number
          unit?: string
          location?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      tracked_assets: {
        Row: {
          id: string
          org_id: string
          name: string
          description: string | null
          category: string
          serial_number: string | null
          status: AssetStatus
          current_location: string | null
          assigned_to_ticket_id: string | null
          last_maintenance_date: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          org_id: string
          name: string
          description?: string | null
          category: string
          serial_number?: string | null
          status?: AssetStatus
          current_location?: string | null
          assigned_to_ticket_id?: string | null
          last_maintenance_date?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          name?: string
          description?: string | null
          category?: string
          serial_number?: string | null
          status?: AssetStatus
          current_location?: string | null
          assigned_to_ticket_id?: string | null
          last_maintenance_date?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      fleet_vehicles: {
        Row: {
          id: string
          org_id: string
          name: string
          make: string
          model: string
          year: number
          license_plate: string
          vin: string | null
          status: FleetStatus
          current_mileage: number
          last_service_date: string | null
          next_service_due: string | null
          assigned_to: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          org_id: string
          name: string
          make: string
          model: string
          year: number
          license_plate: string
          vin?: string | null
          status?: FleetStatus
          current_mileage?: number
          last_service_date?: string | null
          next_service_due?: string | null
          assigned_to?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          name?: string
          make?: string
          model?: string
          year?: number
          license_plate?: string
          vin?: string | null
          status?: FleetStatus
          current_mileage?: number
          last_service_date?: string | null
          next_service_due?: string | null
          assigned_to?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      audit_logs: {
        Row: {
          id: string
          org_id: string
          user_id: string | null
          user_email: string | null
          action: string
          entity_type: string
          entity_id: string
          old_values: Json | null
          new_values: Json | null
          metadata: Json | null
          created_at: string
        }
        Insert: {
          id?: string
          org_id: string
          user_id?: string | null
          user_email?: string | null
          action: string
          entity_type: string
          entity_id: string
          old_values?: Json | null
          new_values?: Json | null
          metadata?: Json | null
          created_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          user_id?: string | null
          user_email?: string | null
          action?: string
          entity_type?: string
          entity_id?: string
          old_values?: Json | null
          new_values?: Json | null
          metadata?: Json | null
          created_at?: string
        }
      }
      email_logs: {
        Row: {
          id: string
          org_id: string
          trigger_event: string
          initiating_user_id: string | null
          initiating_user_email: string | null
          sender_email: string
          recipient_emails: string[]
          subject: string
          body_preview: string | null
          related_entity_type: string | null
          related_entity_id: string | null
          status: string
          error_message: string | null
          created_at: string
        }
        Insert: {
          id?: string
          org_id: string
          trigger_event: string
          initiating_user_id?: string | null
          initiating_user_email?: string | null
          sender_email: string
          recipient_emails: string[]
          subject: string
          body_preview?: string | null
          related_entity_type?: string | null
          related_entity_id?: string | null
          status?: string
          error_message?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          trigger_event?: string
          initiating_user_id?: string | null
          initiating_user_email?: string | null
          sender_email?: string
          recipient_emails?: string[]
          subject?: string
          body_preview?: string | null
          related_entity_type?: string | null
          related_entity_id?: string | null
          status?: string
          error_message?: string | null
          created_at?: string
        }
      }
      notification_settings: {
        Row: {
          id: string
          org_id: string
          setting_key: string
          setting_value: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          org_id: string
          setting_key: string
          setting_value: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          org_id?: string
          setting_key?: string
          setting_value?: Json
          created_at?: string
          updated_at?: string
        }
      }
      ticket_photos: {
        Row: {
          id: string
          ticket_id: string
          org_id: string
          photo_url: string
          file_name: string
          file_size: number | null
          uploaded_by: string | null
          uploaded_by_email: string | null
          caption: string | null
          created_at: string
        }
        Insert: {
          id?: string
          ticket_id: string
          org_id: string
          photo_url: string
          file_name: string
          file_size?: number | null
          uploaded_by?: string | null
          uploaded_by_email?: string | null
          caption?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          ticket_id?: string
          org_id?: string
          photo_url?: string
          file_name?: string
          file_size?: number | null
          uploaded_by?: string | null
          uploaded_by_email?: string | null
          caption?: string | null
          created_at?: string
        }
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_user_org_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
    }
    Enums: {
      user_role: UserRole
      ticket_status: TicketStatus
      asset_status: AssetStatus
      fleet_status: FleetStatus
    }
  }
}

// Convenience types for use throughout the app
export type Organization = Database['public']['Tables']['organizations']['Row'];
export type Profile = Database['public']['Tables']['profiles']['Row'];
export type Property = Database['public']['Tables']['properties']['Row'];
export type UnitPhoto = Database['public']['Tables']['unit_photos']['Row'];
export type MaintenanceTicket = Database['public']['Tables']['maintenance_tickets']['Row'];
export type InventoryItem = Database['public']['Tables']['inventory_items']['Row'];
export type TrackedAsset = Database['public']['Tables']['tracked_assets']['Row'];
export type FleetVehicle = Database['public']['Tables']['fleet_vehicles']['Row'];
export type AuditLog = Database['public']['Tables']['audit_logs']['Row'];
export type EmailLog = Database['public']['Tables']['email_logs']['Row'];
export type NotificationSetting = Database['public']['Tables']['notification_settings']['Row'];
export type TicketPhoto = Database['public']['Tables']['ticket_photos']['Row'];

// Insert types
export type ProfileInsert = Database['public']['Tables']['profiles']['Insert'];
export type PropertyInsert = Database['public']['Tables']['properties']['Insert'];
export type MaintenanceTicketInsert = Database['public']['Tables']['maintenance_tickets']['Insert'];
export type InventoryItemInsert = Database['public']['Tables']['inventory_items']['Insert'];
export type TrackedAssetInsert = Database['public']['Tables']['tracked_assets']['Insert'];
export type FleetVehicleInsert = Database['public']['Tables']['fleet_vehicles']['Insert'];
export type AuditLogInsert = Database['public']['Tables']['audit_logs']['Insert'];
export type NotificationSettingInsert = Database['public']['Tables']['notification_settings']['Insert'];
export type TicketPhotoInsert = Database['public']['Tables']['ticket_photos']['Insert'];

// Update types
export type ProfileUpdate = Database['public']['Tables']['profiles']['Update'];
export type PropertyUpdate = Database['public']['Tables']['properties']['Update'];
export type MaintenanceTicketUpdate = Database['public']['Tables']['maintenance_tickets']['Update'];
export type InventoryItemUpdate = Database['public']['Tables']['inventory_items']['Update'];
export type TrackedAssetUpdate = Database['public']['Tables']['tracked_assets']['Update'];
export type FleetVehicleUpdate = Database['public']['Tables']['fleet_vehicles']['Update'];
export type NotificationSettingUpdate = Database['public']['Tables']['notification_settings']['Update'];
