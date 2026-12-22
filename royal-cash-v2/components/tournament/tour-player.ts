import type { Player } from '@/lib/domain/types'

/** What the tournament screens need to know about a person. */
export type TourPlayer = {
  id: string
  name: string
  avatarSeed: string
  imageUrl: string | null
  userId: string | null
}

export const toTourPlayer = (p: Player): TourPlayer => ({
  id: p.id,
  name: p.display_name,
  avatarSeed: p.linked_user_id ?? p.id,
  imageUrl: p.avatar_url ?? null,
  userId: p.linked_user_id ?? null,
})
