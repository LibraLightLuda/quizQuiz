import { WORLDS } from './spaceData';
import { add, clamp, FOV, KM_UNIT, length, radiusFor, scale, sub, type Camera, type Scene } from './spaceMath';

export type Location = { focus: string | null; selected: string; camera: Camera; scale: Scene['scale']; days: number; light: number | null };
export type Pair = [string, string];
export type Layers = { orbits: boolean; labels: boolean; axis: boolean };
type SharedObservation = { location: Location; layers: Layers; pair: Pair | null };

export const EPOCH = Date.UTC(2000,0,1,12);
export const DAY = 86400000;
export const FIRST_DAY = -73048;
export const LAST_DAY = 18625;
export const today = () => clamp((Date.now()-EPOCH)/DAY,FIRST_DAY,LAST_DAY);
export const isoAt = (days: number) => new Date(Math.round(EPOCH+days*DAY)).toISOString();
export const DEFAULT_LAYERS = { orbits: true, labels: true, axis: false } satisfies Layers;
export const origin = [0,0,0] satisfies Camera['offset'];

export const GUIDES = [
  {
    id: 'inner',
    title: ['안쪽 네 행성', 'The four inner planets'],
    prompt: ['궤도 위에서 보며 수성과 화성 중 어느 쪽이 태양을 더 빨리 한 바퀴 도는지 비교해 보세요.', 'Watch from above and compare how quickly Mercury and Mars complete an orbit.']
  },
  {
    id: 'lunar',
    title: ['지구와 달의 거리', 'Earth and Moon'],
    prompt: ['지구와 달 사이의 거리는 이 원형 궤도 모형에서 일정해요. 1시간씩 움직여 달의 위치가 어떻게 바뀌는지 보세요.', 'The Earth–Moon distance stays constant in this circular-orbit model. Step by an hour and watch its direction change.']
  },
  {
    id: 'jovian',
    title: ['목성의 네 위성', 'Jupiter’s four moons'],
    prompt: ['하루씩 시간을 옮겨 안쪽의 이오와 바깥쪽의 칼리스토 중 어느 쪽이 더 빨리 도는지 보세요.', 'Step by a day and compare the motion of inner Io with outer Callisto.']
  }
] as const;
export type Guide = typeof GUIDES[number]['id'];

export function pairCamera(scene: Scene, [start,end]: Pair, aspect: number): Camera {
  const delta = sub(scene.position[end],scene.position[start]);
  const extent = length(delta)/2+Math.max(radiusFor(WORLDS[start],scene.scale),radiusFor(WORLDS[end],scene.scale));
  return {
    offset: scale(delta,.5), distance: extent*1.45/(FOV*Math.min(aspect,1)),
    yaw: Math.atan2(delta[0],delta[2])+Math.PI/2, pitch: .55
  };
}

export function distanceKm(scene: Scene, [start,end]: Pair): number {
  return length(sub(scene.position[start],scene.position[end]))*KM_UNIT;
}

export function moonSystemCamera(scene: Scene, planet: string, outer: string, aspect: number): Camera {
  const extent = length(sub(scene.position[planet],scene.position[outer]));
  return { offset: origin, distance: extent*1.24/(FOV*Math.min(aspect,1)), yaw: .12, pitch: 1.52 };
}

function knownWorld(value: unknown): value is string {
  return typeof value === 'string' && Object.hasOwn(WORLDS,value);
}

function finiteWithin(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function asLocation(value: unknown): Location | null {
  if (!value || typeof value !== 'object') return null;
  const { focus, selected, camera, scale: viewScale, days, light } = value as Partial<Location>;
  if (!knownWorld(selected) || (focus !== null && !knownWorld(focus)) || (viewScale !== 'real' && viewScale !== 'map')
    || !finiteWithin(days,FIRST_DAY,LAST_DAY) || (light !== null && !finiteWithin(light,-135,135)) || !camera
    || !finiteWithin(camera.distance,1e-8,5000) || !finiteWithin(camera.yaw,-1e7,1e7) || !finiteWithin(camera.pitch,-Math.PI/2,Math.PI/2)
    || !Array.isArray(camera.offset) || camera.offset.length !== 3 || !camera.offset.every(axis=>finiteWithin(axis,-50000,50000))) return null;
  return { focus, selected, camera, scale: viewScale, days, light };
}

export function sharedUrl(url: string, observation: SharedObservation): string {
  const target = new URL(url);
  target.hash = 'space='+encodeURIComponent(JSON.stringify({ version: 1, ...observation }));
  return target.href;
}

export function readSharedObservation(hash: string): SharedObservation | null {
  if (!hash.startsWith('#space=') || hash.length > 3000) return null;
  try {
    const value = JSON.parse(decodeURIComponent(hash.slice(7)));
    if (value?.version !== 1) return null;
    const location = asLocation(value.location);
    const layers = value.layers;
    const pair = value.pair;
    if (!location || typeof layers?.orbits !== 'boolean' || typeof layers?.labels !== 'boolean' || typeof layers?.axis !== 'boolean') return null;
    if (pair !== null && (!Array.isArray(pair) || pair.length !== 2 || !pair.every(knownWorld) || pair[0] === pair[1])) return null;
    return { location, layers, pair };
  } catch {
    return null;
  }
}
