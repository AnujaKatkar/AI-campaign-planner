import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Check, Globe, Loader2, RefreshCw } from 'lucide-react';
import BrandFields, { type BrandDraft } from '@/components/brand/BrandFields';
import { useToast } from '@/components/Toast';
import { EMPTY_BRAND, brandFromImport, importBrandFromWebsite, saveBrand, useBrand, type Brand } from '@/lib/brand';

type BrandKitProps = {
  onBack: () => void;
  onStart: () => void;
};

function draftOf(b: Brand): BrandDraft & { website_url: string } {
  return {
    website_url: b.website_url?.replace(/^https?:\/\//, '') ?? '',
    business_name: b.business_name,
    business_brief: b.business_brief,
    target_audience: b.target_audience,
    default_tone: b.default_tone,
    brand_voice: b.brand_voice,
    words_avoid: b.words_avoid,
    brand_colors: b.brand_colors,
    brand_fonts: b.brand_fonts,
    logo_path: b.logo_path,
  };
}

/** My brand: what Flaunt knows about the business, used to fill in briefs and to keep every post on-brand. */
export default function BrandKit({ onBack, onStart }: BrandKitProps) {
  const { brand, loading } = useBrand();
  const [draft, setDraft] = useState(() => draftOf(brand ?? EMPTY_BRAND));
  const [dirty, setDirty] = useState(false);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  // Show the saved brand once it arrives, unless the owner has already started editing.
  useEffect(() => {
    if (brand && !dirty) setDraft(draftOf(brand));
  }, [brand, dirty]);

  function change(patch: Partial<typeof draft>) {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  }

  async function readSite(event: FormEvent) {
    event.preventDefault();
    if (!draft.website_url.trim() || reading) return;
    setError(null);
    setReading(true);
    try {
      const b = brandFromImport(await importBrandFromWebsite(draft.website_url.trim()));
      // Keep a logo the owner uploaded if the site didn't offer one.
      change({ ...b, website_url: (b.website_url ?? draft.website_url).replace(/^https?:\/\//, ''), logo_path: b.logo_path ?? draft.logo_path } as Partial<typeof draft>);
      toast('Filled in from your site. Check it over, then save.');
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that site.");
    } finally {
      setReading(false);
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const url = draft.website_url.trim();
      await saveBrand({ ...draft, website_url: url ? (/^https?:\/\//i.test(url) ? url : `https://${url}`) : null });
      setDirty(false);
      toast('Brand saved. New campaigns and rewrites will follow it.');
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save your brand.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-5 md:py-12">
      <button type="button" onClick={onBack} className="text-sm font-semibold text-muted hover:text-ink">
        Back
      </button>
      <p className="eyebrow mt-6">Your brand</p>
      <h1 className="mt-2 text-4xl font-extrabold md:text-5xl">My brand</h1>
      <p className="mt-3 text-lg text-muted">Flaunt uses this to fill in new briefs and to make every post, rewrite and picture sound and look like you.</p>

      {loading ? (
        <div className="mt-16 flex items-center justify-center gap-3 text-muted" role="status">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Loading your brand...
        </div>
      ) : (
        <>
          <form onSubmit={readSite} className="card mt-8 p-6 sm:p-8">
            <label className="label" htmlFor="kit-website">Website</label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Globe className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
                <input
                  id="kit-website"
                  type="text"
                  inputMode="url"
                  className="field pl-11"
                  value={draft.website_url}
                  onChange={(e) => change({ website_url: e.target.value })}
                  placeholder="yourshop.com"
                  disabled={reading}
                />
              </div>
              <button type="submit" disabled={!draft.website_url.trim() || reading} className="btn-soft shrink-0 !px-4 !py-3">
                {reading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
                {reading ? 'Reading…' : brand?.website_url ? 'Read it again' : 'Fill in from my site'}
              </button>
            </div>
            <p className="mt-1.5 text-sm text-muted">Reading your site replaces the fields below. Nothing is saved until you press Save.</p>
          </form>

          <div className="card mt-6 p-6 sm:p-8">
            <BrandFields value={draft} onChange={change} />
          </div>

          {error && (
            <p role="alert" className="mt-6 flex items-start gap-2 rounded-2xl bg-rose/10 px-4 py-3 text-sm font-medium text-rose-deep">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {error}
            </p>
          )}

          <div className="sticky bottom-4 mt-8 flex flex-wrap items-center justify-end gap-3 rounded-full">
            {!dirty && brand?.brand_updated_at && (
              <button type="button" onClick={onStart} className="btn-ghost">
                Start a campaign with it
              </button>
            )}
            <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="btn-press">
              {saving ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Check className="h-5 w-5" aria-hidden />} {dirty ? 'Save brand' : 'Saved'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
