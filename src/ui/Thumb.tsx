/** A racing glove that shows where to press. */
export function Thumb({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`thumb ${className}`}
      viewBox="0 0 80 100"
      aria-hidden="true"
    >
      <circle className="thumb-ring" cx="30" cy="20" r="17" />
      <path
        className="thumb-hand"
        d="M22 20a8 8 0 0 1 16 0v26l4-1a7 7 0 0 1 9 3l4-1a7 7 0 0 1 8 4c7-2 11 2 11 9l-2 20q-2 14-14 14H42q-8 0-13-7L13 64q-4-6 1-10t9 1z"
      />
      <path className="thumb-cuff" d="M37 84h35v12H37z" />
    </svg>
  );
}
