-- Ticket Photos Migration
-- Allows property managers and back-office to upload/view photos with tickets

-- Ticket photos table
CREATE TABLE ticket_photos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES maintenance_tickets(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    photo_url TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_size INTEGER,
    uploaded_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    uploaded_by_email TEXT,
    caption TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_ticket_photos_ticket_id ON ticket_photos(ticket_id);
CREATE INDEX idx_ticket_photos_org_id ON ticket_photos(org_id);
CREATE INDEX idx_ticket_photos_created_at ON ticket_photos(created_at DESC);

-- Enable RLS
ALTER TABLE ticket_photos ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can view ticket photos in their org"
    ON ticket_photos FOR SELECT
    USING (org_id = get_user_org_id());

CREATE POLICY "Users can upload ticket photos in their org"
    ON ticket_photos FOR INSERT
    WITH CHECK (org_id = get_user_org_id());

CREATE POLICY "Ops and admin can delete ticket photos"
    ON ticket_photos FOR DELETE
    USING (org_id = get_user_org_id() AND get_user_role() IN ('admin', 'ops'));

CREATE POLICY "Users can delete their own photos"
    ON ticket_photos FOR DELETE
    USING (org_id = get_user_org_id() AND uploaded_by = auth.uid());

-- Audit trigger for ticket photos
CREATE TRIGGER audit_ticket_photos_changes
    AFTER INSERT OR UPDATE OR DELETE ON ticket_photos
    FOR EACH ROW EXECUTE FUNCTION create_audit_log();

-- Storage bucket creation (run in Supabase Dashboard > Storage > New Bucket)
-- Bucket name: ticket-photos
-- Public: false (use signed URLs)
-- File size limit: 10MB
-- Allowed MIME types: image/jpeg, image/png, image/gif, image/webp

-- Storage policies (run in SQL Editor after creating bucket)
-- Note: These are storage policies, not table RLS policies

-- Allow authenticated users to upload to their org folder
-- CREATE POLICY "Users can upload ticket photos"
-- ON storage.objects FOR INSERT
-- WITH CHECK (
--     bucket_id = 'ticket-photos' AND
--     auth.role() = 'authenticated' AND
--     (storage.foldername(name))[1] = get_user_org_id()::text
-- );

-- Allow users to read photos from their org folder
-- CREATE POLICY "Users can view ticket photos"
-- ON storage.objects FOR SELECT
-- USING (
--     bucket_id = 'ticket-photos' AND
--     auth.role() = 'authenticated' AND
--     (storage.foldername(name))[1] = get_user_org_id()::text
-- );

-- Allow users to delete their own photos or ops/admin to delete any
-- CREATE POLICY "Users can delete ticket photos"
-- ON storage.objects FOR DELETE
-- USING (
--     bucket_id = 'ticket-photos' AND
--     auth.role() = 'authenticated' AND
--     (storage.foldername(name))[1] = get_user_org_id()::text
-- );
