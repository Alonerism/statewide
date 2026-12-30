import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Property, PropertyInsert, PropertyUpdate, UnitPhoto } from '@/integrations/supabase/types';

// Helper to get current user's org_id
async function getCurrentOrgId(): Promise<string> {
  console.log('getCurrentOrgId: Starting...');

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  console.log('getCurrentOrgId: getUser result:', { user: user?.id, error: userError?.message });

  if (userError || !user) {
    console.error('getCurrentOrgId: No user found, using fallback org_id');
    // Fallback to test org for now
    return '00000000-0000-0000-0000-000000000001';
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('org_id')
    .eq('id', user.id)
    .single();

  console.log('getCurrentOrgId: profile result:', { profile, error: profileError?.message });

  if (profileError || !profile) {
    console.error('getCurrentOrgId: No profile found, using fallback org_id');
    return '00000000-0000-0000-0000-000000000001';
  }

  return profile.org_id;
}

// Fetch all properties for the org
export function useProperties() {
  return useQuery({
    queryKey: ['properties'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('properties')
        .select('*')
        .order('code', { ascending: true });

      if (error) throw new Error(`Failed to fetch properties: ${error.message}`);
      return data as Property[];
    },
  });
}

// Fetch properties with their photos
export function usePropertiesWithPhotos() {
  return useQuery({
    queryKey: ['properties', 'with-photos'],
    queryFn: async () => {
      const { data: properties, error: propError } = await supabase
        .from('properties')
        .select('*')
        .order('code', { ascending: true });

      if (propError) throw propError;

      const { data: photos, error: photoError } = await supabase
        .from('unit_photos')
        .select('*');

      if (photoError) throw photoError;

      // Group photos by property and unit
      const photosByProperty: Record<string, Record<string, string[]>> = {};
      photos?.forEach(photo => {
        if (!photosByProperty[photo.property_id]) {
          photosByProperty[photo.property_id] = {};
        }
        if (!photosByProperty[photo.property_id][photo.unit_id]) {
          photosByProperty[photo.property_id][photo.unit_id] = [];
        }
        photosByProperty[photo.property_id][photo.unit_id].push(photo.photo_url);
      });

      // Combine properties with their photos
      return properties?.map(property => ({
        ...property,
        photos: photosByProperty[property.id] || {},
      })) || [];
    },
  });
}

// Create property
export function useCreateProperty() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (property: PropertyInsert) => {
      console.log('useCreateProperty: Starting with:', property);

      // Ensure org_id is set
      let propertyData = { ...property };
      if (!propertyData.org_id) {
        propertyData.org_id = await getCurrentOrgId();
      }

      console.log('useCreateProperty: Inserting with org_id:', propertyData.org_id);

      const { data, error } = await supabase
        .from('properties')
        .insert(propertyData)
        .select()
        .single();

      if (error) {
        console.error('useCreateProperty: Insert failed:', error);
        throw new Error(`Failed to create property: ${error.message}`);
      }

      console.log('useCreateProperty: Success:', data);
      return data as Property;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['properties'] });
    },
  });
}

// Update property
export function useUpdateProperty() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ propertyId, updates }: { propertyId: string; updates: PropertyUpdate }) => {
      const { data, error } = await supabase
        .from('properties')
        .update(updates)
        .eq('id', propertyId)
        .select()
        .single();

      if (error) throw error;
      return data as Property;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['properties'] });
    },
  });
}

// Delete property
export function useDeleteProperty() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (propertyId: string) => {
      const { error } = await supabase
        .from('properties')
        .delete()
        .eq('id', propertyId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['properties'] });
    },
  });
}

// Add unit photo
export function useAddUnitPhoto() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ propertyId, unitId, photoUrl }: { propertyId: string; unitId: string; photoUrl: string }) => {
      const { data, error } = await supabase
        .from('unit_photos')
        .insert({
          property_id: propertyId,
          unit_id: unitId,
          photo_url: photoUrl,
        })
        .select()
        .single();

      if (error) throw error;
      return data as UnitPhoto;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['properties'] });
    },
  });
}

// Remove unit photo
export function useRemoveUnitPhoto() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ propertyId, unitId, photoUrl }: { propertyId: string; unitId: string; photoUrl: string }) => {
      const { error } = await supabase
        .from('unit_photos')
        .delete()
        .eq('property_id', propertyId)
        .eq('unit_id', unitId)
        .eq('photo_url', photoUrl);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['properties'] });
    },
  });
}
