// ISO 3166-1 alpha-2 country codes plus a readable-name helper (safe on server and client).

const CODES =
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');

let displayNames: Intl.DisplayNames | null | undefined;

function regionNames(): Intl.DisplayNames | null {
  if (displayNames !== undefined) return displayNames;
  try {
    displayNames = new Intl.DisplayNames(['en'], { type: 'region' });
  } catch {
    displayNames = null;
  }
  return displayNames;
}

export function countryName(code: string | null | undefined): string {
  const c = String(code ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return '';
  const names = regionNames();
  try {
    const name = names?.of(c);
    if (name && name !== c) return name;
  } catch {
    /* fall through */
  }
  return c;
}

export const COUNTRIES: { code: string; name: string }[] = CODES.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name));

/** Normalise a country code: accept a code or a known English country name. Returns '' when unknown/empty. */
export function normalizeCountry(value: string | null | undefined): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const up = raw.toUpperCase();
  if (/^[A-Z]{2}$/.test(up) && CODES.includes(up)) return up;
  const lower = raw.toLowerCase();
  const found = COUNTRIES.find((c) => c.name.toLowerCase() === lower);
  return found?.code ?? '';
}
