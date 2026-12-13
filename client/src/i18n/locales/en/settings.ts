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
    tones: {
      violet: 'Violet',
      ocean: 'Ocean',
      matcha: 'Matcha',
      peach: 'Peach',
      graphite: 'Graphite',
    },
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
  profile: {
    profile: 'Profile',
    yourPictureIsSeenBy:
      'Your picture is seen by your friends and by people in your communities and conversations. It is saved as a small 256×256 image; nothing else from the file (such as where a photo was taken) is kept.',
    howOthersSeeYou: 'How others see you',
    chooseAPictureFile: 'Choose a picture file.',
    thisFileIsTooLarge: 'This file is too large (at most 20 MB).',
    thisPictureCouldNotBe: 'This picture could not be opened.',
    couldNotSaveThePicture: 'Could not save the picture.',
    couldNotRemoveThePicture: 'Could not remove the picture.',
    savePicture: 'Save picture',
    cancel: 'Cancel',
    changePicture: 'Change picture',
    chooseAPicture: 'Choose a picture',
    removePicture: 'Remove picture',
    yourNewPictureDragIt:
      'Your new picture. Drag it, or use the arrow keys, to move it in the circle.',
    zoom: 'Zoom',
  },
}
