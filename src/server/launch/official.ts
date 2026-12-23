// Heuristics for official government / regulator domains. False means "not confirmed", never "not official".

const GENERIC_OFFICIAL_SUFFIXES = [
  '.gov', '.gouv.fr', '.gouv.be', '.gouv.qc.ca', '.gov.uk', '.gov.au', '.govt.nz', '.gov.in', '.gov.za', '.gov.ie',
  '.gov.sg', '.gov.il', '.gov.tr', '.gov.sa', '.gov.ae', '.gov.br', '.gob.es', '.gob.mx', '.gob.ar', '.gob.cl', '.gob.pe',
  '.go.jp', '.go.kr', '.go.th', '.go.id', '.go.ke', '.gc.ca', '.canada.ca', '.europa.eu', '.admin.ch', '.gv.at', '.public.lu',
  '.bund.de', '.gesetze-im-internet.de', '.service-public.fr', '.legifrance.gouv.fr', '.rijksoverheid.nl', '.gov.pl', '.biznes.gov.pl',
  '.gov.pt', '.gov.lt', '.gov.lv', '.gov.ee', '.gov.cz', '.gov.sk', '.gov.si', '.gov.hr', '.gov.rs', '.gov.me', '.gov.mk', '.gov.al',
  '.gov.cy', '.gov.mt', '.gov.is', '.gov.fi', '.gov.se', '.gov.dk', '.gov.no', '.regjeringen.no', '.altinn.no', '.skatteetaten.no',
  '.brreg.no', '.datatilsynet.no', '.virk.dk', '.skat.dk', '.verksamt.se', '.skatteverket.se', '.bolagsverket.se', '.suomi.fi', '.vero.fi',
  '.island.is', '.skatturinn.is', '.gov.gr', '.gov.hu', '.gov.ro', '.gov.bg', '.gov.ua', '.gov.ge', '.gov.am', '.gov.az', '.gov.kz',
  '.gov.uz', '.gov.pk', '.gov.bd', '.gov.lk', '.gov.np', '.gov.ph', '.gov.my', '.gov.vn', '.gov.cn', '.gov.hk', '.gov.tw',
  '.gov.ar', '.gov.uy', '.gov.py', '.gov.bo', '.gov.ec', '.gov.ve', '.gov.qa', '.gov.kw', '.gov.bh', '.gov.om', '.gov.jo',
  '.gov.eg', '.gov.ma', '.gov.tn', '.gov.dz', '.gov.ng', '.gov.gh', '.gov.et', '.gov.tz', '.gov.ug', '.gov.rw', '.gov.zw',
  '.gov.bw', '.gov.na', '.gov.mu', '.gouv.ci', '.gouv.sn', '.gouv.cm', '.gouv.ga', '.gouv.cd', '.gouv.bj', '.gouv.tg', '.gouv.ml',
  '.gouv.ne', '.gouv.bf', '.gov.bz', '.gov.jm', '.gov.tt', '.gov.bs', '.gov.bb', '.gov.gy', '.gov.sr', '.gov.fj', '.gov.to',
];

/**
 * Country-specific official hosts. When a finding claims a country in this map, only a host from
 * that country's list (or an EU institution) keeps a confirmed/conditional label. This stops a
 * Norwegian government page from confirming a Swedish requirement.
 */
const COUNTRY_OFFICIAL_HINTS: Record<string, string[]> = {
  NO: ['gov.no', 'regjeringen.no', 'altinn.no', 'skatteetaten.no', 'brreg.no', 'datatilsynet.no', 'forbrukertilsynet.no', 'patentstyret.no', 'toll.no', 'helsenorge.no', 'lovdata.no', 'arbeidstilsynet.no', 'nav.no', 'nhdir.no'],
  SE: ['gov.se', 'verksamt.se', 'skatteverket.se', 'bolagsverket.se', 'imy.se', 'konsumentverket.se', 'prv.se', 'tullverket.se', 'livsmedelsverket.se', 'arbetsmiljoverket.se', 'domstol.se', 'riksdagen.se'],
  DK: ['gov.dk', 'virk.dk', 'skat.dk', 'erhvervsstyrelsen.dk', 'datatilsynet.dk', 'forbrugerombudsmanden.dk', 'dkpto.dk', 'toldst.dk', 'arbejdstilsynet.dk', 'retsinformation.dk'],
  FI: ['gov.fi', 'suomi.fi', 'vero.fi', 'prh.fi', 'ytj.fi', 'tietosuoja.fi', 'kkv.fi', 'patentti.fi', 'tulli.fi', 'tyosuojelu.fi', 'finlex.fi'],
  IS: ['gov.is', 'island.is', 'skatturinn.is', 'rsv.is', 'fjs.is', 'tolllstjori.is', 'rikislogmadur.is', 'vinnueftirlit.is', 'neytendastofa.is'],
  DE: ['bund.de', 'gesetze-im-internet.de', 'elster.de', 'unternehmensregister.de', 'handelsregister.de', 'bafin.de', 'bfdi.bund.de', 'bmwk.de', 'zoll.de', 'dpma.de', 'bundesfinanzministerium.de', 'bundesregierung.de', 'destatis.de', 'make-it-in-germany.com', 'gesetze-im-internet.de'],
  FR: ['gouv.fr', 'service-public.fr', 'legifrance.gouv.fr', 'impots.gouv.fr', 'inpi.fr', 'cnil.fr', 'douane.gouv.fr', 'economie.gouv.fr', 'entreprendre.service-public.fr'],
  NL: ['rijksoverheid.nl', 'belastingdienst.nl', 'kvk.nl', 'autoriteitpersoonsgegevens.nl', 'acm.nl', 'officielebekendmakingen.nl', 'wetten.overheid.nl', 'rvo.nl', 'douane.nl', 'ondernemersplein.kvk.nl', 'antwoordvoorbedrijven.nl'],
  BE: ['belgium.be', 'fgov.be', 'vlaanderen.be', 'wallonie.be', 'socialsecurity.be', 'nbb.be', 'fpsfinance.be', 'economie.fgov.be', 'just.fgov.be', 'ejustice.just.fgov.be', 'werk.belgie.be', 'gezondheid.belgie.be'],
  ES: ['gob.es', 'agenciatributaria.es', 'seg-social.es', 'boe.es', 'oepm.es', 'aepd.es', 'consumo.gob.es', 'mityc.gob.es', 'comes.gob.es', 'mites.gob.es'],
  IT: ['gov.it', 'agenziaentrate.gov.it', 'inps.it', 'registroimprese.it', 'garanteprivacy.it', 'agcm.it', 'uibm.gov.it', 'adm.gov.it'],
  PT: ['gov.pt', 'portaldasfinancas.gov.pt', 'registo-comercial.mj.pt', 'cnpd.pt', 'asae.pt', 'ine.pt', 'justica.gov.pt'],
  IE: ['gov.ie', 'revenue.ie', 'cro.ie', 'dataprotection.ie', 'ccpc.ie', 'enterprise.gov.ie', 'dbei.gov.ie'],
  AT: ['gv.at', 'usp.gv.at', 'bmf.gv.at', 'bmdw.gv.at', 'dsb.gv.at', 'ris.bka.gv.at', 'unternehmensservice.gv.at'],
  CH: ['admin.ch', 'ch.ch', 'estv.admin.ch', 'seco.admin.ch', 'bazg.admin.ch', 'ige.ch', 'swissmedic.ch', 'finma.ch', 'bj.admin.ch'],
  PL: ['gov.pl', 'biznes.gov.pl', 'podatki.gov.pl', 'uodo.gov.pl', 'uokik.gov.pl', 'up.gov.pl', 'zus.pl', 'bip.kis.gov.pl', 'sejm.gov.pl'],
  CZ: ['gov.cz', 'financnisprava.cz', 'justice.cz', 'uoou.gov.cz', 'czso.cz', 'mpo.gov.cz', 'zakonyprolidi.cz'],
  GR: ['gov.gr', 'aade.gr', 'ypai.gr', 'synigoros.gr', 'gov.gr'],
  RO: ['gov.ro', 'onrc.ro', 'anaf.ro', 'dataprotection.ro', 'anpc.ro', 'legislatie.just.ro'],
  HU: ['gov.hu', 'nav.gov.hu', 'ceg.gov.hu', 'naih.hu', 'gvh.hu', 'magyarkozlony.hu'],
  UA: ['gov.ua', 'tax.gov.ua', 'diia.gov.ua', 'zakon.rada.gov.ua'],
  GB: ['gov.uk', 'judiciary.uk', 'legislation.gov.uk', 'companieshouse.gov.uk', 'hmrc.gov.uk', 'ico.org.uk', 'gov.scot', 'gov.wales', 'nibusinessinfo.co.uk', 'acas.org.uk', 'ipa.gov.uk'],
  US: ['irs.gov', 'ftc.gov', 'sec.gov', 'uspto.gov', 'sba.gov', 'dol.gov', 'eeoc.gov', 'cbp.gov', 'census.gov', 'trade.gov', 'state.gov', 'supremecourt.gov', 'uscourts.gov', 'uscis.gov', 'hhs.gov', 'fda.gov', 'usaid.gov', 'usitc.gov', 'regulations.gov'],
  CA: ['canada.ca', 'gc.ca', 'cra-arc.gc.ca', 'ic.gc.ca', 'priv.gc.ca', 'competitionbureau.gc.ca', 'canadabusiness.ca', 'ised-isde.canada.ca', 'cbsa-asfc.gc.ca', 'justice.gc.ca', 'ontario.ca', 'quebec.ca', 'gov.bc.ca', 'alberta.ca'],
  AU: ['gov.au', 'ato.gov.au', 'asic.gov.au', 'business.gov.au', 'oaic.gov.au', 'accc.gov.au', 'ipaustralia.gov.au', 'abf.gov.au', 'fairwork.gov.au', 'fwo.gov.au', 'legislation.gov.au'],
  NZ: ['govt.nz', 'ird.govt.nz', 'companiesoffice.govt.nz', 'business.govt.nz', 'privacy.org.nz', 'comcom.govt.nz', 'iponz.govt.nz', 'customs.govt.nz', 'employment.govt.nz', 'legislation.govt.nz'],
  JP: ['go.jp', 'mof.go.jp', 'nta.go.jp', 'meti.go.jp', 'soumu.go.jp', 'jpo.go.jp', 'mhlw.go.jp', 'customs.go.jp'],
  KR: ['go.kr', 'nts.go.kr', 'mss.go.kr', 'kipo.go.kr', 'pipc.go.kr', 'ftc.go.kr'],
  SG: ['gov.sg', 'iras.gov.sg', 'acra.gov.sg', 'pdpc.gov.sg', 'enterprisesg.gov.sg', 'ipos.gov.sg', 'customs.gov.sg', 'mom.gov.sg', 'cccs.gov.sg', 'sso.agc.gov.sg'],
  AE: ['gov.ae', 'mof.gov.ae', 'economy.gov.ae', 'tax.gov.ae', 'mohre.gov.ae', 'uaecabinet.ae'],
  IN: ['gov.in', 'incometax.gov.in', 'gst.gov.in', 'mca.gov.in', 'ipindia.gov.in', 'meity.gov.in', 'rbi.org.in', 'dgft.gov.in', 'cbic.gov.in'],
  BR: ['gov.br', 'inpi.gov.br', 'planalto.gov.br', 'receita.fazenda.gov.br', 'gov.br/sebrae'],
  MX: ['gob.mx', 'sat.gob.mx', 'impi.gob.mx', 'diputados.gob.mx', 'dof.gob.mx', 'economia.gob.mx'],
  ZA: ['gov.za', 'sars.gov.za', 'cipc.co.za', 'dtic.gov.za', 'labour.gov.za', 'thedtic.gov.za'],
  EE: ['gov.ee', 'riigiteataja.ee', 'emta.ee', 'rik.ee', 'eesti.ee', 'aki.ee', 'ttja.ee'],
  LV: ['gov.lv', 'vid.gov.lv', 'ur.gov.lv', 'csb.gov.lv', 'ptac.gov.lv', 'likumi.lv'],
  LT: ['gov.lt', 'vmi.lt', 'registrucentras.lt', 'sodra.lt', 'vdi.lt', 'e-tar.lt'],
  LU: ['public.lu', 'guichet.public.lu', 'impotsdirects.public.lu', 'cnpd.public.lu', 'lbr.public.lu'],
  CY: ['gov.cy', 'mof.gov.cy', 'taxportal.gov.cy', 'dataprotection.gov.cy'],
  MT: ['gov.mt', 'cfr.gov.mt', 'idpc.org.mt', 'mccaa.org.mt', 'commerce.gov.mt'],
  HR: ['gov.hr', 'porezna-uprava.gov.hr', 'sudreg.pravosudje.hr', 'azop.hr', 'gov.hr'],
  SI: ['gov.si', 'fu.gov.si', 'ajpes.si', 'ip-rs.si', 'gov.si'],
  SK: ['gov.sk', 'financnasprava.sk', 'orsr.sk', 'dataprotection.gov.sk', 'slov-lex.sk'],
  RS: ['gov.rs', 'purs.gov.rs', 'apr.gov.rs', 'pravno-informacioni-sistem.rs'],
  TR: ['gov.tr', 'gib.gov.tr', 'gelir.gov.tr', 'ticaret.gov.tr', 'kvkk.gov.tr', 'turkpatent.gov.tr'],
  IL: ['gov.il', 'taxes.gov.il', 'justice.gov.il', 'gov.il/he/departments/policies/privacy_protection_authority'],
  SA: ['gov.sa', 'zatca.gov.sa', 'mc.gov.sa', 'hrsd.gov.sa', 'ncar.gov.sa'],
  ID: ['go.id', 'pajak.go.id', 'kemenkumham.go.id', 'bkpm.go.id', 'ojk.go.id', 'kominfo.go.id'],
  MY: ['gov.my', 'hasil.gov.my', 'ssm.com.my', 'mdec.my', 'kpdnhep.gov.my'],
  PH: ['gov.ph', 'bir.gov.ph', 'sec.gov.ph', 'dti.gov.ph', 'privacy.gov.ph'],
  VN: ['gov.vn', 'gdt.gov.vn', 'dangkykinhdoanh.gov.vn', 'moit.gov.vn'],
  CN: ['gov.cn', 'chinatax.gov.cn', 'samr.gov.cn', 'cnipa.gov.cn', 'mofcom.gov.cn'],
  HK: ['gov.hk', 'ird.gov.hk', 'cr.gov.hk', 'pcpd.org.hk', 'ipd.gov.hk'],
  TW: ['gov.tw', 'etax.nat.gov.tw', 'law.moj.gov.tw', 'moj.gov.tw'],
  AR: ['gob.ar', 'afip.gob.ar', 'boletinoficial.gob.ar', 'argentina.gob.ar'],
  CL: ['gob.cl', 'sii.cl', 'registrodeempresasysociedades.cl', 'bcn.cl'],
  CO: ['gov.co', 'dian.gov.co', 'supersociedades.gov.co', 'sic.gov.co', 'mincit.gov.co', 'funcionpublica.gov.co'],
  PE: ['gob.pe', 'sunat.gob.pe', 'sunarp.gob.pe'],
  NG: ['gov.ng', 'firs.gov.ng', 'cac.gov.ng', 'npc.gov.ng'],
  KE: ['go.ke', 'kra.go.ke', 'brs.go.ke', 'odpc.go.ke'],
  EG: ['gov.eg', 'eta.gov.eg', 'gsa.gov.eg'],
  QA: ['gov.qa', 'gta.gov.qa', 'moci.gov.qa'],
};

function hostOf(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return null;
  }
}

function hostMatches(host: string, hint: string): boolean {
  const h = hint.toLowerCase();
  return host === h || host.endsWith(`.${h}`);
}

function isEuHost(host: string): boolean {
  return host === 'europa.eu' || host.endsWith('.europa.eu');
}

/** Heuristic signal that a URL is on a government/regulator domain. False means "not confirmed", not "not official". */
export function looksOfficial(url: string): boolean {
  const host = hostOf(url);
  if (!host) return false;
  if (host === 'gov.uk' || host === 'canada.ca' || isEuHost(host)) return true;
  return GENERIC_OFFICIAL_SUFFIXES.some((s) => host === s.slice(1) || host.endsWith(s));
}

/**
 * Country-aware official signal used before keeping a "confirmed" or "conditional" label.
 * - EU institution sources (europa.eu) count as official for any country's EU-related rules.
 * - If the claimed country has a known host list, the URL must match that list.
 * - If the URL belongs to another mapped country's list, it never counts for the claimed country.
 * - Otherwise fall back to the generic government-domain heuristic.
 */
export function looksOfficialForCountry(url: string, country: string): boolean {
  const host = hostOf(url);
  if (!host) return false;
  if (isEuHost(host)) return true;
  const code = String(country || '').trim().toUpperCase();
  const hints = code ? COUNTRY_OFFICIAL_HINTS[code] : undefined;
  const cc = code.toLowerCase();
  if (hints) {
    if (hints.some((h) => hostMatches(host, h))) return true;
    // A national government domain pattern for this country (for example agency.gov.no).
    const nationalPatterns = [`gov.${cc}`, `gob.${cc}`, `gouv.${cc}`, `go.${cc}`, `govt.${cc}`, `gv.${cc}`];
    if (nationalPatterns.some((h) => hostMatches(host, h))) return true;
    // US federal/state .gov hosts (but never another country's .gov.xx).
    if (code === 'US' && host.endsWith('.gov') && !/\.gov\.[a-z]{2}$/.test(host)) return true;
    if (code === 'CA' && (hostMatches(host, 'gc.ca') || hostMatches(host, 'canada.ca'))) return true;
    // Never accept a known regulator of a different country.
    for (const [other, otherHints] of Object.entries(COUNTRY_OFFICIAL_HINTS)) {
      if (other === code) continue;
      if (otherHints.some((h) => hostMatches(host, h))) return false;
    }
    return false;
  }
  for (const [other, otherHints] of Object.entries(COUNTRY_OFFICIAL_HINTS)) {
    if (other === code) continue;
    if (otherHints.some((h) => hostMatches(host, h))) return false;
  }
  return looksOfficial(url);
}
