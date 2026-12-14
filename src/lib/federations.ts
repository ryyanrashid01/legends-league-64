/**
 * FIDE federation codes to country names and flags.
 *
 * FIDE uses IOC-style three-letter codes, which are not ISO 3166-1 alpha-2, so
 * a flag emoji cannot be derived from them directly — GER is DE, SUI is CH,
 * NED is NL. This table carries the alpha-2 for each, and the flag is built
 * from it as a regional-indicator pair.
 *
 * Three codes have no country: FID is the FIDE flag (players competing under
 * no federation), and the home nations of the United Kingdom have their own
 * subdivision flags rather than alpha-2 codes.
 */

interface Federation {
  name: string;
  /** ISO 3166-1 alpha-2, or null where no country flag applies. */
  iso2: string | null;
  /** For flags that are not a regional-indicator pair. */
  emoji?: string;
}

const FEDERATIONS: Record<string, Federation> = {
  AFG: { name: "Afghanistan", iso2: "AF" },
  ALB: { name: "Albania", iso2: "AL" },
  ALG: { name: "Algeria", iso2: "DZ" },
  AND: { name: "Andorra", iso2: "AD" },
  ANG: { name: "Angola", iso2: "AO" },
  ARG: { name: "Argentina", iso2: "AR" },
  ARM: { name: "Armenia", iso2: "AM" },
  AUS: { name: "Australia", iso2: "AU" },
  AUT: { name: "Austria", iso2: "AT" },
  AZE: { name: "Azerbaijan", iso2: "AZ" },
  BAN: { name: "Bangladesh", iso2: "BD" },
  BAR: { name: "Barbados", iso2: "BB" },
  BEL: { name: "Belgium", iso2: "BE" },
  BIH: { name: "Bosnia and Herzegovina", iso2: "BA" },
  BLR: { name: "Belarus", iso2: "BY" },
  BOL: { name: "Bolivia", iso2: "BO" },
  BOT: { name: "Botswana", iso2: "BW" },
  BRA: { name: "Brazil", iso2: "BR" },
  BRN: { name: "Bahrain", iso2: "BH" },
  BUL: { name: "Bulgaria", iso2: "BG" },
  CAN: { name: "Canada", iso2: "CA" },
  CHI: { name: "Chile", iso2: "CL" },
  CHN: { name: "China", iso2: "CN" },
  CIV: { name: "Côte d'Ivoire", iso2: "CI" },
  COL: { name: "Colombia", iso2: "CO" },
  CRC: { name: "Costa Rica", iso2: "CR" },
  CRO: { name: "Croatia", iso2: "HR" },
  CUB: { name: "Cuba", iso2: "CU" },
  CYP: { name: "Cyprus", iso2: "CY" },
  CZE: { name: "Czechia", iso2: "CZ" },
  DEN: { name: "Denmark", iso2: "DK" },
  DOM: { name: "Dominican Republic", iso2: "DO" },
  ECU: { name: "Ecuador", iso2: "EC" },
  EGY: { name: "Egypt", iso2: "EG" },
  ENG: { name: "England", iso2: null, emoji: "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}" },
  ESA: { name: "El Salvador", iso2: "SV" },
  ESP: { name: "Spain", iso2: "ES" },
  EST: { name: "Estonia", iso2: "EE" },
  ETH: { name: "Ethiopia", iso2: "ET" },
  FAI: { name: "Faroe Islands", iso2: "FO" },
  FID: { name: "FIDE (no federation)", iso2: null, emoji: "\u{1F3F3}\u{FE0F}" },
  FIN: { name: "Finland", iso2: "FI" },
  FRA: { name: "France", iso2: "FR" },
  GCI: { name: "Guernsey", iso2: "GG" },
  GEO: { name: "Georgia", iso2: "GE" },
  GER: { name: "Germany", iso2: "DE" },
  GHA: { name: "Ghana", iso2: "GH" },
  GRE: { name: "Greece", iso2: "GR" },
  GUA: { name: "Guatemala", iso2: "GT" },
  HKG: { name: "Hong Kong", iso2: "HK" },
  HON: { name: "Honduras", iso2: "HN" },
  HUN: { name: "Hungary", iso2: "HU" },
  INA: { name: "Indonesia", iso2: "ID" },
  IND: { name: "India", iso2: "IN" },
  IRI: { name: "Iran", iso2: "IR" },
  IRL: { name: "Ireland", iso2: "IE" },
  IRQ: { name: "Iraq", iso2: "IQ" },
  ISL: { name: "Iceland", iso2: "IS" },
  ISR: { name: "Israel", iso2: "IL" },
  ITA: { name: "Italy", iso2: "IT" },
  IVB: { name: "British Virgin Islands", iso2: "VG" },
  JAM: { name: "Jamaica", iso2: "JM" },
  JCI: { name: "Jersey", iso2: "JE" },
  JOR: { name: "Jordan", iso2: "JO" },
  JPN: { name: "Japan", iso2: "JP" },
  KAZ: { name: "Kazakhstan", iso2: "KZ" },
  KEN: { name: "Kenya", iso2: "KE" },
  KGZ: { name: "Kyrgyzstan", iso2: "KG" },
  KOR: { name: "South Korea", iso2: "KR" },
  KOS: { name: "Kosovo", iso2: "XK" },
  KSA: { name: "Saudi Arabia", iso2: "SA" },
  KUW: { name: "Kuwait", iso2: "KW" },
  LAT: { name: "Latvia", iso2: "LV" },
  LBA: { name: "Libya", iso2: "LY" },
  LBN: { name: "Lebanon", iso2: "LB" },
  LIE: { name: "Liechtenstein", iso2: "LI" },
  LTU: { name: "Lithuania", iso2: "LT" },
  LUX: { name: "Luxembourg", iso2: "LU" },
  MAC: { name: "Macau", iso2: "MO" },
  MAD: { name: "Madagascar", iso2: "MG" },
  MAR: { name: "Morocco", iso2: "MA" },
  MAS: { name: "Malaysia", iso2: "MY" },
  MDA: { name: "Moldova", iso2: "MD" },
  MEX: { name: "Mexico", iso2: "MX" },
  MGL: { name: "Mongolia", iso2: "MN" },
  MKD: { name: "North Macedonia", iso2: "MK" },
  MLT: { name: "Malta", iso2: "MT" },
  MNC: { name: "Monaco", iso2: "MC" },
  MNE: { name: "Montenegro", iso2: "ME" },
  MOZ: { name: "Mozambique", iso2: "MZ" },
  MRI: { name: "Mauritius", iso2: "MU" },
  MYA: { name: "Myanmar", iso2: "MM" },
  NAM: { name: "Namibia", iso2: "NA" },
  NCA: { name: "Nicaragua", iso2: "NI" },
  NED: { name: "Netherlands", iso2: "NL" },
  NEP: { name: "Nepal", iso2: "NP" },
  NGR: { name: "Nigeria", iso2: "NG" },
  NOR: { name: "Norway", iso2: "NO" },
  NZL: { name: "New Zealand", iso2: "NZ" },
  PAK: { name: "Pakistan", iso2: "PK" },
  PAN: { name: "Panama", iso2: "PA" },
  PAR: { name: "Paraguay", iso2: "PY" },
  PER: { name: "Peru", iso2: "PE" },
  PHI: { name: "Philippines", iso2: "PH" },
  PLE: { name: "Palestine", iso2: "PS" },
  POL: { name: "Poland", iso2: "PL" },
  POR: { name: "Portugal", iso2: "PT" },
  PUR: { name: "Puerto Rico", iso2: "PR" },
  QAT: { name: "Qatar", iso2: "QA" },
  ROU: { name: "Romania", iso2: "RO" },
  RSA: { name: "South Africa", iso2: "ZA" },
  RUS: { name: "Russia", iso2: "RU" },
  SCO: { name: "Scotland", iso2: null, emoji: "\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}" },
  SEN: { name: "Senegal", iso2: "SN" },
  SGP: { name: "Singapore", iso2: "SG" },
  SLO: { name: "Slovenia", iso2: "SI" },
  SMR: { name: "San Marino", iso2: "SM" },
  SRB: { name: "Serbia", iso2: "RS" },
  SRI: { name: "Sri Lanka", iso2: "LK" },
  SUI: { name: "Switzerland", iso2: "CH" },
  SVK: { name: "Slovakia", iso2: "SK" },
  SWE: { name: "Sweden", iso2: "SE" },
  SYR: { name: "Syria", iso2: "SY" },
  THA: { name: "Thailand", iso2: "TH" },
  TJK: { name: "Tajikistan", iso2: "TJ" },
  TKM: { name: "Turkmenistan", iso2: "TM" },
  TPE: { name: "Chinese Taipei", iso2: "TW" },
  TTO: { name: "Trinidad and Tobago", iso2: "TT" },
  TUN: { name: "Tunisia", iso2: "TN" },
  TUR: { name: "Türkiye", iso2: "TR" },
  UAE: { name: "United Arab Emirates", iso2: "AE" },
  UGA: { name: "Uganda", iso2: "UG" },
  UKR: { name: "Ukraine", iso2: "UA" },
  URU: { name: "Uruguay", iso2: "UY" },
  USA: { name: "United States", iso2: "US" },
  UZB: { name: "Uzbekistan", iso2: "UZ" },
  VEN: { name: "Venezuela", iso2: "VE" },
  VIE: { name: "Vietnam", iso2: "VN" },
  WLS: { name: "Wales", iso2: null, emoji: "\u{1F3F4}\u{E0067}\u{E0062}\u{E0077}\u{E006C}\u{E0073}\u{E007F}" },
  YEM: { name: "Yemen", iso2: "YE" },
  ZAM: { name: "Zambia", iso2: "ZM" },
  ZIM: { name: "Zimbabwe", iso2: "ZW" },
};

/** Regional indicator symbols: 'US' becomes the two letters at U+1F1E6 + offset. */
function flagFromIso2(iso2: string): string {
  return String.fromCodePoint(
    ...[...iso2.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65),
  );
}

export interface FederationDisplay {
  /** The flag, or null when the code is unknown. */
  flag: string | null;
  /** The country name, falling back to the raw code. */
  name: string;
  code: string;
}

export function federation(code: string | null | undefined): FederationDisplay | null {
  if (!code) return null;
  const key = code.trim().toUpperCase();
  if (key === "") return null;

  const entry = FEDERATIONS[key];
  if (!entry) {
    // An unmapped code still gets shown, as the code itself. Better a visible
    // gap than a wrong flag.
    return { flag: null, name: key, code: key };
  }

  return {
    flag: entry.emoji ?? (entry.iso2 ? flagFromIso2(entry.iso2) : null),
    name: entry.name,
    code: key,
  };
}
