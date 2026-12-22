import type {
  ScenarioAdjust,
  ScenarioResult,
  SimulationInputs,
  SimulationMonth,
  SimulationResults,
} from '@/lib/types';

const r2 = (n: number): number => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
const r1 = (n: number): number => Math.round((Number.isFinite(n) ? n : 0) * 10) / 10;

const BASE_ADJUST: ScenarioAdjust = {
  volume_multiplier: 1,
  growth_multiplier: 1,
  price_multiplier: 1,
  cost_multiplier: 1,
  churn_multiplier: 1,
};

/**
 * Deterministic business simulator. All numbers come from application code — no AI is
 * involved in the arithmetic. Same inputs always produce the same outputs.
 */
export function simulate(inputs: SimulationInputs): SimulationResults {
  const months = Math.max(1, Math.min(120, Math.floor(inputs.months || 12)));
  const subscription = inputs.model === 'subscription';
  const adjustments: { scenario: ScenarioResult['scenario']; label: string; note: string; adjust: ScenarioAdjust }[] = [
    { scenario: 'base', label: 'Base case', note: 'Your inputs as entered.', adjust: BASE_ADJUST },
    {
      scenario: 'best',
      label: 'Best case',
      note: `Volume ×${inputs.scenario_adjustments.best.volume_multiplier}, growth ×${inputs.scenario_adjustments.best.growth_multiplier}, price ×${inputs.scenario_adjustments.best.price_multiplier}, costs ×${inputs.scenario_adjustments.best.cost_multiplier}${subscription ? `, churn ×${inputs.scenario_adjustments.best.churn_multiplier}` : ''}.`,
      adjust: inputs.scenario_adjustments.best,
    },
    {
      scenario: 'worst',
      label: 'Worst case',
      note: `Volume ×${inputs.scenario_adjustments.worst.volume_multiplier}, growth ×${inputs.scenario_adjustments.worst.growth_multiplier}, price ×${inputs.scenario_adjustments.worst.price_multiplier}, costs ×${inputs.scenario_adjustments.worst.cost_multiplier}${subscription ? `, churn ×${inputs.scenario_adjustments.worst.churn_multiplier}` : ''}.`,
      adjust: inputs.scenario_adjustments.worst,
    },
  ];

  const scenarios: ScenarioResult[] = [];
  const notes: string[] = [];

  for (const s of adjustments) {
    const a = s.adjust;
    const price = Math.max(0, subscription ? inputs.monthly_price : inputs.unit_price) * a.price_multiplier;
    const cogsUnit = Math.max(0, subscription ? inputs.cogs_per_customer_month : inputs.cogs_per_unit) * a.cost_multiplier;
    const fixed = Math.max(0, inputs.fixed_costs_month) * a.cost_multiplier;
    const marketing = Math.max(0, inputs.marketing_spend_month) * a.cost_multiplier;
    const growth = (subscription ? inputs.monthly_growth_rate : inputs.unit_growth_rate) / 100;
    const churn = subscription ? (Math.max(0, inputs.monthly_churn_rate) / 100) * a.churn_multiplier : 0;
    const baseVolume = Math.max(0, subscription ? inputs.new_customers_per_month : inputs.units_per_month) * a.volume_multiplier;
    const startingActive = subscription ? Math.max(0, inputs.starting_customers) : 0;

    let active = startingActive;
    let unitsSold = 0;
    let cash = inputs.starting_cash;
    let cumulativeProfit = 0;
    const rows: SimulationMonth[] = [];
    const revenueSeries: number[] = [];

    for (let m = 1; m <= months; m++) {
      const volume = baseVolume * Math.pow(1 + growth * a.growth_multiplier, m - 1);
      let customers: number;
      let newCustomers: number;
      let churned = 0;
      let revenue: number;
      let cogs: number;
      if (subscription) {
        newCustomers = Math.max(0, volume);
        churned = active * Math.min(1, Math.max(0, churn));
        active = Math.max(0, active + newCustomers - churned);
        customers = active;
        revenue = active * price;
        cogs = active * cogsUnit;
      } else {
        newCustomers = Math.max(0, volume);
        unitsSold += newCustomers;
        customers = newCustomers;
        revenue = newCustomers * price;
        cogs = newCustomers * cogsUnit;
      }
      const gross = revenue - cogs;
      const profit = gross - marketing - fixed;
      cash += profit;
      cumulativeProfit += profit;
      revenueSeries.push(revenue);
      rows.push({
        month: m,
        customers: r1(customers),
        new_customers: r1(newCustomers),
        churned: r1(churned),
        revenue: r2(revenue),
        cogs: r2(cogs),
        gross_profit: r2(gross),
        marketing: r2(marketing),
        fixed_costs: r2(fixed),
        profit: r2(profit),
        cash: r2(cash),
        cumulative_profit: r2(cumulativeProfit),
      });
    }

    const totals = {
      revenue: rows.reduce((n, x) => n + x.revenue, 0),
      cogs: rows.reduce((n, x) => n + x.cogs, 0),
      gross_profit: rows.reduce((n, x) => n + x.gross_profit, 0),
      marketing: rows.reduce((n, x) => n + x.marketing, 0),
      fixed_costs: rows.reduce((n, x) => n + x.fixed_costs, 0),
      profit: rows.reduce((n, x) => n + x.profit, 0),
      end_cash: rows.length ? rows[rows.length - 1].cash : inputs.starting_cash,
      customers_end: subscription ? (rows.length ? rows[rows.length - 1].customers : r1(active)) : r1(unitsSold),
    };
    totals.revenue = r2(totals.revenue);
    totals.cogs = r2(totals.cogs);
    totals.gross_profit = r2(totals.gross_profit);
    totals.marketing = r2(totals.marketing);
    totals.fixed_costs = r2(totals.fixed_costs);
    totals.profit = r2(totals.profit);
    totals.end_cash = r2(totals.end_cash);

    const customersAcquired = subscription
      ? rows.reduce((n, x) => n + x.new_customers, 0)
      : unitsSold;
    const cac = customersAcquired > 0 ? totals.marketing / customersAcquired : null;
    const monthlyUnitMargin = price - cogsUnit;
    let ltv: number | null;
    if (subscription) {
      ltv = churn > 0 ? monthlyUnitMargin / churn : null;
    } else {
      ltv = monthlyUnitMargin;
    }
    const ltvCac = ltv != null && cac != null && cac > 0 && ltv > 0 ? ltv / cac : null;
    const payback = cac != null && cac > 0 && monthlyUnitMargin > 0 ? cac / monthlyUnitMargin : cac === 0 ? 0 : null;

    const lowestCash = rows.length ? Math.min(...rows.map((x) => x.cash)) : inputs.starting_cash;
    const fundingNeed = Math.max(0, -lowestCash);
    const monthlyBE = rows.find((x) => x.profit >= 0)?.month ?? null;
    const cumulativeBE = rows.find((x) => x.cumulative_profit >= 0)?.month ?? null;
    const lastRevenue = revenueSeries.length ? revenueSeries[revenueSeries.length - 1] : 0;
    const grossMargin = totals.revenue > 0 ? (totals.gross_profit / totals.revenue) * 100 : null;

    const metrics: ScenarioResult['metrics'] = {
      gross_margin_pct: grossMargin != null ? r1(grossMargin) : null,
      monthly_break_even_month: monthlyBE,
      cumulative_break_even_month: cumulativeBE,
      lowest_cash: r2(lowestCash),
      funding_need: r2(fundingNeed),
      ltv: ltv != null ? r2(ltv) : null,
      cac: cac != null ? r2(cac) : null,
      ltv_cac_ratio: ltvCac != null ? r2(ltvCac) : null,
      cac_payback_months: payback != null ? r1(payback) : null,
      annual_revenue_run_rate: r2(lastRevenue * 12),
      customers_acquired: r1(customersAcquired),
    };

    scenarios.push({ scenario: s.scenario, label: s.label, label_note: s.note, months: rows, totals, metrics });

    const cur = `The ${s.label.toLowerCase()}`;
    if (subscription && churn === 0) {
      notes.push(`${cur} assumes 0% monthly churn, so customer lifetime value is treated as unbounded (LTV/CAC is not shown).`);
    }
    if (fundingNeed > 0) {
      notes.push(`${cur} runs short of cash: the lowest cash balance is ${r2(lowestCash)} in ${inputs.currency || 'your currency'}, so it needs about ${r2(fundingNeed)} of extra funding.`);
    }
    if (monthlyBE === null) {
      notes.push(`${cur} never reaches a profitable month within ${months} months.`);
    }
    if (monthlyUnitMargin <= 0) {
      notes.push(`${cur} has a negative or zero contribution margin per ${subscription ? 'customer' : 'unit'}; every sale loses money before fixed costs.`);
    }
  }

  notes.push(
    'All results are deterministic calculations from the entered assumptions. They are estimates, not guarantees. Marketing spend is treated as the customer acquisition cost driver; CAC shown is blended (total marketing ÷ customers acquired).'
  );

  return { scenarios, notes };
}

export function defaultSimulationInputs(currency = 'USD'): SimulationInputs & { currency: string } {
  return {
    currency,
    model: 'subscription',
    months: 24,
    starting_cash: 15000,
    monthly_price: 49,
    starting_customers: 0,
    new_customers_per_month: 25,
    monthly_growth_rate: 8,
    monthly_churn_rate: 4,
    cogs_per_customer_month: 6,
    unit_price: 149,
    units_per_month: 40,
    unit_growth_rate: 5,
    cogs_per_unit: 35,
    fixed_costs_month: 1800,
    marketing_spend_month: 1500,
    scenario_adjustments: {
      best: { volume_multiplier: 1.4, growth_multiplier: 1.3, price_multiplier: 1.05, cost_multiplier: 0.95, churn_multiplier: 0.8 },
      worst: { volume_multiplier: 0.7, growth_multiplier: 0.6, price_multiplier: 0.95, cost_multiplier: 1.1, churn_multiplier: 1.3 },
    },
  };
}
