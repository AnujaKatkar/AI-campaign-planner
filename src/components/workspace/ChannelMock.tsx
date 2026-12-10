import type { ReactNode } from 'react';
import { Bookmark, Heart, MessageCircle, Send, ThumbsUp } from 'lucide-react';
import { CUT_AT, GOOGLE_DESCRIPTION, GOOGLE_HEADLINE, type MockItem } from '@/lib/previewLimits';

type ChannelMockProps = {
  channel: string;
  businessName: string;
  item: MockItem;
  /** Hook, text and call to action joined the way they are posted. */
  caption: string;
  /** The post's photos, already shaped for this channel; null when there are none. */
  media: ReactNode | null;
  /** What to show in place of a photo when there isn't one. */
  placeholder: ReactNode;
};

function cut(text: string, max: number): { shown: string; cut: boolean } {
  if (text.length <= max) return { shown: text, cut: false };
  return { shown: text.slice(0, max).trimEnd(), cut: true };
}

const initial = (name: string) => name.trim().charAt(0).toUpperCase() || 'F';
const handle = (name: string) => `@${name.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'yourbusiness'}`;
const domain = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'yourbusiness'}.com`;

function Avatar({ name, small = false }: { name: string; small?: boolean }) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-rose font-display font-extrabold text-on-rose ${small ? 'h-8 w-8 text-sm' : 'h-10 w-10'}`}
    >
      {initial(name)}
    </span>
  );
}

/** A look at the post the way its channel shows it. Photos and caption come from the parent so every channel shares them. */
export default function ChannelMock({ channel, businessName, item, caption, media, placeholder }: ChannelMockProps) {
  const name = businessName.trim() || 'Your business';

  if (channel === 'tiktok') {
    const { shown, cut: more } = cut(caption, CUT_AT.tiktok);
    return (
      <div className="relative bg-black text-white">
        {media ?? <div className="flex aspect-[9/16] max-h-[420px] items-center justify-center px-6 text-center text-sm text-white/70">{placeholder}</div>}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-4 pt-12 text-sm">
          <p className="font-bold">{handle(name)}</p>
          <p className="mt-1 whitespace-pre-line">
            {caption ? shown : 'Write the hook and post text to see the caption here.'}
            {more && <span className="text-white/70">… more</span>}
          </p>
        </div>
        <div className="pointer-events-none absolute bottom-24 right-3 flex flex-col items-center gap-3 text-white/90" aria-hidden>
          <Heart className="h-6 w-6" />
          <MessageCircle className="h-6 w-6" />
          <Bookmark className="h-6 w-6" />
          <Send className="h-6 w-6" />
        </div>
      </div>
    );
  }

  if (channel === 'email') {
    const subject = item.title.trim() || 'Your subject line';
    const preview = (item.hook?.trim() || item.body?.trim() || '').slice(0, 90);
    const body = item.body?.trim() ?? '';
    return (
      <div>
        <div className="border-b border-line bg-blush/60 px-4 py-3">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">In their inbox</p>
          <div className="mt-2 flex items-center gap-3">
            <Avatar name={name} small />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{name}</p>
              <p className="truncate text-sm font-semibold">{subject}</p>
              <p className="truncate text-xs text-muted">{preview || 'The first words of your email show here.'}</p>
            </div>
          </div>
        </div>
        <div className="px-4 py-4">
          {media ?? placeholder}
          {item.hook?.trim() && <h3 className="mt-4 font-display text-xl font-extrabold leading-snug">{item.hook.trim()}</h3>}
          <p className="mt-2 whitespace-pre-line text-sm">{body || <span className="text-muted">Write the post text to see the email here.</span>}</p>
          {item.cta?.trim() && (
            <span className="mt-4 inline-block rounded-full bg-rose px-5 py-2 text-sm font-bold text-on-rose">{item.cta.trim()}</span>
          )}
        </div>
      </div>
    );
  }

  if (channel === 'google') {
    const headline = item.title.trim() || 'Your headline';
    const description = item.body?.trim() || item.hook?.trim() || 'Your ad text shows here.';
    const h = cut(headline, GOOGLE_HEADLINE);
    const d = cut(description, GOOGLE_DESCRIPTION);
    return (
      <div className="px-4 py-4">
        <p className="text-xs text-muted">
          <span className="font-bold text-ink">Sponsored</span> · {domain(name)}
        </p>
        <p className="mt-1 text-lg font-semibold leading-snug text-teal">
          {h.shown}
          {h.cut && '…'}
        </p>
        <p className="mt-1 text-sm">
          {d.shown}
          {d.cut && '…'}
        </p>
        {item.cta?.trim() && <p className="mt-2 text-sm font-semibold text-teal">{item.cta.trim()}</p>}
      </div>
    );
  }

  if (channel === 'blog') {
    const paragraphs = (item.body?.trim() ?? '').split(/\n{2,}|\n/).filter(Boolean);
    return (
      <div>
        {media ?? <div className="pt-4">{placeholder}</div>}
        <div className="px-4 py-4">
          <h3 className="font-display text-2xl font-extrabold leading-tight">{item.title.trim() || 'Your post title'}</h3>
          <p className="mt-1 text-xs text-muted">By {name}</p>
          {item.hook?.trim() && <p className="mt-3 text-base font-semibold italic">{item.hook.trim()}</p>}
          {paragraphs.length ? (
            paragraphs.map((p, i) => (
              <p key={i} className="mt-3 text-sm">
                {p}
              </p>
            ))
          ) : (
            <p className="mt-3 text-sm text-muted">Write the post text to see the article here.</p>
          )}
          {item.cta?.trim() && <p className="mt-4 text-sm font-bold text-teal underline underline-offset-4">{item.cta.trim()} →</p>}
        </div>
      </div>
    );
  }

  if (channel === 'facebook' || channel === 'linkedin') {
    const linkedin = channel === 'linkedin';
    const { shown, cut: more } = cut(caption, CUT_AT[channel]);
    return (
      <div>
        <div className="flex items-center gap-3 px-4 py-3">
          <Avatar name={name} />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{name}</p>
            <p className="text-xs text-muted">{linkedin ? 'Just now' : 'Just now · Public'}</p>
          </div>
        </div>
        <p className="whitespace-pre-line px-4 pb-3 text-sm">
          {caption ? shown : <span className="text-muted">Write the hook and post text to see the post here.</span>}
          {more && <span className="font-semibold text-muted">… {linkedin ? 'see more' : 'See more'}</span>}
        </p>
        {media ?? <div className="pb-3">{placeholder}</div>}
        <div className="flex items-center justify-around border-t border-line px-4 py-2 text-xs font-semibold text-muted" aria-hidden>
          <span className="inline-flex items-center gap-1.5">
            <ThumbsUp className="h-4 w-4" /> Like
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MessageCircle className="h-4 w-4" /> Comment
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Send className="h-4 w-4" /> {linkedin ? 'Send' : 'Share'}
          </span>
        </div>
      </div>
    );
  }

  // Instagram, and the fallback for any channel added later.
  const { shown, cut: more } = cut(caption, CUT_AT.instagram);
  return (
    <div>
      <div className="flex items-center gap-2 px-4 py-3">
        <Avatar name={name} small />
        <span className="text-sm font-bold">{name}</span>
        <span className="ml-auto text-xs text-muted">Instagram</span>
      </div>
      {media ?? placeholder}
      <div className="flex items-center gap-4 px-4 pt-3 text-ink" aria-hidden>
        <Heart className="h-5 w-5" />
        <MessageCircle className="h-5 w-5" />
        <Send className="h-5 w-5" />
        <Bookmark className="ml-auto h-5 w-5" />
      </div>
      <p className="whitespace-pre-line px-4 pb-4 pt-2 text-sm">
        {caption ? (
          <>
            <span className="font-bold">{name}</span> {shown}
            {more && <span className="text-muted">… more</span>}
          </>
        ) : (
          <span className="text-muted">Write the hook and post text to see the caption here.</span>
        )}
      </p>
    </div>
  );
}
