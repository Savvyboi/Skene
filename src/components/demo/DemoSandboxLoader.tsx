"use client";

import dynamic from "next/dynamic";

const DemoSandboxDrawer = dynamic(
  () => import("./DemoSandboxDrawer").then((m) => m.DemoSandboxDrawer),
  { ssr: false }
);

export function DemoSandboxLoader({ locale }: { locale: string }) {
  return <DemoSandboxDrawer locale={locale} />;
}
