import { useEffect, useState, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { getOrganizationAccess } from "@/lib/organizationAccess";
import Index from "./pages/Index";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Dashboard from "./pages/Dashboard";
import Admin from "./pages/Admin";
import OrganizationRegister from "./pages/OrganizationRegister";
import OrganizationManagement from "./pages/OrganizationManagement";
import ForgotPassword from "./pages/ForgotPassword";
import UpdatePassword from "./pages/UpdatePassword";
import Community from "./pages/Community";
import SelectOrganization from "./pages/SelectOrganization";
import MeetingRoom from "./pages/MeetingRoom";
import ClerkQueue from "./pages/ClerkQueue";
import { AITriageDrawer } from "./components/AITriageDrawer";

const queryClient = new QueryClient();
function Protected({ children, admin = false, allowAdmin = false }: { children: ReactNode; admin?: boolean; allowAdmin?: boolean }) {
  const { profile, loading } = useAuth();
  if (loading) return <div className="grid min-h-dvh place-items-center pb-[env(safe-area-inset-bottom)] text-[#15803D]">Loading livelyLife…</div>;
  if (!profile) return <Navigate to="/login" replace />;
  if (admin && profile.role !== "admin") return <Navigate to="/dashboard" replace />;
  if (!admin && !allowAdmin && profile.role === "admin") return <Navigate to="/admin" replace />;
  return children;
}
function ClientProtected() {
  const { profile, loading } = useAuth();
  const [organizationId, setOrganizationId] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    let active = true;
    if (!profile) { setChecking(false); return; }
    getOrganizationAccess(profile.id).then(access => {
      if (active) { setOrganizationId(access?.organizationId ?? null); setChecking(false); }
    }).catch(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [profile?.id]);
  if (loading || checking) return <div className="grid min-h-dvh place-items-center pb-[env(safe-area-inset-bottom)] text-[#15803D]">Loading livelyLife…</div>;
  if (!profile) return <Navigate to="/login" replace />;
  if (profile.role === "admin") return <Navigate to="/admin" replace />;
  if (organizationId) return <Navigate to="/organization" replace />;
  if (!profile.organization_id) return <Navigate to="/select-organization" replace />;
  return <Dashboard />;
}
function AuthenticatedDestination() {
  const { profile, loading } = useAuth();
  const [destination, setDestination] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (!profile) return;
    if (profile.role === "admin") { setDestination("/admin"); return; }
    getOrganizationAccess(profile.id).then(access => {
      if (active) setDestination(access ? "/organization" : profile.organization_id ? "/dashboard" : "/select-organization");
    }).catch(() => { if (active) setDestination(profile.organization_id ? "/dashboard" : "/select-organization"); });
    return () => { active = false; };
  }, [profile?.id, profile?.organization_id]);
  if (loading || (profile && !destination)) return <div className="grid min-h-dvh place-items-center pb-[env(safe-area-inset-bottom)] text-[#15803D]">Loading livelyLife…</div>;
  return profile ? <Navigate to={destination || "/"} replace /> : <Index />;
}
function AppRoutes() {
  const { profile } = useAuth();
  return <Routes>
    <Route path="/" element={<AuthenticatedDestination />} />
    <Route path="/login" element={profile ? <AuthenticatedDestination /> : <Login />} />
    <Route path="/forgot-password" element={<ForgotPassword />} />
    <Route path="/update-password" element={<UpdatePassword />} />
    <Route path="/register" element={profile ? <AuthenticatedDestination /> : <Register />} />
    <Route path="/organization-register" element={<OrganizationRegister />} />
    <Route path="/organization/register" element={<OrganizationRegister />} />
    <Route path="/select-organization" element={<Protected><SelectOrganization /></Protected>} />
    <Route path="/organization" element={<Protected><OrganizationManagement /></Protected>} />
    <Route path="/organization/manage" element={<Navigate to="/organization" replace />} />
    <Route path="/meeting/:roomSlug" element={<Protected><MeetingRoom /></Protected>} />
    <Route path="/dashboard" element={<ClientProtected />} />
    <Route path="/community" element={<Community />} />
    <Route path="/clerk-queue" element={<Protected admin><ClerkQueue /></Protected>} />
    <Route path="/admin" element={<Protected admin><Admin /></Protected>} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>;
}
const App = () => <QueryClientProvider client={queryClient}><TooltipProvider><Toaster /><Sonner /><BrowserRouter><AuthProvider><AppRoutes /><AITriageDrawer /></AuthProvider></BrowserRouter></TooltipProvider></QueryClientProvider>;
export default App;
