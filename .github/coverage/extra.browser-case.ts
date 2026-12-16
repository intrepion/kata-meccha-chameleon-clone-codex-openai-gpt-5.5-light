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

test('the closed gate blocks movement, then the painted switch allows passage and jumping works', async({page})=>{
  await page.goto('/.vite-entry/index.html?test');
  const state=()=>page.evaluate(()=>window.__meccha!.getState());
  await expect.poll(async()=> (await state()).player.y).toBe(0.75);
  await page.keyboard.down('Space');
  try {
    await expect.poll(async()=> (await state()).player.y).toBeGreaterThan(1);
  } finally {
    await page.keyboard.up('Space');
  }
  await expect.poll(async()=> (await state()).player.y).toBe(0.75);
  await page.keyboard.down('a');
  try {
    await expect.poll(async()=> (await state()).player.x).toBeGreaterThan(-1.2);
    const blocked=await state();
    expect(blocked.gateOpen).toBe(false);
    await page.evaluate(()=>new Promise<void>(done=>{
      let frames=8;
      const tick=()=>--frames===0?done():requestAnimationFrame(tick);
      requestAnimationFrame(tick);
    }));
    expect((await state()).player.x).toBeLessThanOrEqual(-0.89);
    await page.evaluate(()=>window.__meccha!.paintSurface('training-grove-green-switch'));
    await expect.poll(async()=> (await state()).player.x).toBeGreaterThan(0.55);
    expect((await state()).gateOpen).toBe(true);
  } finally {
    await page.keyboard.up('a');
  }
});

test('optional HUD nodes and missing map references have safe fallback behavior',async({page})=>{
  await page.goto('/.vite-entry/index.html?test');
  await page.evaluate(()=>{
    for(const name of ['paint','level','goal','progress']){
      document.querySelector('[data-testid="'+name+'"]')?.remove();
    }
  });
  await page.keyboard.press('3');
  await expect(page.getByTestId('message')).toContainText('Selected Orange');
  const state=await page.evaluate(()=>window.__meccha!.getState());
  expect(state.currentPaint).toBe('orange');
  const result=await page.evaluate(async()=>{
    const modulePath='/src/domain.ts';
    const d=await import(modulePath);
    const level=d.levels['training-grove'];
    const anchorLevel=d.levels['anchor-falls'];
    const progress=d.createProgress();
    return {
      initial:progress.levelId,
      gate:d.isGateOpen(progress,{...level,paintableSurfaces:[]},level.gates[0]),
      anchor:d.isTongueAnchorActive(progress,{...anchorLevel,paintableSurfaces:[]},anchorLevel.tongueAnchors[0])
    };
  });
  expect(result).toEqual({initial:'training-grove',gate:false,anchor:false});
});

test('pointer input before starting cannot paint the scene',async({page})=>{
  await page.goto('/.vite-entry/index.html');
  await page.locator('canvas').dispatchEvent('pointerdown',{clientX:100,clientY:100});
  await expect(page.getByTestId('start')).toBeVisible();
  expect(await page.evaluate(()=>window.__meccha!.getState().gateOpen)).toBe(false);
});

test('a pointer hit on the green switch paints it and opens the actual gate',async({page})=>{
  await page.goto('/.vite-entry/index.html?test');
  await expect.poll(()=>page.evaluate(()=>window.__meccha!.getState().player.y)).toBe(0.75);
  const coords=await page.evaluate(()=>{
    // Project the painted surface center into the initial, un-orbited camera.
    const p=window.__meccha!.getState().player;
    const pitch=0.42, distance=8, sin=Math.sin(pitch), cos=Math.cos(pitch);
    const dx=-4.8-p.x,dy=0.45-(p.y+0.8+sin*distance),dz=-3.8-(p.z-cos*distance);
    const depth=-sin*dy+cos*dz, tangent=Math.tan(58*Math.PI/360);
    const nx=-dx/(depth*tangent*(innerWidth/innerHeight));
    const ny=(cos*dy+sin*dz)/(depth*tangent);
    return {x:(nx+1)*innerWidth/2,y:(1-ny)*innerHeight/2};
  });
  await page.mouse.click(coords.x,coords.y);
  await expect(page.getByTestId('message')).toContainText('Green gate switch painted');
  expect(await page.evaluate(()=>window.__meccha!.getState().gateOpen)).toBe(true);
});

test('a damaged entry document reports the missing game container',async({page})=>{
  await page.route('**/.vite-entry/index.html?missing-container',async route=>{
    const response=await route.fetch();
    const markup=await response.text();
    expect(markup).toContain('id="app"');
    await route.fulfill({response,body:markup.replace('id="app"','id="removed-container"')});
  });
  const errorPromise=page.waitForEvent('pageerror');
  await page.goto('/.vite-entry/index.html?missing-container');
  expect((await errorPromise).message).toBe('Missing #app root');
  await expect(page.locator('canvas')).toHaveCount(0);
});
