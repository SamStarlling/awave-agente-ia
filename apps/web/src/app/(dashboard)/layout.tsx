import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { OrganizationProvider } from "@/providers/organization-provider";
import { AppSidebar, MobileSidebar } from "@/components/layout/app-sidebar";
import { OrgGate } from "@/components/layout/org-gate";
import { UserNav } from "@/components/layout/user-nav";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <OrganizationProvider>
      <div className="flex h-screen overflow-hidden">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <header className="flex h-14 shrink-0 items-center justify-between border-b px-4 md:justify-end md:px-6">
            <MobileSidebar />
            <UserNav email={user.email ?? "?"} />
          </header>
          <main className="flex-1 overflow-y-auto p-4 md:p-6">
            <OrgGate>{children}</OrgGate>
          </main>
        </div>
      </div>
    </OrganizationProvider>
  );
}
