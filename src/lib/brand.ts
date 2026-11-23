import { useEffect, useState } from 'react';
import { invoke, type BriefInput } from '@/lib/campaigns';
import { supabase, supabaseConfigured } from '@/lib/supabase';

export const BRAND_BUCKET = 'brand-assets';
export const MAX_COLORS = 6;
export const MAX_AVOID = 12;

/** The owner's saved brand, kept on their profile. */
export type Brand = {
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
  brand_updated_at: string | null;
};

/** What reading a website gives back, before the owner saves it. */
export type ImportedBrand = {
  website_url: string;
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

export const EMPTY_BRAND: Brand = {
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
  brand_updated_at: null,
};

const COLUMNS = Object.keys(EMPTY_BRAND).join(', ');
const HEX = /^#[0-9a-f]{6}$/i;

async function currentUserId(): Promise<string | null> {
  if (!supabaseConfigured) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

// One shared copy, so the brief, the My brand page and the Flaunt check agree without asking the server each time.
let cached: { userId: string; brand: Brand } | null = null;
const listeners = new Set<(b: Brand | null) => void>();

function publish(brand: Brand | null) {
  listeners.forEach((fn) => fn(brand));
}

/** Loads the saved brand. Null when signed out, or when nothing has been saved yet. */
export async function loadBrand(force = false): Promise<Brand | null> {
  const userId = await currentUserId();
  if (!userId) return null;
  if (!force && cached?.userId === userId) return cached.brand;
  const { data, error } = await supabase.from('profiles').select(COLUMNS).eq('id', userId).maybeSingle();
  if (error) {
    // Most likely the brand columns don't exist yet; the rest of the app works without a brand.
    console.warn('Could not load the brand', error);
    return null;
  }
  const row = (data ?? {}) as unknown as Record<string, unknown>;
  const text = (k: keyof Brand) => (typeof row[k] === 'string' ? (row[k] as string) : null);
  const brand: Brand = {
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
    brand_updated_at: text('brand_updated_at'),
  };
  cached = { userId, brand };
  publish(brand);
  return brand;
}

/** Saves brand changes to the owner's profile. Removes the old logo file when it is replaced. */
export async function saveBrand(patch: Partial<Brand>): Promise<Brand> {
  const userId = await currentUserId();
  if (!userId) throw new Error('Sign in to save your brand.');
  const before = await loadBrand();
  const clean: Partial<Brand> = { ...patch, brand_updated_at: new Date().toISOString() };
  for (const key of ['website_url', 'business_name', 'business_brief', 'target_audience', 'default_tone', 'brand_voice'] as const) {
    if (key in clean) clean[key] = clean[key]?.trim() || null;
  }
  if (clean.words_avoid) clean.words_avoid = dedupe(clean.words_avoid).slice(0, MAX_AVOID);
  if (clean.brand_colors) clean.brand_colors = dedupe(clean.brand_colors.map((c) => c.toLowerCase()).filter((c) => HEX.test(c))).slice(0, MAX_COLORS);
  const { error } = await supabase.from('profiles').update(clean).eq('id', userId);
  if (error) {
    console.error(error);
    throw new Error("Couldn't save your brand. Check your connection and try again.");
  }
  if ('logo_path' in patch && before?.logo_path && before.logo_path !== patch.logo_path) {
    void supabase.storage.from(BRAND_BUCKET).remove([before.logo_path]);
  }
  const brand = { ...(before ?? EMPTY_BRAND), ...clean } as Brand;
  cached = { userId, brand };
  publish(brand);
  return brand;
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
  const data = await invoke<{ brand?: ImportedBrand }>({ task: 'import_brand', url });
  if (!data?.brand) throw new Error("Couldn't read that site. Try again, or fill the brief in yourself.");
  return data.brand;
}

/** What the AI knows about the business when it suggests colours or draws a logo. */
export type DesignContext = {
  business_name: string | null;
  business_brief: string | null;
  default_tone: string | null;
  brand_voice: string | null;
  brand_colors: string[];
};

export type SuggestedColor = { hex: string; name: string; why: string };

/** Suggests a five-colour palette that suits the business. Nothing changes until the owner takes it. */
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
  if (palette.length < 3) throw new Error("Couldn't suggest colours just now. Try again in a moment.");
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
export function brandFromImport(b: ImportedBrand): Partial<Brand> {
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

export function hasBrand(b: Brand | null): b is Brand {
  return !!b && !!(b.business_name || b.business_brief || b.brand_voice);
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

/** Words the owner never wants in their copy, for the Flaunt check. */
export function avoidWords(): string[] {
  return cached?.brand.words_avoid ?? [];
}

/** The saved brand, loaded once and kept in step with saves anywhere in the app. */
export function useBrand(enabled = true) {
  const [brand, setBrand] = useState<Brand | null>(cached?.brand ?? null);
  const [loading, setLoading] = useState(enabled && !cached);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    listeners.add(setBrand);
    loadBrand()
      .then((b) => active && setBrand(b))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
      listeners.delete(setBrand);
    };
  }, [enabled]);

  return { brand, loading };
}

/** Forget the cached brand, e.g. after signing out. */
export function clearBrandCache() {
  cached = null;
  publish(null);
}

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
