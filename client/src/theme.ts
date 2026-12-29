// SPDX-License-Identifier: AGPL-3.0-only
/** The look chosen on this device (themeNow.ts), for the settings to show and change. */
import { useSyncExternalStore } from 'react'
import { chosen, subscribe } from './themeNow'

export * from './themeNow'

export const useThemeChoice = () => useSyncExternalStore(subscribe, () => chosen().choice)
export const useTone = () => useSyncExternalStore(subscribe, () => chosen().tone)
export const useTextSize = () => useSyncExternalStore(subscribe, () => chosen().textSize)
export const useMessageLayout = () => useSyncExternalStore(subscribe, () => chosen().messageLayout)
