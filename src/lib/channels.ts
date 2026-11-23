export type ChannelMeta = { label: string; color: string };

export const CHANNEL_META: Record<string, ChannelMeta> = {
  instagram: { label: 'Instagram', color: '#D6286A' },
  tiktok: { label: 'TikTok', color: '#00807A' },
  linkedin: { label: 'LinkedIn', color: '#2D6CDF' },
  email: { label: 'Email', color: '#B85A00' },
  facebook: { label: 'Facebook', color: '#4A5FE0' },
  google: { label: 'Google Ads', color: '#22813D' },
  blog: { label: 'Blog', color: '#8A5A3C' },
};

export function channelMeta(channel: string): ChannelMeta {
  return CHANNEL_META[channel] ?? { label: channel, color: '#2B1D16' };
}

/** Every channel a post goes out on: its main channel first, then any extras. */
export function channelsOf(item: { channel: string; also_on?: string[] | null }): string[] {
  return [...new Set([item.channel, ...(Array.isArray(item.also_on) ? item.also_on : [])])];
}

export type AssetSize = { width: number; height: number; name: string };

/** The image size each channel's feed shows best. Photos are cropped from the center to fit. */
export const ASSET_SIZES: Record<string, AssetSize> = {
  instagram: { width: 1080, height: 1350, name: 'Portrait 4:5' },
  tiktok: { width: 1080, height: 1920, name: 'Full screen 9:16' },
  linkedin: { width: 1200, height: 1200, name: 'Square 1:1' },
  facebook: { width: 1080, height: 1350, name: 'Portrait 4:5' },
  email: { width: 1200, height: 600, name: 'Banner 2:1' },
  google: { width: 1200, height: 628, name: 'Landscape 1.91:1' },
  blog: { width: 1200, height: 630, name: 'Landscape 1.91:1' },
};

export function assetSizeFor(channel: string): AssetSize {
  return ASSET_SIZES[channel] ?? { width: 1080, height: 1080, name: 'Square 1:1' };
}
