export function isDemoModeEnabled(): boolean {
  return (
    process.env.DEMO_MODE === "true" &&
    (process.env.NODE_ENV !== "production" ||
      process.env.ALLOW_DEMO_IMPERSONATION === "true")
  );
}
