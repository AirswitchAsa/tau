const PATHS = {
  play: <path d="M5 3.2v9.6a.6.6 0 0 0 .9.5l8-4.8a.6.6 0 0 0 0-1L5.9 2.7a.6.6 0 0 0-.9.5z" fill="currentColor" stroke="none" />,
  pause: <path d="M4.5 3h2.2v10H4.5zM9.3 3h2.2v10H9.3z" fill="currentColor" stroke="none" />,
  copy: <path d="M5.5 5.5V3.8c0-.7.6-1.3 1.3-1.3h5.4c.7 0 1.3.6 1.3 1.3v5.4c0 .7-.6 1.3-1.3 1.3h-1.7M3.8 5.5h5.4c.7 0 1.3.6 1.3 1.3v5.4c0 .7-.6 1.3-1.3 1.3H3.8c-.7 0-1.3-.6-1.3-1.3V6.800c0-.7.6-1.300 1.300-1.300z" />,
  follow: <path d="M8 1.500v2.500M8 12v2.500M1.500 8H4M12 8h2.500M8 10.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z" />,
  plus: <path d="M8 3.500v9M3.500 8h9" />,
  minus: <path d="M3.500 8h9" />,
  loop: <path d="M11 2.500l2 2-2 2M13 4.500H5.500a3 3 0 0 0-3 3M5 13.500l-2-2 2-2M3 11.500h7.500a3 3 0 0 0 3-3" />,
  keys: <path d="M2.800 4h10.400c.7 0 1.300.6 1.300 1.300v5.400c0 .7-.6 1.300-1.300 1.300H2.800c-.7 0-1.300-.6-1.300-1.300V5.300c0-.7.6-1.300 1.300-1.300zM4.500 7h.01M7 7h.01M9.500 7h.01M12 7h.01M5.500 9.500h5" />,
  edit: <path d="M10.800 2.700l2.500 2.500-7.500 7.500-3.100.6.600-3.100 7.500-7.500z" />,
  sun: <path d="M8 10.800a2.800 2.800 0 1 0 0-5.600 2.800 2.800 0 0 0 0 5.600zM8 1.500v1.300M8 13.200v1.300M1.500 8h1.300M13.200 8h1.300M3.400 3.400l.9.9M11.700 11.700l.9.9M3.400 12.600l.9-.9M11.700 4.300l.9-.9" />,
  moon: <path d="M13.500 9.300A5.800 5.800 0 0 1 6.700 2.500a5.800 5.800 0 1 0 6.800 6.800z" />,
  trash: <path d="M2.500 4.500h11M6 4.500V3h4v1.500M4 4.500l.6 8c0 .6.500 1 1.100 1h4.600c.6 0 1.100-.4 1.100-1l.6-8" />,
} as const;

export function Icon({ name, size = 15 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {PATHS[name]}
    </svg>
  );
}
