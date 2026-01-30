-- Supabase Storage Setup for Ticket Photos
-- Run this in Supabase SQL Editor after creating the 'ticket-photos' bucket

-- First, create the bucket via Dashboard:
-- 1. Go to Supabase Dashboard > Storage
-- 2. Click "New Bucket"
-- 3. Name: ticket-photos
-- 4. Public bucket: OFF (use signed URLs for security)
-- 5. File size limit: 10MB
-- 6. Allowed MIME types: image/jpeg, image/png, image/gif, image/webp

-- Then run these storage policies:

-- Allow authenticated users to upload to their org's folder
CREATE POLICY "Authenticated users can upload ticket photos"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'ticket-photos' AND
    (storage.foldername(name))[1] = (SELECT org_id::text FROM profiles WHERE id = auth.uid())
);

-- Allow users to read photos from their org's folder
CREATE POLICY "Users can view their org ticket photos"
ON storage.objects FOR SELECT
TO authenticated
USING (
    bucket_id = 'ticket-photos' AND
    (storage.foldername(name))[1] = (SELECT org_id::text FROM profiles WHERE id = auth.uid())
);

-- Allow users to delete photos from their org's folder
CREATE POLICY "Users can delete their org ticket photos"
ON storage.objects FOR DELETE
TO authenticated
USING (
    bucket_id = 'ticket-photos' AND
    (storage.foldername(name))[1] = (SELECT org_id::text FROM profiles WHERE id = auth.uid())
);

-- Allow users to update (replace) photos in their org's folder
CREATE POLICY "Users can update their org ticket photos"
ON storage.objects FOR UPDATE
TO authenticated
USING (
    bucket_id = 'ticket-photos' AND
    (storage.foldername(name))[1] = (SELECT org_id::text FROM profiles WHERE id = auth.uid())
)
WITH CHECK (
    bucket_id = 'ticket-photos' AND
    (storage.foldername(name))[1] = (SELECT org_id::text FROM profiles WHERE id = auth.uid())
);
