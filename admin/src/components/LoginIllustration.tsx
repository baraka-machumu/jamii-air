// The picture beside the sign-in form (Design Brief §13.1): a phone showing a Kidili feed, with
// what the portal looks after floating round it — stories, a chat, likes, a photo, a shop and a
// room. Drawn here as vectors in the app's colours, so it costs no request and stays sharp at
// any size. Decorative: the words beside it say what the portal is, so it is hidden from
// screen readers.
//
// Its ids are prefixed `kl-` because an inline SVG's ids share the page with everything else.
export function LoginIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 480 420" aria-hidden className={className} fill="none">
      <defs>
        <filter id="kl-lift" x="-30%" y="-30%" width="160%" height="170%">
          <feDropShadow dx="0" dy="10" stdDeviation="12" floodColor="#140733" floodOpacity="0.35" />
        </filter>
        <clipPath id="kl-screen">
          <rect x="162" y="30" width="156" height="334" rx="22" />
        </clipPath>
        <clipPath id="kl-photo">
          <rect x="176" y="160" width="128" height="76" rx="10" />
        </clipPath>
        <clipPath id="kl-polaroid">
          <rect x="44" y="246" width="88" height="58" rx="8" />
        </clipPath>
        <symbol id="kl-heart" viewBox="0 0 24 24">
          <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.1 5.3 3 1.7-1.9 3.2-3 5.3-3 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" />
        </symbol>
        <symbol id="kl-person" viewBox="0 0 24 24">
          <circle cx="12" cy="9" r="4.2" />
          <path d="M3.8 22c.9-4.4 4.2-7 8.2-7s7.3 2.6 8.2 7z" />
        </symbol>
        <symbol id="kl-spark" viewBox="0 0 24 24">
          <path d="M12 0c.8 6.6 4.4 10.4 12 12-7.6 1.6-11.2 5.4-12 12-.8-6.6-4.4-10.4-12-12C7.6 10.4 11.2 6.6 12 0z" />
        </symbol>
      </defs>

      {/* Soft rings behind the phone. */}
      <circle cx="240" cy="200" r="190" fill="#ffffff" fillOpacity="0.04" />
      <circle cx="240" cy="200" r="140" fill="#ffffff" fillOpacity="0.05" />

      {/* The phone and its feed. */}
      <g filter="url(#kl-lift)">
        <rect x="150" y="18" width="180" height="358" rx="32" fill="#ffffff" />
      </g>
      <g clipPath="url(#kl-screen)">
        <rect x="162" y="30" width="156" height="334" fill="#f7f4fc" />
        <rect x="214" y="36" width="52" height="9" rx="4.5" fill="#e3dcf2" />

        {/* Top bar: the mark, the wordmark, a bell. */}
        <path d="M176 56h13a3.5 3.5 0 0 1 3.5 3.5v9a3.5 3.5 0 0 1-3.5 3.5h-6.5l-4 3v-3H176a3.5 3.5 0 0 1-3.5-3.5v-9A3.5 3.5 0 0 1 176 56z" fill="#5b2ebf" />
        <path d="M179.5 60v8.5M179.5 64.6l4.8-4.6M181.2 63l3.6 5.5" stroke="#ffffff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="198" y="60" width="44" height="8" rx="4" fill="#3b1d8f" />
        <circle cx="300" cy="64" r="8" fill="#eee8fb" />
        <path d="M296.5 66.5h7l-1-1.6v-2.6a2.5 2.5 0 0 0-5 0v2.6z" fill="#5b2ebf" />
        <circle cx="304" cy="59" r="2.4" fill="#eb6834" />

        {/* Stories. */}
        {[
          { cx: 184, ring: '#eb6834', fill: '#f8e9e1', ink: '#b4502a' },
          { cx: 216, ring: '#0f766e', fill: '#dcefec', ink: '#0f766e' },
          { cx: 248, ring: '#eda100', fill: '#fbf0dc', ink: '#a14a06' },
          { cx: 280, ring: '#5b2ebf', fill: '#eee8fb', ink: '#5b2ebf' },
          { cx: 312, ring: '#2a78d6', fill: '#e1ecfa', ink: '#2a78d6' },
        ].map((s) => (
          <g key={s.cx}>
            <circle cx={s.cx} cy="98" r="13" stroke={s.ring} strokeWidth="2.4" fill={s.fill} />
            <use href="#kl-person" x={s.cx - 8} y="90" width="16" height="16" fill={s.ink} />
          </g>
        ))}

        {/* A post with a photo. */}
        <rect x="168" y="124" width="144" height="144" rx="14" fill="#ffffff" />
        <circle cx="184" cy="142" r="9" fill="#5b2ebf" />
        <use href="#kl-person" x="178" y="136" width="12" height="12" fill="#ffffff" />
        <rect x="198" y="136" width="54" height="6" rx="3" fill="#1e1a16" fillOpacity="0.8" />
        <rect x="198" y="146" width="34" height="5" rx="2.5" fill="#cfc7dc" />
        <circle cx="298" cy="142" r="1.6" fill="#a9a1b3" />
        <circle cx="292" cy="142" r="1.6" fill="#a9a1b3" />
        <circle cx="304" cy="142" r="1.6" fill="#a9a1b3" />
        <g clipPath="url(#kl-photo)">
          <rect x="176" y="160" width="128" height="76" fill="#cdebe6" />
          <circle cx="280" cy="180" r="10" fill="#eda100" />
          <path d="M176 236v-18q22-26 44-12t40 4q24-12 44 10v16z" fill="#0f766e" />
          <path d="M176 236v-8q30-16 62-4t66 2v10z" fill="#1baf7a" />
        </g>
        <use href="#kl-heart" x="176" y="244" width="15" height="15" fill="#eb6834" />
        <path d="M201 246.5h10a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3h-5l-3 2.4v-2.4h-2a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3z" stroke="#6b6259" strokeWidth="1.6" />
        <path d="M223 252l10-5-3 11-2.4-4.2z" stroke="#6b6259" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M296 245.5h8v12.5l-4-3-4 3z" stroke="#6b6259" strokeWidth="1.6" strokeLinejoin="round" />

        {/* The next post, cut off by the screen. */}
        <rect x="168" y="276" width="144" height="100" rx="14" fill="#ffffff" />
        <circle cx="184" cy="294" r="9" fill="#0f766e" />
        <use href="#kl-person" x="178" y="288" width="12" height="12" fill="#ffffff" />
        <rect x="198" y="288" width="46" height="6" rx="3" fill="#1e1a16" fillOpacity="0.8" />
        <rect x="198" y="298" width="28" height="5" rx="2.5" fill="#cfc7dc" />
        <rect x="176" y="314" width="128" height="6" rx="3" fill="#e8e3f0" />
        <rect x="176" y="326" width="96" height="6" rx="3" fill="#e8e3f0" />

        {/* The dock. */}
        <rect x="162" y="336" width="156" height="28" fill="#ffffff" />
        <rect x="162" y="336" width="156" height="1" fill="#ece6dc" />
        <circle cx="186" cy="350" r="4" fill="#5b2ebf" />
        <rect x="211" y="346" width="8" height="8" rx="2" fill="#cfc7dc" />
        <circle cx="240" cy="350" r="9" fill="#5b2ebf" />
        <path d="M240 346v8M236 350h8" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
        <rect x="261" y="346" width="8" height="8" rx="4" fill="#cfc7dc" />
        <circle cx="294" cy="350" r="4" fill="#cfc7dc" />
      </g>

      {/* A chat, top left. */}
      <g filter="url(#kl-lift)">
        <path d="M44 70h96a18 18 0 0 1 18 18v16a18 18 0 0 1-18 18H70l-14 11v-11H44a18 18 0 0 1-18-18V88a18 18 0 0 1 18-18z" fill="#ffffff" />
      </g>
      <circle cx="52" cy="96" r="13" fill="#f08a5d" />
      <use href="#kl-person" x="44" y="88" width="16" height="16" fill="#ffffff" />
      <rect x="72" y="88" width="62" height="6" rx="3" fill="#1e1a16" fillOpacity="0.75" />
      <rect x="72" y="99" width="44" height="5" rx="2.5" fill="#cfc7dc" />

      {/* Likes, top right. */}
      <g filter="url(#kl-lift)">
        <circle cx="384" cy="74" r="28" fill="#eb6834" />
      </g>
      <use href="#kl-heart" x="370" y="60" width="28" height="28" fill="#ffffff" />
      <circle cx="406" cy="54" r="10" fill="#ffffff" />
      <path d="M402 54h8M406 50v8" stroke="#eb6834" strokeWidth="2.2" strokeLinecap="round" />

      {/* Someone typing, right. */}
      <g filter="url(#kl-lift)">
        <rect x="336" y="170" width="98" height="44" rx="22" fill="#ffffff" />
      </g>
      <circle cx="362" cy="192" r="5" fill="#5b2ebf" />
      <circle cx="385" cy="192" r="5" fill="#5b2ebf" fillOpacity="0.6" />
      <circle cx="408" cy="192" r="5" fill="#5b2ebf" fillOpacity="0.3" />

      {/* A photo, bottom left. */}
      <g transform="rotate(-8 88 280)">
        <g filter="url(#kl-lift)">
          <rect x="36" y="238" width="104" height="90" rx="12" fill="#ffffff" />
        </g>
        <g clipPath="url(#kl-polaroid)">
          <rect x="44" y="246" width="88" height="58" fill="#fbf0dc" />
          <circle cx="114" cy="262" r="7" fill="#eb6834" />
          <path d="M44 304v-14l20-18 16 14 12-9 40 27z" fill="#b4502a" fillOpacity="0.85" />
        </g>
        <rect x="44" y="312" width="52" height="6" rx="3" fill="#e3dcf2" />
      </g>

      {/* Shops, bottom right. */}
      <g filter="url(#kl-lift)">
        <circle cx="388" cy="308" r="30" fill="#0f766e" />
      </g>
      <path d="M375 300h26l-2 20a3 3 0 0 1-3 2.6h-16a3 3 0 0 1-3-2.6z" fill="#ffffff" />
      <path d="M382 303v-4a6 6 0 0 1 12 0v4" stroke="#0f766e" strokeWidth="2.2" strokeLinecap="round" />

      {/* People, floating. */}
      <g filter="url(#kl-lift)">
        <circle cx="96" cy="182" r="18" fill="#eda100" stroke="#ffffff" strokeWidth="3.5" />
      </g>
      <use href="#kl-person" x="85" y="171" width="22" height="22" fill="#ffffff" />
      <circle cx="110" cy="195" r="5" fill="#1baf7a" stroke="#ffffff" strokeWidth="2.5" />
      <g filter="url(#kl-lift)">
        <circle cx="446" cy="252" r="13" fill="#c9b8f5" stroke="#ffffff" strokeWidth="3" />
      </g>
      <use href="#kl-person" x="438" y="244" width="16" height="16" fill="#3b1d8f" />

      {/* Sparkles. */}
      <use href="#kl-spark" x="118" y="22" width="16" height="16" fill="#ffffff" fillOpacity="0.85" />
      <use href="#kl-spark" x="350" y="122" width="12" height="12" fill="#f08a5d" />
      <use href="#kl-spark" x="20" y="200" width="12" height="12" fill="#ffffff" fillOpacity="0.6" />
      <use href="#kl-spark" x="448" y="352" width="14" height="14" fill="#ffffff" fillOpacity="0.7" />
      <use href="#kl-spark" x="122" y="364" width="10" height="10" fill="#c9b8f5" />
    </svg>
  );
}
