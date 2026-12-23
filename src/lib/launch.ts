// Shared AVEL Launch constants and labels (safe for client and server).

export const BUSINESS_TYPES = [
  { key: 'physical_products', label: 'Physical products' },
  { key: 'digital_products', label: 'Digital products' },
  { key: 'saas', label: 'Software / SaaS' },
  { key: 'services', label: 'Services' },
  { key: 'consulting', label: 'Consulting' },
  { key: 'marketplace', label: 'Marketplace' },
  { key: 'ecommerce', label: 'E-commerce' },
  { key: 'manufacturing', label: 'Manufacturing' },
  { key: 'import_export', label: 'Import / export' },
  { key: 'other', label: 'Other' },
  { key: 'undecided', label: 'Not decided yet' },
] as const;

export const LEGAL_STRUCTURES = [
  { key: 'undecided', label: 'Not decided yet' },
  { key: 'sole_proprietor', label: 'Individual / sole proprietor' },
  { key: 'partnership', label: 'Partnership' },
  { key: 'limited_company', label: 'Limited company' },
  { key: 'other', label: 'Other legal structure' },
] as const;

export const COMPLIANCE_STATUSES = [
  'not_investigated',
  'researching',
  'action_required',
  'waiting_for_documents',
  'awaiting_professional_review',
  'verified_by_user',
  'completed',
  'needs_renewal',
  'potentially_outdated',
] as const;
export type ComplianceStatus = (typeof COMPLIANCE_STATUSES)[number];

export const COMPLIANCE_STATUS_LABELS: Record<ComplianceStatus, string> = {
  not_investigated: 'Not investigated',
  researching: 'Researching',
  action_required: 'Action required',
  waiting_for_documents: 'Waiting for documents',
  awaiting_professional_review: 'Awaiting professional review',
  verified_by_user: 'Verified by user',
  completed: 'Completed',
  needs_renewal: 'Needs renewal',
  potentially_outdated: 'Potentially outdated',
};

export const REQUIREMENT_TYPES = ['confirmed', 'conditional', 'recommended', 'unverified'] as const;
export type RequirementType = (typeof REQUIREMENT_TYPES)[number];
export const REQUIREMENT_TYPE_LABELS: Record<RequirementType, string> = {
  confirmed: 'Confirmed requirement',
  conditional: 'Conditional requirement',
  recommended: 'Good practice',
  unverified: 'Unverified issue',
};
export const REQUIREMENT_TYPE_DESCRIPTIONS: Record<RequirementType, string> = {
  confirmed: 'The cited source appears to state this is mandatory for this business. Verify with the official authority before relying on it.',
  conditional: 'Applies only when additional facts are true. Read the condition and resolve the open questions.',
  recommended: 'Good practice, not necessarily a legal obligation.',
  unverified: 'Not confirmed from an official source. Needs professional or official confirmation.',
};

export const LEGAL_AREAS = [
  { key: 'company_registration', label: 'Company & registration' },
  { key: 'tax_accounting', label: 'Tax & accounting' },
  { key: 'consumer_protection', label: 'Consumer protection' },
  { key: 'privacy_data', label: 'Privacy & data protection' },
  { key: 'intellectual_property', label: 'Intellectual property' },
  { key: 'employment', label: 'Employment' },
  { key: 'product_service', label: 'Products & services' },
  { key: 'import_export', label: 'Import & export' },
  { key: 'marketing_sales', label: 'Marketing & sales' },
  { key: 'payments_finance', label: 'Payments & financial operations' },
] as const;
export function legalAreaLabel(key: string): string {
  return LEGAL_AREAS.find((a) => a.key === key)?.label ?? key.replace(/_/g, ' ');
}

export const LAUNCH_DOCUMENT_KINDS = [
  { kind: 'business_plan', label: 'Business plan', stage: 2, description: 'A structured plan built from your launch answers and workspace evidence.' },
  { kind: 'market_research_report', label: 'Market research report', stage: 1, description: 'Organises your market notes, research runs and open questions. It does not invent statistics.' },
  { kind: 'financial_plan', label: 'Financial plan', stage: 5, description: 'Uses the deterministic simulator on your saved financial assumptions.' },
  { kind: 'startup_budget', label: 'Startup budget', stage: 5, description: 'A budget framework from your saved assumptions and cost notes.' },
  { kind: 'business_model_canvas', label: 'Business model canvas', stage: 2, description: 'Nine building blocks based on your concept and answers.' },
  { kind: 'customer_personas', label: 'Customer personas', stage: 1, description: 'Draft personas based on the target customers you described, marked as hypotheses.' },
  { kind: 'marketing_strategy', label: 'Marketing strategy', stage: 8, description: 'Draft channels, messaging and a launch campaign.' },
  { kind: 'launch_plan', label: 'Launch plan', stage: 9, description: 'Milestones and a go/no-go checklist based on roadmap progress.' },
  { kind: 'operational_checklists', label: 'Operational checklists', stage: 7, description: 'Adapted checklists for banking, tools, suppliers and support.' },
  { kind: 'risk_register', label: 'Risk register', stage: 2, description: 'Draft risks, early warning signs and mitigations.' },
  { kind: 'compliance_action_plan', label: 'Compliance action plan', stage: 4, description: 'Summarises your tracked compliance items. Not legal advice.' },
  { kind: 'supplier_evaluation', label: 'Supplier evaluation', stage: 7, description: 'A criteria framework for comparing suppliers.' },
  { kind: 'project_roadmap', label: 'Project roadmap', stage: 9, description: 'A timeline of the launch stages and tasks.' },
] as const;

export const DECISION_OUTCOME_STATUSES = ['pending', 'positive', 'mixed', 'negative'] as const;

/** Strict YYYY-MM-DD validation that rejects impossible calendar dates such as 2026-02-30. */
export function isValidDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (y < 1900 || y > 2200) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export const LAUNCH_STAGES: {
  n: number;
  key: string;
  title: string;
  tagline: string;
  what: string;
  why: string;
  effort: string;
  requiredDocs: string[];
  deliverables: string[];
}[] = [
  {
    n: 1,
    key: 'idea_validation',
    title: 'Idea validation',
    tagline: 'Prove the problem before you build',
    what: 'Define the problem, the customer and your solution. List existing alternatives and the evidence you still need.',
    why: 'A clear problem and customer make every later decision — legal structure, pricing and marketing — more accurate.',
    effort: 'About 3–6 hours',
    requiredDocs: ['Customer interview notes', 'Evidence of demand (if any)'],
    deliverables: ['Idea summary', 'Customer profile', 'Validation plan', 'Interview questions'],
  },
  {
    n: 2,
    key: 'business_model',
    title: 'Business model',
    tagline: 'Design how the business makes money',
    what: 'Decide what you sell, to whom, at what price, how you reach customers and what it costs to deliver.',
    why: 'The model determines which tax, consumer and regulatory rules can apply to you.',
    effort: 'About 4–8 hours',
    requiredDocs: ['Price list draft', 'Cost notes'],
    deliverables: ['Business model canvas', 'Pricing strategy', 'Cost structure', 'Competitor notes'],
  },
  {
    n: 3,
    key: 'legal_structure',
    title: 'Country & legal structure',
    tagline: 'Choose where and how the business exists',
    what: 'Compare legal structures in your establishment country and map where founders, operations and customers are located.',
    why: 'Residence, registration and sales countries can create different obligations. One country selection does not mean only one law applies.',
    effort: 'About 3–6 hours plus official confirmation',
    requiredDocs: ['Founder identity documents', 'Proposed company names', 'Registered address (if required)'],
    deliverables: ['Jurisdiction matrix', 'Structure comparison', 'Open questions for a professional'],
  },
  {
    n: 4,
    key: 'legal_compliance',
    title: 'Legal & regulatory compliance',
    tagline: 'Research obligations from official sources',
    what: 'Investigate registration, tax, privacy, consumer, IP, employment and sector rules for every country and activity that applies.',
    why: 'Missing a registration or licence can stop a launch or create penalties. AVEL BRAIN is a research and planning tool, not a law firm.',
    effort: 'Several hours plus professional review where risk is high',
    requiredDocs: ['Registration evidence', 'Licences or permits', 'Policies and customer terms', 'Professional review notes'],
    deliverables: ['Jurisdiction compliance matrix', 'Action plan', 'Unresolved questions list', 'Verified requirements'],
  },
  {
    n: 5,
    key: 'financial_plan',
    title: 'Financial plan',
    tagline: 'Test the numbers with deterministic maths',
    what: 'Build a startup budget, monthly operating budget, cash-flow view and break-even forecast from labelled assumptions.',
    why: 'A business can be legal and wanted, yet still fail from running out of cash.',
    effort: 'About 2–5 hours',
    requiredDocs: ['Quotes or supplier prices', 'Bank or funding details (optional)'],
    deliverables: ['Startup budget', 'Operating budget', 'Cash-flow forecast', 'Break-even analysis', 'Funding requirement'],
  },
  {
    n: 6,
    key: 'brand_product',
    title: 'Brand & product',
    tagline: 'Create a clear identity and offer',
    what: 'Define the name, brand voice, domain strategy, website structure and product or service descriptions.',
    why: 'Clear positioning lowers customer acquisition cost and makes legal documents such as terms and privacy notices easier to write.',
    effort: 'About 4–10 hours',
    requiredDocs: ['Brand brief', 'Proof of name/domain checks when done'],
    deliverables: ['Brand brief', 'Positioning statement', 'Website structure', 'Offer descriptions'],
  },
  {
    n: 7,
    key: 'operational_setup',
    title: 'Operational setup',
    tagline: 'Put the machinery in place',
    what: 'Set up banking, payments, accounting, insurance, suppliers, contracts, shipping, tools and customer support.',
    why: 'Operations must work before customers arrive, especially payments, refunds and record keeping.',
    effort: 'About 1–3 days',
    requiredDocs: ['Bank account details', 'Supplier contracts', 'Insurance documents', 'Processor agreements'],
    deliverables: ['Operations checklist', 'Tool stack', 'Supplier list', 'Support process'],
  },
  {
    n: 8,
    key: 'sales_marketing',
    title: 'Sales & marketing',
    tagline: 'Plan how the first customers find you',
    what: 'Choose channels, write outreach templates, outline content and design a launch campaign with a measurement plan.',
    why: 'Distribution is usually the hardest part. Plans must distinguish proposed actions from work already done.',
    effort: 'About 4–8 hours',
    requiredDocs: ['Brand brief', 'Marketing claims checklist'],
    deliverables: ['Channel plan', 'Launch campaign', 'Outreach templates', 'Content plan'],
  },
  {
    n: 9,
    key: 'launch',
    title: 'Launch',
    tagline: 'Verify readiness and go live',
    what: 'Run a final checklist across registration, compliance, finances, website, payments, product and support. Record who owns each item.',
    why: 'A calm, evidence-based launch prevents avoidable mistakes and gives you a clear record of what was checked.',
    effort: 'About 1–2 days',
    requiredDocs: ['Completed compliance evidence', 'Payment test confirmation', 'Support readiness notes'],
    deliverables: ['Launch checklist', 'Go/no-go decision record', 'Launch announcement'],
  },
  {
    n: 10,
    key: 'growth',
    title: 'Post-launch growth',
    tagline: 'Measure, learn and improve',
    what: 'Track real revenue, costs, customers, marketing results and obligations. Recheck legal sources when regulations or your business change.',
    why: 'Growth changes your obligations (for example VAT thresholds, hiring, new markets). Recheck facts instead of assuming.',
    effort: 'Ongoing',
    requiredDocs: ['Financial records', 'Customer feedback', 'Updated compliance checks'],
    deliverables: ['Growth review', 'Outcome tracking', 'Next-quarter priorities'],
  },
];

export function launchStage(n: number) {
  return LAUNCH_STAGES.find((s) => s.n === n) ?? LAUNCH_STAGES[0];
}

export function complianceTone(status: string): 'neutral' | 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'cyan' {
  switch (status) {
    case 'completed':
    case 'verified_by_user':
      return 'green';
    case 'researching':
      return 'blue';
    case 'action_required':
    case 'waiting_for_documents':
      return 'amber';
    case 'awaiting_professional_review':
      return 'violet';
    case 'needs_renewal':
    case 'potentially_outdated':
      return 'red';
    default:
      return 'neutral';
  }
}

export function requirementTypeTone(type: string): 'green' | 'amber' | 'blue' | 'red' | 'neutral' {
  switch (type) {
    case 'confirmed':
      return 'green';
    case 'conditional':
      return 'amber';
    case 'recommended':
      return 'blue';
    case 'unverified':
      return 'red';
    default:
      return 'neutral';
  }
}

export function businessTypeLabel(key: string): string {
  return BUSINESS_TYPES.find((b) => b.key === key)?.label ?? (key || 'Not decided yet');
}
export function legalStructureLabel(key: string): string {
  return LEGAL_STRUCTURES.find((b) => b.key === key)?.label ?? (key || 'Not decided yet');
}
