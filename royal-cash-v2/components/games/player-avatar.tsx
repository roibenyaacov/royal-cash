import { pickAvatarIndex } from '@/lib/display/avatar'
import { SHEEP_PHOTOS } from '@/lib/display/sheep-photos'

// ---------------------------------------------------------------------------
// PlayerAvatar — an uploaded photo if there is one, otherwise a sheep.
//
// The sheep are real photographs cropped tight on the face (see
// lib/display/sheep-photos.ts). The drawn sheep they replace only read as a
// silhouette at the 36px seat size; a photo of a face reads at any size.
//
// Which sheep is derived from the player id, so it is stable across reloads,
// devices and viewers. See lib/display/avatar.ts.
// ---------------------------------------------------------------------------

type PlayerAvatarProps = {
  /** Seed for picking the sheep. Stable per player. */
  playerId: string
  size?: number
  /** Dimmed + desaturated, for a player who has cashed out. */
  muted?: boolean
  /** An uploaded photo. Replaces the sheep entirely when present. */
  imageUrl?: string | null
  /** Used only as alt text for a photo. */
  name?: string
}

export function PlayerAvatar({
  playerId,
  size = 40,
  muted = false,
  imageUrl,
  name,
}: PlayerAvatarProps) {
  const mutedStyle = muted
    ? { opacity: 0.55, filter: 'grayscale(1)' as const }
    : undefined

  const sheep = SHEEP_PHOTOS[pickAvatarIndex(playerId, SHEEP_PHOTOS.length)]
  const src = imageUrl || sheep.src

  return (
    // A plain <img>: next/image would need every Supabase project host
    // registered in next.config, and buys nothing for a 256px avatar that
    // is already resized before upload. It also keeps the static export
    // used by the iOS shell simple.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={imageUrl ? (name ?? '') : ''}
      aria-hidden={imageUrl ? undefined : true}
      width={size}
      height={size}
      draggable={false}
      loading="lazy"
      decoding="async"
      className="rounded-full object-cover shrink-0 bg-surface-elevated"
      style={{ width: size, height: size, ...mutedStyle }}
    />
  )
}
