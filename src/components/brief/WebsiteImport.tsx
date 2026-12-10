import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, Check, Globe, Loader2, Lock } from 'lucide-react';
import BrandFields, { type BrandDraft } from '@/components/brand/BrandFields';
import type { BriefInput } from '@/lib/campaigns';
import { brandFromImport, brandName, importBrandFromWebsite, saveBrand, useBrands, type Brand } from '@/lib/brand';

type WebsiteImportProps = {
  signedIn: boolean;
  /** The brand picked for this brief, if any. Its website is suggested first. */
  brand: Brand | null;
  onNeedAuth: () => void;
  /** Called with the brief answers the website filled in, and the brand they were saved as, if the owner chose to. */
  onUse: (values: Partial<BriefInput>, savedAs: Brand | null) => void;
  onCancel: () => void;
};

const READING_STEPS = ['Opening your site', 'Reading what you sell', 'Working out who it is for', 'Listening to how you sound', 'Picking out your logo and colors'];

/** "Start from my website": reads the owner's site, lets them check what Flaunt found, then fills in the brief. */
export default function WebsiteImport({ signedIn, brand, onNeedAuth, onUse, onCancel }: WebsiteImportProps) {
  const { brands } = useBrands(signedIn);
  const [url, setUrl] = useState('');
  const [reading, setReading] = useState(false);
  const [line, setLine] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<{ website: string; offer: string; draft: BrandDraft } | null>(null);
  const [remember, setRemember] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (brand?.website_url) setUrl((u) => u || brand.website_url!.replace(/^https?:\/\//, ''));
  }, [brand?.website_url]);

  // Saving updates the brand with the same name, so reading a site twice doesn't make two.
  const name = found?.draft.business_name?.trim().toLowerCase();
  const sameName = brands.find((b) => name && b.business_name?.trim().toLowerCase() === name) ?? null;

  useEffect(() => {
    if (!reading) return;
    setLine(0);
    const timer = window.setInterval(() => setLine((i) => Math.min(i + 1, READING_STEPS.length - 1)), 1800);
    return () => window.clearInterval(timer);
  }, [reading]);

  async function read(event: FormEvent) {
    event.preventDefault();
    if (!signedIn) {
      onNeedAuth();
      return;
    }
    if (!url.trim() || reading) return;
    setError(null);
    setReading(true);
    try {
      const imported = await importBrandFromWebsite(url.trim());
      const b = brandFromImport(imported);
      setFound({
        website: imported.website_url ?? url.trim(),
        offer: imported.offer ?? '',
        draft: {
          business_name: b.business_name ?? null,
          business_brief: b.business_brief ?? null,
          target_audience: b.target_audience ?? null,
          default_tone: b.default_tone ?? null,
          brand_voice: b.brand_voice ?? null,
          words_avoid: b.words_avoid ?? [],
          brand_colors: b.brand_colors ?? [],
          brand_fonts: b.brand_fonts ?? [],
          logo_path: b.logo_path ?? null,
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that site. Try again, or fill the brief in yourself.");
    } finally {
      setReading(false);
    }
  }

  async function use() {
    if (!found) return;
    const { draft } = found;
    setSaving(true);
    setError(null);
    let savedAs: Brand | null = null;
    try {
      if (remember) {
        if (!draft.business_name?.trim()) throw new Error('Add the business name first, so you can tell your brands apart.');
        savedAs = await saveBrand(sameName?.id ?? null, { ...draft, website_url: found.website });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save your brand.");
      setSaving(false);
      return;
    }
    const values: Partial<BriefInput> = {};
    if (draft.business_name?.trim()) values.business_name = draft.business_name.trim();
    if (draft.business_brief?.trim()) values.business_brief = draft.business_brief.trim();
    if (draft.target_audience?.trim()) values.target_audience = draft.target_audience.trim();
    if (draft.default_tone) values.tone = draft.default_tone;
    if (found.offer.trim()) values.offer = found.offer.trim();
    onUse(values, savedAs);
  }

  const errorBox = error && (
    <p role="alert" className="mt-5 flex items-start gap-2 rounded-2xl bg-rose/10 px-4 py-3 text-sm font-medium text-rose-deep">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {error}
    </p>
  );

  if (found) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-5 md:py-12">
        <button type="button" onClick={() => setFound(null)} className="text-sm font-semibold text-muted hover:text-ink">
          Try another address
        </button>
        <span className="sticker mt-6 -rotate-2">Here&apos;s what we found</span>
        <h1 className="mt-4 text-3xl font-extrabold md:text-4xl">Does this sound like you?</h1>
        <p className="mt-2 text-muted">
          Read from <span className="font-semibold text-ink">{found.website.replace(/^https?:\/\//, '')}</span>. Change anything that&apos;s off; the rest of the brief comes next.
        </p>
        <div className="card mt-8 space-y-8 p-6 sm:p-8">
          <BrandFields value={found.draft} onChange={(patch) => setFound((f) => (f ? { ...f, draft: { ...f.draft, ...patch } } : f))} />
          <div>
            <label className="label" htmlFor="import-offer">Offer or hook <span className="font-normal text-muted">(optional)</span></label>
            <input
              id="import-offer"
              className="field"
              value={found.offer}
              onChange={(e) => setFound((f) => (f ? { ...f, offer: e.target.value } : f))}
              placeholder="Leave blank and we'll suggest one"
            />
          </div>
          <label className="flex items-start gap-3 rounded-2xl bg-blush px-4 py-3 text-sm">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[rgb(var(--rose))]" />
            <span>
              <span className="font-bold">{sameName ? `Update ${brandName(sameName)} in My brand.` : 'Save as a brand.'}</span> This campaign follows its voice and colors, and you can pick it again next time.{' '}
              {sameName ? 'This replaces what you saved for it before.' : 'You can change it any time under My brand.'}
            </span>
          </label>
          {errorBox}
          <div className="flex justify-end">
            <button type="button" onClick={() => void use()} disabled={saving} className="btn-press">
              {saving ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Check className="h-5 w-5" aria-hidden />} Use this and keep going
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-5 md:py-14">
      <button type="button" onClick={onCancel} className="text-sm font-semibold text-muted hover:text-ink">
        Back
      </button>
      <h1 className="mt-6 text-4xl font-extrabold md:text-5xl">Start from your website</h1>
      <p className="mt-3 text-lg text-muted">Paste your address. Flaunt reads it and fills in what you sell, who it&apos;s for and how you sound. You check it before anything is saved.</p>
      <form onSubmit={read} className="card mt-8 p-6 sm:p-8">
        <label className="label" htmlFor="website-url">Your website</label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Globe className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
            <input
              id="website-url"
              type="text"
              inputMode="url"
              autoComplete="url"
              autoFocus
              className="field pl-11 text-lg"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="yourshop.com"
              disabled={reading}
            />
          </div>
          <button type="submit" disabled={!url.trim() || reading} className="btn-press shrink-0">
            {reading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <ArrowRight className="h-5 w-5" aria-hidden />} Read my site
          </button>
        </div>
        {reading && (
          <p className="mt-5 flex items-center gap-2 text-sm font-semibold" role="status" aria-live="polite">
            <span className="h-2 w-2 animate-ping rounded-full bg-honey" aria-hidden /> {READING_STEPS[line]}…
          </p>
        )}
        {!signedIn && (
          <p className="mt-5 flex items-start gap-2 rounded-2xl bg-blush px-4 py-3 text-sm">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            Sign in first so Flaunt can read your site and save your brand.
          </p>
        )}
        {errorBox}
        <p className="mt-5 text-sm text-muted">No website, or only Instagram? Go back and brainstorm with Flaunt instead.</p>
      </form>
    </div>
  );
}
