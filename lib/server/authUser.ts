import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

/** The signed-in student for an API route, or null. */
export async function currentUser() {
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_STUDIASTRA_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_STUDIASTRA_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !anon) return null;
  const supabase = createServerClient(url, anon, {
    cookies: { getAll: () => cookieStore.getAll(), setAll() { /* read only */ } },
  });
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}
