// js/data.js
// Datenmodell für die WebAR "Schrumpf-Reise" (Verortungen / Mobile Displays).
// Reine Daten + Lookup-Helfer. Keine Abhängigkeiten, keine Seiteneffekte.
//
// These: "Das dokumentarische Bild wird heute von vornherein fürs Smartphone
// gebaut." Vergleichspaar:
//   - merz-trump  : 2026, fürs Display gebaut (bold "47", Clip-Geste, viral)
//   - migrant-mother: 1936, fürs Großformat gebaut (Detail, langsames Schauen)
//
// focal: {x,y} in 0..1 -> Bildausschnitt beim Cover-Crop (Gesicht nicht abschneiden).
// meta : foto-spezifische Chrome-Texte (Zeitung / Story / Feed / Push).

export const PHOTOS = [
  {
    id: 'merz-trump',
    label: 'Merz & Trump, G7 (2026)',
    src: 'assets/photos/merz-trump-g7.webp',
    credit: 'G7 Évian, Juni 2026',
    focal: { x: 0.5, y: 0.42 },
    meta: {
      outlet: 'DIE TAGESPRESSE',
      headline: '„Im selben Team"',
      sub: 'Beim G7-Gipfel überreicht Merz Trump ein Trikot mit der Nummer 47',
      date: 'Dienstag, 16. Juni 2026',
      handle: '@tagespresse',
      time: '2 Std.',
      caption: 'Der Gipfel-Moment, der heute alle Feeds füllt. #G7 #Presse',
      storyCaption: 'Gipfel-Moment in der Story',
      pushTitle: 'NEWS · Eilmeldung',
      pushBody: 'Merz überreicht Trump beim G7-Gipfel ein Trikot mit der …'
    }
  },
  {
    id: 'migrant-mother',
    label: 'Migrant Mother (Lange, 1936)',
    src: 'assets/photos/migrant-mother.jpg',
    credit: 'Dorothea Lange, 1936 (gemeinfrei)',
    focal: { x: 0.5, y: 0.34 },
    meta: {
      outlet: 'THE DAILY CHRONICLE',
      headline: 'Notjahre im Westen',
      sub: 'Wanderarbeiter zwischen Ernte und Elend — eine Reportage aus Kalifornien',
      date: 'März 1936',
      handle: '@bildarchiv',
      time: '88 J.',
      caption: 'Dorothea Lange: „Migrant Mother", Nipomo, Kalifornien, 1936.',
      storyCaption: 'Aus dem Bildarchiv',
      pushTitle: 'Bildarchiv',
      pushBody: 'Dorothea Lange, „Migrant Mother", Nipomo, Kalifornien, 1936 …'
    }
  }
];

export const DEVICES = [
  { id: 'poster', label: 'Großformat / Zeitung', aspect: 0.75, relScale: 1.0 },
  { id: 'laptop', label: 'Laptop', aspect: 1.6, relScale: 0.62 },
  { id: 'tablet', label: 'Tablet', aspect: 0.75, relScale: 0.42 },
  { id: 'phone', label: 'Smartphone', aspect: 0.4615, relScale: 0.26 },
  { id: 'watch', label: 'Smartwatch', aspect: 1.0, relScale: 0.22 }
];

export const CONTEXTS = [
  { id: 'newspaper', label: 'Zeitung' },
  { id: 'fullscreen', label: 'Vollbild' },
  { id: 'story', label: 'Story / Reel' },
  { id: 'feed', label: 'Newsfeed-Karte' },
  { id: 'push', label: 'Push / Sperrbildschirm' }
];

// Schrumpf-Reise: Print -> Laptop -> Story -> Feed -> Push. Loop am Ende (ar.js).
export const JOURNEY = [
  { deviceId: 'poster', contextId: 'newspaper' },
  { deviceId: 'laptop', contextId: 'fullscreen' },
  { deviceId: 'tablet', contextId: 'story' },
  { deviceId: 'phone', contextId: 'feed' },
  { deviceId: 'watch', contextId: 'push' }
];

export function getDevice(deviceId) {
  return DEVICES.find((d) => d.id === deviceId);
}
export function getContext(contextId) {
  return CONTEXTS.find((c) => c.id === contextId);
}
export function getPhoto(photoId) {
  return PHOTOS.find((p) => p.id === photoId);
}
