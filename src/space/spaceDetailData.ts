import { JPL, LUNAR_MAP, WORLDS, type Copy } from './spaceData';
import { clamp, direction, RADIANS, type Vec } from './spaceMath';

export type TerrainId = 'tycho' | 'olympus';
export type MapPoint = { x: number; y: number };
export type Terrain = {
  name: Copy;
  radius: number;
  west: number;
  east: number;
  north: number;
  south: number;
  scaleKm: number;
  reference: Copy;
  sourceName: string;
  source: string;
  endpoints: [MapPoint, MapPoint];
};

export const TERRAIN: Record<TerrainId, Terrain> = {
  tycho: {
    name: ['티코 충돌구', 'Tycho Crater'], radius: WORLDS.moon.radius,
    west: -14, east: -8.625, north: -41.25, south: -45.5, scaleKm: 20,
    reference: ['달 기준 구면 (반지름 1,737.4 km)', 'Lunar reference sphere (radius 1,737.4 km)'],
    sourceName: 'NASA SVS · LRO/LOLA', source: LUNAR_MAP,
    endpoints: [{ x: .10, y: .49 }, { x: .86, y: .49 }]
  },
  olympus: {
    name: ['올림푸스산', 'Olympus Mons'], radius: WORLDS.mars.radius,
    west: 219.125, east: 233.375, north: 24.75, south: 12.75, scaleKm: 100,
    reference: ['화성 기준면 (아레오이드)', 'Martian reference surface (areoid)'],
    sourceName: 'NASA PDS · MGS/MOLA', source: 'https://pds-geosciences.wustl.edu/missions/mgs/megdr.html',
    endpoints: [{ x: .50, y: .50 }, { x: .12, y: .64 }]
  }
};

const PIXELS_PER_DEGREE = 16;

export function terrainGrid(region: Terrain) {
  const degreeKm = region.radius * RADIANS;
  const eastKm = degreeKm * Math.cos((region.north + region.south) / 2 * RADIANS);
  return {
    columns: Math.round((region.east - region.west) * PIXELS_PER_DEGREE),
    rows: Math.round((region.north - region.south) * PIXELS_PER_DEGREE),
    widthKm: (region.east - region.west) * eastKm,
    heightKm: (region.north - region.south) * degreeKm,
    northSampleKm: degreeKm / PIXELS_PER_DEGREE,
    eastSampleKm: eastKm / PIXELS_PER_DEGREE
  };
}

export function positionOnTerrain(region: Terrain, point: MapPoint) {
  return {
    latitude: region.north - point.y * (region.north - region.south),
    longitude: region.west + point.x * (region.east - region.west)
  };
}

export function readTerrain(bytes: ArrayBuffer, columns: number, rows: number) {
  if (bytes.byteLength !== columns * rows * 2) throw new Error('Unexpected elevation grid size');
  const data = new DataView(bytes);
  const meters = Int16Array.from({ length: columns * rows }, (_, index) => data.getInt16(index * 2, true));
  return { meters, columns, rows };
}

export function elevationAt({ meters, columns, rows }: ReturnType<typeof readTerrain>, point: MapPoint) {
  const x = clamp(point.x * columns - .5, 0, columns - 1);
  const y = clamp(point.y * rows - .5, 0, rows - 1);
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, columns - 1), y1 = Math.min(y0 + 1, rows - 1);
  const top = meters[y0 * columns + x0] + (x - x0) * (meters[y0 * columns + x1] - meters[y0 * columns + x0]);
  const bottom = meters[y1 * columns + x0] + (x - x0) * (meters[y1 * columns + x1] - meters[y1 * columns + x0]);
  return top + (y - y0) * (bottom - top);
}

export function terrainProfile(region: Terrain, a: MapPoint, b: MapPoint, elevation: ReturnType<typeof readTerrain>) {
  const toUnit = (point: MapPoint) => {
    const { latitude, longitude } = positionOnTerrain(region, point);
    return direction(longitude * RADIANS, latitude * RADIANS);
  };
  let previous = toUnit(a);
  let distanceKm = 0;
  const profile = Array.from({ length: 81 }, (_, index) => {
    const t = index / 80;
    const point = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    const current = toUnit(point);
    const chord = Math.hypot(current[0] - previous[0], current[1] - previous[1], current[2] - previous[2]);
    distanceKm += 2 * region.radius * Math.asin(chord / 2);
    previous = current;
    return elevationAt(elevation, point);
  });
  return { distanceKm, profile };
}

export const GALILEAN_MOONS = ['io', 'europa', 'ganymede', 'callisto'] as const;
export const HORIZONS = 'https://ssd.jpl.nasa.gov/horizons/';
export const MISSION_START = Date.UTC(2026, 10, 22);
export const MISSION_HOURS = 18 * 24;
const SAMPLE_HOURS = 6;
const SAMPLE_COUNT = MISSION_HOURS / SAMPLE_HOURS + 1;
const VECTOR_BYTES = 12;

export function readMoonVectors(bytes: ArrayBuffer) {
  if (bytes.byteLength !== GALILEAN_MOONS.length * SAMPLE_COUNT * VECTOR_BYTES) throw new Error('Unexpected Horizons vector count');
  return new DataView(bytes);
}

export function galileanPosition(vectors: DataView, moon: typeof GALILEAN_MOONS[number], hours: number): Vec {
  const sample = clamp(hours, 0, MISSION_HOURS) / SAMPLE_HOURS;
  const index = Math.min(Math.floor(sample), SAMPLE_COUNT - 2);
  const offset = (GALILEAN_MOONS.indexOf(moon) * SAMPLE_COUNT + index) * VECTOR_BYTES;
  const next = offset + VECTOR_BYTES;
  const t = sample - index, t2 = t * t, t3 = t2 * t;
  const p0 = 2 * t3 - 3 * t2 + 1, p1 = -2 * t3 + 3 * t2;
  // Cubic Hermite interpolation using positions (100 km) and velocities (m/s).
  const v0 = (t3 - 2 * t2 + t) * SAMPLE_HOURS * 3.6;
  const v1 = (t3 - t2) * SAMPLE_HOURS * 3.6;
  const component = (axis: number) => (p0 * vectors.getInt16(offset + axis * 2, true)
    + p1 * vectors.getInt16(next + axis * 2, true)) * 100
    + v0 * vectors.getInt16(offset + axis * 2 + 6, true) + v1 * vectors.getInt16(next + axis * 2 + 6, true);
  return [component(0), component(1), component(2)];
}
