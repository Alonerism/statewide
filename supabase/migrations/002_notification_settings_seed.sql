-- Migration: Auto-seed notification settings for new organizations
-- This trigger automatically creates default notification settings when a new organization is created

-- Create function to seed notification settings for new organizations
CREATE OR REPLACE FUNCTION seed_notification_settings()
RETURNS TRIGGER AS $$
BEGIN
    -- Insert default notification settings for the new organization
    INSERT INTO notification_settings (org_id, setting_key, setting_value)
    VALUES (
        NEW.id,
        'email_notifications',
        jsonb_build_object(
            'email_recipients', '[]'::jsonb,
            'send_on_new_ticket', true,
            'send_on_status_change', true,
            'send_on_ticket_closed', true
        )
    )
    ON CONFLICT (org_id, setting_key) DO NOTHING;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger to auto-seed notification settings on organization creation
DROP TRIGGER IF EXISTS seed_org_notification_settings ON organizations;
CREATE TRIGGER seed_org_notification_settings
    AFTER INSERT ON organizations
    FOR EACH ROW
    EXECUTE FUNCTION seed_notification_settings();

-- Backfill: Create notification settings for existing organizations that don't have them
INSERT INTO notification_settings (org_id, setting_key, setting_value)
SELECT
    o.id,
    'email_notifications',
    jsonb_build_object(
        'email_recipients', '[]'::jsonb,
        'send_on_new_ticket', true,
        'send_on_status_change', true,
        'send_on_ticket_closed', true
    )
FROM organizations o
WHERE NOT EXISTS (
    SELECT 1 FROM notification_settings ns
    WHERE ns.org_id = o.id AND ns.setting_key = 'email_notifications'
);

-- Create index for faster notification settings lookup
CREATE INDEX IF NOT EXISTS idx_notification_settings_org_key
    ON notification_settings(org_id, setting_key);

-- Comment for documentation
COMMENT ON FUNCTION seed_notification_settings() IS
'Automatically creates default email notification settings when a new organization is created.
Default settings enable all notification types (new ticket, status change, ticket closed)
with an empty recipient list (defaults to ops/admin users with notifications enabled).';
