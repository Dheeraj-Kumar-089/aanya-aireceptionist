import { NavigationShell } from "@/components/navigation/NavigationShell";
import { GlobalCommunityFeed } from "@/components/GlobalCommunityFeed";
import { useAuth } from "@/contexts/AuthContext";

export default function Community() {
  const { user } = useAuth();
  return <NavigationShell><GlobalCommunityFeed userId={user?.id ?? null}/></NavigationShell>;
}
