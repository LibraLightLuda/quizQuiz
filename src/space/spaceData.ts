export type Copy = readonly [string, string];
export type World = {
  id: string;
  name: Copy;
  feature: Copy;
  description: Copy;
  radius: number;
  color: string;
  temperature?: number;
  gravity?: number;
  tilt?: number;
  texture?: string;
  rocky?: boolean;
  parent?: string;
  orbitKm?: number;
  period?: number;
  phase?: number;
  orbitTilt?: number;
  form?: 'potato' | 'ice' | 'volcanic' | 'haze' | 'broken';
};

export const WORLDS: Record<string, World> = {
  sun: { id: 'sun', name: ['태양','Sun'], feature: ['빛을 내는 별','A star that shines'], description: ['표면처럼 보이는 밝은 층을 광구라고 해요. 태양의 빛이 행성과 위성의 낮을 만들어요.','The visible layer is called the photosphere. Sunlight makes daytime on planets and moons.'], radius: 695700, color: '#ffb253', texture: 'sun' },
  mercury: { id: 'mercury', name: ['수성','Mercury'], feature: ['뜨거운 낮, 추운 밤','Hot days, cold nights'], description: ['충돌 자국이 많은 수성은 낮과 밤의 온도 차가 커요. 자연위성은 없어요.','Mercury is covered in impact craters and has a wide day-to-night temperature range. It has no natural moons.'], radius: 2439.7, color: '#a9a29a', temperature: 167, gravity: 3.7, texture: 'mercury', rocky: true },
  venus: { id: 'venus', name: ['금성','Venus'], feature: ['두꺼운 대기의 온실효과','A powerful greenhouse'], description: ['레이더로 두꺼운 구름 아래의 지형을 알아냈어요. 금성의 두꺼운 대기는 열이 우주로 빠져나가기를 어렵게 해요. 자연위성은 없어요.','Radar revealed terrain beneath the clouds. Venus’s thick atmosphere slows heat loss to space. It has no natural moons.'], radius: 6051.8, color: '#ddb475', temperature: 464, gravity: 8.87, tilt: 177, texture: 'venus', rocky: true },
  earth: { id: 'earth', name: ['지구','Earth'], feature: ['우리가 사는 푸른 행성','Our blue home'], description: ['태양을 향한 쪽은 낮이고 그 반대쪽은 밤이에요. 지구와 달을 함께 돌려 밝은 면을 찾아보세요.','The side facing the Sun has daylight. Explore Earth and the Moon to find their lit sides.'], radius: 6371, color: '#56b6f7', temperature: 15, gravity: 9.8, tilt: 23.4, texture: 'earth', rocky: true },
  moon: { id: 'moon', name: ['달','Moon'], feature: ['티코 충돌구와 밝은 줄기','Tycho and its bright rays'], description: ['충돌로 튀어나간 물질이 밝은 줄기를 만들었어요. 티코에서 빛을 옆으로 비춰 테두리와 가운데 봉우리의 그림자를 살펴보세요.','Debris from the impact formed bright rays. Shine a low light across Tycho to see shadows from the rim and central peak.'], radius: 1737.4, color: '#adaaa3', gravity: 1.62, rocky: true, parent: 'earth', orbitKm: 384400, period: 27.322, phase: 45, orbitTilt: 5.1, texture: 'moon' },
  mars: { id: 'mars', name: ['화성','Mars'], feature: ['올림푸스산','Olympus Mons'], description: ['화성의 표면에는 거대한 화산인 올림푸스산이 있어요. 붉은 표면과 감자처럼 생긴 작은 위성도 찾아보세요.','Mars is home to the enormous volcano Olympus Mons. Look for the red surface and the potato-shaped moons.'], radius: 3389.5, color: '#f28b5c', temperature: -65, gravity: 3.71, tilt: 25.2, texture: 'mars', rocky: true },
  phobos: { id: 'phobos', name: ['포보스','Phobos'], feature: ['감자 모양과 큰 충돌구','Potato shape and a large crater'], description: ['포보스 표면에는 스틱니라는 큰 충돌구가 있어요. 몸통이 둥근 공보다 울퉁불퉁해요.','Phobos has a large crater called Stickney. Its shape is much rougher than a ball.'], radius: 11.1, color: '#9b8373', parent: 'mars', orbitKm: 9376, period: .319, phase: 15, rocky: true, form: 'potato' },
  deimos: { id: 'deimos', name: ['데이모스','Deimos'], feature: ['화성 바깥쪽의 작은 달','Mars’s small outer moon'], description: ['포보스보다 작고 화성에서 더 멀리 돌아요. 화성계에서 두 위성의 궤도를 비교해 보세요.','Deimos is smaller than Phobos and orbits farther from Mars. Compare the two orbital paths.'], radius: 6.2, color: '#b49c8a', parent: 'mars', orbitKm: 23460, period: 1.263, phase: 130, rocky: true, form: 'potato' },
  jupiter: { id: 'jupiter', name: ['목성','Jupiter'], feature: ['구름띠와 대적점','Cloud bands and the Great Red Spot'], description: ['대적점은 목성의 거대한 폭풍이에요. 줄무늬를 따라 돌려 보고, 위성들을 각각 관찰해 보세요.','The Great Red Spot is a huge storm. Rotate the striped cloud deck and explore the moons.'], radius: 69911, color: '#efc399', temperature: -110, gravity: 23.1, tilt: 3.1, texture: 'jupiter' },
  io: { id: 'io', name: ['이오','Io'], feature: ['활발한 화산','Active volcanoes'], description: ['목성과 이웃 위성의 중력이 이오를 잡아당겨 내부를 데워요. 표면의 색과 화산 지대를 살펴보세요.','The pull of Jupiter and nearby moons heats Io’s interior. Explore its colorful volcanic terrain.'], radius: 1821.6, color: '#e6bd59', parent: 'jupiter', orbitKm: 421700, period: 1.769, phase: 45, rocky: true, form: 'volcanic' },
  europa: { id: 'europa', name: ['유로파','Europa'], feature: ['갈라진 얼음 껍질','A cracked ice shell'], description: ['밝은 얼음 표면에 긴 줄무늬가 보여요. 얼음 아래에 바다가 있을 가능성이 높아요.','Long streaks cross the ice. Evidence points to an ocean beneath the shell.'], radius: 1560.8, color: '#e8dbc1', parent: 'jupiter', orbitKm: 671100, period: 3.551, phase: 130, rocky: true, form: 'ice' },
  ganymede: { id: 'ganymede', name: ['가니메데','Ganymede'], feature: ['태양계의 가장 큰 위성','The Solar System’s largest moon'], description: ['지름이 수성보다 커요. 크기 실험에서 나란히 놓아 보세요.','It is wider than Mercury. Put them side by side in the size lab.'], radius: 2634.1, color: '#9f9283', parent: 'jupiter', orbitKm: 1070400, period: 7.155, phase: 210, rocky: true, form: 'broken' },
  callisto: { id: 'callisto', name: ['칼리스토','Callisto'], feature: ['오랫동안 쌓인 충돌 자국','A long record of impacts'], description: ['검은빛 표면에 밝은 충돌 자국이 많아요. 목성의 네 큰 위성 중 가장 멀리 돌아요.','Bright impact marks cover its dark surface. It orbits farthest out of Jupiter’s four large moons.'], radius: 2410.3, color: '#827063', parent: 'jupiter', orbitKm: 1882700, period: 16.689, phase: 312, rocky: true, form: 'broken' },
  saturn: { id: 'saturn', name: ['토성','Saturn'], feature: ['얼음 알갱이로 이루어진 고리','Rings made of icy particles'], description: ['위에서 고리의 틈을 보고, 옆으로 돌아 얼마나 얇아 보이는지 살펴보세요.','Look down to find gaps in the rings, then move edge-on to see how thin they look.'], radius: 58232, color: '#edcd9b', temperature: -140, gravity: 9, tilt: 26.7, texture: 'saturn' },
  titan: { id: 'titan', name: ['타이탄','Titan'], feature: ['주황빛 안개','Orange haze'], description: ['짙은 대기 아래에는 액체 메테인과 에테인이 고인 곳이 있어요. 화면에서 먼저 보이는 건 주황빛 대기예요.','Liquid methane and ethane collect beneath the thick atmosphere. The model shows the orange haze first.'], radius: 2574.7, color: '#e5a04d', parent: 'saturn', orbitKm: 1221870, period: 15.945, phase: 300, form: 'haze' },
  enceladus: { id: 'enceladus', name: ['엔셀라두스','Enceladus'], feature: ['얼음이 뿜어져 나오는 위성','A moon that sprays ice'], description: ['남극 근처의 틈으로 물과 얼음이 뿜어져 나와요. 매끈한 얼음과 갈라진 지대를 살펴보세요.','Water and ice spray through cracks near the south pole. Look for smooth ice and broken terrain.'], radius: 252.1, color: '#d4e7f0', parent: 'saturn', orbitKm: 238037, period: 1.37, phase: 95, rocky: true, form: 'ice' },
  uranus: { id: 'uranus', name: ['천왕성','Uranus'], feature: ['옆으로 누운 자전축','An axis tipped sideways'], description: ['자전축이 크게 기울어 있어요. 자전축을 켜고 궤도면과 각도를 비교해 보세요.','Uranus spins on a strongly tilted axis. Turn on the axis and compare it with the orbit plane.'], radius: 25362, color: '#a3e0df', temperature: -195, gravity: 8.7, tilt: 97.8, texture: 'uranus' },
  miranda: { id: 'miranda', name: ['미란다','Miranda'], feature: ['뒤섞인 얼음 지형','Patchwork ice terrain'], description: ['골짜기와 절벽이 뒤섞여 있어요. 탐사선이 자세히 촬영한 범위가 제한되어 화면에는 지형을 단순화해 보여줘요.','Valleys and cliffs make a patchwork. Spacecraft mapped a limited area in detail, so the model simplifies the terrain.'], radius: 235.8, color: '#aab5bd', parent: 'uranus', orbitKm: 129390, period: 1.413, phase: 150, rocky: true, form: 'broken' },
  neptune: { id: 'neptune', name: ['해왕성','Neptune'], feature: ['바람이 빠른 얼음 거대행성','An ice giant with fast winds'], description: ['구름이 빠르게 움직여요. 가장 큰 위성 트리톤은 해왕성이 자전하는 방향과 반대로 돌아요.','Clouds travel fast. Neptune’s largest moon, Triton, orbits in the opposite direction to Neptune’s spin.'], radius: 24622, color: '#779cc8', temperature: -200, gravity: 11, tilt: 28.3, texture: 'neptune' },
  triton: { id: 'triton', name: ['트리톤','Triton'], feature: ['거꾸로 도는 위성','A moon in a retrograde orbit'], description: ['시간을 바꿔 트리톤이 해왕성 둘레를 어떻게 움직이는지 보세요. 색으로 드러나는 얼음 지형은 모형이에요.','Move time to watch Triton orbit Neptune. Its colored ice terrain in the viewer is a model.'], radius: 1353.4, color: '#b6aaa9', parent: 'neptune', orbitKm: 354759, period: -5.877, phase: 120, orbitTilt: 23, rocky: true, form: 'ice' }
};

export const PLANETS = ['mercury','venus','earth','mars','jupiter','saturn','uranus','neptune'];
export const MOONS = Object.values(WORLDS).filter(world => world.parent);
export const moonsOf = (id: string) => MOONS.filter(world => world.parent === id);
export const AU_KM = 149597870.7;
export const NASA_FACTS = 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/';
export const NASA_TEMPERATURES = 'https://science.nasa.gov/resource/solar-system-temperatures/';
export const NASA_MOONS = 'https://science.nasa.gov/solar-system/moons/';
export const LUNAR_MAP = 'https://svs.gsfc.nasa.gov/4720/';
export const SCOPE = 'https://www.solarsystemscope.com/textures/';
export const JPL = 'https://ssd.jpl.nasa.gov/planets/approx_pos.html';
