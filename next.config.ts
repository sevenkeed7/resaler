import type { NextConfig } from "next";

const hasSupabaseUrl = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim());
const hasSupabaseKey = Boolean(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim());

if (hasSupabaseUrl !== hasSupabaseKey || (process.env.VERCEL_ENV === "production" && !hasSupabaseUrl)) {
  throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY before building.");
}

const config: NextConfig = {
  devIndicators: false,
  agentRules: false,
};

export default config;
