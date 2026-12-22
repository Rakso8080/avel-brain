import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { simulate } from '@/server/simulator/engine';
import { simulationInputsSchema } from '@/server/simulator/schema';

const schema = z.object({ inputs: simulationInputsSchema });

/** Deterministic preview: runs the simulator without saving. */
export const POST = authed(async (req) => {
  const body = await parseBody(req, schema);
  return ok({ results: simulate(body.inputs as any) });
});
