// SPDX-License-Identifier: AGPL-3.0-only
/** The settings window (ADR 0016, ADR 0084). */
export default {
  title: 'Settings',
  sections: {
    profile: 'Profile',
    voice: 'Voice and video',
    notifications: 'Notifications',
    privacy: 'Username and privacy',
    identity: 'Call identity',
    appearance: 'Appearance',
    language: 'Language',
    shortcuts: 'Keyboard shortcuts',
    security: 'Security',
    account: 'Account',
    about: 'About',
  },
  voiceDevice: 'These settings belong to this device and browser.',
  shortcutsHint: 'They work while the app is in front. Press {{keys}} anywhere to see them.',
  appearance: {
    theme: 'Theme',
    system: 'Follow the system',
    light: 'Light',
    dark: 'Dark',
    colour: 'Colour',
    tones: { violet: 'Violet', ocean: 'Ocean', matcha: 'Matcha', peach: 'Peach' },
    colourHint: 'Each colour has a light and a dark version, picked by the theme.',
    motion: 'Motion',
    playGifs: 'Play GIFs automatically',
    gifsHint:
      'GIFs also stay still when your system asks for less motion or this window is in the background. Point at one to play it.',
  },
  language: {
    hint: 'The app speaks this language on every device you sign in on.',
    failed: 'Could not save the language. It is used on this device for now.',
  },
}
