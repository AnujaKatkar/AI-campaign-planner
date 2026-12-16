import { useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Check, FileText, Globe, Loader2, Palette, Pencil, Plus, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import BrandFields, { type BrandDraft } from '@/components/brand/BrandFields';
import { useToast } from '@/components/Toast';
import {
  EMPTY_BRAND,
  GUIDE_ACCEPT,
  GUIDE_MAX_MB,
  GUIDE_TEXT_MAX,
  brandFromImport,
  brandName,
  deleteBrand,
  guideProblem,
  importBrandFrom,
  saveBrand,
  useBrands,
  useLogoUrl,
  type Brand,
  type BrandData,
} from '@/lib/brand';
import { useUnsavedWarning } from '@/hooks/useUnsavedWarning';
import type { BriefInput } from '@/lib/campaigns';

type BrandKitProps = {
  /** Opens straight on this brand, e.g. from "Edit brand" in the brief. */
  editId?: string | null;
  onBack: () => void;
  /** Start a campaign for this brand. */
  onStart: (brandId: string) => void;
  /** Start a campaign from details filled in here, without saving the brand. */
  onStartUnsaved: (values: Partial<BriefInput>) => void;
};

/** My brand: the businesses Flaunt knows about. Each campaign follows the one it was made for. */
export default function BrandKit({ editId = null, onBack, onStart, onStartUnsaved }: BrandKitProps) {
  const { brands, loading, error } = useBrands();
  // The brand being edited: an id, 'new', or null for the list.
  const [editing, setEditing] = useState<string | null>(editId);
  const toast = useToast();
  const open = brands.find((b) => b.id === editing) ?? null;

  if (!loading && (editing === 'new' || open)) {
    return <BrandEditor brand={open} onBack={editId && editing === editId ? onBack : () => setEditing(null)} onStart={onStart} onStartUnsaved={onStartUnsaved} onSaved={(b) => setEditing(b.id)} />;
  }

  async function remove(brand: Brand) {
    try {
      await deleteBrand(brand);
      toast(`${brandName(brand)} deleted. Its campaigns are still in your library.`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't delete that brand.", 'error');
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-5 md:py-12">
      <button type="button" onClick={onBack} className="text-sm font-semibold text-muted hover:text-ink">
        Back
      </button>
      <p className="eyebrow mt-6">Your brands</p>
      <h1 className="mt-2 text-4xl font-extrabold md:text-5xl">My brands</h1>
      <p className="mt-3 text-lg text-muted">Add one for each business. A campaign sounds and looks like the brand you pick for it.</p>

      {loading ? (
        <div className="mt-16 flex items-center justify-center gap-3 text-muted" role="status">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Loading your brands...
        </div>
      ) : error ? (
        <p role="alert" className="mt-8 flex items-start gap-2 rounded-2xl bg-rose/10 px-4 py-3 text-sm font-medium text-rose-deep">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {error}
        </p>
      ) : (
        <>
          {brands.length === 0 && <p className="card mt-8 p-8 text-center text-muted">No brands yet. Add your first one from your website, a brand guide or a few notes.</p>}
          <ul className="mt-8 space-y-4">
            {brands.map((b) => (
              <BrandCard key={b.id} brand={b} onStart={() => onStart(b.id)} onEdit={() => setEditing(b.id)} onDelete={() => remove(b)} />
            ))}
          </ul>
          <button type="button" onClick={() => setEditing('new')} className="btn-press mt-6">
            <Plus className="h-5 w-5" aria-hidden /> Add a brand
          </button>
        </>
      )}
    </div>
  );
}

function BrandCard({ brand, onStart, onEdit, onDelete }: { brand: Brand; onStart: () => void; onEdit: () => void; onDelete: () => Promise<void> }) {
  const logo = useLogoUrl(brand.logo_path);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const name = brandName(brand);

  async function handleDelete() {
    setDeleting(true);
    await onDelete();
    setDeleting(false);
    setConfirming(false);
  }

  return (
    <li className="card p-5">
      <div className="flex items-start gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-line bg-white">
          {logo ? <img src={logo} alt="" className="h-full w-full object-contain" /> : <Palette className="h-6 w-6 text-teal" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-extrabold">{name}</h2>
          {brand.business_brief && <p className="mt-1 line-clamp-2 text-sm text-muted">{brand.business_brief}</p>}
          {brand.brand_colors.length > 0 && (
            <div className="mt-2 flex gap-1.5" aria-hidden>
              {brand.brand_colors.map((c) => (
                <span key={c} className="h-4 w-4 rounded-full border border-line" style={{ backgroundColor: c }} />
              ))}
            </div>
          )}
        </div>
      </div>
      {confirming ? (
        <div className="mt-4 rounded-2xl bg-rose/10 px-4 py-3 text-sm" role="alert">
          <p className="font-medium">Delete {name}? This can&apos;t be undone. Its campaigns stay, but new posts and rewrites stop following this brand.</p>
          <div className="mt-3 flex gap-3">
            <button type="button" onClick={() => void handleDelete()} disabled={deleting} className="btn-soft" aria-label={`Yes, delete ${name}`}>
              {deleting ? 'Deleting…' : 'Yes, delete it'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={deleting} className="btn-soft">
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={onStart} className="btn-press btn-sm" aria-label={`Start a campaign with ${name}`}>
            Start a campaign with it
          </button>
          <button type="button" onClick={onEdit} className="btn-soft" aria-label={`Edit ${name}`}>
            <Pencil className="h-4 w-4" aria-hidden /> Edit
          </button>
          <button type="button" onClick={() => setConfirming(true)} className="btn-soft" aria-label={`Delete ${name}`}>
            <Trash2 className="h-4 w-4" aria-hidden /> Delete
          </button>
        </div>
      )}
    </li>
  );
}

function draftOf(b: BrandData): BrandDraft & { website_url: string } {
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

type BrandEditorProps = {
  /** The saved brand to change, or null for a new one. */
  brand: Brand | null;
  onBack: () => void;
  onStart: (brandId: string) => void;
  onStartUnsaved: (values: Partial<BriefInput>) => void;
  onSaved: (brand: Brand) => void;
};

/** One brand: what Flaunt knows about the business, used to fill in briefs and to keep its campaigns on-brand. */
function BrandEditor({ brand, onBack, onStart, onStartUnsaved, onSaved }: BrandEditorProps) {
  const [draft, setDraft] = useState(() => draftOf(brand ?? EMPTY_BRAND));
  const [dirty, setDirty] = useState(false);
  useUnsavedWarning(dirty);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Brand guide and pasted notes are only read, never saved: what Flaunt keeps is the fields they fill in.
  const [guide, setGuide] = useState<File | null>(null);
  const [notes, setNotes] = useState('');
  const guideInput = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const hasUrl = !!draft.website_url.trim();
  const hasSource = hasUrl || !!guide || !!notes.trim();

  function change(patch: Partial<typeof draft>) {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  }

  function pickGuide(file: File | undefined) {
    if (guideInput.current) guideInput.current.value = '';
    if (!file) return;
    const problem = guideProblem(file);
    setError(problem);
    if (!problem) setGuide(file);
  }

  async function readSources(event: FormEvent) {
    event.preventDefault();
    if (!hasSource || reading) return;
    setError(null);
    setReading(true);
    try {
      const b = brandFromImport(await importBrandFrom({ url: draft.website_url, notes, guide }));
      // Keep what the owner already has wherever the sources had nothing to say, like a logo when there's no site.
      const keep = <T,>(next: T[] | undefined, current: T[]) => (next && next.length ? next : current);
      change({
        ...b,
        website_url: (b.website_url ?? draft.website_url).replace(/^https?:\/\//, ''),
        logo_path: b.logo_path ?? draft.logo_path,
        brand_colors: keep(b.brand_colors, draft.brand_colors),
        brand_fonts: keep(b.brand_fonts, draft.brand_fonts),
        words_avoid: keep(b.words_avoid, draft.words_avoid),
      } as Partial<typeof draft>);
      const used = [hasUrl && 'your site', guide && 'your brand guide', notes.trim() && 'your notes'].filter(Boolean) as string[];
      const from = used.length > 1 ? `${used.slice(0, -1).join(', ')} and ${used[used.length - 1]}` : used[0];
      toast(`Filled in from ${from}. Check it over, then save.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read your brand.");
    } finally {
      setReading(false);
    }
  }

  /** Starts a brief from what's filled in here, without saving the brand. The campaign won't follow a brand's voice or colors. */
  function startUnsaved() {
    const values: Partial<BriefInput> = {};
    if (draft.business_name?.trim()) values.business_name = draft.business_name.trim();
    if (draft.business_brief?.trim()) values.business_brief = draft.business_brief.trim();
    if (draft.target_audience?.trim()) values.target_audience = draft.target_audience.trim();
    if (draft.default_tone) values.tone = draft.default_tone;
    onStartUnsaved(values);
  }

  async function save() {
    if (!draft.business_name?.trim()) {
      setError('Add the business name first, so you can tell your brands apart.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const url = draft.website_url.trim();
      const saved = await saveBrand(brand?.id ?? null, { ...draft, website_url: url ? (/^https?:\/\//i.test(url) ? url : `https://${url}`) : null });
      setDirty(false);
      onSaved(saved);
      toast('Brand saved. Its campaigns will follow it.');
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
      <h1 className="mt-2 text-4xl font-extrabold md:text-5xl">{brand ? brandName(brand) : 'New brand'}</h1>
      <p className="mt-3 text-lg text-muted">Flaunt uses this to fill in new briefs and to make this brand&apos;s posts, rewrites and pictures sound and look right.</p>

      <form onSubmit={readSources} className="card mt-8 p-6 sm:p-8">
        <label className="label" htmlFor="kit-website">Website</label>
        <div className="relative">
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

        <p className="label mt-6" id="kit-guide-label">
          Brand guide <span className="font-normal text-muted">(optional)</span>
        </p>
        {guide ? (
          <div className="flex items-center gap-3 rounded-2xl border border-line px-4 py-3">
            <FileText className="h-5 w-5 shrink-0 text-teal" aria-hidden />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={guide.name}>{guide.name}</span>
            <button
              type="button"
              onClick={() => setGuide(null)}
              disabled={reading}
              className="rounded-full p-1 text-muted hover:text-ink"
              aria-label={`Remove ${guide.name}`}
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => guideInput.current?.click()} disabled={reading} className="btn-soft !px-4 !py-3" aria-describedby="kit-guide-label">
            <Upload className="h-4 w-4" aria-hidden /> Upload brand guide
          </button>
        )}
        <input ref={guideInput} type="file" accept={GUIDE_ACCEPT} className="hidden" onChange={(e) => pickGuide(e.target.files?.[0])} />
        <p className="mt-1.5 text-sm text-muted">PDF, image or text file, up to {GUIDE_MAX_MB} MB.</p>

        <label className="label mt-6" htmlFor="kit-notes">
          Or paste your brand guidelines <span className="font-normal text-muted">(optional)</span>
        </label>
        <textarea
          id="kit-notes"
          className="field min-h-[7rem]"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={GUIDE_TEXT_MAX}
          placeholder="How you sound, words you never use, your colors (like #1f6f6b) and fonts…"
          disabled={reading}
        />

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted">
            {guide || notes.trim()
              ? hasUrl
                ? 'Flaunt reads all of them. Your guide wins on voice, colors and fonts; your site fills in the rest.'
                : 'Add your website too, so Flaunt can pick up your logo and what you sell.'
              : 'Reading replaces the fields below. Nothing is saved until you press Save.'}
          </p>
          <button type="submit" disabled={!hasSource || reading} className="btn-soft shrink-0 !px-4 !py-3">
            {reading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
            {reading ? 'Reading…' : guide || notes.trim() ? 'Fill in my brand' : brand?.website_url ? 'Read it again' : 'Fill in from my site'}
          </button>
        </div>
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
        {!dirty && brand && (
          <button type="button" onClick={() => onStart(brand.id)} className="btn-ghost">
            Start a campaign with it
          </button>
        )}
        {dirty && !!draft.business_name?.trim() && (
          <button type="button" onClick={startUnsaved} disabled={saving} className="btn-ghost">
            Start without saving
          </button>
        )}
        <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="btn-press">
          {saving ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Check className="h-5 w-5" aria-hidden />} {dirty ? 'Save brand' : 'Saved'}
        </button>
      </div>
    </div>
  );
}
