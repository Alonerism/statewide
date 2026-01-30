import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Validate Supabase configuration - throw early if not configured
function validateSupabaseConfig(): void {
  const missingVars: string[] = [];

  if (!supabaseUrl) {
    missingVars.push('VITE_SUPABASE_URL');
  }
  if (!supabaseAnonKey) {
    missingVars.push('VITE_SUPABASE_ANON_KEY');
  }

  if (missingVars.length > 0) {
    throw new Error(
      `Supabase configuration error: Missing ${missingVars.join(' and ')}. ` +
      `Check your .env file and ensure all required environment variables are set.`
    );
  }
}

// Validate on module load - fail fast
validateSupabaseConfig();

// Create the Supabase client (guaranteed to have valid config at this point)
export const supabase: SupabaseClient<Database> = createClient<Database>(
  supabaseUrl,
  supabaseAnonKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

// Helper to get the current user's org_id
export async function getCurrentOrgId(): Promise<string> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError) throw new Error(`Authentication error: ${userError.message}`);
  if (!user) throw new Error('Authentication required: No user session found');

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('org_id')
    .eq('id', user.id)
    .single();

  if (profileError) throw new Error(`Profile error: ${profileError.message}`);
  if (!profile?.org_id) throw new Error('User profile is missing organization ID');

  return profile.org_id;
}

// Helper to check if user is admin
export async function isUserAdmin(): Promise<boolean> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return false;

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  return profile?.role === 'admin';
}
