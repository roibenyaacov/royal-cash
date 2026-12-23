'use client'

import { useEffect } from 'react'
import { rememberHomeGroup } from './group-chips'

/** The group being used is the one the home opens on next. */
export function RememberGroup({ groupId }: { groupId: string }) {
  useEffect(() => rememberHomeGroup(groupId), [groupId])
  return null
}
