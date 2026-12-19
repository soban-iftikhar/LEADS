/** LEADS mark: yellow rounded square with the house. */
export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="13" fill="var(--b-y)" />
      <path d="M11 19.5 17.5 13 24 19.5V31h13v6H11z" fill="var(--b-on-y)" />
      <circle cx="32" cy="20" r="5" fill="#fff" />
    </svg>
  );
}
