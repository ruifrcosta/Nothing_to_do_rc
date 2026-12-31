// Ícones das apps do NOTHING, em matriz de pontos. Gerados por scripts/icones-apps.py.
// Os ícones novos, de traço fino e animados, estão em ./hairline (HairIcon, HAIRLINE, hasHairline).
/* eslint-disable */
export { HairIcon, HAIRLINE, hasHairline, hairlineFor, appGlyphFor, type HairDef } from './hairline';
// Ícones temáticos das apps instaladas (Monocromático, Traço fino, Original e pacotes de ícones): ./themedIcons.
export { ICON_SHAPES, ICON_STYLES, iconPlate, setIconPrefs, useIconPrefs, useIconShape, useAppIconLook, type IconShape, type IconStyle } from './themedIcons';
export const MODULE_ICONS: Record<string, { base: number; accent: number }> = {
  assistant: { base: require('../../assets/icones/assistant.png'), accent: require('../../assets/icones/assistant-o.png') },
  audio: { base: require('../../assets/icones/audio.png'), accent: require('../../assets/icones/audio-o.png') },
  music: { base: require('../../assets/icones/music.png'), accent: require('../../assets/icones/music-o.png') },
  streaming: { base: require('../../assets/icones/streaming.png'), accent: require('../../assets/icones/streaming-o.png') },
  workout: { base: require('../../assets/icones/workout.png'), accent: require('../../assets/icones/workout-o.png') },
  reading: { base: require('../../assets/icones/reading.png'), accent: require('../../assets/icones/reading-o.png') },
  bible: { base: require('../../assets/icones/bible.png'), accent: require('../../assets/icones/bible-o.png') },
  maps: { base: require('../../assets/icones/maps.png'), accent: require('../../assets/icones/maps-o.png') },
  news: { base: require('../../assets/icones/news.png'), accent: require('../../assets/icones/news-o.png') },
  motivation: { base: require('../../assets/icones/motivation.png'), accent: require('../../assets/icones/motivation-o.png') },
  chat: { base: require('../../assets/icones/chat.png'), accent: require('../../assets/icones/chat-o.png') },
  ponto: { base: require('../../assets/icones/ponto.png'), accent: require('../../assets/icones/ponto-o.png') },
  browser: { base: require('../../assets/icones/browser.png'), accent: require('../../assets/icones/browser-o.png') },
  calendar: { base: require('../../assets/icones/calendar.png'), accent: require('../../assets/icones/calendar-o.png') },
  mail: { base: require('../../assets/icones/mail.png'), accent: require('../../assets/icones/mail-o.png') },
  catalog: { base: require('../../assets/icones/catalog.png'), accent: require('../../assets/icones/catalog-o.png') },
  central: { base: require('../../assets/icones/central.png'), accent: require('../../assets/icones/central-o.png') },
};
