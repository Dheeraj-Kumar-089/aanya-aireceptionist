import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export interface Profile {
  id: string;
  role: "customer" | "admin";
  full_name: string;
  phone: string | null;
  email: string | null;
  height_cm: number | null;
  starting_weight_kg: number | null;
  target_weight_kg: number | null;
  organization_id: string | null;
  created_at: string;
}

interface RegisterData {
  full_name: string;
  phone: string;
  email: string;
  password: string;
  height_cm?: number;
  starting_weight_kg?: number;
  target_weight_kg?: number;
  join_permission_code: string;
}

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<Profile>;
  signUp: (data: RegisterData) => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    setUser(user);
    if (!user) {
      setProfile(null);
      return;
    }
    const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).single();
    if (error) throw error;
    setProfile(data as Profile);
  };

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session?.user) {
        if (active) setUser(session.user);
        const { data } = await supabase.from("profiles").select("*").eq("id", session.user.id).single();
        if (active) setProfile(data as Profile | null);
      }
      if (active) setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (!session) {
        setProfile(null);
        setLoading(false);
      } else {
        window.setTimeout(async () => {
          const { data } = await supabase.from("profiles").select("*").eq("id", session.user.id).single();
          if (active) {
            setProfile(data as Profile | null);
            setLoading(false);
          }
        }, 0);
      }
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    const { data: person, error: profileError } = await supabase.from("profiles").select("*").eq("id", data.user.id).single();
    if (profileError) throw profileError;
    setUser(data.user);
    setProfile(person as Profile);
    return person as Profile;
  };

  const signUp = async (data: RegisterData) => {
    const code = data.join_permission_code.trim();
    if (!code) throw new Error("Enter your Join Permission Code to create an account.");
    const { data: isValid, error: verificationError } = await supabase.rpc("verify_join_permission_code", { p_code: code, p_expected_type: "client" });
    if (verificationError) throw new Error("Unable to verify the Join Permission Code. Please try again.");
    if (!isValid) throw new Error("That Join Permission Code is invalid or inactive. Check it and try again.");
    const { data: signup, error } = await supabase.auth.signUp({
      email: data.email,
      password: data.password,
      options: {
        emailRedirectTo: new URL("/select-organization", window.location.origin).href,
        data: {
          full_name: data.full_name,
          phone: data.phone,
        },
      },
    });
    if (error) throw error;
    return Boolean(signup.session);
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setUser(null);
    setProfile(null);
  };

  return <AuthContext.Provider value={{ user, profile, loading, signIn, signUp, signOut, refreshProfile }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}
