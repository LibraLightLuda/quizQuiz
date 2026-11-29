import { expect, test, type Page } from '@playwright/test';

test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

async function start(page: Page) {
  await page.goto('/');
  await page.getByRole('button',{ name: /우주 체험 태양계와/ }).click();
  await expect(page.getByRole('heading',{ name: '우주 체험' })).toBeVisible();
}

test('관측실에서 달로 이동하고 티코를 확대하고 장면을 복원한다',async ({ page })=>{
  const errors: string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await start(page);
  await expect(page.getByRole('region',{ name: '3D 관측 화면' })).toBeVisible();
  await expect(page.getByRole('button',{ name: '확대',exact:true })).toBeVisible();
  const panel=page.locator('.space-panel');
  const height=page.waitForResponse(r=>r.url().endsWith('/space/moon-height.jpg') && r.ok());
  await panel.getByRole('button',{name:'달',exact:true}).click();
  await expect(panel.getByRole('heading',{name:'달',exact:true})).toBeVisible();
  await panel.getByRole('button',{name:'티코 충돌구로'}).click();
  await height;
  await expect(page.getByRole('slider',{name:'비추는 빛의 방향'})).toBeVisible();
  await page.getByText('관측 노트',{exact:true}).click();
  await page.getByRole('button',{name:'지금 장면 저장'}).click();
  await expect(page.getByRole('status')).toContainText('관측 장면을 저장했어요.');
  await page.getByRole('button',{name:'태양계 전체',exact:true}).click();
  await expect(page.locator('.space-stage-title')).toContainText('태양계 전체');
  await page.getByRole('button',{name:'실제 비율로',exact:true}).click();
  await expect(page.locator('.space-stage-title')).toContainText('실제 비율');
  await page.getByRole('button',{name:/^달 ·/}).click();
  await expect(page.locator('.space-stage-title')).toContainText('탐색 지도');
  expect(errors).toEqual([]);
});

test('비교 실험과 별자리 선택이 모바일에도 맞는다',async ({ page })=>{
  await start(page);
  await expect(page.getByRole('complementary', { name: '첫 관측 질문' })).toBeVisible();
  await page.getByRole('button',{name:'공 떨어뜨려 보기',exact:true}).click();
  await expect(page.getByText(/1.57 초/)).toBeVisible();
  await page.getByRole('button', { name: '태양계', exact: true }).click();
  await expect(page.getByRole('complementary', { name: '첫 관측 질문' })).toHaveCount(0);
  await page.getByRole('button',{name:'비교 실험',exact:true}).click();
  await page.getByRole('button',{name:'크기',exact:true}).click();
  await page.getByRole('button',{name:'지구 하나 올리기'}).click();
  await expect(page.locator('.space-ruler span')).toHaveCount(1);
  await page.getByRole('button',{name:'온도',exact:true}).click();
  await page.getByRole('button',{name:'수성의 밤 보기'}).click();
  await expect(page.getByText('밤 ~−180 °C')).toBeVisible();
  await page.getByRole('button',{name:'별자리',exact:true}).click();
  await page.getByRole('button',{name:'옆에서 보기'}).click();
  await expect(page.getByRole('slider',{name:'관측 방향'})).toBeVisible();
  await page.getByRole('button',{name:'지구 시점으로'}).click();
  await page.getByRole('button',{name:'큰곰자리',exact:true}).click();
  await expect(page.getByText(/북두칠성이에요/)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(()=>innerWidth));
});

test('달과 화성 지도에서 탭과 키보드로 지형을 잰다', async ({ page }, testInfo) => {
  await start(page);
  await page.locator('.space-panel').getByRole('button', { name: '달', exact: true }).click();
  await page.getByRole('button', { name: '티코 충돌구 재기' }).click();
  const map = page.getByRole('group', { name: '측정 지도' });
  await expect(map).toBeVisible();
  const bounds = (await map.boundingBox())!;
  for (const fraction of [.10, .86]) {
    const position = { x: bounds.width * fraction, y: bounds.height * .49 };
    if (testInfo.project.use.hasTouch) await map.tap({ position });
    else await map.click({ position });
  }
  await expect(page.getByText('A에서 B까지의 지형 단면')).toBeVisible();
  await expect(page.getByText('A → B 거리').locator('..')).toContainText(/9\d(?:\.\d)? km/);

  await page.getByRole('button', { name: '태양계로 돌아가기' }).click();
  await page.locator('.space-destinations').getByRole('button', { name: '화성', exact: true }).click();
  await page.getByRole('button', { name: '올림푸스산 재기' }).click();
  await map.press('Enter');
  await map.press('Shift+ArrowLeft');
  await map.press('Enter');
  await expect(page.getByText('A · 고도').locator('..')).toContainText('19.9 km');
  await expect(page.getByText('A에서 B까지의 지형 단면')).toBeVisible();
  await page.getByRole('button', { name: '지우기' }).click();
  await expect(page.getByText('A에서 B까지의 지형 단면')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
});

test('목성 위성 시계가 관측 시각에 따라 네 위성을 움직인다', async ({ page }) => {
  await start(page);
  await page.locator('.space-destinations').getByRole('button', { name: '목성', exact: true }).click();
  await page.getByRole('button', { name: '목성 위성 시계' }).click();
  const slider = page.getByRole('slider', { name: /관측 시각/ });
  const chart = page.getByRole('img', { name: /목성 북극/ });
  const moons = chart.locator('g');
  await expect(moons).toHaveCount(4);
  await expect(slider).toHaveValue('0');
  await expect(page.getByRole('button', { name: '6시간 전' })).toBeDisabled();
  const original = await moons.evaluateAll(markers => markers.map(marker => marker.getAttribute('transform')));
  await page.getByRole('button', { name: '6시간 뒤' }).click();
  await expect(slider).toHaveValue('6');
  await expect.poll(() => moons.evaluateAll((markers, before) => markers.every((marker, index) => marker.getAttribute('transform') !== before[index]), original)).toBe(true);
  await slider.press('End');
  await expect(slider).toHaveValue('432');
  await expect(page.getByRole('button', { name: '6시간 뒤' })).toBeDisabled();
});

test('손을 떼어도 장면이 움직이며 관측을 멈추면 시각과 지구 자전이 멈춘다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await start(page);
  await page.getByRole('button', { name: '자유 관측', exact: true }).click();
  const stage = page.getByRole('region', { name: '3D 관측 화면' });
  const clock = page.locator('time[aria-label="모형 시각"]');
  const clockValue = () => clock.getAttribute('datetime');
  await expect(stage).toHaveAttribute('data-fallback', 'false');
  const image = stage.locator('canvas');
  const first = await image.screenshot();
  const firstTime = await clockValue();
  await expect.poll(clockValue).not.toBe(firstTime);
  expect((await image.screenshot()).equals(first)).toBe(false);

  await stage.getByRole('button', { name: '자동 관측 멈추기' }).click();
  await expect(page.getByRole('combobox', { name: '시간 재생' })).toHaveValue('0');
  const paused = await image.screenshot();
  const pausedTime = await clockValue();
  await page.waitForTimeout(550);
  expect(await clockValue()).toBe(pausedTime);
  expect((await image.screenshot()).equals(paused)).toBe(true);

  await stage.getByRole('button', { name: '자동 관측 시작' }).click();
  await expect.poll(clockValue).not.toBe(pausedTime);
});

test('동작 줄이기를 존중하고 화성의 올림푸스산을 실제 고도 자료로 그린다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  const speed = page.getByRole('combobox', { name: '시간 재생' });
  await expect(speed).toBeDisabled();
  await expect(speed).toHaveValue('0');
  await expect(page.getByRole('button', { name: '자동 관측 멈추기' })).toHaveCount(0);
  await page.locator('.space-destinations').getByRole('button', { name: '화성', exact: true }).click();
  await page.getByRole('button', { name: '올림푸스산으로', exact: true }).click();
  await expect(page.locator('.space-stage canvas')).toHaveAttribute('data-relief-world', 'mars');
  await expect(page.getByRole('slider', { name: '비추는 빛의 방향' })).toBeVisible();
});

test('추천 관측에서 달의 위치를 움직이고 같은 장면을 링크로 다시 연다',async ({ page, context })=>{
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  await page.getByRole('button',{ name: '지구와 달의 거리' }).click();
  const clock = page.locator('time[aria-label="모형 시각"]');
  await page.getByLabel('관측 날짜',{ exact: true }).fill('2024-04-08');
  await page.getByLabel('관측 시·분',{ exact: true }).fill('18:17');
  await expect(clock).toHaveAttribute('datetime','2024-04-08T18:17:00.000Z');
  const distance = page.locator('.space-distance-values').getByText(/384,400 km/);
  const lunar = page.locator('.space-measurement line');
  await expect(distance).toBeVisible();
  await expect(lunar).toBeVisible();
  const initialX = await lunar.getAttribute('x2');
  await page.getByRole('button',{ name: '한 단계 이후' }).click();
  await expect(clock).toHaveAttribute('datetime','2024-04-08T19:17:00.000Z');
  await expect(lunar).not.toHaveAttribute('x2',initialX!);
  await expect(distance).toBeVisible();

  await page.getByText('보기 설정',{ exact: true }).click();
  await page.getByRole('button',{ name: '이름표 표시' }).click();
  await expect(page.locator('.space-stage .space-tag')).toHaveCount(0);
  await page.getByText('관측 노트',{ exact: true }).click();
  await page.getByRole('button',{ name: '관측 링크 공유' }).click();
  const url = await page.getByRole('textbox',{ name: '공유 주소' }).inputValue();
  const restored = await context.newPage();
  await restored.goto(url);
  await expect(restored.locator('time')).toHaveAttribute('datetime','2024-04-08T19:17:00.000Z');
  await expect(restored.locator('.space-stage .space-tag')).toHaveCount(0);
  await expect(restored.locator('.space-measurement line')).toBeVisible();
  await expect(restored.locator('.space-distance-values')).toContainText('384,400 km');
  await restored.getByRole('button',{ name: '홈으로 돌아가기' }).click();
  expect(new URL(restored.url()).hash).toBe('');
});

test('실제 축척에서도 목성 위성계를 열고 거리 쌍을 다시 고를 수 있다',async ({ page })=>{
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  await page.getByRole('button',{ name: '목성의 네 위성' }).click();
  await expect(page.locator('.space-stage-title')).toContainText('목성');
  await page.getByRole('button',{ name: '실제 비율로' }).click();
  await expect(page.locator('.space-stage-title')).toContainText('실제 비율');
  await expect(page.locator('.space-stage').getByRole('button',{ name: '칼리스토',exact: true })).toBeVisible();
  await page.getByText('천체 거리 재기',{ exact: true }).click();
  await page.getByRole('combobox',{ name: '시작 천체' }).selectOption('mars');
  await page.getByRole('combobox',{ name: '도착 천체' }).selectOption('mars');
  await expect(page.getByRole('button',{ name: '두 천체 담기' })).toBeDisabled();
  await page.getByRole('combobox',{ name: '도착 천체' }).selectOption('earth');
  await page.getByRole('button',{ name: '두 천체 담기' }).click();
  await expect(page.locator('.space-measurement line')).toBeVisible();
  await expect(page.locator('.space-distance-values')).toContainText('AU');
  const distance = page.locator('.space-distance-values dd').first();
  const before = await distance.textContent();
  await page.getByRole('button',{ name: '한 단계 이전' }).click();
  await expect(distance).not.toHaveText(before!);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(()=>innerWidth));
});
