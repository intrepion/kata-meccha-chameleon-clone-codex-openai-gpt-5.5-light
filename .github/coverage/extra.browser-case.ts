import { test, expect } from '../.github/coverage/browser-fixture.mjs';

test('the real start screen recovers corrupt progress and restores a completed level', async ({page})=>{
  const storageKey='meccha-chameleon-progress';
  await page.addInitScript((key)=>{
    if(sessionStorage.getItem('coverage-started')===null){
      localStorage.setItem(key,'{broken');sessionStorage.setItem('coverage-started','yes');
    }
  },storageKey);
  await page.goto('/.vite-entry/index.html');
  const start=page.getByTestId('start');
  await expect(start).toBeVisible();
  expect(await page.evaluate((key)=>localStorage.getItem(key),storageKey)).toBeNull();
  await start.click();
  await expect(start).toHaveCount(0);
  for(const [key,label] of [['3','Orange'],['2','Purple'],['1','Green']]){
    await page.keyboard.press(key);
    await expect(page.getByTestId('paint')).toContainText(label);
  }
  for(const key of ['q','e']){
    await page.keyboard.down(key);
    try { await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))); }
    finally { await page.keyboard.up(key); }
  }
  await page.locator('canvas').click({position:{x:6,y:6}});
  await page.evaluate(()=>window.__meccha?.moveToExit());
  await expect(page.getByTestId('level')).toHaveText('Sentry Shrine');
  await page.evaluate(async()=>{
    const g=globalThis as typeof globalThis & {
      __coverage__: unknown;
      __sudokuCoverageSave: (value: unknown) => Promise<void>;
    };
    if(!g.__coverage__) throw Error('Coverage missing before progress reload');
    await g.__sudokuCoverageSave(g.__coverage__);
  });
  await page.reload();
  await expect(page.getByTestId('progress')).toHaveText('1 / 3 Levels');
});

test('partial saves and inactive or unknown game targets leave progress usable',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('meccha-chameleon-progress','{}'));
  await page.goto('/.vite-entry/index.html?test');
  await expect(page.getByTestId('progress')).toHaveText('0 / 3 Levels');
  await page.evaluate(()=>window.__meccha?.setLevel('anchor-falls'));
  await expect(page.getByTestId('level')).toHaveText('Anchor Falls');
  const before=await page.evaluate(()=>window.__meccha?.getState());
  await page.evaluate(()=>{
    window.__meccha?.paintSurface('not-a-surface');
    window.__meccha?.collectSunfly(999);
    window.__meccha?.triggerSentry('not-a-sentry');
    window.__meccha?.useTongueAnchor('not-an-anchor');
    window.__meccha?.useTongueAnchor('falls-tongue-anchor');
  });
  await expect(page.getByTestId('message')).toContainText('needs Orange Paint');
  const after=await page.evaluate(()=>window.__meccha?.getState());
  expect(after?.completedLevels).toEqual(before?.completedLevels);
  expect(after?.collectedSunflies).toBe(before?.collectedSunflies);
  expect(after?.activeTongueAnchors).toEqual([]);
});
