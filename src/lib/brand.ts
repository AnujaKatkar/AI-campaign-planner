import { createContext, useContext, useEffect, useState } from 'react';
import { invoke, type BriefInput } from '@/lib/campaigns';
import { supabase, supabaseConfigured } from '@/lib/supabase';

export const BRAND_BUCKET = 'brand-assets';
export const MAX_COLORS = 6;
export const MAX_AVOID = 12;

/** The editable parts of a brand. */
export type BrandData = {
  website_url: string | null;
  business_name: string | null;
  business_brief: string | null;
  target_audience: string | null;
  default_tone: string | null;
  brand_voice: string | null;
  words_avoid: string[];
  brand_colors: string[];
  brand_fonts: string[];
  logo_path: string | null;
};

/** One of the owner's saved brands. */
export type Brand = BrandData & { id: string };

/** What reading a website or brand guide gives back, before the owner saves it. */
export type ImportedBrand = {
  website_url: string | null;
  business_name: string;
  business_brief: string;
  target_audience: string;
  offer: string | null;
  tone: string;
  brand_voice: string;
  words_avoid: string[];
  brand_colors: string[];
  brand_fonts: string[];
  logo_path: string | null;
};

export const EMPTY_BRAND: BrandData = {
  website_url: null,
  business_name: null,
  business_brief: null,
  target_audience: null,
  default_tone: null,
  brand_voice: null,
  words_avoid: [],
  brand_colors: [],
  brand_fonts: [],
  logo_path: null,
};

const COLUMNS = ['id', ...Object.keys(EMPTY_BRAND)].join(', ');
const HEX = /^#[0-9a-f]{6}$/i;

async function currentUserId(): Promise<string | null> {
  if (!supabaseConfigured) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

// One shared copy, so the brief, the My brand page and a campaign agree without asking the server each time.
let cached: { userId: string; brands: Brand[] } | null = null;
const listeners = new Set<(brands: Brand[]) => void>();

function publish(brands: Brand[]) {
  listeners.forEach((fn) => fn(brands));
}

function toBrand(row: Record<string, unknown>): Brand {
  const text = (k: keyof Brand) => (typeof row[k] === 'string' ? (row[k] as string) : null);
  return {
    id: String(row.id),
    website_url: text('website_url'),
    business_name: text('business_name'),
    business_brief: text('business_brief'),
    target_audience: text('target_audience'),
    default_tone: text('default_tone'),
    brand_voice: text('brand_voice'),
    words_avoid: list(row.words_avoid),
    brand_colors: list(row.brand_colors).filter((c) => HEX.test(c)),
    brand_fonts: list(row.brand_fonts),
    logo_path: text('logo_path'),
  };
}

/** Loads the owner's saved brands, oldest first. Empty when signed out. */
export async function loadBrands(): Promise<Brand[]> {
  const userId = await currentUserId();
  if (!userId) return [];
  if (cached?.userId === userId) return cached.brands;
  const { data, error } = await supabase.from('brands').select(COLUMNS).eq('user_id', userId).order('created_at');
  if (error) {
    console.warn('Could not load the brands', error);
    throw new Error("Couldn't load your brands. Check your connection and try again.");
  }
  const brands = ((data ?? []) as unknown as Record<string, unknown>[]).map(toBrand);
  cached = { userId, brands };
  publish(brands);
  return brands;
}

/** Saves a brand: a new one when `id` is null, otherwise changes to that brand. Removes the old logo file when it is replaced. */
export async function saveBrand(id: string | null, patch: Partial<BrandData>): Promise<Brand> {
  const userId = await currentUserId();
  if (!userId) throw new Error('Sign in to save your brand.');
  const brands = await loadBrands();
  const before = brands.find((b) => b.id === id);
  const clean: Partial<BrandData> = { ...patch };
  for (const key of ['website_url', 'business_name', 'business_brief', 'target_audience', 'default_tone', 'brand_voice'] as const) {
    if (key in clean) clean[key] = clean[key]?.trim() || null;
  }
  if (clean.words_avoid) clean.words_avoid = dedupe(clean.words_avoid).slice(0, MAX_AVOID);
  if (clean.brand_colors) clean.brand_colors = dedupe(clean.brand_colors.map((c) => c.toLowerCase()).filter((c) => HEX.test(c))).slice(0, MAX_COLORS);
  const table = supabase.from('brands');
  const { data, error } = await (id
    ? table.update({ ...clean, updated_at: new Date().toISOString() }).eq('id', id)
    : table.insert({ ...clean, user_id: userId })
  )
    .select(COLUMNS)
    .single();
  if (error || !data) {
    console.error(error);
    throw new Error("Couldn't save your brand. Check your connection and try again.");
  }
  if (before?.logo_path && 'logo_path' in patch && before.logo_path !== patch.logo_path) {
    void supabase.storage.from(BRAND_BUCKET).remove([before.logo_path]);
  }
  const brand = toBrand(data as unknown as Record<string, unknown>);
  cached = { userId, brands: before ? brands.map((b) => (b.id === brand.id ? brand : b)) : [...brands, brand] };
  publish(cached.brands);
  return brand;
}

/** Deletes a brand and its logo. Campaigns made with it stay, but no longer follow a brand. */
export async function deleteBrand(brand: Brand): Promise<void> {
  const { error } = await supabase.from('brands').delete().eq('id', brand.id);
  if (error) {
    console.error(error);
    throw new Error("Couldn't delete that brand. Check your connection and try again.");
  }
  if (brand.logo_path) void supabase.storage.from(BRAND_BUCKET).remove([brand.logo_path]);
  if (cached) cached = { ...cached, brands: cached.brands.filter((b) => b.id !== brand.id) };
  publish(cached?.brands ?? []);
}

function dedupe(values: string[]): string[] {
  const seen = new Set<string>();
  return values
    .map((v) => v.trim())
    .filter((v) => {
      const key = v.toLowerCase();
      if (!v || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** Reads the owner's website and suggests a brand. Nothing is saved until they choose to. */
export async function importBrandFromWebsite(url: string): Promise<ImportedBrand> {
  return importBrandFrom({ url });
}

export const GUIDE_ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp,text/plain,text/markdown,.md,.txt';
export const GUIDE_MAX_MB = 8;
export const GUIDE_TEXT_MAX = 30_000;

export type BrandSources = {
  url?: string;
  /** Notes the owner pasted, such as their brand guidelines. */
  notes?: string;
  /** An uploaded brand guide: a PDF, an image, or a plain text file. */
  guide?: File | null;
};

const readAs = (file: File, how: 'text' | 'dataUrl') =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(`Couldn't open ${file.name}. Try another copy, or paste its text instead.`));
    if (how === 'text') reader.readAsText(file);
    else reader.readAsDataURL(file);
  });

export function isTextGuide(file: File) {
  return file.type.startsWith('text/') || /\.(md|txt)$/i.test(file.name);
}

/** Checks a brand guide before it is read. Returns a message the owner can act on, or null when it's fine. */
export function guideProblem(file: File): string | null {
  const ok = isTextGuide(file) || ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(file.type);
  if (!ok) return 'Upload your brand guide as a PDF, an image (PNG, JPEG, WebP) or a text file, or paste its text below.';
  if (file.size > GUIDE_MAX_MB * 1024 * 1024) return `That file is over ${GUIDE_MAX_MB} MB. Upload a smaller copy, or paste its text below.`;
  return null;
}

/** Suggests a brand from any mix of a website, an uploaded brand guide and pasted notes. Nothing is saved until the owner chooses to. */
export async function importBrandFrom(sources: BrandSources): Promise<ImportedBrand> {
  const body: Record<string, unknown> = { task: 'import_brand' };
  if (sources.url?.trim()) body.url = sources.url.trim();
  const notes: string[] = [];
  if (sources.notes?.trim()) notes.push(sources.notes.trim());
  if (sources.guide) {
    const problem = guideProblem(sources.guide);
    if (problem) throw new Error(problem);
    if (isTextGuide(sources.guide)) {
      // Text files go in as notes, so the AI reads them the same way as pasted text.
      const text = (await readAs(sources.guide, 'text')).trim();
      if (text) notes.push(`From ${sources.guide.name}:\n${text}`);
    } else {
      body.guide_file = { name: sources.guide.name, type: sources.guide.type, data: await readAs(sources.guide, 'dataUrl') };
    }
  }
  if (notes.length) body.guide_text = notes.join('\n\n').slice(0, GUIDE_TEXT_MAX);
  if (!body.url && !body.guide_text && !body.guide_file) throw new Error('Add your website, a brand guide, or some notes about your brand first.');
  const data = await invoke<{ brand?: ImportedBrand }>(body);
  if (!data?.brand) throw new Error("Couldn't read your brand. Try again, or fill the fields in yourself.");
  return data.brand;
}

/** What the AI knows about the business when it suggests colors or draws a logo. */
export type DesignContext = {
  business_name: string | null;
  business_brief: string | null;
  default_tone: string | null;
  brand_voice: string | null;
  brand_colors: string[];
};

export type SuggestedColor = { hex: string; name: string; why: string };

/** Suggests a five-color palette that suits the business. Nothing changes until the owner takes it. */
export async function suggestPalette(ctx: DesignContext): Promise<SuggestedColor[]> {
  const data = await invoke<{ palette?: SuggestedColor[] }>({
    task: 'suggest_palette',
    business_name: ctx.business_name ?? '',
    business_brief: ctx.business_brief ?? '',
    tone: ctx.default_tone ?? '',
    brand_voice: ctx.brand_voice ?? '',
    colors: ctx.brand_colors,
  });
  const palette = (data?.palette ?? []).filter((c) => HEX.test(c.hex));
  if (palette.length < 3) throw new Error("Couldn't suggest colors just now. Try again in a moment.");
  return palette;
}

/** Draws two logo options as image links. Nothing is stored until the owner picks one. */
export async function generateLogoOptions(ctx: DesignContext, instruction?: string): Promise<string[]> {
  const data = await invoke<{ logos?: string[] }>({
    task: 'generate_logo',
    business_name: ctx.business_name ?? '',
    business_brief: ctx.business_brief ?? '',
    tone: ctx.default_tone ?? '',
    colors: ctx.brand_colors,
    instruction: instruction?.trim() || undefined,
  });
  const logos = (data?.logos ?? []).filter((l) => typeof l === 'string' && l.startsWith('data:image/'));
  if (logos.length === 0) throw new Error("The logo maker came back empty. Try again in a moment.");
  return logos;
}

/** Turns a picked logo option into a file, so it goes through the same resize and upload as a logo the owner uploads. */
export async function logoOptionToFile(dataUrl: string): Promise<File> {
  const blob = await (await fetch(dataUrl)).blob();
  return new File([blob], 'logo.jpg', { type: blob.type || 'image/jpeg' });
}

/** Turns an imported website into brand fields ready to save. */
export function brandFromImport(b: ImportedBrand): Partial<BrandData> {
  return {
    website_url: b.website_url,
    business_name: b.business_name,
    business_brief: b.business_brief,
    target_audience: b.target_audience,
    default_tone: b.tone,
    brand_voice: b.brand_voice,
    words_avoid: b.words_avoid,
    brand_colors: b.brand_colors,
    brand_fonts: b.brand_fonts,
    logo_path: b.logo_path,
  };
}

export function brandName(b: Brand): string {
  return b.business_name?.trim() || 'Unnamed brand';
}

/** The brief answers a saved brand can fill in. */
export function briefFromBrand(b: Brand): Partial<BriefInput> {
  const out: Partial<BriefInput> = {};
  if (b.business_name) out.business_name = b.business_name;
  if (b.business_brief) out.business_brief = b.business_brief;
  if (b.target_audience) out.target_audience = b.target_audience;
  if (b.default_tone) out.tone = b.default_tone;
  return out;
}

/** The saved brands, loaded once and kept in step with saves anywhere in the app. */
export function useBrands(enabled = true) {
  const [brands, setBrands] = useState<Brand[]>(cached?.brands ?? []);
  const [loading, setLoading] = useState(enabled && !cached);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    listeners.add(setBrands);
    loadBrands()
      .then((b) => active && setBrands(b))
      .catch((err: unknown) => active && setError(err instanceof Error ? err.message : "Couldn't load your brands."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
      listeners.delete(setBrands);
    };
  }, [enabled]);

  return { brands, loading, error };
}

/** Forget the cached brands, e.g. after signing out. */
export function clearBrandCache() {
  cached = null;
  publish([]);
}

/** Words the open campaign's brand never wants in its copy, for the Flaunt check. */
const AvoidWordsContext = createContext<string[]>([]);
export const AvoidWordsProvider = AvoidWordsContext.Provider;
export const useAvoidWords = () => useContext(AvoidWordsContext);

/** Shrinks a logo to at most 512px and keeps its transparency, then stores it in the owner's brand folder. */
export async function uploadLogo(file: File): Promise<string> {
  const userId = await currentUserId();
  if (!userId) throw new Error('Sign in to add your logo.');
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Pick a PNG, JPEG or WebP image for your logo.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`Couldn't open ${file.name}. Try a PNG instead.`);
  }
  const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(`Couldn't prepare ${file.name}.`))), 'image/png'),
  );
  // The first folder must be the user's id: the storage policies only allow files there.
  const path = `${userId}/logo-${crypto.randomUUID()}.png`;
  const { error } = await supabase.storage.from(BRAND_BUCKET).upload(path, blob, { contentType: 'image/png' });
  if (error) {
    console.error(error);
    throw new Error("Couldn't upload your logo. Try again in a moment.");
  }
  return path;
}

const logoCache = new Map<string, { url: string; at: number }>();

/** A short-lived link the browser can show for a stored logo. */
export function useLogoUrl(path: string | null): string | null {
  const [url, setUrl] = useState<string | null>(() => (path ? (logoCache.get(path)?.url ?? null) : null));
  useEffect(() => {
    if (!path) {
      setUrl(null);
      return;
    }
    const hit = logoCache.get(path);
    if (hit && Date.now() - hit.at < 50 * 60 * 1000) {
      setUrl(hit.url);
      return;
    }
    let active = true;
    supabase.storage
      .from(BRAND_BUCKET)
      .createSignedUrl(path, 3600)
      .then(({ data }) => {
        if (!data?.signedUrl) return;
        logoCache.set(path, { url: data.signedUrl, at: Date.now() });
        if (active) setUrl(data.signedUrl);
      });
    return () => {
      active = false;
    };
  }, [path]);
  return url;
}
