-- Setup admin user and fix email system
-- Run this migration to set up the master admin user admin@example.com

-- ============================================
-- 1. CREATE EMAIL_QUEUE TABLE (if not exists)
-- ============================================

CREATE TABLE IF NOT EXISTS email_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  ticket_id UUID NOT NULL,
  ticket_data JSONB NOT NULL,
  old_status TEXT,
  new_status TEXT,
  recipients JSONB NOT NULL,
  processed BOOLEAN DEFAULT FALSE,
  processed_at TIMESTAMPTZ,
  error TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for processing queue
CREATE INDEX IF NOT EXISTS idx_email_queue_unprocessed ON email_queue(processed, created_at) WHERE NOT processed;
CREATE INDEX IF NOT EXISTS idx_email_queue_org_id ON email_queue(org_id);

-- Enable RLS on email_queue
ALTER TABLE email_queue ENABLE ROW LEVEL SECURITY;

-- Drop existing policy if any and recreate
DROP POLICY IF EXISTS "System can manage email queue" ON email_queue;
CREATE POLICY "System can manage email queue"
  ON email_queue FOR ALL
  USING (true)
  WITH CHECK (true);

-- ============================================
-- 2. CREATE/UPDATE EMAIL NOTIFICATION TRIGGER
-- ============================================

-- Function to trigger email notifications
CREATE OR REPLACE FUNCTION notify_ticket_change()
RETURNS TRIGGER AS $$
DECLARE
  v_notification_settings JSONB;
  v_org_id UUID;
  v_should_notify BOOLEAN := FALSE;
  v_event_type TEXT;
BEGIN
  -- Determine org_id
  v_org_id := COALESCE(NEW.org_id, OLD.org_id);

  -- Get notification settings for this org
  SELECT setting_value INTO v_notification_settings
  FROM notification_settings
  WHERE org_id = v_org_id AND setting_key = 'email_notifications';

  -- If no settings, skip notification
  IF v_notification_settings IS NULL THEN
    RETURN NEW;
  END IF;

  -- Check if we should notify based on event type
  IF TG_OP = 'INSERT' THEN
    v_event_type := 'new_ticket';
    v_should_notify := COALESCE((v_notification_settings->>'send_on_new_ticket')::boolean, true);
  ELSIF TG_OP = 'UPDATE' THEN
    -- Status changed
    IF OLD.status IS DISTINCT FROM NEW.status THEN
      IF NEW.status = 'closed' THEN
        v_event_type := 'ticket_closed';
        v_should_notify := COALESCE((v_notification_settings->>'send_on_ticket_closed')::boolean, true);
      ELSE
        v_event_type := 'status_change';
        v_should_notify := COALESCE((v_notification_settings->>'send_on_status_change')::boolean, true);
      END IF;
    END IF;
  END IF;

  -- If we should notify, queue the notification
  IF v_should_notify THEN
    INSERT INTO email_queue (
      org_id,
      event_type,
      ticket_id,
      ticket_data,
      old_status,
      new_status,
      recipients,
      created_at
    ) VALUES (
      v_org_id,
      v_event_type,
      NEW.id,
      jsonb_build_object(
        'id', NEW.id,
        'property_code', NEW.property_code,
        'property_address', NEW.property_address,
        'unit', NEW.unit,
        'reporter_name', NEW.reporter_name,
        'phone_home', NEW.phone_home,
        'phone_work', NEW.phone_work,
        'issue_type', NEW.issue_type,
        'is_starred_issue', NEW.is_starred_issue,
        'description', NEW.description,
        'best_time_for_repairs', NEW.best_time_for_repairs,
        'status', NEW.status,
        'created_at', NEW.created_at
      ),
      OLD.status,
      NEW.status,
      COALESCE(v_notification_settings->'email_recipients', '["admin@example.com"]'::jsonb),
      NOW()
    );
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger for ticket notifications
DROP TRIGGER IF EXISTS trigger_ticket_notification ON maintenance_tickets;
CREATE TRIGGER trigger_ticket_notification
  AFTER INSERT OR UPDATE OF status ON maintenance_tickets
  FOR EACH ROW
  EXECUTE FUNCTION notify_ticket_change();

-- ============================================
-- 3. ENSURE TEST ORGANIZATION EXISTS
-- ============================================

INSERT INTO organizations (id, name)
VALUES ('00000000-0000-0000-0000-000000000001', 'Statewide Operations')
ON CONFLICT (id) DO UPDATE SET name = 'Statewide Operations';

-- ============================================
-- 4. CONFIGURE NOTIFICATION SETTINGS
-- ============================================

INSERT INTO notification_settings (org_id, setting_key, setting_value)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'email_notifications',
  '{
    "email_recipients": ["admin@example.com"],
    "send_on_new_ticket": true,
    "send_on_status_change": true,
    "send_on_ticket_closed": true
  }'::jsonb
)
ON CONFLICT (org_id, setting_key) DO UPDATE
SET setting_value = '{
  "email_recipients": ["admin@example.com"],
  "send_on_new_ticket": true,
  "send_on_status_change": true,
  "send_on_ticket_closed": true
}'::jsonb,
updated_at = NOW();
