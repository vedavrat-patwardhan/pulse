"use client";

export function TryAgainButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="rounded-md bg-primary px-5 py-2.5 text-sm text-primary-foreground"
    >
      Try again
    </button>
  );
}
