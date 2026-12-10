import { useEffect, useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { useToast } from '@/components/Toast';
import {
  OVERLAY_MAX_CHARS,
  OVERLAY_POSITIONS,
  OVERLAY_STYLES,
  renderTextOverlay,
  type OverlayPosition,
  type OverlayStyle,
} from '@/lib/overlay';

type TextOverlayPanelProps = {
  /** A link to the photo to put text on. */
  photoUrl: string;
  /** Words to start with, usually the post's hook. */
  startText: string;
  /** Receives the finished photo (with the text on it). Resolves once it is stored. */
  onSave: (photo: Blob) => Promise<void>;
  onClose: () => void;
  /** The biggest side, in pixels, of the saved photo. */
  maxSide: number;
};

/** "Add text": puts a few words on one photo and saves the result as a new photo next to the original. */
export default function TextOverlayPanel({ photoUrl, startText, onSave, onClose, maxSide }: TextOverlayPanelProps) {
  const toast = useToast();
  const [text, setText] = useState(startText.slice(0, OVERLAY_MAX_CHARS));
  const [position, setPosition] = useState<OverlayPosition>('bottom');
  const [style, setStyle] = useState<OverlayStyle>('dark');
  const [original, setOriginal] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(photoUrl)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('fetch failed'))))
      .then((b) => active && setOriginal(b))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [photoUrl]);

  useEffect(() => {
    if (!original) return;
    let active = true;
    let url: string | null = null;
    // A small copy keeps typing smooth; the saved photo is drawn at full size.
    renderTextOverlay(original, { text, position, style }, 720, 0.8)
      .then((b) => {
        if (!active) return;
        url = URL.createObjectURL(b);
        setPreview((old) => {
          if (old) URL.revokeObjectURL(old);
          return url;
        });
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [original, text, position, style]);

  useEffect(() => () => setPreview((old) => (old ? (URL.revokeObjectURL(old), null) : null)), []);

  async function handleSave() {
    if (!original || !text.trim()) return;
    setSaving(true);
    try {
      await onSave(await renderTextOverlay(original, { text, position, style }, maxSide));
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't save that photo. Try again.", 'error');
    } finally {
      setSaving(false);
    }
  }

  const seg = <T extends string>(items: { id: T; label: string }[], value: T, set: (v: T) => void, label: string) => (
    <div className="seg flex w-fit" role="group" aria-label={label}>
      {items.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => set(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="mt-3 rounded-2xl border-2 border-line p-3" role="group" aria-label="Add text to a photo">
      <div className="flex items-center justify-between">
        <span className="font-bold">Add text to this photo</span>
        <button type="button" onClick={onClose} aria-label="Close add text" className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-blush">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <label className="label mt-2" htmlFor="overlay-text">
        Words on the picture
      </label>
      <textarea
        id="overlay-text"
        rows={2}
        maxLength={OVERLAY_MAX_CHARS}
        className="field"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="A few words read best on a phone"
      />
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        {seg(OVERLAY_POSITIONS, position, setPosition, 'Where the text goes')}
        {seg(OVERLAY_STYLES, style, setStyle, 'Text style')}
      </div>
      <div className="mt-3 flex min-h-24 items-center justify-center rounded-xl bg-blush p-2">
        {failed ? (
          <p className="text-sm text-muted">Couldn&apos;t open this photo to add text. Try again in a moment.</p>
        ) : preview ? (
          <img src={preview} alt="Preview of the photo with your text on it" className="max-h-72 rounded-lg" />
        ) : (
          <Loader2 className="h-5 w-5 animate-spin text-teal" aria-label="Loading preview" />
        )}
      </div>
      <p className="mt-2 text-xs text-muted">Saved as a new photo next to this one, so the original stays as it was.</p>
      <button type="button" onClick={handleSave} disabled={saving || !original || !text.trim() || failed} className="btn-press btn-sm mt-2">
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" strokeWidth={3} aria-hidden />} Save with text
      </button>
    </div>
  );
}
