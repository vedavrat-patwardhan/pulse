/**
 * Print layout for report pages: hide the app chrome (sidebar, top bar, tab bar, toasts), let the page flow across
 * sheets instead of scrolling inside the app shell, and keep cards intact. Rendered only by report pages.
 */
export function PrintStyles() {
  return (
    <style>{`
      @media print {
        aside, nav, body header:not(.report-header), [aria-label="Notifications"], [data-toaster] { display: none !important; }
        html, body { height: auto !important; overflow: visible !important; background: #fff !important; }
        body * { box-shadow: none !important; }
        main, main > div, [class*="h-dvh"] { height: auto !important; overflow: visible !important; max-width: none !important; }
        main { padding: 0 !important; }
        .report-header nav, .print\\:hidden { display: none !important; }
        .report { color: #000; }
        .break-inside-avoid { break-inside: avoid; }
        @page { margin: 16mm; }
      }
    `}</style>
  );
}
