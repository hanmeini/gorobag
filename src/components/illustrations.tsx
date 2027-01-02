import type { VendorCategory } from "@/types/database";

/**
 * Ilustrasi kategori makanan & logo orisinal Geroobag (inline SVG).
 * Ilustrasi adegan (login/register/banner/empty-state) adalah SVG orisinal
 * flat cerah di public/illustrations/, sekeluarga dengan ilustrasi kategori.
 */

const CATEGORY_BG: Record<VendorCategory, string> = {
  bakso: "#FFF1D6",
  siomay: "#E4F7E8",
  mie_ayam: "#FFE9E4",
  tahu_bulat: "#FFF6D9",
  minuman: "#E1F4FF",
  lainnya: "#EFE9FF",
};

function Backdrop({ bg }: { bg: string }) {
  return (
    <>
      <rect width="240" height="140" fill={bg} />
      <circle cx="204" cy="26" r="17" fill="#FFD23F" />
      <circle cx="204" cy="26" r="24" fill="#FFD23F" opacity="0.25" />
      <g fill="#FFFFFF" opacity="0.85">
        <ellipse cx="38" cy="26" rx="20" ry="8" />
        <ellipse cx="54" cy="20" rx="14" ry="7" />
        <ellipse cx="168" cy="42" rx="16" ry="6" />
      </g>
      <ellipse cx="120" cy="126" rx="86" ry="10" fill="#0F172A" opacity="0.08" />
      <g fill="#00AA13">
        <path d="M22 62l2.2 5.4L29.6 69.6l-5.4 2.2L22 77.2l-2.2-5.4-5.4-2.2 5.4-2.2z" />
        <path d="M218 78l1.8 4.4 4.4 1.8-4.4 1.8-1.8 4.4-1.8-4.4-4.4-1.8 4.4-1.8z" opacity="0.7" />
      </g>
      <circle cx="34" cy="96" r="4" fill="#FF8A3D" />
      <circle cx="210" cy="104" r="5" fill="#FF8A3D" opacity="0.75" />
    </>
  );
}

function Steam({ x = 120 }: { x?: number }) {
  return (
    <g
      fill="none"
      stroke="#94A3B8"
      strokeWidth="4"
      strokeLinecap="round"
      opacity="0.65"
    >
      <path d={`M${x - 24} 44c-5-7 5-10 0-18`} />
      <path d={`M${x} 40c-5-7 5-10 0-18`} />
      <path d={`M${x + 24} 44c-5-7 5-10 0-18`} />
    </g>
  );
}

function Bowl({ rim = "#00AA13", body = "#00880F" }: { rim?: string; body?: string }) {
  return (
    <>
      <path d="M52 82h136c-4 30-28 46-68 46S56 112 52 82z" fill={body} />
      <path d="M52 82h136c-1 8-4 15-9 21H61c-5-6-8-13-9-21z" fill="#FFFFFF" opacity="0.18" />
      <ellipse cx="120" cy="82" rx="68" ry="13" fill={rim} />
      <ellipse cx="120" cy="80" rx="58" ry="10" fill="#FFF7E6" />
      <rect x="96" y="126" width="48" height="7" rx="3.5" fill="#0F172A" opacity="0.18" />
    </>
  );
}

function BaksoArt() {
  return (
    <>
      <Steam />
      <Bowl />
      <g>
        <circle cx="92" cy="72" r="15" fill="#8A5A33" />
        <circle cx="120" cy="64" r="17" fill="#A06A3B" />
        <circle cx="148" cy="72" r="15" fill="#8A5A33" />
        <circle cx="114" cy="58" r="5" fill="#C08A52" />
        <circle cx="86" cy="66" r="4" fill="#C08A52" />
        <circle cx="142" cy="66" r="4" fill="#C08A52" />
      </g>
      <g fill="#22C55E">
        <ellipse cx="104" cy="78" rx="7" ry="3.5" transform="rotate(-18 104 78)" />
        <ellipse cx="136" cy="78" rx="7" ry="3.5" transform="rotate(16 136 78)" />
      </g>
      <circle cx="120" cy="80" r="4" fill="#EF4444" />
      <path d="M168 46l22 30" stroke="#CBD5E1" strokeWidth="6" strokeLinecap="round" />
      <ellipse cx="166" cy="42" rx="9" ry="12" fill="#E2E8F0" transform="rotate(24 166 42)" />
    </>
  );
}

function SiomayArt() {
  return (
    <>
      <Steam x={104} />
      {/* bamboo steamer */}
      <ellipse cx="104" cy="118" rx="62" ry="12" fill="#C98F4E" />
      <path d="M42 92h124v22c0 7-28 12-62 12s-62-5-62-12z" fill="#E3B26B" />
      <path d="M42 104h124" stroke="#C98F4E" strokeWidth="4" />
      <ellipse cx="104" cy="92" rx="62" ry="13" fill="#F0C98A" />
      <ellipse cx="104" cy="90" rx="52" ry="10" fill="#FFF7E6" />
      {/* dumplings */}
      <g>
        <path d="M66 88c0-14 10-22 18-22s18 8 18 22z" fill="#FFFDF5" />
        <path d="M98 86c0-16 11-25 20-25s20 9 20 25z" fill="#FFFFFF" />
        <path d="M128 88c0-13 9-20 16-20s16 7 16 20z" fill="#FFF3D6" />
        <path d="M76 68l4 6 4-7 4 7 4-6" fill="none" stroke="#E7C98F" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M108 63l4 6 4-7 4 7 4-6" fill="none" stroke="#E7C98F" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <circle cx="84" cy="80" r="4" fill="#FF8A3D" />
      <circle cx="118" cy="78" r="4" fill="#22C55E" />
      {/* peanut sauce bowl */}
      <path d="M168 104h52c-3 16-13 24-26 24s-23-8-26-24z" fill="#EF4444" />
      <ellipse cx="194" cy="104" rx="26" ry="6" fill="#B45309" />
      <ellipse cx="186" cy="102" rx="8" ry="2.5" fill="#D97706" />
    </>
  );
}

function MieAyamArt() {
  return (
    <>
      <Bowl rim="#EF4444" body="#D93A2B" />
      {/* noodle mound */}
      <g fill="none" stroke="#FFC53D" strokeWidth="6" strokeLinecap="round">
        <path d="M76 78c10-12 24 4 34-6s24 4 34-6 18 0 22 8" />
        <path d="M82 84c12-10 22 4 34-4s24 2 34-4" />
      </g>
      <g fill="#B45309">
        <rect x="92" y="62" width="13" height="11" rx="3" transform="rotate(-12 98 67)" />
        <rect x="126" y="58" width="13" height="11" rx="3" transform="rotate(10 132 63)" />
        <rect x="110" y="70" width="12" height="10" rx="3" />
      </g>
      <g fill="#22C55E">
        <ellipse cx="84" cy="74" rx="8" ry="4" transform="rotate(-24 84 74)" />
        <ellipse cx="152" cy="72" rx="8" ry="4" transform="rotate(20 152 72)" />
      </g>
      {/* chopsticks lifting noodles */}
      <path d="M150 70L196 18" stroke="#8A5A33" strokeWidth="5" strokeLinecap="round" />
      <path d="M162 76L206 30" stroke="#A06A3B" strokeWidth="5" strokeLinecap="round" />
      <g fill="none" stroke="#FFC53D" strokeWidth="4.5" strokeLinecap="round">
        <path d="M188 30c-4 14 4 20 0 34" />
        <path d="M198 38c-4 12 4 18 0 30" />
      </g>
    </>
  );
}

function TahuBulatArt() {
  return (
    <>
      <Steam />
      <ellipse cx="120" cy="112" rx="74" ry="17" fill="#FFFFFF" />
      <ellipse cx="120" cy="108" rx="74" ry="17" fill="#FDE68A" />
      <ellipse cx="120" cy="107" rx="60" ry="12" fill="#FFF7E6" />
      <g>
        <circle cx="84" cy="94" r="19" fill="#F5A623" />
        <circle cx="120" cy="84" r="22" fill="#FFB92E" />
        <circle cx="156" cy="94" r="19" fill="#F5A623" />
        <circle cx="102" cy="104" r="16" fill="#FFC53D" />
        <circle cx="140" cy="104" r="16" fill="#FFB92E" />
        <g fill="#FFE1A8">
          <circle cx="76" cy="86" r="5" />
          <circle cx="112" cy="74" r="6" />
          <circle cx="148" cy="86" r="5" />
          <circle cx="96" cy="98" r="4" />
        </g>
      </g>
      {/* skewer */}
      <path d="M142 66L196 22" stroke="#C98F4E" strokeWidth="5" strokeLinecap="round" />
      <circle cx="158" cy="54" r="13" fill="#FFB92E" />
      <circle cx="176" cy="38" r="12" fill="#F5A623" />
      {/* chili */}
      <path d="M58 112c10 8 24 6 30-4-12-2-22 0-30 4z" fill="#EF4444" />
      <path d="M86 106c2-5 6-8 10-8" fill="none" stroke="#16A34A" strokeWidth="4" strokeLinecap="round" />
    </>
  );
}

function MinumanArt() {
  return (
    <>
      {/* straw */}
      <path d="M132 66l22-40" stroke="#EF4444" strokeWidth="11" strokeLinecap="round" />
      <path d="M141 50l6-11M149 36l5-9" stroke="#FFFFFF" strokeWidth="11" strokeLinecap="butt" />
      {/* cup */}
      <path d="M82 58h76l-8 66c-.6 5-5 8-10 8h-40c-5 0-9.4-3-10-8z" fill="#FFFFFF" opacity="0.75" />
      <path d="M86 76h68l-6 48c-.6 5-5 8-10 8h-36c-5 0-9.4-3-10-8z" fill="#FF8A3D" />
      <path d="M86 76h68l-2 16H88z" fill="#FFB92E" />
      <rect x="76" y="50" width="88" height="12" rx="6" fill="#00AA13" />
      {/* ice + bubbles */}
      <g fill="#FFFFFF" opacity="0.85">
        <rect x="98" y="86" width="15" height="15" rx="4" transform="rotate(-14 105 93)" />
        <rect x="126" y="96" width="14" height="14" rx="4" transform="rotate(18 133 103)" />
        <circle cx="108" cy="116" r="3.5" />
        <circle cx="132" cy="84" r="3" />
        <circle cx="120" cy="122" r="2.6" />
      </g>
      {/* orange slice */}
      <circle cx="82" cy="58" r="17" fill="#FF8A3D" />
      <circle cx="82" cy="58" r="12.5" fill="#FFD9A8" />
      <g stroke="#FF8A3D" strokeWidth="2.5">
        <path d="M82 46v24M70 58h24M74 50l16 16M90 50L74 66" />
      </g>
      {/* mint */}
      <ellipse cx="162" cy="62" rx="11" ry="6" fill="#22C55E" transform="rotate(-28 162 62)" />
      <ellipse cx="166" cy="74" rx="10" ry="5.5" fill="#16A34A" transform="rotate(18 166 74)" />
    </>
  );
}

function CartGlyph({ x = 0, y = 0, scale = 1 }: { x?: number; y?: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      {/* canopy */}
      <path d="M8 34c14-18 34-26 52-26s38 8 52 26z" fill="#00AA13" />
      <path d="M34 20c6-5 14-9 26-11v25H22c3-5 7-10 12-14z" fill="#FFFFFF" opacity="0.9" />
      <path d="M86 20c-6-5-14-9-26-11v25h38c-3-5-7-10-12-14z" fill="#FFFFFF" opacity="0.9" />
      <path d="M4 34h112l-6 10H10z" fill="#00880F" />
      {/* poles */}
      <rect x="16" y="42" width="5" height="34" rx="2.5" fill="#8A5A33" />
      <rect x="99" y="42" width="5" height="34" rx="2.5" fill="#8A5A33" />
      {/* glass case with food */}
      <rect x="24" y="48" width="72" height="28" rx="6" fill="#DFF3FF" />
      <circle cx="42" cy="64" r="9" fill="#A06A3B" />
      <circle cx="62" cy="60" r="10" fill="#FFB92E" />
      <circle cx="82" cy="64" r="9" fill="#F5A623" />
      <rect x="24" y="48" width="72" height="28" rx="6" fill="none" stroke="#94A3B8" strokeWidth="3" />
      {/* body */}
      <rect x="12" y="76" width="96" height="30" rx="8" fill="#FF8A3D" />
      <rect x="12" y="76" width="96" height="10" rx="5" fill="#FFB92E" />
      <circle cx="60" cy="95" r="7" fill="#FFFFFF" />
      <path d="M56 95h8M60 91v8" stroke="#00AA13" strokeWidth="2.6" strokeLinecap="round" />
      {/* handles + wheel */}
      <path d="M108 84l16-8" stroke="#8A5A33" strokeWidth="6" strokeLinecap="round" />
      <circle cx="38" cy="112" r="11" fill="#1F2937" />
      <circle cx="38" cy="112" r="4.5" fill="#E2E8F0" />
      <path d="M84 106v12" stroke="#8A5A33" strokeWidth="6" strokeLinecap="round" />
    </g>
  );
}

function LainnyaArt() {
  return (
    <>
      <Steam x={92} />
      <g transform="translate(52 18)">
        <CartGlyph scale={1.02} />
      </g>
      {/* map pin */}
      <path
        d="M196 34c-12 0-21 9-21 20 0 15 21 34 21 34s21-19 21-34c0-11-9-20-21-20z"
        fill="#EF4444"
      />
      <circle cx="196" cy="54" r="8.5" fill="#FFFFFF" />
      <path d="M192.5 54h7M196 50.5v7" stroke="#EF4444" strokeWidth="2.4" strokeLinecap="round" />
    </>
  );
}

const CATEGORY_ART: Record<VendorCategory, () => React.JSX.Element> = {
  bakso: BaksoArt,
  siomay: SiomayArt,
  mie_ayam: MieAyamArt,
  tahu_bulat: TahuBulatArt,
  minuman: MinumanArt,
  lainnya: LainnyaArt,
};

/** Ilustrasi makanan per kategori — dipakai di kartu, chip, dan detail. */
export function CategoryArt({
  category,
  className = "",
}: {
  category: VendorCategory;
  className?: string;
}) {
  const Art = CATEGORY_ART[category];
  return (
    <svg
      viewBox="0 0 240 140"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      role="img"
      aria-hidden="true"
    >
      <Backdrop bg={CATEGORY_BG[category]} />
      <Art />
    </svg>
  );
}

/** Logo mark Geroobag: gerobak mini dengan lonceng. */
export function LogoMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-hidden="true">
      <path d="M8 22c7-9 15-13 24-13s17 4 24 13z" fill="#00AA13" />
      <path d="M21 15c3.4-2.8 7-4.6 11-5.4V22H15c1.7-2.7 3.8-5.1 6-7z" fill="#FFFFFF" opacity="0.92" />
      <path d="M43 15c-3.4-2.8-7-4.6-11-5.4V22h17c-1.7-2.7-3.8-5.1-6-7z" fill="#FFFFFF" opacity="0.92" />
      <rect x="12" y="24" width="40" height="20" rx="5" fill="#FF8A3D" />
      <rect x="17" y="28" width="30" height="9" rx="3" fill="#DFF3FF" />
      <circle cx="25" cy="32.5" r="3.4" fill="#A06A3B" />
      <circle cx="34" cy="31.5" r="3.8" fill="#FFB92E" />
      <circle cx="42" cy="32.5" r="3.4" fill="#F5A623" />
      <circle cx="21" cy="50" r="6" fill="#1F2937" />
      <circle cx="21" cy="50" r="2.4" fill="#E2E8F0" />
      <path d="M44 44v8" stroke="#8A5A33" strokeWidth="4" strokeLinecap="round" />
      <path d="M52 30l6-4" stroke="#8A5A33" strokeWidth="4" strokeLinecap="round" />
      {/* bell */}
      <circle cx="51" cy="14" r="9" fill="#FFD23F" />
      <path d="M47.5 15a3.5 3.5 0 0 1 7 0l.8 2.4H46.7z" fill="#B45309" />
      <circle cx="51" cy="19.5" r="1.6" fill="#B45309" />
    </svg>
  );
}
