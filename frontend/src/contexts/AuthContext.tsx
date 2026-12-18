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

export type EmailOtpType = "signup" | "email";

interface RegisterData {
  full_name: string;
  phone: string;
  email: string;
  password: string;
  height_cm?: number;
  starting_weight_kg?: number;
  target_weight_kg?: number;
}

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<Profile>;
  signUp: (data: RegisterData) => Promise<EmailOtpType>;
  verifyEmailOtp: (email: string, token: string, otpType?: EmailOtpType) => Promise<void>;
  resendEmailOtp: (email: string, otpType?: EmailOtpType) => Promise<void>;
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

  const signUp = async (data: RegisterData): Promise<EmailOtpType> => {
    const cleanEmail = data.email.trim();
    const { data: signup, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: data.password,
      options: {
        emailRedirectTo: new URL("/select-organization", window.location.origin).href,
        data: {
          full_name: data.full_name.trim(),
          phone: data.phone.trim(),
        },
      },
    });
    if (error) throw error;

    // If Confirm Email is disabled in Supabase, signUp returns an active session immediately.
    // Sign out that unverified session and trigger an explicit Email OTP challenge.
    if (signup.session) {
      await supabase.auth.signOut();
      setUser(null);
      setProfile(null);
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: { shouldCreateUser: false },
      });
      if (otpError) throw otpError;
      return "email";
    }

    return "signup";
  };

  const verifyEmailOtp = async (
    email: string,
    token: string,
    otpType: EmailOtpType = "signup"
  ) => {
    const { data, error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: token.trim(),
      type: otpType,
    });
    if (error) throw error;
    if (data.user) {
      await refreshProfile();
    }
  };

  const resendEmailOtp = async (
    email: string,
    otpType: EmailOtpType = "signup"
  ) => {
    const cleanEmail = email.trim();
    if (otpType === "email") {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: { shouldCreateUser: false },
      });
      if (error) throw error;
      return;
    }
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: cleanEmail,
    });
    if (error) throw error;
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setUser(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        signIn,
        signUp,
        verifyEmailOtp,
        resendEmailOtp,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}

