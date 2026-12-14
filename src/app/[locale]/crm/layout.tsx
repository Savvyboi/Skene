import { getStaffContext } from "@/lib/auth";
import { CrmSidebar } from "@/components/crm/CrmSidebar";

export const dynamic = "force-dynamic";

export default async function CrmLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const ctx = await getStaffContext();

  if (!ctx) {
    return <>{children}</>;
  }

  return (
    <div className="mx-auto max-w-7xl flex flex-col lg:flex-row min-h-[calc(100vh-4rem)] border-x border-rule bg-paper">
      <CrmSidebar
        locale={locale}
        userName={ctx.user.name}
        userEmail={ctx.user.email}
        twoFactorEnabled={Boolean(ctx.user.twoFactorEnabled)}
        activeTheatre={ctx.activeTheatre}
        memberships={ctx.memberships}
      />
      <div className="flex-1 p-5 sm:p-8 min-w-0">{children}</div>
    </div>
  );
}
