import { expect, test } from '@playwright/test';

test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

test('방문한 우주 체험을 하위 경로에서 오프라인으로 다시 연다',async ({ page,context })=>{
  await page.goto('./');
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>undefined));
  await page.reload();
  await page.getByRole('button',{ name: /우주 체험 태양계와/ }).click();
  await expect(page.getByRole('heading',{name:'우주 체험'})).toBeVisible();
  await expect.poll(()=>page.evaluate(async ()=>{
    const cache=await caches.open('learning-space-v1');
    const keys=await cache.keys();
    return keys.some(key=>/\/space\/earth\.jpg$/.test(key.url))
      && keys.some(key=>/\/SpaceMode-[^/]+\.js$/.test(key.url))
      && keys.some(key=>/\/SpaceMode-[^/]+\.css$/.test(key.url));
  })).toBe(true);
  await page.getByRole('button',{ name: '지구와 달의 거리' }).click();
  await page.getByText('관측 노트',{ exact: true }).click();
  await page.getByRole('button',{ name: '관측 링크 공유' }).click();
  const url = await page.getByRole('textbox',{ name: '공유 주소' }).inputValue();
  await expect(page.locator('.space-distance-values')).toContainText('384,400 km');
  const restored = await context.newPage();
  await context.setOffline(true);
  await restored.goto(url);
  await expect(restored.getByRole('heading',{name:'우주 체험'})).toBeVisible();
  await expect(restored.locator('.space-distance-values')).toContainText('384,400 km');
  await restored.getByRole('button',{name:'별자리',exact:true}).click();
  await expect(restored.getByRole('heading',{name:'별자리 관측실'})).toBeVisible();
});

test('한 번 열어 본 측정 지도와 위성 좌표를 오프라인에서도 사용한다', async ({ page, context }) => {
  const openSpace = async () => {
    await page.getByRole('button', { name: /우주 체험 태양계와/ }).click();
    await expect(page.getByRole('heading', { name: '우주 체험' })).toBeVisible();
  };
  const openTycho = async () => {
    await page.locator('.space-panel').getByRole('button', { name: '달', exact: true }).click();
    await page.getByRole('button', { name: '티코 충돌구 재기' }).click();
    await page.getByRole('button', { name: '예시로 재기' }).click();
    await expect(page.getByText('A에서 B까지의 지형 단면')).toBeVisible();
    await page.getByRole('button', { name: '태양계로 돌아가기' }).click();
  };
  const openClock = async () => {
    await page.locator('.space-destinations').getByRole('button', { name: '목성', exact: true }).click();
    await page.getByRole('button', { name: '목성 위성 시계' }).click();
    await expect(page.getByRole('slider', { name: /관측 시각/ })).toBeVisible();
  };
  const openOlympus = async () => {
    await page.locator('.space-destinations').getByRole('button', { name: '화성', exact: true }).click();
    await page.getByRole('button', { name: '올림푸스산으로', exact: true }).click();
    await expect(page.locator('.space-stage canvas')).toHaveAttribute('data-relief-world', 'mars');
    await page.getByRole('button', { name: '올림푸스산 재기' }).click();
    await page.getByRole('button', { name: '예시로 재기' }).click();
    await expect(page.getByText('A에서 B까지의 지형 단면')).toBeVisible();
    await page.getByRole('button', { name: '태양계로 돌아가기' }).click();
  };

  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await openSpace();
  await openTycho();
  await openOlympus();
  await openClock();
  await expect.poll(() => page.evaluate(async () => {
    const cache = await caches.open('learning-space-v1');
    const keys = (await cache.keys()).map(key => new URL(key.url).pathname);
    return keys.filter(path => /\/(?:mars-height-v1\.png|(?:tycho-terrain|olympus-terrain|galilean-vectors)-v1\.bin)$/.test(path)).length;
  })).toBe(4);

  await context.setOffline(true);
  await page.reload();
  await openSpace();
  await openTycho();
  await openOlympus();
  await openClock();
});
