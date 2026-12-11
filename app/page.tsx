"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/ui";
import { useSession } from "@/lib/useSession";
import { supabaseConfigured } from "@/lib/supabase";

export default function Home() {
  const { session, loading } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (!supabaseConfigured) router.replace("/login");
    else if (!loading) router.replace(session ? "/dashboard" : "/login");
  }, [loading, session, router]);
  return <Spinner />;
}
