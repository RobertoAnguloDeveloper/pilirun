import type { Character, Preferences, LevelProgress } from './types';
import { CHARACTERS, TRACKS } from './worlds';
export const luma: Character = {
  id: 'guide-luma',
  name: 'Luma',
  color: '#ffe69c',
  image: '/assets/luma.svg',
};
export const chapters = [
  [
    'Bosque Susurro',
    'El salto de la luz',
    'Una luz intenta saltar contigo. ¡Salta cuando veas la flecha!',
    'Bajo las ramas alguien estornuda. Deslízate para encontrarlo.',
    'Un salto de respuesta enciende el bosque. Unas huellas doradas continúan en la arena.',
  ],
  [
    'Dunas del Sol',
    'Huellas en el aire',
    'Las huellas flotan sobre la arena. Salta dos veces para seguirlas.',
    'Tu aliado encuentra un oasis donde ya es de noche. Sigue las monedas.',
    'El viento borra el camino. En el reflejo del agua falta una estrella.',
  ],
  [
    'Valle Lunar',
    'La estrella perdida',
    'En cada salto despierta una estrella.',
    'Sigue las sombras de tus amigos. Salta y deslízate.',
    'El cielo dibuja un recuerdo. ¡Fue nuestra pequeña luz quien apagó los seis mundos! ¿Por qué?',
  ],
  [
    'Metrópolis Neón',
    'Un mensaje en las alturas',
    'Rebota sobre los resortes hasta las antenas.',
    'Las pantallas repiten tu primer salto. Sigue sus destellos.',
    'Una grabación revela la verdad. La luz oscureció la ciudad para guiar a los guardianes lejos del volcán.',
  ],
  [
    'Cumbres Celestes',
    'El precio del rescate',
    'Sigue las balizas sobre el hielo.',
    'Desde cada cumbre alguien responde a tu salto.',
    'Para salvar a todos, nuestra amiga repartió su luz. Sin recuerdos, olvidó el camino a casa. ¡Iremos juntos!',
  ],
  [
    'Cráter Ígneo',
    'El salto de regreso',
    'Los guardianes iluminan el río de lava.',
    'Observa el ritmo de los géiseres antes de saltar.',
    'Saltas una vez. Desde los seis mundos te responden. Era el saludo de tu familia. La pequeña luz recuerda su hogar y vuelve a brillar contigo.',
  ],
];
export const roles = [
  'Protagonista',
  'Compañero de luz',
  'Aliado',
  ...chapters.map((c) => 'Guardián · ' + c[0]),
];
export function castFor(chars: Character[], p: Preferences) {
  const pick = (id?: string) => chars.find((c) => c.id === id);
  const hero = pick(p.characterId) ?? CHARACTERS[0];
  return roles.map((_, i) => {
    if (!i) return hero;
    const actor = pick(p.cast?.[i]) ?? (i === 1 ? luma : CHARACTERS[i % CHARACTERS.length]);
    return actor.id === hero.id ? CHARACTERS.find((c) => c.id !== hero.id)! : actor;
  });
}
export function completedChapters(progress: LevelProgress) {
  const first = TRACKS.findIndex((t) => !progress.completedLevelIds.includes(t.id));
  return Math.floor((first < 0 ? TRACKS.length : first) / 3);
}
