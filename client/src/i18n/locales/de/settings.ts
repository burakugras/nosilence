// SPDX-License-Identifier: AGPL-3.0-only
export default {
  title: 'Einstellungen',
  sections: {
    profile: 'Profil',
    voice: 'Audio und Video',
    notifications: 'Benachrichtigungen',
    privacy: 'Benutzername und Privatsphäre',
    identity: 'Anrufidentität',
    appearance: 'Darstellung',
    language: 'Sprache',
    shortcuts: 'Tastenkürzel',
    security: 'Sicherheit',
    account: 'Konto',
    about: 'Über',
  },
  voiceDevice: 'Diese Einstellungen gelten für dieses Gerät und diesen Browser.',
  shortcutsHint:
    'Sie funktionieren, solange die App im Vordergrund ist. Drücke überall {{keys}}, um sie zu sehen.',
  appearance: {
    theme: 'Design',
    system: 'Wie das System',
    light: 'Hell',
    dark: 'Dunkel',
    colour: 'Farbe',
    tones: { violet: 'Violett', ocean: 'Ozean', matcha: 'Matcha', peach: 'Pfirsich' },
    colourHint: 'Jede Farbe hat eine helle und eine dunkle Version, je nach Design.',
    motion: 'Bewegung',
    playGifs: 'GIFs automatisch abspielen',
    gifsHint:
      'GIFs bleiben auch still, wenn dein System weniger Bewegung wünscht oder dieses Fenster im Hintergrund ist. Zeige auf ein GIF, um es abzuspielen.',
  },
  language: {
    hint: 'Die App spricht diese Sprache auf jedem Gerät, auf dem du angemeldet bist.',
    failed: 'Die Sprache konnte nicht gespeichert werden. Vorerst gilt sie nur auf diesem Gerät.',
  },
}
