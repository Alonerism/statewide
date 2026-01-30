-- Operations Console Database Schema
-- This migration creates all tables, RLS policies, and functions for multi-tenant isolation

-- gen_random_uuid() is built-in to PostgreSQL 13+ (used by Supabase)

-- Create custom types
CREATE TYPE user_role AS ENUM ('admin', 'ops', 'property_manager');
CREATE TYPE ticket_status AS ENUM ('open', 'in_progress', 'closed');
CREATE TYPE asset_status AS ENUM ('available', 'in_use', 'maintenance', 'retired');
CREATE TYPE fleet_status AS ENUM ('active', 'maintenance', 'inactive');

-- Organizations table (tenant)
CREATE TABLE organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- User profiles (extends auth.users)
CREATE TABLE profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    name TEXT NOT NULL,
    phone_home TEXT,
    phone_work TEXT,
    role user_role DEFAULT 'property_manager',
    assigned_property_ids UUID[] DEFAULT '{}',
    email_notifications_enabled BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Properties
CREATE TABLE properties (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    address TEXT NOT NULL,
    manager_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    units TEXT[] DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(org_id, code)
);

-- Unit photos
CREATE TABLE unit_photos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    unit_id TEXT NOT NULL,
    photo_url TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Maintenance tickets
CREATE TABLE maintenance_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    property_code TEXT NOT NULL,
    property_address TEXT NOT NULL,
    unit TEXT NOT NULL,
    reporter_name TEXT NOT NULL,
    phone_home TEXT,
    phone_work TEXT,
    issue_type TEXT NOT NULL,
    is_starred_issue BOOLEAN DEFAULT FALSE,
    best_time_for_repairs TEXT NOT NULL,
    description TEXT NOT NULL,
    status ticket_status DEFAULT 'open',
    work_done TEXT,
    time_spent TEXT,
    date_completed TIMESTAMPTZ,
    unable_reason TEXT,
    assigned_to TEXT,
    created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Inventory items
CREATE TABLE inventory_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    category TEXT NOT NULL,
    quantity INTEGER DEFAULT 0,
    min_quantity INTEGER DEFAULT 0,
    unit TEXT DEFAULT 'each',
    location TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tracked assets
CREATE TABLE tracked_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    category TEXT NOT NULL,
    serial_number TEXT,
    status asset_status DEFAULT 'available',
    current_location TEXT,
    assigned_to_ticket_id UUID REFERENCES maintenance_tickets(id) ON DELETE SET NULL,
    last_maintenance_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Fleet vehicles
CREATE TABLE fleet_vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    make TEXT NOT NULL,
    model TEXT NOT NULL,
    year INTEGER NOT NULL,
    license_plate TEXT NOT NULL,
    vin TEXT,
    status fleet_status DEFAULT 'active',
    current_mileage INTEGER DEFAULT 0,
    last_service_date TIMESTAMPTZ,
    next_service_due TIMESTAMPTZ,
    assigned_to UUID REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(org_id, license_plate)
);

-- Audit logs (immutable)
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    user_email TEXT,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    old_values JSONB,
    new_values JSONB,
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Email logs (immutable)
CREATE TABLE email_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    trigger_event TEXT NOT NULL,
    initiating_user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    initiating_user_email TEXT,
    sender_email TEXT NOT NULL,
    recipient_emails TEXT[] NOT NULL,
    subject TEXT NOT NULL,
    body_preview TEXT,
    related_entity_type TEXT,
    related_entity_id TEXT,
    status TEXT DEFAULT 'sent',
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Notification settings (configurable email recipients)
CREATE TABLE notification_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    setting_key TEXT NOT NULL,
    setting_value JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(org_id, setting_key)
);

-- Create indexes for performance
CREATE INDEX idx_profiles_org_id ON profiles(org_id);
CREATE INDEX idx_properties_org_id ON properties(org_id);
CREATE INDEX idx_properties_manager_id ON properties(manager_id);
CREATE INDEX idx_unit_photos_property_id ON unit_photos(property_id);
CREATE INDEX idx_tickets_org_id ON maintenance_tickets(org_id);
CREATE INDEX idx_tickets_property_id ON maintenance_tickets(property_id);
CREATE INDEX idx_tickets_status ON maintenance_tickets(status);
CREATE INDEX idx_tickets_created_at ON maintenance_tickets(created_at DESC);
CREATE INDEX idx_inventory_org_id ON inventory_items(org_id);
CREATE INDEX idx_assets_org_id ON tracked_assets(org_id);
CREATE INDEX idx_assets_ticket_id ON tracked_assets(assigned_to_ticket_id);
CREATE INDEX idx_fleet_org_id ON fleet_vehicles(org_id);
CREATE INDEX idx_audit_logs_org_id ON audit_logs(org_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_email_logs_org_id ON email_logs(org_id);
CREATE INDEX idx_email_logs_created_at ON email_logs(created_at DESC);

-- Helper function to get user's org_id
CREATE OR REPLACE FUNCTION get_user_org_id()
RETURNS UUID AS $$
BEGIN
    RETURN (
        SELECT org_id FROM profiles WHERE id = auth.uid()
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Helper function to check user role
CREATE OR REPLACE FUNCTION get_user_role()
RETURNS user_role AS $$
BEGIN
    RETURN (
        SELECT role FROM profiles WHERE id = auth.uid()
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Updated at trigger function
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply updated_at triggers
CREATE TRIGGER update_organizations_updated_at BEFORE UPDATE ON organizations
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON profiles
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER update_properties_updated_at BEFORE UPDATE ON properties
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER update_tickets_updated_at BEFORE UPDATE ON maintenance_tickets
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER update_inventory_updated_at BEFORE UPDATE ON inventory_items
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER update_assets_updated_at BEFORE UPDATE ON tracked_assets
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER update_fleet_updated_at BEFORE UPDATE ON fleet_vehicles
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER update_notification_settings_updated_at BEFORE UPDATE ON notification_settings
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================
-- ROW LEVEL SECURITY POLICIES
-- ============================================

-- Enable RLS on all tables
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE unit_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE maintenance_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE tracked_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE fleet_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_settings ENABLE ROW LEVEL SECURITY;

-- Organizations: users can only see their own org
CREATE POLICY "Users can view their organization"
    ON organizations FOR SELECT
    USING (id = get_user_org_id());

-- Profiles: users can see profiles in their org
CREATE POLICY "Users can view profiles in their org"
    ON profiles FOR SELECT
    USING (org_id = get_user_org_id());

CREATE POLICY "Users can update their own profile"
    ON profiles FOR UPDATE
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid() AND org_id = get_user_org_id());

CREATE POLICY "Admins can manage profiles in their org"
    ON profiles FOR ALL
    USING (org_id = get_user_org_id() AND get_user_role() = 'admin')
    WITH CHECK (org_id = get_user_org_id());

-- Properties: org-level access
CREATE POLICY "Users can view properties in their org"
    ON properties FOR SELECT
    USING (org_id = get_user_org_id());

CREATE POLICY "Ops and admin can manage properties"
    ON properties FOR ALL
    USING (org_id = get_user_org_id() AND get_user_role() IN ('admin', 'ops'))
    WITH CHECK (org_id = get_user_org_id());

-- Unit photos: linked to properties
CREATE POLICY "Users can view unit photos in their org"
    ON unit_photos FOR SELECT
    USING (
        property_id IN (SELECT id FROM properties WHERE org_id = get_user_org_id())
    );

CREATE POLICY "Ops and admin can manage unit photos"
    ON unit_photos FOR ALL
    USING (
        property_id IN (SELECT id FROM properties WHERE org_id = get_user_org_id())
        AND get_user_role() IN ('admin', 'ops')
    )
    WITH CHECK (
        property_id IN (SELECT id FROM properties WHERE org_id = get_user_org_id())
    );

-- Maintenance tickets: org-level access
CREATE POLICY "Users can view tickets in their org"
    ON maintenance_tickets FOR SELECT
    USING (org_id = get_user_org_id());

CREATE POLICY "Users can create tickets in their org"
    ON maintenance_tickets FOR INSERT
    WITH CHECK (org_id = get_user_org_id());

CREATE POLICY "Ops and admin can update tickets"
    ON maintenance_tickets FOR UPDATE
    USING (org_id = get_user_org_id() AND get_user_role() IN ('admin', 'ops'))
    WITH CHECK (org_id = get_user_org_id());

CREATE POLICY "Property managers can update their own tickets"
    ON maintenance_tickets FOR UPDATE
    USING (org_id = get_user_org_id() AND created_by = auth.uid())
    WITH CHECK (org_id = get_user_org_id());

-- Inventory: ops and admin only for writes
CREATE POLICY "Users can view inventory in their org"
    ON inventory_items FOR SELECT
    USING (org_id = get_user_org_id());

CREATE POLICY "Ops and admin can manage inventory"
    ON inventory_items FOR ALL
    USING (org_id = get_user_org_id() AND get_user_role() IN ('admin', 'ops'))
    WITH CHECK (org_id = get_user_org_id());

-- Tracked assets: ops and admin only for writes
CREATE POLICY "Users can view assets in their org"
    ON tracked_assets FOR SELECT
    USING (org_id = get_user_org_id());

CREATE POLICY "Ops and admin can manage assets"
    ON tracked_assets FOR ALL
    USING (org_id = get_user_org_id() AND get_user_role() IN ('admin', 'ops'))
    WITH CHECK (org_id = get_user_org_id());

-- Fleet: ops and admin only for writes
CREATE POLICY "Users can view fleet in their org"
    ON fleet_vehicles FOR SELECT
    USING (org_id = get_user_org_id());

CREATE POLICY "Ops and admin can manage fleet"
    ON fleet_vehicles FOR ALL
    USING (org_id = get_user_org_id() AND get_user_role() IN ('admin', 'ops'))
    WITH CHECK (org_id = get_user_org_id());

-- Audit logs: insert only, view by org
CREATE POLICY "Users can view audit logs in their org"
    ON audit_logs FOR SELECT
    USING (org_id = get_user_org_id());

CREATE POLICY "System can insert audit logs"
    ON audit_logs FOR INSERT
    WITH CHECK (org_id = get_user_org_id());

-- Email logs: insert only, view by org
CREATE POLICY "Users can view email logs in their org"
    ON email_logs FOR SELECT
    USING (org_id = get_user_org_id());

CREATE POLICY "System can insert email logs"
    ON email_logs FOR INSERT
    WITH CHECK (org_id = get_user_org_id());

-- Notification settings: admin only for writes
CREATE POLICY "Users can view notification settings in their org"
    ON notification_settings FOR SELECT
    USING (org_id = get_user_org_id());

CREATE POLICY "Admin can manage notification settings"
    ON notification_settings FOR ALL
    USING (org_id = get_user_org_id() AND get_user_role() = 'admin')
    WITH CHECK (org_id = get_user_org_id());

-- ============================================
-- AUDIT LOGGING TRIGGERS
-- ============================================

-- Function to create audit log entry
CREATE OR REPLACE FUNCTION create_audit_log()
RETURNS TRIGGER AS $$
DECLARE
    v_org_id UUID;
    v_user_email TEXT;
    v_old_values JSONB;
    v_new_values JSONB;
    v_action TEXT;
BEGIN
    -- Determine action type
    v_action := TG_OP;

    -- Get org_id based on table
    IF TG_TABLE_NAME = 'organizations' THEN
        v_org_id := COALESCE(NEW.id, OLD.id);
    ELSE
        v_org_id := COALESCE(NEW.org_id, OLD.org_id);
    END IF;

    -- Get user email
    SELECT email INTO v_user_email FROM profiles WHERE id = auth.uid();

    -- Set old/new values
    IF TG_OP = 'DELETE' THEN
        v_old_values := to_jsonb(OLD);
        v_new_values := NULL;
    ELSIF TG_OP = 'INSERT' THEN
        v_old_values := NULL;
        v_new_values := to_jsonb(NEW);
    ELSE -- UPDATE
        v_old_values := to_jsonb(OLD);
        v_new_values := to_jsonb(NEW);
    END IF;

    -- Insert audit log (skip for audit_logs and email_logs tables to prevent recursion)
    IF TG_TABLE_NAME NOT IN ('audit_logs', 'email_logs') THEN
        INSERT INTO audit_logs (
            org_id,
            user_id,
            user_email,
            action,
            entity_type,
            entity_id,
            old_values,
            new_values
        ) VALUES (
            v_org_id,
            auth.uid(),
            v_user_email,
            v_action,
            TG_TABLE_NAME,
            COALESCE(NEW.id::TEXT, OLD.id::TEXT),
            v_old_values,
            v_new_values
        );
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Apply audit triggers to key tables
CREATE TRIGGER audit_tickets_changes
    AFTER INSERT OR UPDATE OR DELETE ON maintenance_tickets
    FOR EACH ROW EXECUTE FUNCTION create_audit_log();

CREATE TRIGGER audit_inventory_changes
    AFTER INSERT OR UPDATE OR DELETE ON inventory_items
    FOR EACH ROW EXECUTE FUNCTION create_audit_log();

CREATE TRIGGER audit_assets_changes
    AFTER INSERT OR UPDATE OR DELETE ON tracked_assets
    FOR EACH ROW EXECUTE FUNCTION create_audit_log();

CREATE TRIGGER audit_fleet_changes
    AFTER INSERT OR UPDATE OR DELETE ON fleet_vehicles
    FOR EACH ROW EXECUTE FUNCTION create_audit_log();

CREATE TRIGGER audit_properties_changes
    AFTER INSERT OR UPDATE OR DELETE ON properties
    FOR EACH ROW EXECUTE FUNCTION create_audit_log();

-- ============================================
-- SEED DATA FOR DEFAULT NOTIFICATION SETTINGS
-- ============================================

-- This will be inserted per-org when org is created
-- Example notification settings structure:
-- {
--   "email_recipients": ["ops@company.com", "admin@company.com"],
--   "send_on_new_ticket": true,
--   "send_on_status_change": true,
--   "send_on_ticket_closed": true
-- }
