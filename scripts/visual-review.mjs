import { chromium } from 'playwright';
import {mkdirSync} from 'node:fs';
mkdirSync('test-results',{recursive:true});
import sharp from 'sharp';
const b=await chromium.launch();
try {
for (const [width,height] of [[320,568],[568,320],[360,740],[740,360],[768,1024],[1024,768],[1024,560],[1280,720]]) {
const p=await b.newPage({viewport:{width,height},hasTouch:width<1200});
p.setDefaultTimeout(6000);
const snap=async name=>{await p.waitForTimeout(400);await sharp(await p.screenshot()).resize({width:Math.min(width,720)}).toFile('test-results/'+(process.argv[2]||'before')+width+'x'+height+name+'.png')};
await p.goto('http://127.0.0.1:3194');
const story=p.getByRole('button',{name:/Historia y reparto/});
const visible=async selector=>{
const clipped=await p.locator(selector).evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length).flatMap(n=>{
const r=n.getBoundingClientRect();
const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
return r.left< -1||r.right>innerWidth+1||r.bottom>innerHeight+1||r.top< -1||!n.contains(hit)?[n.className+' '+n.innerText.slice(0,16)]:[];
}));
if(clipped.length){console.error(width,clipped);process.exitCode=1}
};
await story.waitFor();await visible('.arcade-big-play-btn,.arcade-dock-item,.arcade-header button,.hero-runner,.story-open');await snap('home');
await visible('.arcade-game-title,.sunrise>[role=status]');
await story.click();await snap('cast');
await p.getByText('Jugar capítulo').click();await snap('intro');await visible('.power-select-card,.power-start-btn');
await p.getByRole('button',{name:/Comenzar Carrera/}).click();await p.waitForTimeout(800);await snap('game');
await visible('.touch-controls button,.hud-pause-btn');
await p.waitForFunction(()=>document.querySelector('.route-cue')?.textContent?.includes('Salta'));
const jump=p.getByRole('button',{name:'Saltar',exact:true});
if(width<1200) await jump.tap();else await p.keyboard.press('Space');
await p.waitForTimeout(800);
if(await p.locator('.heart-icon.lost').count()){console.error(width,'damage after jump');process.exitCode=1}
await p.getByRole('button',{name:'Pausar',exact:true}).click();
await snap('pause');await visible('.pause-actions-grid .primary');if(await p.locator('.touch-controls').isVisible())throw Error('active controls while paused');
await p.close();
console.log(width,'checked');
}
} finally {await b.close()}
