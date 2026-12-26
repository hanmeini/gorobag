import BuyerMapWorkspace from "@/components/buyer/BuyerMapWorkspace";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let profile: Profile | null = null;

  if (isSupabaseServerConfigured()) {
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", user.id)
          .maybeSingle();

        profile = (data as Profile | null) ?? null;
      }
    } catch {
      profile = null;
    }
  }

  return <BuyerMapWorkspace profile={profile} />;
}
