import { useRef, useState } from 'react';
import { BookOpen, X } from 'lucide-react';
import type { Character, Preferences, LevelProgress } from '../lib/types';
import { luma, chapters, roles, castFor, completedChapters } from '../lib/story';
import { vistas } from '../lib/adventures';
import { CHARACTERS, TRACKS } from '../lib/worlds';

export function Portrait({ actor }: { actor: Character }) {
  const src = actor.frames?.idle?.[0] ?? actor.frames?.run?.[0] ?? actor.image;
  return (
    <span className="story-face">
      {src ? <img src={src} alt={actor.name} /> : actor.name.slice(0, 1)}
    </span>
  );
}
export function Story({
  chars,
  p,
  save,
  progress,
  play,
  create,
}: {
  chars: Character[];
  p: Preferences;
  save: (p: Preferences) => void;
  progress: LevelProgress;
  play: (n: number) => void;
  create: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const total = completedChapters(progress);
  const lights=TRACKS.reduce((sum,t)=>sum+(progress.levelScores[t.id]?.crystals??0),0);
  const first = TRACKS.findIndex((t) => !progress.completedLevelIds.includes(t.id));
  const [index, select] = useState(0);
  const cast = castFor(chars, p),
    chapter = chapters[index];
  return (
    <>
      <button
        className="story-open"
        onClick={() => {
          select(Math.min(total, 5));
          ref.current?.showModal();
        }}
      >
        <BookOpen size={18} /> Historia y reparto · {total}/6
      </button>
      <dialog ref={ref} className="story-book" aria-label="Los guardianes de los seis mundos">
        <button
          className="story-close"
          aria-label="Cerrar historia"
          onClick={() => ref.current?.close()}
        >
          <X />
        </button>
        <small>PILIRUN · ÁLBUM DE RECUERDOS</small>
        <h2>Los guardianes de los seis mundos</h2>
        <nav aria-label="Capítulos">
          {chapters.map(([name], i) => (
            <button
              key={name}
              disabled={i > total}
              aria-pressed={i === index}
              onClick={() => select(i)}
            >
              {i + 1} {name} {i < total ? '✓' : ''}
            </button>
          ))}
        </nav>
        <section>
          <div className="album-landscape" style={{backgroundImage:'linear-gradient(90deg,#071d33ce,transparent),url('+vistas[TRACKS[index*3].world]+')'}}>
            <b>{chapter[0]}</b>
            <span>{lights===54 ? '¡Constelación completa!' : 'Cristales de la aventura'} · {lights}/54</span>
          </div>
          <div className="story-party">
            {[cast[0], cast[1], cast[2], cast[index + 3]].map((c, i) => (
              <Portrait key={i} actor={c} />
            ))}
          </div>
          <h3>{chapter[1]}</h3>
          <p>
            <b>{cast[1].name}</b> ·{' '}
            {index < total ? chapter[4] : chapter[2 + (Math.max(0, first) % 3)]}
          </p>
          <button
            className="story-play"
            onClick={() => {
              ref.current?.close();
              play(index < total ? index * 3 : Math.max(0, first));
            }}
          >
            {index < total ? 'Repetir capítulo' : 'Jugar capítulo'}
          </button>
          <div className="album-routes">
            {TRACKS.slice(index*3,index*3+3).map((track,i)=>{
              const n=index*3+i;
              const count=progress.levelScores[track.id]?.crystals??0;
              return <button key={track.id} disabled={first>=0 && n>first && !progress.completedLevelIds.includes(track.id)}
                onClick={()=>{ref.current?.close();play(n)}}>
                <span>{i+1} · {track.name.split(': ').at(-1)}</span>
                <b aria-label={count+' de 3 cristales'}>{'◆'.repeat(count)}{'◇'.repeat(3-count)}</b>
              </button>
            })}
          </div>
        </section>
        <label>
          <input
            type="checkbox"
            checked={!!p.assist}
            onChange={(e) => save({ ...p, assist: e.target.checked })}
          />{' '}
          Ayuda · velocidad al 80 % y dos vidas extra
        </label>
        <h3>Elige tu reparto</h3>
        <div className="story-grid">
          {roles.map((role, i) => (
            <label key={role}>
              <Portrait actor={cast[i]} />
              <span>
                {role}
                <select
                  aria-label={role}
                  value={cast[i].id}
                  onChange={(e) =>
                    save(
                      i
                        ? { ...p, cast: { ...p.cast, [i]: e.target.value } }
                        : { ...p, characterId: e.target.value },
                    )
                  }
                >
                  {i === 1 && <option value={luma.id}>Luma</option>}
                  {chars
                    .filter((c) => !i || c.id !== cast[0].id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </span>
            </label>
          ))}
        </div>
        <button onClick={() => save({ ...p, cast: {}, characterId: CHARACTERS[0].id })}>
          Restaurar reparto
        </button>
        <button
          onClick={() => {
            ref.current?.close();
            create();
          }}
        >
          Crear personaje
        </button>
      </dialog>
    </>
  );
}
