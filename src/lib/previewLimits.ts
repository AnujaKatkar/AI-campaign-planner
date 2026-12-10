import type { CalendarItem } from '@/lib/campaigns';

export type MockItem = Pick<CalendarItem, 'title' | 'hook' | 'body' | 'cta'>;

/** Where each feed cuts a post off behind its "more" link, in characters. */
export const CUT_AT: Record<string, number> = { instagram: 125, facebook: 480, linkedin: 210, tiktok: 100 };
export const GOOGLE_HEADLINE = 30;
export const GOOGLE_DESCRIPTION = 90;

/** A short note under the preview about how this channel will show the post, or null when there is nothing to say. */
export function previewHint(channel: string, item: MockItem, caption: string): string | null {
  if (channel === 'google') {
    const title = item.title.trim().length;
    const text = (item.body?.trim() ?? '').length;
    const over: string[] = [];
    if (title > GOOGLE_HEADLINE) over.push(`headline is ${title} of ${GOOGLE_HEADLINE} characters`);
    if (text > GOOGLE_DESCRIPTION) over.push(`description is ${text} of ${GOOGLE_DESCRIPTION}`);
    return over.length ? `Google will cut this off: the ${over.join(' and the ')}.` : 'Google search ads show text only, no photo.';
  }
  const limit = CUT_AT[channel];
  if (limit && caption.length > limit) {
    const name = channel === 'instagram' ? 'Instagram' : channel === 'facebook' ? 'Facebook' : channel === 'linkedin' ? 'LinkedIn' : 'TikTok';
    return `${name} shows the first ${limit} characters, then a “more” link. Yours is ${caption.length}.`;
  }
  return null;
}
