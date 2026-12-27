// SPDX-License-Identifier: AGPL-3.0-only
import { isTouch } from '../ui/phone'

/** Phones' browsers cannot share the screen: no button that only fails (ADR 0164). */
export const canShareScreen = () =>
  !isTouch() || typeof navigator.mediaDevices?.getDisplayMedia === 'function'
