import { z } from 'zod';

const adjust = z.object({
  volume_multiplier: z.number().min(0).max(20),
  growth_multiplier: z.number().min(-5).max(20),
  price_multiplier: z.number().min(0).max(20),
  cost_multiplier: z.number().min(0).max(20),
  churn_multiplier: z.number().min(0).max(20),
});

export const simulationInputsSchema = z.object({
  currency: z.string().max(8).optional(),
  model: z.enum(['subscription', 'one_time']),
  months: z.number().int().min(1).max(120),
  starting_cash: z.number().min(-1e12).max(1e12),
  monthly_price: z.number().min(0).max(1e9),
  starting_customers: z.number().min(0).max(1e9),
  new_customers_per_month: z.number().min(0).max(1e9),
  monthly_growth_rate: z.number().min(-100).max(100),
  monthly_churn_rate: z.number().min(0).max(100),
  cogs_per_customer_month: z.number().min(0).max(1e9),
  unit_price: z.number().min(0).max(1e9),
  units_per_month: z.number().min(0).max(1e9),
  unit_growth_rate: z.number().min(-100).max(100),
  cogs_per_unit: z.number().min(0).max(1e9),
  fixed_costs_month: z.number().min(0).max(1e9),
  marketing_spend_month: z.number().min(0).max(1e9),
  scenario_adjustments: z.object({ best: adjust, worst: adjust }),
});

export type SimulationInputsParsed = z.infer<typeof simulationInputsSchema>;
