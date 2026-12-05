/**
 * SentriPay Original Cyber Security SVG Illustrations (< 30 KB total)
 * Pure original vector art using SentriPay Night & Light palette tokens,
 * with subtle CSS animations that automatically pause under prefers-reduced-motion.
 */

export function IsometricShieldLock({ className = 'w-64 h-64' }: { className?: string }) {
  return (
    <svg viewBox="0 0 280 280" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} role="img" aria-label="Isometric security shield with cryptographic lock">
      <defs>
        <linearGradient id="spShieldGrad" x1="40" y1="30" x2="240" y2="250" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="55%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#22D3EE" />
        </linearGradient>
        <linearGradient id="spSurfaceGrad" x1="60" y1="40" x2="210" y2="230" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#13204F" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#080F29" stopOpacity="0.95" />
        </linearGradient>
      </defs>
      {/* Isometric orbital rings */}
      <ellipse cx="140" cy="218" rx="96" ry="26" stroke="#3B82F6" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="6 6" />
      <ellipse cx="140" cy="218" rx="68" ry="18" stroke="#22D3EE" strokeOpacity="0.45" strokeWidth="1.5" />
      {/* Floating isometric shield body */}
      <g className="cyber-float">
        <path
          d="M140 28L222 62V132C222 184 186 226 140 244C94 226 58 184 58 132V62L140 28Z"
          fill="url(#spSurfaceGrad)"
          stroke="url(#spShieldGrad)"
          strokeWidth="2.5"
        />
        <path
          d="M140 44L208 72V130C208 174 178 210 140 226C102 210 72 174 72 130V72L140 44Z"
          stroke="#94A3FF"
          strokeOpacity="0.24"
          strokeWidth="1"
        />
        {/* Circuit traces */}
        <path d="M90 105H110L118 113" stroke="#22D3EE" strokeOpacity="0.65" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M190 105H170L162 113" stroke="#8B5CF6" strokeOpacity="0.65" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="90" cy="105" r="3" fill="#22D3EE" />
        <circle cx="190" cy="105" r="3" fill="#8B5CF6" />
        {/* Padlock shackle & body */}
        <path d="M122 126V110C122 100 130 92 140 92C150 92 158 100 158 110V126" stroke="#E6EAFF" strokeWidth="4" strokeLinecap="round" />
        <rect x="112" y="124" width="56" height="44" rx="10" fill="url(#spShieldGrad)" />
        <circle cx="140" cy="143" r="5" fill="#060B1E" />
        <path d="M140 148V157" stroke="#060B1E" strokeWidth="3" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function AgentNodeNetwork({ className = 'w-44 h-36' }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 160" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} role="img" aria-label="Autonomous agent node network">
      <line x1="110" y1="80" x2="40" y2="38" stroke="#3B82F6" strokeOpacity="0.55" strokeWidth="1.5" />
      <line x1="110" y1="80" x2="180" y2="38" stroke="#8B5CF6" strokeOpacity="0.55" strokeWidth="1.5" />
      <line x1="110" y1="80" x2="40" y2="124" stroke="#22D3EE" strokeOpacity="0.55" strokeWidth="1.5" />
      <line x1="110" y1="80" x2="180" y2="124" stroke="#34D399" strokeOpacity="0.55" strokeWidth="1.5" />
      <circle cx="110" cy="80" r="24" fill="#0B1330" stroke="#3B82F6" strokeWidth="2" className="cyber-pulse-ring" />
      <circle cx="110" cy="80" r="9" fill="#22D3EE" />
      {[
        { cx: 40, cy: 38, c: '#3B82F6' },
        { cx: 180, cy: 38, c: '#8B5CF6' },
        { cx: 40, cy: 124, c: '#22D3EE' },
        { cx: 180, cy: 124, c: '#34D399' },
      ].map((n, i) => (
        <g key={i}>
          <circle cx={n.cx} cy={n.cy} r="13" fill="#0B1330" stroke={n.c} strokeWidth="1.8" />
          <circle cx={n.cx} cy={n.cy} r="4" fill={n.c} />
        </g>
      ))}
    </svg>
  );
}

export function GatewayPerimeterDiagram({ className = 'w-full max-w-2xl h-28' }: { className?: string }) {
  return (
    <svg viewBox="0 0 640 110" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} role="img" aria-label="Agent to Policy Engine to Settlement perimeter flow">
      <defs>
        <linearGradient id="spFlowLine" x1="160" y1="55" x2="480" y2="55" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="50%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
      </defs>
      <path d="M160 55H480" stroke="url(#spFlowLine)" strokeWidth="2.5" strokeDasharray="6 6" />
      {/* Node 1: AI Agent */}
      <rect x="20" y="22" width="144" height="66" rx="14" fill="#0B1330" stroke="#3B82F6" strokeWidth="1.6" />
      <text x="92" y="50" textAnchor="middle" fill="#E6EAFF" fontSize="13" fontWeight="700" fontFamily="Inter, sans-serif">AI Agent</text>
      <text x="92" y="70" textAnchor="middle" fill="#94A3C8" fontSize="10" fontFamily="JetBrains Mono, monospace">guardedFetch()</text>
      {/* Node 2: SentriPay Perimeter */}
      <rect x="232" y="16" width="176" height="78" rx="16" fill="#111C44" stroke="#8B5CF6" strokeWidth="2" />
      <text x="320" y="48" textAnchor="middle" fill="#E6EAFF" fontSize="13" fontWeight="700" fontFamily="Inter, sans-serif">SentriPay Engine</text>
      <text x="320" y="69" textAnchor="middle" fill="#22D3EE" fontSize="10" fontFamily="JetBrains Mono, monospace">Rules · x402 · Ed25519</text>
      {/* Node 3: Settlement */}
      <rect x="476" y="22" width="144" height="66" rx="14" fill="#0B1330" stroke="#34D399" strokeWidth="1.6" />
      <text x="548" y="50" textAnchor="middle" fill="#E6EAFF" fontSize="13" fontWeight="700" fontFamily="Inter, sans-serif">Settlement</text>
      <text x="548" y="70" textAnchor="middle" fill="#34D399" fontSize="10" fontFamily="JetBrains Mono, monospace">Proof &amp; Audit Chain</text>
    </svg>
  );
}

export function RadarSweep({ active = false, className = 'w-14 h-14' }: { active?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} role="img" aria-label="Security radar sweep">
      <circle cx="40" cy="40" r="34" stroke="#3B82F6" strokeOpacity="0.35" strokeWidth="1.5" />
      <circle cx="40" cy="40" r="22" stroke="#8B5CF6" strokeOpacity="0.35" strokeWidth="1.2" />
      <circle cx="40" cy="40" r="10" stroke="#22D3EE" strokeOpacity="0.45" strokeWidth="1.2" />
      <g className={active ? 'cyber-radar-spin' : ''}>
        <path d="M40 40L40 6A34 34 0 0 1 70 24Z" fill="#22D3EE" fillOpacity="0.28" />
        <line x1="40" y1="40" x2="40" y2="6" stroke="#22D3EE" strokeWidth="2" strokeLinecap="round" />
      </g>
      <circle cx="40" cy="40" r="3.5" fill="#34D399" />
      <circle cx="56" cy="28" r="2.5" fill="#FB7185" />
    </svg>
  );
}

export function CyberEmptyState({ className = 'w-20 h-20' }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} role="img" aria-label="Clear perimeter illustration">
      <circle cx="48" cy="48" r="38" stroke="#3B82F6" strokeOpacity="0.28" strokeWidth="1.5" strokeDasharray="4 4" />
      <path d="M48 20L70 30V48C70 62 60 73 48 78C36 73 26 62 26 48V30L48 20Z" fill="#0B1330" fillOpacity="0.08" stroke="#6366F1" strokeWidth="1.8" />
      <path d="M39 48L45 54L58 41" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
