import type { Track, TrackItem, WorldId } from './types';

export const vistas: Record<WorldId, string> = {
  forest: '/assets/sunrise.webp',
  sunset: '/assets/sunset-vista.webp',
  night: '/assets/night-vista.webp',
  neon: '/assets/neon-vista.webp',
  alpine: '/assets/alpine-vista.webp',
  volcano: '/assets/volcano-vista.webp',
};

// Each phrase is a playable sequence. Spaces leave breathing room between phrases.
// J jump, S slide, H optional double jump, P spring, R spring with speed ring,
// D drone, G golem. A guardian closes the third course of each world.
const routes = [
  ['JJ JJJ JJ JJ', 'Sigue las monedas sobre las rocas.'],
  ['SS JS SSJ SJS JS', 'Pasa bajo las ramas para recoger la luz.'],
  ['JSJ SJS JJSS JSJS', 'Alterna saltos y deslizamientos. Reserva energía para el guardián.'],
  ['HJH JHJ HHJ HJH', 'Salta otra vez en el aire para alcanzar los cristales altos.'],
  ['SHJ HJS JSHH SHJS HJS', 'Elige entre la ruta alta y el refugio bajo las ramas.'],
  ['HJSS JHJS SHHJ HSSJ HJS', 'Busca la luz sobre las dunas antes del duelo.'],
  ['DJD DDS JDJD DJSJ DJ', 'Cuando veas un dron, deslízate por debajo.'],
  ['JDH SDJ HDDJ JDSH DHDJ JDS', 'En la penumbra, las monedas dibujan el camino.'],
  ['GDJ DJG JDGD DGJD JGDJ DJGJ', 'Salta a los gólems y esquiva los drones por abajo.'],
  ['PJ PJS RP JR PSJ R', 'Pisa los resortes sin saltar y atraviesa los aros.'],
  ['RJSD PJDR JDP RSJD PJR', 'Los aros aceleran la carrera. Mira la siguiente señal.'],
  ['DPJ RSD DJPR JSDR PDJS RJG', 'Enlaza los impulsos y guarda un ataque para el guardián.'],
  ['PHJ JPH HSP JHP JPH', 'Deja que el resorte te eleve. Busca las luces del hielo.'],
  ['HJS PHJ SHR JSHR JPHJ SHPJ', 'Usa el doble salto para cruzar las rutas altas.'],
  ['PRJ HDJ GSPJ JDRH PGDJ SHR', 'Domina los aros antes de alcanzar la cima.'],
  ['GJSD JGDJ SDGJ GJDS GJDJ SJG', 'Esquiva los gólems entre las columnas de fuego.'],
  ['RPJ GDPR JSGD RJD PGRS HJGD', 'Los resortes marcan el pulso del volcán.'],
  ['JSDG PHJS RDJG HSDP GDJR JGDS RPHG', 'Reúne las tres luces para entrar al último duelo con escudo.'],
] as const;

export function adventure(base: Track, index: number): Track {
  const [score, hint] = routes[index];
  const beats = [...score.replaceAll(' ', '')];
  const boss = index % 3 === 2 ? base.boss : undefined;
  const finish = base.length - (boss ? 1250 : 540);
  const start = 700;
  const weights = [...score].map(c => c === ' ' ? 0.32 : 'PR'.includes(c) ? 1.82 : 1);
  const unit = (finish - start) / weights.slice(0, -1).reduce((a,b)=>a+b,0);
  const items: TrackItem[] = [];
  const add = (kind: TrackItem['kind'], x: number, y?: number, crystal = false) =>
    items.push({ id: base.id + '-' + items.length, x, kind, y, ...(crystal ? { crystal } : {}) });
  const gems = new Set([1, Math.floor(beats.length / 2), beats.length - 1]);
  let cursor = start, beat = 0;
  for (const [i, c] of [...score].entries()) {
    const x = Math.round(cursor);
    cursor += unit * weights[i];
    if (c === ' ') continue;
    const crystal = gems.has(beat);
    const low = c === 'D' || c === 'S';
    const spring = c === 'P' || c === 'R';
    const kind = low ? (c === 'D' ? 'drone' : 'branch') : spring ? 'spring'
      : c === 'G' ? 'golem' : beat % 2 ? 'log' : 'rock';
    add(kind,x);
    if (c === 'H') items[items.length-1].doubleJump = true;
    if (spring) {
      add('coin',x+38,155);
      add('coin',x+94,203,crystal);
      if (c === 'R') add('ring',x+165,195);
      else add('coin',x+170,202);
    } else {
      const apex = low ? 17 : c === 'H' ? 222 : 143;
      add('coin',x-84,low ? 23 : 86);
      add('coin',x,apex,crystal);
      add('coin',x+84,low ? 23 : 86);
    }
    if (beat === Math.floor(beats.length * 0.65)) add('time',x+(spring?340:205));
    if (beat === 2) add((['power_leaf','power_fire','power_star','power_thunder','power_water','power_fire'] as const)[Math.floor(index/3)],x+(spring?360:220));
    beat++;
  }
  return {...base, boss, hint, items:items.sort((a,b)=>a.x-b.x)};
}
