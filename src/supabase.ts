import { createClient } from "@supabase/supabase-js";

// Retrieve Vite environment variables through cast to bypass TypeScript compile blocks
const metaEnv = (import.meta as any).env || {};
const supabaseUrl = metaEnv.VITE_SUPABASE_URL;
const supabaseAnonKey = metaEnv.VITE_SUPABASE_ANON_KEY;

// Check if Supabase configuration is present and non-empty
export const isSupabaseConfigured = !!(
  supabaseUrl &&
  supabaseUrl !== "YOUR_SUPABASE_URL" &&
  supabaseAnonKey &&
  supabaseAnonKey !== "YOUR_SUPABASE_ANON_KEY"
);

// Gracefully instantiate client or provide null if unconfigured
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : (null as any);
