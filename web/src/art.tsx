/** The shop's drawings: ink outline, one marigold part, one pale part, one for each kind of present. */
const ART: Record<string, string> = {
wallet:'<path class="b" d="M12 26l44-12v12"/><rect class="b" x="10" y="26" width="58" height="40" rx="7"/><path class="a" d="M68 39H52a7 7 0 000 14h16z"/><circle class="k on" cx="54" cy="46" r="1.500"/>',
reviews:'<rect class="b" x="16" y="12" width="48" height="58" rx="6"/><path class="a" d="M40 20l4.500 9 10 1.500-7.300 7 1.800 10-9-4.800-9 4.800 1.800-10-7.300-7 10-1.500z"/><path d="M27 56h26M27 63h16"/>',
store:'<path class="b" d="M14 36v32h52V36"/><path class="a" d="M12 16h56l5 18a8.300 8.300 0 01-16.500 1 8.300 8.300 0 01-16.500 0 8.300 8.300 0 01-16.500 0A8.300 8.300 0 017 34z"/><path class="b" d="M44 68V48h13v20M22 48h14v11H22z"/>',
coffee:'<path class="a" d="M14 34h42v16a18 18 0 01-18 18h-6a18 18 0 01-18-18z"/><path d="M56 38h5a8 8 0 010 17h-6"/><path class="b" d="M8 70h54l-4 5H12z"/><path d="M27 26c-4-5 4-7 0-13M42 26c-4-5 4-7 0-13"/>',
yoga:'<path class="b" d="M26 62h46a4 4 0 004-4V26a4 4 0 00-4-4H26z"/><circle class="a" cx="26" cy="42" r="20"/><circle class="on" cx="26" cy="42" r="13"/><circle class="on" cx="26" cy="42" r="6"/><path d="M58 22v40"/>',
reading:'<path class="b" d="M40 24c-8-7-20-8-31-6v44c11-2 23-1 31 6z"/><path class="a" d="M40 24c8-7 20-8 31-6v44c-11-2-23-1-31 6z"/><path d="M17 30c5-.500 10 0 15 3M17 41c5-.500 10 0 15 3"/><path class="on" d="M48 33c5-3 10-3.500 15-3M48 44c5-3 10-3.500 15-3"/>',
cooking:'<path class="a" d="M14 36h52v20a12 12 0 01-12 12H26a12 12 0 01-12-12z"/><path class="b" d="M12 36a28 15 0 0156 0z"/><circle class="k" cx="40" cy="18" r="3"/><path d="M14 46H6M66 46h8"/>',
running:'<path class="a" d="M8 34c6 4 14 2 18-8l8 2c5 12 14 17 30 19 7 1 9 5 9 11H8z"/><path class="b" d="M6 58h68v3a7 7 0 01-7 7H12a6 6 0 01-6-6z"/><path class="on" d="M34 40l8-5M41 46l8-5M49 50l6-5"/>',
music:'<path d="M14 48V40a26 26 0 0152 0v8"/><rect class="a" x="8" y="44" width="16" height="25" rx="7"/><rect class="a" x="56" y="44" width="16" height="25" rx="7"/><path class="b" d="M19 40a21 21 0 0142 0l5 0a26 26 0 00-52 0z"/>',
gardening:'<path class="a" d="M22 34h32v34H22z"/><path d="M54 40l16-14M66 21l9 9"/><path d="M22 40c-16-2-16 22 0 20"/><path class="b" d="M38 34c-2-10-10-14-18-13 1 9 8 13 18 13zM38 34c0-12 7-20 17-21 2 12-5 20-17 21z"/>',
grilling:'<path class="a" d="M12 34h56a28 24 0 01-56 0z"/><path class="b" d="M12 34a28 20 0 0156 0z"/><path d="M34 14h12M28 57l-8 17M52 57l8 17M40 58v10"/>',
gadgets:'<path class="a" d="M36 12l24 12-9 18-24-12z"/><path d="M36 33L20 48l16 20"/><path class="b" d="M18 68h38v6H18z"/><circle class="k" cx="20" cy="48" r="2.500"/><path d="M60 50v8M68 44l6 5M50 54l-3 6"/>',
travel:'<path d="M28 24v-8a5 5 0 015-5h14a5 5 0 015 5v8"/><rect class="a" x="10" y="24" width="60" height="42" rx="7"/><path class="b on" d="M23 24h9v42h-9zM48 24h9v42h-9z"/><path d="M20 66v6M60 66v6"/>',
pets:'<path class="a" d="M16 46h48l7 22H9z"/><path class="b" d="M20 46a20 13 0 0140 0z"/><path class="b on" d="M33 54h14a4 4 0 110 6H33a4 4 0 110-6z"/>',
art:'<path class="a" d="M40 12c18 0 32 11 32 26 0 9-7 12-15 11-7-1-10 3-7 9 2 6-3 10-10 10C22 68 8 56 8 40s14-28 32-28z"/><circle class="b on" cx="24" cy="36" r="5"/><circle class="b on" cx="37" cy="25" r="5"/><circle class="b on" cx="54" cy="29" r="5"/><circle class="b on" cx="27" cy="52" r="5"/>',
games:'<rect class="b" x="28" y="10" width="42" height="42" rx="9"/><rect class="a" x="10" y="30" width="42" height="42" rx="9"/><circle class="k on" cx="22" cy="42" r="2.500"/><circle class="k on" cx="31" cy="51" r="2.500"/><circle class="k on" cx="40" cy="60" r="2.500"/><circle class="k" cx="60" cy="21" r="2.500"/>',
skincare:'<path class="a" d="M18 34h28a5 5 0 015 5v27a5 5 0 01-5 5H18a5 5 0 01-5-5V39a5 5 0 015-5z"/><path class="b" d="M26 34V22h12v12M32 22v-9h13"/><path class="b on" d="M21 46h22v13H21z"/><path class="b" d="M62 40c6 8 8 12 8 16a8 8 0 01-16 0c0-4 2-8 8-16z"/>',
}

/** `alt` swaps the two fills, so that two of a kind can be told apart. The markup is this file's own. */
export const Art = ({ k, alt }: { k: string; alt?: boolean }) => (
  <svg className={`art ${alt ? 'alt' : ''}`} viewBox="0 0 80 80" aria-hidden="true"><g dangerouslySetInnerHTML={{ __html: ART[k] ?? '' }} /></svg>
)
export const ART_KINDS = Object.keys(ART)

const STAR = [0, 1, 2, 3, 4].map((i) => <path key={i} transform={`translate(${i * 22} 0)`} d="M10 1.200l2.700 5.600 6.100.800-4.500 4.300 1.100 6.100L10 15l-5.400 3 1.100-6.100L1.200 7.600l6.100-.800z" />)

/** A score out of ten, shown out of five. */
export const Stars = ({ score, big }: { score: number; big?: boolean }) => {
  const value = (score / 2).toFixed(1)
  return (
    <span className={`stars ${big ? 'big' : ''}`} role="img" aria-label={`${value} out of 5 stars`}>
      <i aria-hidden="true" style={{ '--r': `${Number(value) * 20}%` } as React.CSSProperties}><svg viewBox="0 0 108 20">{STAR}</svg><svg viewBox="0 0 108 20">{STAR}</svg></i>
      <b aria-hidden="true">{value}</b>
    </span>
  )
}
