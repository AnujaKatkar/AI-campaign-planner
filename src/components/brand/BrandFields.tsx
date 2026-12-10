import { useRef, useState, type KeyboardEvent } from 'react';
import { Check, ImagePlus, Loader2, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { TONES } from '@/lib/briefSteps';
import {
  MAX_AVOID,
  MAX_COLORS,
  generateLogoOptions,
  logoOptionToFile,
  suggestPalette,
  uploadLogo,
  useLogoUrl,
  type BrandData,
  type SuggestedColor,
} from '@/lib/brand';
import { useToast } from '@/components/Toast';

export type BrandDraft = Pick<
  BrandData,
  'business_name' | 'business_brief' | 'target_audience' | 'default_tone' | 'brand_voice' | 'words_avoid' | 'brand_colors' | 'brand_fonts' | 'logo_path'
>;

type BrandFieldsProps = {
  value: BrandDraft;
  onChange: (patch: Partial<BrandDraft>) => void;
};

function pillClass(selected: boolean) {
  return `rounded-full border-2 px-4 py-2 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal ${
    selected ? 'border-ink bg-ink text-cream' : 'border-line bg-surface text-ink hover:border-muted'
  }`;
}

/** The editable parts of a brand: what the business is, how it sounds, and how it looks. */
export default function BrandFields({ value, onChange }: BrandFieldsProps) {
  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h2 className="text-xl font-extrabold">The business</h2>
        <div>
          <label className="label" htmlFor="brand-name">Business name</label>
          <input id="brand-name" className="field" value={value.business_name ?? ''} onChange={(e) => onChange({ business_name: e.target.value })} placeholder="Maple & Main Bakery" />
        </div>
        <div>
          <label className="label" htmlFor="brand-brief">What you sell or offer</label>
          <textarea id="brand-brief" rows={3} className="field" value={value.business_brief ?? ''} onChange={(e) => onChange({ business_brief: e.target.value })} placeholder="Fresh sourdough and weekend pastries, delivered locally" />
        </div>
        <div>
          <label className="label" htmlFor="brand-audience">Who you want to reach</label>
          <textarea id="brand-audience" rows={2} className="field" value={value.target_audience ?? ''} onChange={(e) => onChange({ target_audience: e.target.value })} placeholder="Busy parents within 10 minutes of the shop" />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-extrabold">How you sound</h2>
        <div>
          <p className="label" id="brand-tone">Tone</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="brand-tone">
            {TONES.map((tone) => (
              <button
                key={tone.value}
                type="button"
                role="radio"
                aria-checked={value.default_tone === tone.value}
                onClick={() => onChange({ default_tone: tone.value })}
                className={pillClass(value.default_tone === tone.value)}
              >
                {tone.value}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="brand-voice">Brand voice</label>
          <textarea
            id="brand-voice"
            rows={3}
            className="field"
            value={value.brand_voice ?? ''}
            onChange={(e) => onChange({ brand_voice: e.target.value })}
            placeholder="Friendly and down to earth. Short sentences, a little cheeky, never pushy."
          />
          <p className="mt-1.5 text-sm text-muted">Campaigns for this brand follow this in every post, rewrite and chat reply.</p>
        </div>
        <WordList words={value.words_avoid} onChange={(words_avoid) => onChange({ words_avoid })} />
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-extrabold">How you look</h2>
        <LogoPicker path={value.logo_path} ctx={value} onChange={(logo_path) => onChange({ logo_path })} />
        <ColorList colors={value.brand_colors} ctx={value} onChange={(brand_colors) => onChange({ brand_colors })} />
        {value.brand_fonts.length > 0 && (
          <div>
            <p className="label">Brand fonts</p>
            <div className="flex flex-wrap gap-2">
              {value.brand_fonts.map((font) => (
                <span key={font} className="pill border border-line bg-surface text-sm">
                  {font}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function WordList({ words, onChange }: { words: string[]; onChange: (words: string[]) => void }) {
  const [draft, setDraft] = useState('');

  function add() {
    const word = draft.trim();
    if (!word || words.length >= MAX_AVOID) return;
    if (!words.some((w) => w.toLowerCase() === word.toLowerCase())) onChange([...words, word]);
    setDraft('');
  }

  function handleKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add();
    }
  }

  return (
    <div>
      <label className="label" htmlFor="brand-avoid">Words to avoid</label>
      {words.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {words.map((word) => (
            <li key={word} className="pill border border-line bg-blush text-sm">
              {word}
              <button type="button" onClick={() => onChange(words.filter((w) => w !== word))} aria-label={`Remove ${word}`} className="rounded-full p-0.5 hover:bg-surface">
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          id="brand-avoid"
          className="field"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKey}
          placeholder={words.length >= MAX_AVOID ? `That's the limit of ${MAX_AVOID}` : 'cheap, synergy, game-changer'}
          disabled={words.length >= MAX_AVOID}
        />
        <button type="button" onClick={add} disabled={!draft.trim() || words.length >= MAX_AVOID} className="btn-soft shrink-0">
          <Plus className="h-4 w-4" aria-hidden /> Add
        </button>
      </div>
      <p className="mt-1.5 text-sm text-muted">The Flaunt check flags these if they sneak into a post.</p>
    </div>
  );
}

function ColorList({ colors, ctx, onChange }: { colors: string[]; ctx: BrandDraft; onChange: (colors: string[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [suggested, setSuggested] = useState<SuggestedColor[] | null>(null);
  const toast = useToast();
  const canAsk = !!(ctx.business_name?.trim() || ctx.business_brief?.trim());

  async function suggest() {
    if (busy) return;
    setBusy(true);
    try {
      setSuggested(await suggestPalette(ctx));
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't suggest colors.", 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="label">Brand colors</p>
      <div className="flex flex-wrap items-center gap-3">
        {colors.map((color, i) => (
          <div key={`${color}-${i}`} className="flex items-center gap-1.5 rounded-full border border-line bg-surface py-1 pl-1 pr-2">
            <label className="relative h-8 w-8 cursor-pointer overflow-hidden rounded-full border border-line" style={{ backgroundColor: color }}>
              <span className="sr-only">Change color {color}</span>
              <input
                type="color"
                value={color}
                onChange={(e) => onChange(colors.map((c, j) => (j === i ? e.target.value : c)))}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
            <span className="font-mono text-xs">{color}</span>
            <button type="button" onClick={() => onChange(colors.filter((_, j) => j !== i))} aria-label={`Remove color ${color}`} className="rounded-full p-1 hover:bg-blush">
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        ))}
        {colors.length < MAX_COLORS && (
          <button type="button" onClick={() => onChange([...colors, '#d6286a'])} className="btn-soft">
            <Plus className="h-4 w-4" aria-hidden /> Add color
          </button>
        )}
        <button
          type="button"
          onClick={() => void suggest()}
          disabled={busy || !canAsk}
          title={canAsk ? undefined : 'Add your business name or what you sell first'}
          className="btn-soft"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4 text-teal" aria-hidden />}
          {busy ? 'Thinking…' : colors.length ? 'Suggest a palette' : 'Suggest colors'}
        </button>
      </div>
      {suggested && (
        <div className="rise mt-3 rounded-2xl border border-line bg-blush/50 p-4" role="group" aria-label="Suggested palette">
          <ul className="grid gap-2 sm:grid-cols-2">
            {suggested.map((c) => (
              <li key={c.hex} className="flex items-start gap-3">
                <span className="mt-0.5 h-8 w-8 shrink-0 rounded-full border border-line" style={{ backgroundColor: c.hex }} aria-hidden />
                <span className="text-sm">
                  <span className="font-bold">{c.name || c.hex}</span> <span className="font-mono text-xs text-muted">{c.hex}</span>
                  {c.why && <span className="block text-muted">{c.why}</span>}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                onChange(suggested.map((c) => c.hex).slice(0, MAX_COLORS));
                setSuggested(null);
              }}
              className="btn-soft"
            >
              <Check className="h-4 w-4" aria-hidden /> Use this palette
            </button>
            <button type="button" onClick={() => void suggest()} disabled={busy} className="btn-soft">
              Try another
            </button>
            <button type="button" onClick={() => setSuggested(null)} className="btn-soft">
              Dismiss
            </button>
          </div>
        </div>
      )}
      <p className="mt-1.5 text-sm text-muted">AI pictures pick these up where they look natural.</p>
    </div>
  );
}

function LogoPicker({ path, ctx, onChange }: { path: string | null; ctx: BrandDraft; onChange: (path: string | null) => void }) {
  const url = useLogoUrl(path);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [aiOpen, setAiOpen] = useState(false);
  const [idea, setIdea] = useState('');
  const [drawing, setDrawing] = useState(false);
  const [options, setOptions] = useState<string[]>([]);
  const canAsk = !!(ctx.business_name?.trim() || ctx.business_brief?.trim());

  async function draw() {
    if (drawing) return;
    setDrawing(true);
    try {
      setOptions(await generateLogoOptions(ctx, idea));
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't make a logo.", 'error');
    } finally {
      setDrawing(false);
    }
  }

  async function choose(option: string) {
    setBusy(true);
    try {
      onChange(await uploadLogo(await logoOptionToFile(option)));
      setOptions([]);
      setAiOpen(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't save that logo.", 'error');
    } finally {
      setBusy(false);
    }
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      onChange(await uploadLogo(file));
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't upload your logo.", 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div>
      <p className="label">Logo</p>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border border-line bg-[repeating-conic-gradient(rgb(var(--line))_0_25%,transparent_0_50%)] bg-[length:16px_16px]">
          {busy ? (
            <Loader2 className="h-6 w-6 animate-spin text-muted" aria-label="Uploading logo" />
          ) : url ? (
            <img src={url} alt="Your logo" className="h-full w-full object-contain" />
          ) : (
            <ImagePlus className="h-6 w-6 text-muted" aria-hidden />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => input.current?.click()} disabled={busy} className="btn-soft">
            <ImagePlus className="h-4 w-4" aria-hidden /> {path ? 'Replace logo' : 'Upload logo'}
          </button>
          {path && (
            <button type="button" onClick={() => onChange(null)} disabled={busy} className="btn-soft">
              <Trash2 className="h-4 w-4" aria-hidden /> Remove
            </button>
          )}
          <button
            type="button"
            onClick={() => setAiOpen((open) => !open)}
            disabled={busy || !canAsk}
            aria-expanded={aiOpen}
            title={canAsk ? undefined : 'Add your business name or what you sell first'}
            className="btn-soft"
          >
            <Sparkles className="h-4 w-4 text-teal" aria-hidden /> {path ? 'Make a new one with AI' : 'No logo? Make one'}
          </button>
        </div>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
      </div>
      {aiOpen && (
        <div className="rise mt-3 rounded-2xl border border-line bg-blush/50 p-4">
          <p className="text-sm">
            AI draws a <span className="font-bold">new symbol</span> for your business. It is not your real logo, so if you already have one, upload that instead.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              className="field"
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void draw();
                }
              }}
              maxLength={200}
              placeholder="Any idea? (optional) A smiling cookie, rounded shapes"
              aria-label="Logo idea"
              disabled={drawing}
            />
            <button type="button" onClick={() => void draw()} disabled={drawing} className="btn-soft shrink-0 !px-4">
              {drawing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4 text-teal" aria-hidden />}
              {drawing ? 'Drawing…' : options.length ? 'Try again' : 'Draw options'}
            </button>
          </div>
          {drawing && <p className="mt-3 text-sm text-muted" role="status">This takes about 15 seconds.</p>}
          {options.length > 0 && !drawing && (
            <div className="mt-4">
              <p className="mb-2 text-sm font-bold">Pick one to use</p>
              <ul className="grid grid-cols-2 gap-3 sm:max-w-md">
                {options.map((option, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => void choose(option)}
                      disabled={busy}
                      aria-label={`Use logo option ${i + 1}`}
                      className="block w-full overflow-hidden rounded-2xl border-2 border-line bg-white transition-colors hover:border-teal focus:outline-none focus-visible:ring-2 focus-visible:ring-teal disabled:opacity-50"
                    >
                      <img src={option} alt={`Logo option ${i + 1}`} className="aspect-square w-full object-contain" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
