import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

export interface TicketPhoto {
  id: string;
  ticket_id: string;
  org_id: string;
  photo_url: string;
  file_name: string;
  file_size: number | null;
  uploaded_by: string | null;
  uploaded_by_email: string | null;
  caption: string | null;
  created_at: string;
}

// Helper to get current user context
async function getCurrentUserContext() {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) throw new Error('Authentication required');

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('org_id, email')
    .eq('id', user.id)
    .single();

  if (profileError || !profile) throw new Error('User profile not found');
  return { userId: user.id, orgId: profile.org_id, email: profile.email };
}

// Fetch photos for a specific ticket
export function useTicketPhotos(ticketId: string | null) {
  return useQuery({
    queryKey: ['ticket-photos', ticketId],
    queryFn: async () => {
      if (!ticketId) return [];

      const { data, error } = await supabase
        .from('ticket_photos')
        .select('*')
        .eq('ticket_id', ticketId)
        .order('created_at', { ascending: false });

      if (error) throw new Error(`Failed to fetch photos: ${error.message}`);
      return data as TicketPhoto[];
    },
    enabled: !!ticketId,
  });
}

// Upload a photo
export function useUploadTicketPhoto() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      ticketId,
      file,
      caption,
    }: {
      ticketId: string;
      file: File;
      caption?: string;
    }) => {
      const { userId, orgId, email } = await getCurrentUserContext();

      // Generate unique file path: org_id/ticket_id/timestamp_filename
      const timestamp = Date.now();
      const sanitizedName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_');
      const filePath = `${orgId}/${ticketId}/${timestamp}_${sanitizedName}`;

      // Upload to Supabase Storage
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('ticket-photos')
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`Failed to upload photo: ${uploadError.message}`);
      }

      // Get public URL (or signed URL if bucket is private)
      const { data: urlData } = supabase.storage
        .from('ticket-photos')
        .getPublicUrl(filePath);

      const photoUrl = urlData.publicUrl;

      // Save photo record to database
      const { data, error } = await supabase
        .from('ticket_photos')
        .insert({
          ticket_id: ticketId,
          org_id: orgId,
          photo_url: photoUrl,
          file_name: file.name,
          file_size: file.size,
          uploaded_by: userId,
          uploaded_by_email: email,
          caption: caption || null,
        })
        .select()
        .single();

      if (error) {
        // Try to clean up the uploaded file
        await supabase.storage.from('ticket-photos').remove([filePath]);
        throw new Error(`Failed to save photo record: ${error.message}`);
      }

      return data as TicketPhoto;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['ticket-photos', variables.ticketId] });
      toast.success('Photo uploaded successfully');
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : 'Failed to upload photo');
    },
  });
}

// Delete a photo
export function useDeleteTicketPhoto() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ photoId, ticketId }: { photoId: string; ticketId: string }) => {
      // Get photo record to find storage path
      const { data: photo, error: fetchError } = await supabase
        .from('ticket_photos')
        .select('photo_url, org_id')
        .eq('id', photoId)
        .single();

      if (fetchError) throw new Error(`Photo not found: ${fetchError.message}`);

      // Extract file path from URL
      const url = new URL(photo.photo_url);
      const pathMatch = url.pathname.match(/ticket-photos\/(.+)$/);
      if (pathMatch) {
        const filePath = decodeURIComponent(pathMatch[1]);
        // Delete from storage (non-blocking)
        supabase.storage.from('ticket-photos').remove([filePath]).catch(console.error);
      }

      // Delete from database
      const { error } = await supabase
        .from('ticket_photos')
        .delete()
        .eq('id', photoId);

      if (error) throw new Error(`Failed to delete photo: ${error.message}`);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['ticket-photos', variables.ticketId] });
      toast.success('Photo deleted');
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : 'Failed to delete photo');
    },
  });
}

// Upload multiple photos at once
export function useUploadMultiplePhotos() {
  const uploadPhoto = useUploadTicketPhoto();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      ticketId,
      files,
    }: {
      ticketId: string;
      files: File[];
    }) => {
      const results: TicketPhoto[] = [];
      const errors: string[] = [];

      for (const file of files) {
        try {
          const result = await uploadPhoto.mutateAsync({ ticketId, file });
          results.push(result);
        } catch (error) {
          errors.push(`${file.name}: ${error instanceof Error ? error.message : 'Failed'}`);
        }
      }

      if (errors.length > 0 && results.length === 0) {
        throw new Error(errors.join('\n'));
      }

      return { uploaded: results, errors };
    },
    onSuccess: (result, variables) => {
      queryClient.invalidateQueries({ queryKey: ['ticket-photos', variables.ticketId] });
      if (result.errors.length > 0) {
        toast.warning(`${result.uploaded.length} photos uploaded, ${result.errors.length} failed`);
      } else {
        toast.success(`${result.uploaded.length} photos uploaded`);
      }
    },
  });
}
