import { test, expect } from '@playwright/test';

test('mobile adventure earns three crystals, keeps them offline and replays a route', async ({page,context})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  const story=page.getByRole('button',{name:/Historia y reparto/});
  await expect(page.getByText('Juego listo sin conexión')).toBeVisible({timeout:30000});
  await story.click();
  await expect(page.getByText(/Cristales de la aventura · 0\/54/)).toBeVisible();
  await page.getByText('Jugar capítulo').click();
  await page.locator('.power-start-btn').click();
  const cue=page.locator('.route-cue');
  const jump=page.getByRole('button',{name:'Saltar',exact:true});
  for(let n=0;n<9;n++){
    await page.waitForFunction(()=>document.querySelector('.route-cue')?.textContent?.includes('Salta'),undefined,{timeout:5500});
    await expect(cue).toHaveText(/Salta/);
    await page.waitForTimeout(110);
    if(test.info().project.name==='android')await jump.tap();
    else await page.keyboard.press('Space');
    await expect(cue).toBeHidden();
    await expect(page.locator('.heart-icon.lost')).toHaveCount(0);
  }
  await expect(page.locator('.light-meter .lit')).toHaveCount(3);
  await expect(page.getByText('Carrera guardada',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Cancelar',exact:true}).click();
  await context.setOffline(true);
  await page.reload();
  await story.click();
  await expect(page.getByText(/Cristales de la aventura · 3\/54/)).toBeVisible();
  const routes=page.locator('.album-routes button');
  await expect(routes.nth(1)).toBeEnabled();
  await expect(routes.nth(2)).toBeDisabled();
  await routes.first().click();
  await expect(page.locator('.power-start-btn')).toBeVisible();
});

test('mobile guardian fight uses charged attacks and ends with a saved chapter',async({page},info)=>{
  test.setTimeout(95000);
  await page.setViewportSize({width:360,height:740});
  await page.goto('/');
  await page.locator('.arcade-dock-item').filter({hasText:'Mundos'}).click();
  await page.locator('.world-select').nth(2).click();
  await page.locator('.power-start-btn').click();
  for(let i=0;i<14;i++){
    await page.waitForFunction(()=>document.querySelector('.route-cue'),undefined,{timeout:6500});
    const text=await page.locator('.route-cue').innerText();
    await page.waitForTimeout(115);
    const button=page.getByRole('button',{name:text.includes('Salta')?'Saltar':'Deslizar',exact:true});
    if(info.project.name==='android')await button.tap();else await button.click();
    await page.waitForFunction(()=>!document.querySelector('.route-cue'));
  }
  const boss=page.locator('.boss-health-banner');
  await expect(boss).toBeVisible({timeout:8500});
  await expect(page.locator('.light-meter')).toBeHidden();
  await expect(page.locator('.touch-controls button').last()).toBeInViewport({ratio:1});
  await page.waitForTimeout(900);
  await page.screenshot({path:info.outputPath('guardian.png'),scale:'css'});
  for(let i=0;i<4 && await boss.isVisible();i++){
    const box=await page.locator('.attack-touch-btn').boundingBox();
    if(!box) throw Error('Missing attack control');
    await page.mouse.move(box.x+15,box.y+16);
    await page.mouse.down();
    await page.waitForTimeout(1500);
    await page.mouse.up();
    await page.waitForTimeout(600);
  }
  await expect(page.getByText('¡Nivel completado!')).toBeVisible({timeout:10000});
  await expect(page.getByText('Carrera guardada',{exact:true})).toBeVisible();
});
