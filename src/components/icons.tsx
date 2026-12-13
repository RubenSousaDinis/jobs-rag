// The three icons, copied from the mock's `icon`, `arrowOut` and `arrowOn` (handoff 3.15). PR 7.
// Inline SVG in the text's colour; decorative, so hidden from assistive technology.

export function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" />
      <path d="m10.5 10.5 3 3" />
    </svg>
  );
}

export function ArrowOut() {
  return (
    <svg className="arrow" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 8 8 2M3.5 2H8v4.5" />
    </svg>
  );
}

export function ArrowOn() {
  return (
    <svg className="arrow" width="12" height="10" viewBox="0 0 12 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 5h10M7 1l4 4-4 4" />
    </svg>
  );
}
