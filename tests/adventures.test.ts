import { expect, it } from 'vitest';
import { DEFAULT_LEVEL_PROGRESS, applyRunProgression, mergeLevelProgress } from '../src/lib/progression';
import { TRACKS, validateTrack } from '../src/lib/worlds';
import { Simulation, STEP } from '../src/game/simulation';
import { validateLevelPlayability } from '../src/lib/procedural';

it('measures a full running jump at the fixed step',()=>{
  const game=new Simulation(TRACKS[0]);
  game.start(); game.jump();
  let apex=0;
  for(let i=0;i<150 && game.jumps;i++){game.update(STEP);apex=Math.max(apex,game.height)}
  expect(apex).toBeCloseTo(147.26,0);
  expect(game.distance).toBeGreaterThan(225);
  expect(game.distance).toBeLessThan(235);
});

it.each(TRACKS)('$id has a complete route through all three lights',track=>{
  expect(validateTrack(track)).toBeNull();
  expect(validateLevelPlayability(track)).toEqual({valid:true});
  expect(track.items.filter(i=>i.crystal)).toHaveLength(3);
  const game=new Simulation(track);
  game.start();
  const actions=track.items.filter(i=>['branch','drone','log','golem','rock'].includes(i.kind));
  let next=0, second=0;
  const damage:number[]=[];
  for(let step=0;step<120/STEP && game.phase==='PLAYING';step++){
    const target=actions[next];
    if(target && !game.inBossFight){
      const slide=['branch','drone'].includes(target.kind);
      const high=track.items.some(i=>i.x===target.x && i.y===222);
      if(target.x-game.distance <= game.approach(slide?0.23:high?0.59:0.41)){
        if(slide)game.duck();
        else {game.jump(); if(high)second=step+36}
        next++;
      }
    }
    if(second===step && second>0)game.jump();
    if(game.inBossFight){
      if(!game.isChargingPower && !game.powerCooldown)game.startChargingPower();
      else if(game.powerChargeRatio>=1)game.releaseChargedPower();
      for(const shot of game.projectiles){
        if(shot.sender!=='boss' || shot.x<game.distance || shot.x-game.distance>Math.abs(shot.vx)*0.22)continue;
        if(shot.y>40)game.duck(); else if(!game.jumps)game.jump();
      }
    }
    const hearts=game.lives;
    game.update(STEP);
    if(game.lives<hearts)damage.push(Math.floor(game.distance));
  }
  expect(damage).toEqual([]);
  expect(game.result().won).toBe(true);
  expect(game.crystals).toBe(3);
  const progress=applyRunProgression(DEFAULT_LEVEL_PROGRESS,game.result(),TRACKS.map(t=>t.id));
  const merged=mergeLevelProgress(progress,DEFAULT_LEVEL_PROGRESS);
  expect(merged.levelScores[track.id].crystals).toBe(3);
});

it.each([0,0.1,0.2,0.3])('honours the first cue after %s seconds',delay=>{
  for(const track of TRACKS.slice(0,2)){
    const game=new Simulation(track); game.start();
    for(let i=0;i<360&&!game.hud().cue;i++)game.update(STEP);
    const cue=game.hud().cue;
    expect(cue).toBe(track===TRACKS[0]?'jump':'slide');
    for(let i=0;i<delay/STEP;i++)game.update(STEP);
    if(cue==='jump')game.jump();else game.duck();
    for(let i=0;i<120;i++)game.update(STEP);
    expect(game.lives).toBe(3);
  }
});
it('uses one charge per hold, and none on cancellation',()=>{
  const game=new Simulation(TRACKS[0]);game.start();game.startChargingPower();
  for(let i=0;i<180;i++)game.update(STEP);
  game.releaseChargedPower();game.releaseChargedPower();
  expect(game.powerCharges.get('flame_burst')).toBe(9);
  expect(game.projectiles).toHaveLength(1);
  game.startChargingPower();game.togglePause();game.togglePause();game.releaseChargedPower();
  expect(game.powerCharges.get('flame_burst')).toBe(9);
});
