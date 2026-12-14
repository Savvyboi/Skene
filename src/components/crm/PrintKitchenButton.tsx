"use client";

export function PrintKitchenButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="no-print border border-ink px-4 py-2 text-xs font-medium hover:bg-ink hover:text-ivory cursor-pointer"
    >
      Tulosta keittiölista
    </button>
  );
}
