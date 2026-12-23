import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Check, Globe, ListChecks, Lock, MessagesSquare, Palette } from 'lucide-react';
import BriefChat, { type BrainstormMessage } from '@/components/brief/BriefChat';
import StepFields from '@/components/brief/StepFields';
import WebsiteImport from '@/components/brief/WebsiteImport';
import { brandName, briefFromBrand, useBrands, type Brand } from '@/lib/brand';
import { generateCampaign, type BriefInput } from '@/lib/campaigns';
import { MUST_HAVES, STEP_COPY, STEP_IDS, briefStrength, hasValue, type StepId } from '@/lib/briefSteps';
import { useUnsavedWarning } from '@/hooks/useUnsavedWarning';

type BriefWizardProps = {
  signedIn: boolean;
  onNeedAuth: () => void;
  onCreated: (campaignId: string) => void;
  onExit: () => void;
  onEditBrand: (brandId: string) => void;
  /** Opened from My brand: start a fresh brief for this brand instead of resuming a draft or asking how to start. */
  startBrandId?: string | null;
  /** Opened from an unsaved brand: answers it already knows. The campaign follows no saved brand. */
  startValues?: Partial<BriefInput> | null;
};

const GENERATING_STEPS = [
  'Reading your brief',
  'Finding your big idea',
  'Mapping the four phases',
  'Writing hooks that stop the scroll',
  'Drafting video scripts and copy',
  'Writing the creative brief',
  'Saving it all to your account',
];

const DRAFT_KEY = 'flaunt.briefDraft';

const INITIAL_VALUES: Partial<BriefInput> = {
  duration_weeks: 4,
  workload: 'steady',
  start_date: new Date(Date.now() + 7 * 86_400_000).toLocaleDateString('en-CA'),
  channels: [],
  story_recipe: 'auto',
};

type Mode = 'choose' | 'website' | 'chat' | 'form';
type Draft = { values: Partial<BriefInput>; index: number; mode: Mode; chat: BrainstormMessage[]; brandId: string | null };

function loadDraft(): Draft {
  try {
    const saved = sessionStorage.getItem(DRAFT_KEY);
    if (saved) {
      const draft = { values: INITIAL_VALUES, index: 0, chat: [], brandId: null, ...(JSON.parse(saved) as Partial<Draft>) };
      // Only resume a chat or form that has something in it; an untouched draft starts at the choice again.
      const started = draft.chat.length > 0 || draft.index > 0 || MUST_HAVES.some((f) => hasValue(draft.values, f.key));
      return { ...draft, mode: started && draft.mode !== 'website' ? (draft.mode ?? 'form') : 'choose' };
    }
  } catch {
    // Start fresh.
  }
  return { values: INITIAL_VALUES, index: 0, mode: 'choose', chat: [], brandId: null };
}

function isStepComplete(step: StepId, values: Partial<BriefInput>): boolean {
  switch (step) {
    case 'business_name':
      return !!values.business_name?.trim();
    case 'business_brief':
      return !!values.business_brief?.trim();
    case 'target_audience':
      return !!values.target_audience?.trim();
    case 'goal':
      return !!values.goal;
    case 'duration':
      return !!values.duration_weeks && !!values.start_date;
    case 'workload':
      return !!values.workload;
    case 'offer':
    case 'story_recipe':
      return true;
    case 'channels':
      return (values.channels?.length ?? 0) > 0;
    case 'tone':
      return !!values.tone;
  }
}

function toBrief(values: Partial<BriefInput>): BriefInput {
  return {
    business_name: values.business_name!.trim(),
    business_brief: values.business_brief!.trim(),
    target_audience: values.target_audience!.trim(),
    goal: values.goal!,
    duration_weeks: values.duration_weeks!,
    start_date: values.start_date!,
    workload: values.workload!,
    offer: values.offer?.trim() || undefined,
    channels: values.channels!,
    tone: values.tone!,
    story_recipe: values.story_recipe ?? 'auto',
  };
}

const STRENGTH_STYLES = ['bg-rose', 'bg-honey', 'bg-sage'];

function seedDraft(known: Partial<BriefInput>): Draft {
  const values = { ...INITIAL_VALUES, ...known };
  return { values, index: Math.max(0, STEP_IDS.findIndex((s) => !isStepComplete(s, values))), mode: 'form', chat: [], brandId: null };
}

export default function BriefWizard({ signedIn, onNeedAuth, onCreated, onExit, onEditBrand, startBrandId = null, startValues = null }: BriefWizardProps) {
  const [{ values, index, mode, chat, brandId }, setDraft] = useState<Draft>(() =>
    startBrandId
      ? { values: INITIAL_VALUES, index: 0, mode: 'form', chat: [], brandId: null }
      : startValues
        ? seedDraft(startValues)
        : loadDraft(),
  );
  const { brands } = useBrands(signedIn);
  // The brand this campaign will follow, or null for none.
  const brand = brands.find((b) => b.id === brandId) ?? null;
  // The website screen's Back returns to whichever way of starting the owner came from.
  const [websiteReturn, setWebsiteReturn] = useState<Mode>('choose');
  const [generating, setGenerating] = useState(false);
  const [lineIndex, setLineIndex] = useState(0);
  // Seconds spent generating, so the wait can say honestly when it is running long.
  const [waited, setWaited] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const setValues = (patch: Partial<BriefInput>) => setDraft((d) => ({ ...d, values: { ...d.values, ...patch } }));
  const setIndex = (fn: (i: number) => number) => setDraft((d) => ({ ...d, index: fn(d.index) }));
  const setMode = (next: Mode, nextIndex?: number) => setDraft((d) => ({ ...d, mode: next, index: nextIndex ?? d.index }));
  const setChat = (fn: (m: BrainstormMessage[]) => BrainstormMessage[]) => setDraft((d) => ({ ...d, chat: fn(d.chat) }));
  const firstIncomplete = STEP_IDS.findIndex((s) => !isStepComplete(s, values));
  // The draft only lives in this tab, so closing it would lose the answers; and closing mid-generation would lose the campaign.
  useUnsavedWarning(generating || chat.length > 0 || MUST_HAVES.some((f) => hasValue(values, f.key)));

  const step = STEP_IDS[index];
  const copy = STEP_COPY[step];
  const isLast = index === STEP_IDS.length - 1;
  const canContinue = isStepComplete(step, values);
  const progress = ((index + (canContinue ? 1 : 0)) / STEP_IDS.length) * 100;
  const strength = briefStrength(values);

  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ values, index, mode, chat, brandId }));
    } catch {
      // The draft just won't survive a reload.
    }
  }, [values, index, mode, chat, brandId]);

  /**
   * Picks the brand this campaign follows, or none. The brand fills in the answers it knows; anything the owner typed stays,
   * and answers left over from a brand picked before are taken out so two brands never mix.
   */
  function pickBrand(next: Brand | null, jumpToGap = false) {
    setDraft((d) => {
      const values: Record<string, unknown> = { ...d.values };
      const before = brands.find((b) => b.id === d.brandId);
      for (const [k, v] of Object.entries(before ? briefFromBrand(before) : {})) if (values[k] === v) delete values[k];
      for (const [k, v] of Object.entries(next ? briefFromBrand(next) : {})) if (!hasValue(values as Partial<BriefInput>, k as keyof BriefInput)) values[k] = v;
      const filled = values as Partial<BriefInput>;
      const index = jumpToGap ? Math.max(0, STEP_IDS.findIndex((st) => !isStepComplete(st, filled))) : d.index;
      return { ...d, values: filled, brandId: next?.id ?? null, index };
    });
  }

  // Opened from My brand's "Start a campaign with it": fill from that brand, once, as soon as it has loaded.
  const startBrand = brands.find((b) => b.id === startBrandId) ?? null;
  const started = useRef(false);
  useEffect(() => {
    if (!startBrand || started.current) return;
    started.current = true;
    pickBrand(startBrand, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startBrand]);

  const brandSelect = brands.length > 0 && (
    <label className="flex items-center gap-2 text-sm">
      <Palette className="h-4 w-4 shrink-0 text-teal" aria-hidden />
      <span className="font-semibold">Brand</span>
      <select
        className="max-w-[12rem] rounded-full border-2 border-line bg-surface px-3 py-1.5 text-sm font-semibold text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-teal"
        value={brand?.id ?? ''}
        onChange={(e) => pickBrand(brands.find((b) => b.id === e.target.value) ?? null)}
      >
        <option value="">No brand</option>
        {brands.map((b) => (
          <option key={b.id} value={b.id}>
            {brandName(b)}
          </option>
        ))}
      </select>
    </label>
  );

  function openWebsite() {
    if (!signedIn) {
      onNeedAuth();
      return;
    }
    setWebsiteReturn(mode);
    setMode('website');
  }

  useEffect(() => {
    if (!generating) return;
    const timer = window.setInterval(() => setLineIndex((i) => Math.min(i + 1, GENERATING_STEPS.length - 1)), 2200);
    const clock = window.setInterval(() => setWaited((w) => w + 1), 1000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(clock);
    };
  }, [generating]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canContinue) return;
    if (!isLast) {
      setIndex((i) => i + 1);
      return;
    }
    await generate();
  }

  async function generate() {
    if (!signedIn) {
      onNeedAuth();
      return;
    }
    setError(null);
    setLineIndex(0);
    setWaited(0);
    setGenerating(true);
    try {
      const campaignId = await generateCampaign(toBrief(values), brandId);
      sessionStorage.removeItem(DRAFT_KEY);
      onCreated(campaignId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Your brief is safe; try again.');
      setGenerating(false);
    }
  }

  // Enter advances, even from a multi-line field. Shift+Enter still adds a new line.
  function handleKeyDown(e: KeyboardEvent<HTMLFormElement>) {
    if (e.key === 'Enter' && !e.shiftKey && (e.target as HTMLElement).tagName === 'TEXTAREA') {
      e.preventDefault();
      e.currentTarget.requestSubmit();
    }
  }

  // From the chat: generate if every step has an answer, otherwise open the form at the first gap.
  function generateFromChat() {
    if (firstIncomplete === -1) void generate();
    else setMode('form', firstIncomplete);
  }

  const errorBox = error && (
    <p role="alert" className="mt-6 flex items-start gap-2 rounded-2xl bg-rose/10 px-4 py-3 text-sm font-medium text-rose-deep">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {error}
    </p>
  );

  if (generating) {
    return (
      <div className="mx-auto flex max-w-xl flex-col px-5 py-16 md:py-24" role="status" aria-live="polite">
        <span className="sticker self-start -rotate-2">Making magic happen…</span>
        <h1 className="mt-6 text-4xl font-extrabold md:text-5xl">Flaunting {values.business_name}…</h1>
        <div className="mt-8 h-4 w-full overflow-hidden rounded-full border-2 border-ink bg-blush">
          <div className="fill-bar h-full rounded-full bg-honey" />
        </div>
        <ol className="mt-8 space-y-3">
          {GENERATING_STEPS.map((line, i) => (
            <li key={line} className={`flex items-center gap-3 transition-opacity ${i > lineIndex ? 'opacity-30' : ''}`}>
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${
                  i < lineIndex ? 'border-sage bg-sage text-white' : i === lineIndex ? 'border-honey' : 'border-line'
                }`}
              >
                {i < lineIndex ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden /> : i === lineIndex ? <span className="h-2 w-2 animate-ping rounded-full bg-honey" /> : null}
              </span>
              <span className={i === lineIndex ? 'font-bold' : ''}>{line}…</span>
            </li>
          ))}
        </ol>
        <p className="mt-8 text-sm text-muted">
          {waited < 30
            ? 'Usually 10 to 30 seconds. Good time to stretch.'
            : waited < 75
              ? 'Taking longer than usual, but still working. Please keep this tab open.'
              : 'The AI is slow right now. If this passes about two minutes, we will stop and keep your answers so you can try again.'}
        </p>
      </div>
    );
  }

  if (mode === 'website') {
    return (
      <WebsiteImport
        signedIn={signedIn}
        brand={brand}
        onNeedAuth={onNeedAuth}
        onCancel={() => setMode(websiteReturn)}
        onUse={(found, savedAs) => {
          // Switching to the website partway through keeps what the owner already typed; the site only fills the gaps.
          const fresh = Object.fromEntries(Object.entries(found).filter(([k]) => !hasValue(values, k as keyof BriefInput))) as Partial<BriefInput>;
          const next = { ...values, ...fresh };
          setDraft((d) => ({ ...d, values: next, brandId: savedAs?.id ?? d.brandId, mode: 'form', index: Math.max(0, STEP_IDS.findIndex((s) => !isStepComplete(s, next))) }));
        }}
      />
    );
  }

  if (mode === 'choose') {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-5 md:py-14">
        <button type="button" onClick={onExit} className="text-sm font-semibold text-muted hover:text-ink">
          Cancel
        </button>
        <h1 className="mt-6 text-4xl font-extrabold md:text-5xl">How do you want to start?</h1>
        <p className="mt-3 text-lg text-muted">Whichever you pick, you end up with the same brief, and you can switch any time.</p>
        {brands.length > 0 && (
          <div className="card mt-8 p-5" role="group" aria-labelledby="brief-brand">
            <p id="brief-brand" className="flex items-center gap-2 font-display text-xl font-extrabold">
              <Palette className="h-5 w-5 text-teal" aria-hidden /> Which brand is this for?
            </p>
            <p className="mt-1 text-muted">The brand fills in the answers it knows, and the posts follow its voice and colors.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {[null, ...brands].map((b) => {
                const selected = (b?.id ?? null) === (brand?.id ?? null);
                return (
                  <button
                    key={b?.id ?? 'none'}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => pickBrand(b)}
                    className={`rounded-full border-2 px-4 py-2 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal ${
                      selected ? 'border-ink bg-ink text-cream' : 'border-line bg-surface text-ink hover:border-muted'
                    }`}
                  >
                    {b ? brandName(b) : 'No brand'}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={openWebsite}
            className="card flex flex-col items-start p-6 text-left transition-colors hover:border-teal focus:outline-none focus-visible:ring-2 focus-visible:ring-teal"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose/15">
              <Globe className="h-6 w-6 text-rose-deep" aria-hidden />
            </span>
            <span className="mt-4 font-display text-2xl font-extrabold">Start from my website</span>
            <span className="mt-2 text-muted">Paste your address. Flaunt reads it and fills in what you sell, who it&apos;s for and how you sound.</span>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-teal">
              {signedIn ? 'Read my site' : 'Sign in to read your site'} <ArrowRight className="h-4 w-4" aria-hidden />
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMode('chat')}
            className="card flex flex-col items-start p-6 text-left transition-colors hover:border-teal focus:outline-none focus-visible:ring-2 focus-visible:ring-teal"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal/15">
              <MessagesSquare className="h-6 w-6 text-teal" aria-hidden />
            </span>
            <span className="mt-4 font-display text-2xl font-extrabold">Brainstorm with Flaunt</span>
            <span className="mt-2 text-muted">Just have an idea? Chat or talk it through. Flaunt helps with a name, who to target and an offer, and fills in your brief as you go.</span>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-teal">
              Start chatting <ArrowRight className="h-4 w-4" aria-hidden />
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMode('form', Math.max(0, firstIncomplete))}
            className="card flex flex-col items-start p-6 text-left transition-colors hover:border-teal focus:outline-none focus-visible:ring-2 focus-visible:ring-teal"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-honey/25">
              <ListChecks className="h-6 w-6 text-ink" aria-hidden />
            </span>
            <span className="mt-4 font-display text-2xl font-extrabold">Fill it in step by step</span>
            <span className="mt-2 text-muted">Know what you want? Ten quick questions, with voice and AI help on every text box.</span>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-teal">
              Start the brief <ArrowRight className="h-4 w-4" aria-hidden />
            </span>
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'chat') {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-5 md:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setMode('choose')} className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
              <ArrowLeft className="h-4 w-4" aria-hidden /> Back
            </button>
            <button type="button" onClick={onExit} className="text-sm font-semibold text-muted hover:text-ink">
              Cancel
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {brandSelect}
            <button type="button" onClick={openWebsite} className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal hover:underline">
              <Globe className="h-4 w-4" aria-hidden /> Read my website
            </button>
            <button type="button" onClick={() => setMode('form', firstIncomplete === -1 ? 0 : firstIncomplete)} className="btn-soft">
              <ListChecks className="h-4 w-4" aria-hidden /> Switch to step by step
            </button>
          </div>
        </div>
        <h1 className="mt-5 text-3xl font-extrabold md:text-4xl">Brainstorm with Flaunt</h1>
        <p className="mt-2 text-muted">Talk it through. Your brief fills in on the right as you decide things.</p>
        {errorBox}
        <div className="mt-6">
          <BriefChat
            values={values}
            onChange={setValues}
            messages={chat}
            onMessages={setChat}
            signedIn={signedIn}
            onNeedAuth={onNeedAuth}
            onReview={() => setMode('form', firstIncomplete === -1 ? 0 : firstIncomplete)}
            onGenerate={generateFromChat}
            onClearBrief={() => setDraft((d) => ({ ...d, values: INITIAL_VALUES, index: 0 }))}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-5 md:py-12">
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={onExit} className="text-sm font-semibold text-muted hover:text-ink">
            Cancel
          </button>
          <button type="button" onClick={() => setMode('chat')} className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal hover:underline">
            <MessagesSquare className="h-4 w-4" aria-hidden /> Brainstorm instead
          </button>
          <button type="button" onClick={openWebsite} className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal hover:underline">
            <Globe className="h-4 w-4" aria-hidden /> Read my website
          </button>
        </div>
        <p className="font-mono text-sm text-muted">
          {index + 1} of {STEP_IDS.length}
        </p>
      </div>
      <div
        className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-blush"
        role="progressbar"
        aria-label="Brief progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
      >
        <div className="h-full rounded-full bg-honey transition-all duration-300" style={{ width: `${progress}%` }} />
      </div>

      <form onSubmit={handleSubmit} onKeyDown={handleKeyDown} className="card mt-8 p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-3" aria-live="polite">
          <span className="eyebrow">Brief strength</span>
          <div className="flex gap-1" aria-hidden>
            {[0, 1, 2].map((n) => (
              <span key={n} className={`h-2 w-10 rounded-full ${n <= strength.level ? STRENGTH_STYLES[strength.level] : 'bg-blush'}`} />
            ))}
          </div>
          <span className="text-sm font-bold">{strength.label}</span>
        </div>
        {strength.tip && <p className="mt-1.5 text-sm text-teal">Tip: {strength.tip}</p>}
        {brandSelect && (
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-teal/10 px-4 py-2.5">
            {brandSelect}
            {brand && (
              <button type="button" onClick={() => onEditBrand(brand.id)} className="text-sm font-bold text-teal hover:underline">
                Edit brand
              </button>
            )}
          </div>
        )}

        <h1 className="mt-6 text-3xl font-extrabold md:text-4xl">
          {copy.question}
          {!copy.optional && (
            <span className="text-rose" aria-label="required">
              {' '}
              *
            </span>
          )}
        </h1>
        <p className="mt-2 text-muted">
          <span className="font-semibold text-ink">Why we ask:</span> {copy.why}
        </p>
        <div className="mt-7" key={step}>
          <StepFields step={step} values={values} onChange={setValues} signedIn={signedIn} onNeedAuth={onNeedAuth} />
        </div>

        {errorBox}

        {isLast && !signedIn && (
          <p className="mt-6 flex items-start gap-2 rounded-2xl bg-blush px-4 py-3 text-sm">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            Last step: create a free account so we can save your plan. Your answers stay right here.
          </p>
        )}

        <div className="mt-8 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => (index === 0 ? setMode('choose') : setIndex((i) => i - 1))}
            className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-ink hover:bg-blush"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden /> Back
          </button>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-muted sm:inline">or press Enter</span>
            <button type="submit" disabled={!canContinue} className="btn-press">
              {isLast ? (signedIn ? 'Flaunt it' : 'Save & flaunt it') : copy.optional && !values[step as keyof BriefInput] ? 'Skip' : 'Continue'}{' '}
              <ArrowRight className="h-5 w-5" aria-hidden />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
