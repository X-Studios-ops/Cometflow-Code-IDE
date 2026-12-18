/** The Cometflow comet mark: an orange comet with two speed trails on ink. */
export function CometMark({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="comet-mark"
    >
      <rect width="64" height="64" rx="17" fill="#17212B" />
      <path
        d="M15 43.5C23.5 39 31 32 37 22.5"
        stroke="#FF5A2A"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M21.5 49C29.5 45 37.5 38 43.5 29"
        stroke="#FF8A5F"
        strokeWidth="4"
        strokeLinecap="round"
        opacity=".9"
      />
      <circle cx="43.5" cy="20" r="8.5" fill="#FF5A2A" />
      <circle cx="40.5" cy="17" r="2.2" fill="#FFE8DD" />
    </svg>
  )
}

/** A larger orbital comet used on the empty conversation screen. */
export function CometOrbit() {
  return (
    <svg
      className="comet-orbit"
      width="104"
      height="104"
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="orbit-trail"
          x1="14"
          y1="96"
          x2="96"
          y2="26"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FF5A2A" stopOpacity="0" />
          <stop offset=".55" stopColor="#FF7A4D" stopOpacity=".55" />
          <stop offset="1" stopColor="#FF5A2A" />
        </linearGradient>
        <radialGradient id="orbit-head" cx=".35" cy=".3" r=".85">
          <stop stopColor="#FFB18F" />
          <stop offset=".45" stopColor="#FF5A2A" />
          <stop offset="1" stopColor="#E84312" />
        </radialGradient>
      </defs>
      <circle
        cx="60"
        cy="60"
        r="46"
        stroke="#C9D2DA"
        strokeWidth="1.4"
        strokeDasharray="1.5 6.5"
        strokeLinecap="round"
      />
      <path
        d="M14 96C44 92 74 68 99 25"
        stroke="url(#orbit-trail)"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <circle cx="98" cy="26" r="13" fill="url(#orbit-head)" />
      <circle cx="94" cy="21" r="4" fill="#FFF1EA" opacity=".8" />
      <circle cx="28" cy="44" r="3.2" fill="#17212B" opacity=".18" />
      <circle cx="74" cy="100" r="2" fill="#FF5A2A" opacity=".55" />
    </svg>
  )
}
