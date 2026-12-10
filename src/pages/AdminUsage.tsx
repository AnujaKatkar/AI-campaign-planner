import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, ArrowLeft, Eye, Loader2, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  checkIsAdmin, compact, featureLabel, loadUsage, money, percent, sampleUsage, seconds,
  type UsageDay, type UsageFeature, type UsageReport,
} from '@/lib/adminUsage';

type AdminUsageProps = {
  signedIn: boolean;
  /** Start in sample-data mode (local development only). */
  demo?: boolean;
  onBack: () => void;
  onSignIn: () => void;
};

type Access = 'checking' | 'admin' | 'denied';
type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; report: UsageReport };

const RANGES = [7, 30, 90] as const;

export default function AdminUsage({ signedIn, demo = false, onBack, onSignIn }: AdminUsageProps) {
  const [access, setAccess] = useState<Access>(demo ? 'admin' : 'checking');
  const [sample, setSample] = useState(demo);
  const [days, setDays] = useState<number>(30);
  const [reloadKey, setReloadKey] = useState(0);
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  useEffect(() => {
    if (sample) return;
    if (!signedIn) {
      setAccess('denied');
      return;
    }
    let active = true;
    setAccess('checking');
    checkIsAdmin().then((ok) => active && setAccess(ok ? 'admin' : 'denied'));
    return () => {
      active = false;
    };
  }, [signedIn, sample]);

  useEffect(() => {
    if (access !== 'admin') return;
    if (sample) {
      setLoad({ status: 'ready', report: sampleUsage(days) });
      return;
    }
    let active = true;
    setLoad({ status: 'loading' });
    loadUsage(days)
      .then((report) => active && setLoad({ status: 'ready', report }))
      .catch((e) => {
        console.error(e);
        if (active) setLoad({ status: 'error', message: "Couldn't load usage. Check that the usage migration has been applied, then try again." });
      });
    return () => {
      active = false;
    };
  }, [access, sample, days, reloadKey]);

  if (access === 'checking') {
    return (
      <div className="mt-24 flex items-center justify-center gap-3 text-muted" role="status">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Checking access...
      </div>
    );
  }

  if (access === 'denied') {
    return (
      <div className="mx-auto max-w-2xl px-5 py-16">
        <div className="card flex flex-col items-start gap-4 p-8">
          <span className="sticker inline-flex -rotate-2 items-center gap-1.5"><Lock className="h-4 w-4" aria-hidden /> Admins only</span>
          <h1 className="text-3xl font-extrabold">This page is for the Flaunt team.</h1>
          <p className="text-muted">
            {signedIn
              ? "Your account isn't on the admin list. Ask an admin to add you."
              : 'Sign in with an admin account to see API usage and costs.'}
          </p>
          <div className="flex flex-wrap gap-3">
            {!signedIn && <button type="button" onClick={onSignIn} className="btn-press btn-sm">Sign in</button>}
            <button type="button" onClick={onBack} className="btn-ghost">Back</button>
            {import.meta.env.DEV && (
              <button type="button" onClick={() => { setSample(true); setAccess('admin'); }} className="btn-ghost">
                <Eye className="h-4 w-4" aria-hidden /> Preview with sample data
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-5 py-10">
      <button type="button" onClick={onBack} className="nav-link -ml-3 mb-4">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back
      </button>
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="eyebrow">Admin</p>
          <h1 className="mt-2 flex flex-wrap items-center gap-3 text-4xl font-extrabold md:text-5xl">
            OpenAI usage
            {sample && <span className="sticker rotate-1 text-sm">Sample data</span>}
          </h1>
          <p className="mt-2 text-muted">API calls, tokens, pictures and estimated cost from every request Flaunt makes.</p>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Date range" className="flex rounded-full border-2 border-ink bg-surface p-1">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={days === r}
                onClick={() => setDays(r)}
                className={`rounded-full px-3 py-1 text-sm font-bold ${days === r ? 'bg-ink text-cream' : 'text-ink hover:bg-blush'}`}
              >
                {r} days
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="nav-link !px-2.5" aria-label="Refresh">
            <RefreshCw className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>

      {load.status === 'loading' && (
        <div className="mt-16 flex items-center justify-center gap-3 text-muted" role="status">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Loading usage...
        </div>
      )}
      {load.status === 'error' && (
        <div className="mt-10 card flex flex-col items-start gap-4 p-8">
          <p role="alert" className="flex items-start gap-2 font-semibold text-rose-deep">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /> {load.message}
          </p>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="btn-ghost">Try again</button>
        </div>
      )}
      {load.status === 'ready' && <Dashboard report={load.report} sample={sample} />}
    </div>
  );
}

// ---------- Dashboard body ----------------------------------------------------

function Dashboard({ report, sample }: { report: UsageReport; sample: boolean }) {
  const t = report.totals;
  const unpriced = t.calls - t.priced_calls;
  const features = useMemo(() => [...report.features].sort((a, b) => b.cost - a.cost || b.calls - a.calls), [report.features]);
  const byTokens = useMemo(
    () => [...report.features].sort((a, b) => b.input_tokens + b.output_tokens - (a.input_tokens + a.output_tokens)),
    [report.features],
  );

  return (
    <div className="mt-8 flex flex-col gap-6">
      {(report.missing_prices.length > 0 || unpriced > 0) && (
        <div className="card flex flex-col gap-1.5 border-honey p-4 text-sm" role="note">
          {report.missing_prices.length > 0 && (
            <p className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>No price set for <strong>{report.missing_prices.join(', ')}</strong>, so its calls count as $0. Add it to the <code>model_prices</code> table.</span>
            </p>
          )}
          {unpriced > 0 && (
            <p className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>{compact(unpriced)} of {compact(t.calls)} calls have no token counts (logged before tracking was added), so spend is an underestimate.</span>
            </p>
          )}
        </div>
      )}

      <section aria-label="Totals" className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="Estimated spend" value={money(t.cost)} note={`${compact(t.users)} users`} />
        <Stat label="API calls" value={compact(t.calls)} note={`${compact(t.calls / report.days)} a day`} />
        <Stat label="Tokens in" value={compact(t.input_tokens)} note="prompt" />
        <Stat label="Tokens out" value={compact(t.output_tokens)} note="completion" />
        <Stat label="Images drawn" value={compact(t.images)} note="posts + logos" />
        <Stat
          label="Error rate"
          value={percent(t.errors, t.calls)}
          note={`${compact(t.errors)} failed`}
          alert={t.calls > 0 && t.errors / t.calls > 0.05}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Calls per day" subtitle="Successful and failed requests">
          <DailyCalls days={report.daily} />
        </Panel>
        <Panel title="Spend per day" subtitle="Estimated from model prices">
          <DailySpend days={report.daily} total={t.cost} />
        </Panel>
        <Panel title="Tokens by feature" subtitle="Input and output tokens">
          <TokensByFeature features={byTokens} />
        </Panel>
        <Panel title="Spend by feature" subtitle="Where the money goes">
          <SpendByFeature features={features} />
        </Panel>
      </div>

      <Panel title="Features" subtitle={`Average latency ${seconds(t.avg_ms)} · 95th percentile ${seconds(t.p95_ms)}`}>
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-semibold">Feature</th>
                <th className="py-2 pr-3 font-semibold">Model</th>
                <Num>Calls</Num><Num>Errors</Num><Num>Avg time</Num><Num>p95 time</Num><Num>Tokens</Num><Num>Images</Num><Num>Spend</Num>
              </tr>
            </thead>
            <tbody>
              {features.map((f) => (
                <tr key={`${f.kind}-${f.model}`} className="border-b border-line/60 last:border-0">
                  <td className="py-2 pr-3 font-semibold">{featureLabel(f.kind)}</td>
                  <td className="py-2 pr-3 font-mono text-xs text-muted">{f.model ?? '–'}</td>
                  <Num>{f.calls.toLocaleString()}</Num>
                  <Num>
                    <span className={f.calls && f.errors / f.calls > 0.05 ? 'font-bold text-rose-deep' : ''}>
                      {f.errors ? `${f.errors} (${percent(f.errors, f.calls)})` : '0'}
                    </span>
                  </Num>
                  <Num>{seconds(f.avg_ms)}</Num>
                  <Num>{seconds(f.p95_ms)}</Num>
                  <Num>{f.priced_calls || f.input_tokens ? compact(f.input_tokens + f.output_tokens) : <span className="text-muted">not logged</span>}</Num>
                  <Num>{f.images ? f.images.toLocaleString() : '–'}</Num>
                  <Num>{money(f.cost)}</Num>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Top users" subtitle="By estimated spend">
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-semibold">User</th>
                <Num>Calls</Num><Num>Campaigns</Num><Num>Images</Num><Num>Errors</Num><Num>Spend</Num><Num>Last active</Num>
              </tr>
            </thead>
            <tbody>
              {report.users.map((u) => (
                <tr key={u.email} className="border-b border-line/60 last:border-0">
                  <td className="py-2 pr-3 font-semibold">{u.email}</td>
                  <Num>{u.calls.toLocaleString()}</Num>
                  <Num>{u.campaigns}</Num>
                  <Num>{u.images}</Num>
                  <Num>{u.errors}</Num>
                  <Num>{money(u.cost)}</Num>
                  <Num>{new Date(u.last_seen).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</Num>
                </tr>
              ))}
              {report.users.length === 0 && (
                <tr><td colSpan={7} className="py-6 text-center text-muted">No usage in this period.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="card flex items-start gap-3 p-5 text-sm text-muted">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-ink" aria-hidden />
        <p>
          {sample
            ? 'You are looking at made-up sample data. The real page only opens for accounts in the admin_users table, and the numbers come from a database function that refuses everyone else.'
            : 'Only accounts in the admin_users table can open this page. Spend is an estimate from the model_prices table; your OpenAI bill is the final word.'}
        </p>
      </div>
    </div>
  );
}

// ---------- Small pieces -----------------------------------------------------

function Num({ children }: { children: React.ReactNode }) {
  return <td className="py-2 pl-3 text-right tabular-nums">{children}</td>;
}

function Stat({ label, value, note, alert = false }: { label: string; value: string; note: string; alert?: boolean }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 flex items-center gap-1.5 font-display text-3xl font-extrabold tabular-nums">
        {alert && <AlertTriangle className="h-5 w-5 text-rose-deep" aria-label="High" />}
        {value}
      </p>
      <p className="mt-0.5 text-xs text-muted">{note}</p>
    </div>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="card p-5">
      <h2 className="text-lg font-extrabold">{title}</h2>
      {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="mb-3 flex flex-wrap gap-4 text-xs text-muted">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} aria-hidden />
          {i.label}
        </span>
      ))}
    </div>
  );
}

function Tooltip({ x, y, children }: { x: number | string; y: number; children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lift"
      style={{ left: x, top: y - 8 }}
    >
      {children}
    </div>
  );
}

const C1 = 'rgb(var(--chart-1))';
const C2 = 'rgb(var(--chart-2))';
const CERR = 'rgb(var(--chart-err))';

/** "Nice" round top for an axis. */
function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

const shortDay = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

type Segment = { value: number; color: string };

/** Vertical bars over days, optionally stacked. Hover a day for its numbers. */
function DayBars({ days, segments, format, tip }: {
  days: UsageDay[];
  segments: (d: UsageDay) => Segment[];
  format: (v: number) => string;
  tip: (d: UsageDay) => React.ReactNode;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 560, H = 200, L = 44, B = 22, T = 8;
  const max = niceMax(Math.max(0, ...days.map((d) => segments(d).reduce((s, x) => s + x.value, 0))));
  const band = (W - L) / Math.max(1, days.length);
  const bw = Math.max(2, Math.min(28, band - 2));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const labelEvery = Math.ceil(days.length / 6);

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Bar chart by day" onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={W} y1={y(max * f)} y2={y(max * f)} stroke="rgb(var(--line))" strokeWidth={1} />
            <text x={L - 6} y={y(max * f) + 4} textAnchor="end" className="fill-muted text-[10px]">{format(max * f)}</text>
          </g>
        ))}
        {days.map((d, i) => {
          const cx = L + band * i + band / 2;
          let base = 0;
          const segs = segments(d).filter((s) => s.value > 0);
          return (
            <g key={d.day}>
              {segs.map((s, j) => {
                const top = y(base + s.value);
                const h = y(base) - top;
                base += s.value;
                const last = j === segs.length - 1;
                // 2px surface gap between stacked segments; rounded data-end on the top segment only.
                return (
                  <path
                    key={j}
                    d={barPath(cx - bw / 2, top, bw, Math.max(0, h - (j > 0 ? 2 : 0)), last ? Math.min(4, bw / 2) : 0)}
                    fill={s.color}
                    opacity={hover === null || hover === i ? 1 : 0.45}
                  />
                );
              })}
              {i % labelEvery === 0 && (
                <text x={cx} y={H - 6} textAnchor="middle" className="fill-muted text-[10px]">{shortDay(d.day)}</text>
              )}
              <rect x={L + band * i} y={T} width={band} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(i)} />
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <Tooltip x={`${((L + band * hover + band / 2) / W) * 100}%`} y={0}>
          <p className="font-bold">{shortDay(days[hover].day)}</p>
          {tip(days[hover])}
        </Tooltip>
      )}
    </div>
  );
}

/** A bar whose top corners are rounded by r, anchored square to the baseline. */
function barPath(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0) return '';
  const rr = Math.min(r, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

function DailyCalls({ days }: { days: UsageDay[] }) {
  return (
    <>
      <Legend items={[{ label: 'Succeeded', color: C1 }, { label: 'Failed', color: CERR }]} />
      <DayBars
        days={days}
        segments={(d) => [{ value: d.calls - d.errors, color: C1 }, { value: d.errors, color: CERR }]}
        format={(v) => compact(v)}
        tip={(d) => (
          <>
            <p>{d.calls.toLocaleString()} calls</p>
            <p className={d.errors ? 'text-rose-deep' : 'text-muted'}>{d.errors} failed ({percent(d.errors, d.calls)})</p>
          </>
        )}
      />
    </>
  );
}

function DailySpend({ days, total }: { days: UsageDay[]; total: number }) {
  return (
    <>
      <p className="mb-3 text-xs text-muted">{money(total)} in this period</p>
      <DayBars
        days={days}
        segments={(d) => [{ value: d.cost, color: C1 }]}
        format={(v) => (v === 0 ? '$0' : v < 1 ? `$${v.toFixed(2)}` : money(v))}
        tip={(d) => <p>{money(d.cost)}</p>}
      />
    </>
  );
}

/** Horizontal bars, one row per feature, with the label on the left and the value on the right. */
function FeatureBars({ features, segments, total, tip }: {
  features: UsageFeature[];
  segments: (f: UsageFeature) => Segment[];
  total: (f: UsageFeature) => string;
  tip: (f: UsageFeature) => React.ReactNode;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const rows = features.filter((f) => segments(f).some((s) => s.value > 0));
  const max = Math.max(1e-9, ...rows.map((f) => segments(f).reduce((s, x) => s + x.value, 0)));
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted">Nothing tracked in this period yet.</p>;
  return (
    <ul className="flex flex-col gap-2.5" onMouseLeave={() => setHover(null)}>
      {rows.map((f) => {
        const key = `${f.kind}-${f.model}`;
        const segs = segments(f).filter((s) => s.value > 0);
        return (
          <li key={key} className="relative grid grid-cols-[8.5rem_1fr_4.5rem] items-center gap-3 text-sm" onMouseEnter={() => setHover(key)}>
            <span className="truncate font-semibold">{featureLabel(f.kind)}</span>
            <span className="flex h-3.5 gap-[2px]" style={{ opacity: hover === null || hover === key ? 1 : 0.45 }}>
              {segs.map((s, j) => (
                <span
                  key={j}
                  className={j === segs.length - 1 ? 'rounded-r' : ''}
                  style={{ width: `${(s.value / max) * 100}%`, background: s.color, minWidth: 2 }}
                />
              ))}
            </span>
            <span className="text-right tabular-nums text-muted">{total(f)}</span>
            {hover === key && (
              <Tooltip x="50%" y={0}>
                <p className="font-bold">{featureLabel(f.kind)} <span className="font-mono font-normal text-muted">{f.model}</span></p>
                {tip(f)}
              </Tooltip>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function TokensByFeature({ features }: { features: UsageFeature[] }) {
  return (
    <>
      <Legend items={[{ label: 'Input tokens', color: C1 }, { label: 'Output tokens', color: C2 }]} />
      <FeatureBars
        features={features}
        segments={(f) => [{ value: f.input_tokens, color: C1 }, { value: f.output_tokens, color: C2 }]}
        total={(f) => compact(f.input_tokens + f.output_tokens)}
        tip={(f) => (
          <>
            <p>{f.input_tokens.toLocaleString()} in · {f.output_tokens.toLocaleString()} out</p>
            <p className="text-muted">≈ {compact((f.input_tokens + f.output_tokens) / Math.max(1, f.priced_calls))} per call</p>
          </>
        )}
      />
    </>
  );
}

function SpendByFeature({ features }: { features: UsageFeature[] }) {
  return (
    <FeatureBars
      features={features}
      segments={(f) => [{ value: f.cost, color: C1 }]}
      total={(f) => money(f.cost)}
      tip={(f) => (
        <>
          <p>{money(f.cost)} over {f.calls.toLocaleString()} calls</p>
          <p className="text-muted">≈ {money(f.cost / Math.max(1, f.priced_calls))} per call{f.images ? ` · ${f.images} images` : ''}</p>
        </>
      )}
    />
  );
}
