import { countryName } from '@/lib/countries';
import { businessTypeLabel, legalStructureLabel } from '@/lib/launch';

export interface LaunchProfile {
  name: string;
  concept: string;
  idea_id?: string | null;
  business_type: string;
  industry: string;
  legal_structure: string;
  founder_country: string;
  registration_country: string;
  operating_countries: string[];
  sales_countries: string[];
  sells_worldwide: boolean;
  remote: boolean;
  budget?: number | string | null;
  currency: string;
  experience: string;
  customer_type: string;
}

export interface LaunchTaskTemplate {
  stage: number;
  title: string;
  detail: string;
  required: boolean;
}

function countryList(codes: string[] | null | undefined): string {
  const names = (codes ?? []).map((c) => countryName(c)).filter(Boolean);
  return names.length ? names.join(', ') : '';
}

/** Tailored, practical planning checklist. Never a legal finding or a claim of compliance. */
export function buildLaunchTaskTemplates(p: LaunchProfile): LaunchTaskTemplate[] {
  const reg = countryName(p.registration_country) || 'your establishment country';
  const founder = countryName(p.founder_country);
  const sales = countryList(p.sales_countries);
  const operating = countryList(p.operating_countries);
  const markets = p.sells_worldwide ? (sales ? `${sales} and worldwide` : 'worldwide') : sales || (countryName(p.registration_country) || 'your domestic market');
  const typeLabel = businessTypeLabel(p.business_type);
  const structure = legalStructureLabel(p.legal_structure);
  const isDigital = ['saas', 'digital_products', 'marketplace', 'ecommerce'].includes(p.business_type);
  const isGoods = ['physical_products', 'ecommerce', 'manufacturing', 'import_export'].includes(p.business_type);
  const isService = ['services', 'consulting', 'other'].includes(p.business_type);
  const multiCountry = p.sells_worldwide || p.sales_countries.length > 1 || (p.sales_countries.length > 0 && !p.sales_countries.includes(p.registration_country));

  const t: LaunchTaskTemplate[] = [
    // 1 — Idea validation
    { stage: 1, title: 'Write the problem statement in one sentence', detail: 'Describe who has the problem, how often it occurs and what it costs them today. Keep it separate from your solution.', required: true },
    { stage: 1, title: 'Describe the target customer and where to reach them', detail: `Target customer: ${p.customer_type || 'not described yet'}. Add role, context, buying trigger and where they look for help.`.slice(0, 600), required: true },
    { stage: 1, title: 'List existing alternatives and why yours is different', detail: 'Include doing nothing, spreadsheets, agencies and direct competitors. State the difference as a testable claim.', required: true },
    { stage: 1, title: 'Run five problem interviews and record the notes', detail: 'Ask about past behaviour and spending, not whether people like the idea. Store notes as launch evidence.', required: true },
    { stage: 1, title: 'Separate validated facts from assumptions', detail: 'For each claim, mark whether it came from a real conversation, a source you checked, or your own assumption.', required: true },
  ];
  if (p.idea_id) {
    t.push({ stage: 1, title: 'Review the linked idea analysis and its evidence gaps', detail: 'Open the linked idea, read its basis labels and bring unresolved assumptions into this validation plan.', required: false });
  }

  // 2 — Business model
  t.push(
    { stage: 2, title: `Define the ${typeLabel.toLowerCase()} offer and what the customer gets`, detail: `Concept: ${p.concept.slice(0, 420) || 'add the business concept on the launch overview'}.`, required: true },
    { stage: 2, title: 'Choose revenue streams and draft pricing', detail: 'List price points, billing frequency and what is included. You will test the numbers in stage 5.', required: true },
    { stage: 2, title: 'Map the customer journey from first contact to repeat purchase', detail: 'Include discovery, purchase, onboarding, delivery, support and refund or cancellation.', required: true },
    { stage: 2, title: 'List delivery costs, tools and suppliers', detail: 'Note which costs are fixed, which grow with each customer and which need a quote.', required: true },
    { stage: 2, title: 'Complete a business model canvas and competitor comparison', detail: 'Use the Documents tab to generate a draft canvas, then edit it with facts you have checked.', required: false }
  );

  // 3 — Country & legal structure
  t.push(
    { stage: 3, title: 'Confirm the jurisdiction matrix', detail: `Founder location: ${founder || 'not decided'}. Registration: ${reg}. Operating: ${operating || 'not specified'}. Sales markets: ${markets}. Confirm that every country and activity is represented.`, required: true },
    { stage: 3, title: `Compare legal structures for ${reg}`, detail: `Current preference: ${structure}. Compare liability, setup steps, ownership, reporting and tax considerations using official sources. AVEL BRAIN does not choose a structure for you.`, required: true },
    { stage: 3, title: 'Check residency, ownership and remote-operation implications', detail: `Founders are based in ${founder || 'an undecided country'} and the business is registered in ${reg}. Flag cross-border questions for a qualified adviser.`, required: true },
    { stage: 3, title: 'Write down the incorporation checklist and open questions', detail: 'Include proposed names, registered address, owners, capital and who must file what. Confirm details with the official registry before filing.', required: true }
  );
  if (multiCountry) {
    t.push({ stage: 3, title: 'Identify cross-border obligations between countries', detail: `Selling into ${markets} from ${reg} can create tax, consumer, privacy and customs questions. List them for research in stage 4 rather than assuming they do not apply.`, required: true });
  }

  // 4 — Legal & compliance
  t.push(
    { stage: 4, title: `Run legal research for ${reg} and target markets`, detail: 'Use the Compliance tab. Research needs an AI provider and a connected web search provider (Tavily, Brave or Serper). Without them AVEL BRAIN does not create legal findings.', required: true },
    { stage: 4, title: 'Read each finding and confirm its type and source', detail: 'Separate confirmed requirements, conditional requirements, good practice and unverified issues. Open the original source and record whether it is an official authority.', required: true },
    { stage: 4, title: 'Resolve high-risk and international issues with a qualified professional', detail: 'Tax, employment, licensing, product safety and data transfers often need local advice. Record who reviewed what and when.', required: true },
    { stage: 4, title: 'Collect registration, licence and policy documents', detail: 'Upload or reference the evidence in the compliance tracker. AI explanations do not count as proof of completion.', required: true },
    { stage: 4, title: 'Verify critical requirements before launch', detail: 'A requirement is only marked verified by user or completed after you confirm the real-world action or official confirmation.', required: true }
  );
  if (isGoods) {
    t.push({ stage: 4, title: 'Investigate product safety, labelling, packaging and liability rules', detail: `For a ${typeLabel.toLowerCase()} business selling in ${markets}, research product rules and customs duties for each market from official sources.`, required: true });
  }
  if (isDigital) {
    t.push({ stage: 4, title: 'Investigate privacy, cookies, consumer cancellation and accessibility duties', detail: `A digital business selling in ${markets} may have duties about personal data, cookie consent, terms, refunds, electronic contracts and accessibility. Verify what applies.`, required: true });
  }
  if (p.business_type === 'ecommerce' || p.business_type === 'marketplace') {
    t.push({ stage: 4, title: 'Check platform, distance-selling and payment rules', detail: 'Marketplace or online sales can add consumer information, withdrawal rights, seller disclosure and payment-provider obligations. Confirm with official sources.', required: true });
  }
  if (isService) {
    t.push({ stage: 4, title: 'Check professional, contract and insurance requirements', detail: `Confirm whether ${typeLabel.toLowerCase()} work in ${reg} needs a licence, registration, mandatory insurance or specific contract terms.`, required: true });
  }

  // 5 — Financial plan
  t.push(
    { stage: 5, title: 'List every startup cost with a quote or estimate label', detail: `Budget noted at setup: ${p.budget != null && p.budget !== '' ? `${p.currency} ${Number(p.budget).toLocaleString('en')}` : 'not set'}. Mark each number as a quote, an estimate or a guess.`, required: true },
    { stage: 5, title: 'Build the monthly operating budget', detail: 'Include fixed costs, marketing, payment fees, tools, accounting and your own living costs if relevant.', required: true },
    { stage: 5, title: 'Run the deterministic finance check on your assumptions', detail: 'Use the finance panel in this stage or the full Simulator. Actual figures, assumptions and forecasts stay labelled separately.', required: true },
    { stage: 5, title: 'Calculate break-even and the cash you need to survive', detail: 'Find the lowest cash point and funding gap. Do not use optimistic revenue as a guarantee.', required: true },
    { stage: 5, title: 'Save a funding and pricing decision for review', detail: 'Record what you will do if sales arrive more slowly than planned.', required: true }
  );

  // 6 — Brand & product
  t.push(
    { stage: 6, title: 'Choose a business name and check availability through real sources', detail: 'Check the company registry, trademark office and domain registrar directly. AVEL BRAIN does not check availability unless a real lookup is performed.', required: true },
    { stage: 6, title: 'Write the brand brief, voice and visual direction', detail: 'Include audience, positioning, three brand attributes, colours, typography and logo requirements.', required: true },
    { stage: 6, title: 'Plan the domain strategy and website structure', detail: 'List primary and defensive domains, key pages, required legal pages and the action each page should drive.', required: true },
    { stage: 6, title: 'Write clear product or service descriptions', detail: 'State what is included, price, delivery time, limitations and support. Keep marketing claims factual.', required: true }
  );

  // 7 — Operational setup
  t.push(
    { stage: 7, title: 'Open a business bank account and separate finances', detail: `Use the entity documents for ${reg}. Record who has access and how payments are approved.`, required: true },
    { stage: 7, title: 'Choose payment providers and test payments end to end', detail: 'Check fees, payout timing, refunds, chargebacks and required identity checks. Test a real payment and a refund before launch.', required: true },
    { stage: 7, title: 'Set up accounting, invoicing and receipt records', detail: 'Confirm invoicing fields with a local accountant. Keep business and personal records separate.', required: true },
    { stage: 7, title: 'Set up customer support and a response process', detail: 'Define support channels, response targets, refund handling and who owns escalations.', required: true }
  );
  if (isGoods) {
    t.push({ stage: 7, title: 'Qualify suppliers, stock and shipping', detail: 'Compare at least two suppliers, confirm lead times, minimum orders, quality checks, returns and shipping costs.', required: true });
  }
  if (isDigital) {
    t.push({ stage: 7, title: 'Prepare the product delivery stack and service providers', detail: 'List hosting, software licences, data processors and backup responsibilities. Review terms before sending customer data to any provider.', required: true });
  }
  t.push({ stage: 7, title: 'Review insurance and contract needs', detail: 'Ask a qualified broker or adviser which insurance and contract terms fit your activity and markets.', required: false });

  // 8 — Sales & marketing
  t.push(
    { stage: 8, title: 'Define the launch audience and one core message', detail: 'Tie the message to the validated problem and the customer language from your interviews.', required: true },
    { stage: 8, title: 'Pick two or three channels and set a small test budget', detail: 'Choose channels where your customers already are. Track cost, response and conversion instead of likes only.', required: true },
    { stage: 8, title: 'Write outreach templates and a content plan', detail: 'Draft messages, landing page copy and four weeks of content. Check claims and required disclosures before publishing.', required: true },
    { stage: 8, title: 'Design the launch campaign with owners and dates', detail: 'List assets, announcements, outreach volume and the metric that decides whether to continue.', required: true }
  );

  // 9 — Launch
  t.push(
    { stage: 9, title: 'Run the registration and licence check', detail: `Confirm what is registered, what evidence exists and what is still pending for ${reg} and ${markets}.`, required: true },
    { stage: 9, title: 'Confirm critical compliance items are verified or reviewed', detail: 'Open the Compliance tab. Any high-risk unverified item needs a professional or official confirmation before launch.', required: true },
    { stage: 9, title: 'Test website, checkout, product delivery and support', detail: 'Use a real test order from a customer perspective: buy, receive, ask for help, cancel or refund.', required: true },
    { stage: 9, title: 'Complete the go/no-go review and record the decision', detail: 'List open risks, the owner of each, and whether the launch proceeds, waits or changes scope.', required: true },
    { stage: 9, title: 'Prepare launch announcement and first-customer follow-up', detail: 'Draft the announcement, publish the offer and plan a personal follow-up with early customers.', required: false }
  );

  // 10 — Post-launch growth
  t.push(
    { stage: 10, title: 'Record actual revenue, costs and customers every month', detail: 'Compare real numbers with the forecast. Label gaps and adjust assumptions in a new simulation.', required: true },
    { stage: 10, title: 'Review delivery quality and customer feedback', detail: 'Collect feedback after delivery, track complaints and turn repeated issues into tasks.', required: true },
    { stage: 10, title: 'Recheck legal and tax sources when markets, products or rules change', detail: 'Use the Compliance tab to recheck tracked sources. This is an on-demand check, not automatic continuous monitoring.', required: true },
    { stage: 10, title: 'Review marketing performance and plan the next test', detail: 'Keep channels that produce customers at a sustainable cost; stop or fix the rest.', required: true },
    { stage: 10, title: 'Record important decisions and their outcomes', detail: 'Use the Decision Room so future reviews can see why the choice was made and what happened.', required: false }
  );

  return t;
}
