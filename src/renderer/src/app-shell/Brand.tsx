/** The Cometflow comet mark: a dark tile with a blue-to-cyan C and comet slash. */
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
      <defs>
        <linearGradient
          id="comet-mark-gradient"
          x1="11.25"
          y1="48.75"
          x2="53.75"
          y2="15.625"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#1a4bff" />
          <stop offset="0.5" stopColor="#159bff" />
          <stop offset="1" stopColor="#2ee6c8" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="#2b2b2b" />
      <path
        d="M 40.0625 41.0625 A 12.8125 12.8125 0 1 1 40.0625 22.0625 L 36.875 25.5625 A 8.125 8.125 0 1 0 36.875 37.5625 Z"
        fill="url(#comet-mark-gradient)"
      />
      <path
        d="M 10.375 46.875 Q 28.125 26.1875 53.875 16.625 Q 36 37.4375 10.375 46.875 Z"
        fill="url(#comet-mark-gradient)"
      />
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
