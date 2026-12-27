// SPDX-License-Identifier: AGPL-3.0-only
/** Whether the window is so narrow that what is on the right lies over the page. */
export const narrow = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1000px)').matches
