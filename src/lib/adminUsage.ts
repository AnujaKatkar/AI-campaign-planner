import { supabase } from '@/lib/supabase';

/** The shape returned by the `admin_usage` database function. */
export type UsageTotals = {
  calls: number;
  errors: number;
  input_tokens: number;
  output_tokens: number;
  images: number;
  cost: number;
  priced_calls: number;
  users: number;
  avg_ms: number | null;
  p95_ms: number | null;
};

export type UsageDay = { day: string; calls: number; errors: number; cost: number };

export type UsageFeature = {
  kind: string;
  model: string | null;
  calls: number;
  errors: number;
  input_tokens: number;
  output_tokens: number;
  images: number;
  cost: number;
  priced_calls: number;
  avg_ms: number | null;
  p95_ms: number | null;
};

export type UsageUser = {
  email: string;
  calls: number;
  campaigns: number;
  images: number;
  errors: number;
  cost: number;
  last_seen: string;
};

export type UsageReport = {
  since: string;
  days: number;
  totals: UsageTotals;
  daily: UsageDay[];
  features: UsageFeature[];
  users: UsageUser[];
  missing_prices: string[];
};

/** True when the signed-in user is listed in `admin_users`. False if signed out or the migration isn't applied yet. */
export async function checkIsAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_admin');
  if (error) return false;
  return data === true;
}

export async function loadUsage(days: number): Promise<UsageReport> {
  const { data, error } = await supabase.rpc('admin_usage', { p_days: days });
  if (error) throw error;
  // Postgres numerics arrive as strings or numbers; make them numbers once, here.
  const r = data as UsageReport;
  const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
  const opt = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    ...r,
    totals: {
      ...r.totals,
      calls: num(r.totals.calls), errors: num(r.totals.errors),
      input_tokens: num(r.totals.input_tokens), output_tokens: num(r.totals.output_tokens),
      images: num(r.totals.images), cost: num(r.totals.cost), priced_calls: num(r.totals.priced_calls),
      users: num(r.totals.users), avg_ms: opt(r.totals.avg_ms), p95_ms: opt(r.totals.p95_ms),
    },
    daily: r.daily.map((d) => ({ day: d.day, calls: num(d.calls), errors: num(d.errors), cost: num(d.cost) })),
    features: r.features.map((f) => ({
      ...f,
      calls: num(f.calls), errors: num(f.errors), input_tokens: num(f.input_tokens), output_tokens: num(f.output_tokens),
      images: num(f.images), cost: num(f.cost), priced_calls: num(f.priced_calls), avg_ms: opt(f.avg_ms), p95_ms: opt(f.p95_ms),
    })),
    users: r.users.map((u) => ({ ...u, calls: num(u.calls), campaigns: num(u.campaigns), images: num(u.images), errors: num(u.errors), cost: num(u.cost) })),
    missing_prices: r.missing_prices ?? [],
  };
}

// ---------- Labels and formatting -------------------------------------------

export const FEATURE_LABELS: Record<string, string> = {
  full_campaign: 'Full campaign',
  brief_chat: 'Brief chat',
  plan_chat: 'Plan chat',
  refine_brief_field: 'Refine brief field',
  rewrite_item: 'Rewrite post',
  more_copy: 'More copy',
  next_week: 'Next week plan',
  import_brand: 'Import brand',
  suggest_palette: 'Suggest colors',
  generate_image: 'Post pictures',
  generate_logo: 'Logos',
};

export const featureLabel = (kind: string) => FEATURE_LABELS[kind] ?? kind.replace(/_/g, ' ');

export function money(v: number): string {
  if (v === 0) return '$0';
  if (v < 0.01) return '<$0.01';
  return v.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: v < 1 ? 3 : v < 10 ? 2 : 0 });
}

export function compact(v: number): string {
  return Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(v);
}

export function seconds(ms: number | null): string {
  if (ms === null) return '–';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function percent(part: number, whole: number): string {
  if (!whole) return '0%';
  const p = (part / whole) * 100;
  return p > 0 && p < 0.1 ? '<0.1%' : `${p.toFixed(p < 10 ? 1 : 0)}%`;
}

// ---------- Sample data for previewing the page --------------------------------
// Shaped like real usage (feature mix and token sizes taken from the live log), with made-up users.

export function sampleUsage(days: number): UsageReport {
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const mix: { kind: string; model: string; share: number; inTok: number; outTok: number; images: number; ms: number; err: number }[] = [
    { kind: 'brief_chat', model: 'gpt-4.1-mini', share: 0.5, inTok: 900, outTok: 180, images: 0, ms: 1900, err: 0.01 },
    { kind: 'refine_brief_field', model: 'gpt-4.1-mini', share: 0.2, inTok: 600, outTok: 120, images: 0, ms: 1770, err: 0.01 },
    { kind: 'full_campaign', model: 'gpt-4.1-mini', share: 0.1, inTok: 1070, outTok: 2800, images: 0, ms: 18600, err: 0.03 },
    { kind: 'plan_chat', model: 'gpt-4.1-mini', share: 0.07, inTok: 3200, outTok: 400, images: 0, ms: 3300, err: 0.02 },
    { kind: 'generate_image', model: 'gpt-image-2.5-flare', share: 0.04, inTok: 260, outTok: 1600, images: 1.6, ms: 12200, err: 0.05 },
    { kind: 'more_copy', model: 'gpt-4.1-mini', share: 0.03, inTok: 700, outTok: 350, images: 0, ms: 1570, err: 0 },
    { kind: 'import_brand', model: 'gpt-4.1-mini', share: 0.02, inTok: 5200, outTok: 500, images: 0, ms: 6200, err: 0.04 },
    { kind: 'suggest_palette', model: 'gpt-4.1-mini', share: 0.01, inTok: 350, outTok: 250, images: 0, ms: 2100, err: 0 },
    { kind: 'generate_logo', model: 'gpt-image-2.5-flare', share: 0.01, inTok: 200, outTok: 3200, images: 2, ms: 12000, err: 0.05 },
  ];
  const price: Record<string, [number, number]> = { 'gpt-4.1-mini': [0.4, 1.6], 'gpt-image-2.5-flare': [5, 40] };
  const costOf = (model: string, i: number, o: number) => (i * price[model][0] + o * price[model][1]) / 1e6;

  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const daily: UsageDay[] = [];
  for (let d = 0; d < days; d++) {
    const date = new Date(start);
    date.setDate(start.getDate() + d);
    const weekend = date.getDay() === 0 || date.getDay() === 6;
    const calls = Math.round((weekend ? 14 : 32) * (0.6 + rand() * 0.9) * (1 + d / days));
    let cost = 0;
    let errors = 0;
    for (const m of mix) {
      const n = calls * m.share;
      cost += n * costOf(m.model, m.inTok, m.outTok);
      errors += n * m.err;
    }
    daily.push({ day: date.toISOString().slice(0, 10), calls, errors: Math.round(errors + (rand() < 0.15 ? 2 : 0)), cost: Math.round(cost * 1e4) / 1e4 });
  }
  const totalCalls = daily.reduce((s, d) => s + d.calls, 0);
  const features: UsageFeature[] = mix.map((m) => {
    const calls = Math.max(1, Math.round(totalCalls * m.share));
    const input_tokens = Math.round(calls * m.inTok * (0.9 + rand() * 0.2));
    const output_tokens = Math.round(calls * m.outTok * (0.9 + rand() * 0.2));
    return {
      kind: m.kind, model: m.model, calls,
      errors: Math.round(calls * m.err),
      input_tokens, output_tokens,
      images: Math.round(calls * m.images),
      cost: Math.round(costOf(m.model, input_tokens, output_tokens) * 1e4) / 1e4,
      priced_calls: calls,
      avg_ms: m.ms, p95_ms: Math.round(m.ms * 2.1),
    };
  });
  const sum = (k: keyof UsageFeature) => features.reduce((s, f) => s + Number(f[k] ?? 0), 0);
  const totals: UsageTotals = {
    calls: sum('calls'), errors: sum('errors'), input_tokens: sum('input_tokens'), output_tokens: sum('output_tokens'),
    images: sum('images'), cost: sum('cost'), priced_calls: sum('priced_calls'), users: 11, avg_ms: 3900, p95_ms: 19800,
  };
  const names = ['maya@bakery.example', 'leo@studio.example', 'priya@yoga.example', 'sam@coffee.example', 'ana@florist.example', 'tom@bikes.example'];
  let left = totals.cost;
  const users: UsageUser[] = names.map((email, i) => {
    const share = 0.42 - i * 0.06;
    const cost = Math.round(left * share * 1e4) / 1e4;
    left -= cost;
    const calls = Math.round(totals.calls * (0.38 - i * 0.05));
    return {
      email, calls, cost,
      campaigns: Math.round(calls * 0.1), images: Math.round(calls * 0.07), errors: Math.round(calls * 0.015),
      last_seen: new Date(Date.now() - i * 5.3 * 3600_000).toISOString(),
    };
  });
  return { since: start.toISOString(), days, totals, daily, features, users, missing_prices: [] };
}
