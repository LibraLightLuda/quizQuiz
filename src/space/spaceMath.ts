import { AU_KM, MOONS, PLANETS, WORLDS, type World } from './spaceData';

export type Vec = [number, number, number];
export type Camera = { offset: Vec; distance: number; yaw: number; pitch: number };
export type Scene = { position: Record<string, Vec>; orbits: Record<string, Vec[]>; scale: 'map' | 'real' };

export const RADIANS = Math.PI / 180;
const TAU = 2 * Math.PI;
export const FOV = Math.tan(44 * RADIANS / 2);
export const KM_UNIT = AU_KM / 10;
export const add = (a: Vec, b: Vec): Vec => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
export const sub = (a: Vec, b: Vec): Vec => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
export const scale = (a: Vec, n: number): Vec => [a[0]*n, a[1]*n, a[2]*n];
export const dot = (a: Vec, b: Vec) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const length = (a: Vec) => Math.hypot(...a);
export const unit = (a: Vec) => scale(a, 1 / (length(a) || 1));
export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
export const direction = (yaw: number, pitch: number): Vec => [Math.cos(pitch)*Math.sin(yaw), Math.sin(pitch), Math.cos(pitch)*Math.cos(yaw)];
export const angles = (v: Vec) => ({ yaw: Math.atan2(v[0], v[2]), pitch: Math.asin(unit(v)[1]) });

// JPL table 1, 1800–2050. Position is heliocentric, with the Earth–Moon barycenter as Earth's approximation.
// a, e, I, L, longitude of perihelion, longitude of ascending node, followed by rates per Julian century.
const ELEMENTS = [
  [.38709927,.20563593,7.00497902,252.25032350,77.45779628,48.33076593,.00000037,.00001906,-.00594749,149472.67411175,.16047689,-.12534081],
  [.72333566,.00677672,3.39467605,181.97909950,131.60246718,76.67984255,.00000390,-.00004107,-.00078890,58517.81538729,.00268329,-.27769418],
  [1.00000261,.01671123,-.00001531,100.46457166,102.93768193,0,.00000562,-.00004392,-.01294668,35999.37244981,.32327364,0],
  [1.52371034,.09339410,1.84969142,-4.55343205,-23.94362959,49.55953891,.00001847,.00007882,-.00813131,19140.30268499,.44441088,-.29257343],
  [5.20288700,.04838624,1.30439695,34.39644051,14.72847983,100.47390909,-.00011607,-.00013253,-.00183714,3034.74612775,.21252668,.20469106],
  [9.53667594,.05386179,2.48599187,49.95424423,92.59887831,113.66242448,-.00125060,-.00050991,.00193609,1222.49362201,-.41897216,-.28867794],
  [19.18916464,.04725744,.77263783,313.23810451,170.95427630,74.01692503,-.00196176,-.00004397,-.00242939,428.48202785,.40805281,.04240589],
  [30.06992276,.00859048,1.77004347,-55.12002969,44.96476227,131.78422574,.00026291,.00005105,.00035372,218.45945325,-.32241464,-.00508664]
];
const MAP_DISTANCES = [6,9,13,17,25,35,46,58];
const MAP_RADII: Record<string, number> = { sun: 2.2, mercury: .42, venus: .63, earth: .77, mars: .52, jupiter: 1.42, saturn: 1.15, uranus: .82, neptune: .81 };
// Rotation periods from the NASA Planetary Fact Sheet, in hours. The tilted poles encode retrograde rotation.
const ROTATION_HOURS: Record<string, number> = { sun: 25.4 * 24, mercury: 1407.6, venus: 5832.5, earth: 23.9, mars: 24.6, jupiter: 9.9, saturn: 10.7, uranus: 17.2, neptune: 16.1 };
export const LIVE_DAYS_PER_SECOND = 1 / 24;

export function spinAt(world: World, days: number, positions: Scene['position']): number {
  if (world.parent) {
    // Keep the same hemisphere facing the parent in the teaching model.
    const towardParent = sub(positions[world.parent], positions[world.id]);
    return Math.atan2(towardParent[0], towardParent[2]);
  }
  return -(days * 24 / ROTATION_HOURS[world.id] % 1) * TAU;
}

export function rotateLongitude([x, y, z]: Vec, rotation: number): Vec {
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  return [cos * x + sin * z, y, -sin * x + cos * z];
}

export function orientSurface(world: World, rotation: number, point: Vec): Vec {
  const [x, y, z] = rotateLongitude(point, rotation);
  const tilt = (world.tilt ?? 0) * RADIANS;
  const c = Math.cos(tilt), s = Math.sin(tilt);
  return [x * c - y * s, x * s + y * c, z];
}

export function radiusFor(world: World, mode: Scene['scale']): number {
  if (mode === 'real') return world.radius / KM_UNIT;
  if (!world.parent) return MAP_RADII[world.id];
  const parent = WORLDS[world.parent];
  return MAP_RADII[world.parent] * clamp(world.radius / parent.radius, .08, .4);
}

export function sceneAt(days: number, mode: Scene['scale'], planetTracks?: Scene['orbits']): Scene {
  const position: Scene['position'] = { sun: [0,0,0] };
  const orbits: Scene['orbits'] = {};
  const centuries = days / 36525;
  for (const [index, id] of PLANETS.entries()) {
    const el = ELEMENTS[index];
    const [a, e, inclination, longitude, perihelion, node] = el.slice(0,6).map((value, i) => value + el[6+i]*centuries);
    const distance = mode === 'real' ? a*10 : MAP_DISTANCES[index];
    const n = node * RADIANS, i = inclination * RADIANS, w = (perihelion-node)*RADIANS;
    const sinN = Math.sin(n), cosN = Math.cos(n), sinW = Math.sin(w), cosW = Math.cos(w);
    const sinI = Math.sin(i), cosI = Math.cos(i), minorAxis = distance * Math.sqrt(1 - e*e);
    const at = (anomaly: number): Vec => {
      const x = distance*(Math.cos(anomaly)-e), z = minorAxis*Math.sin(anomaly);
      const u = cosW*x - sinW*z, v = sinW*x + cosW*z;
      return [cosN*u - sinN*v*cosI, v*sinI, sinN*u + cosN*v*cosI];
    };
    const mean = ((longitude - perihelion)*RADIANS) % TAU;
    let eccentric = mean;
    for (let j = 0; j < 5; j++) eccentric -= (eccentric-e*Math.sin(eccentric)-mean)/(1-e*Math.cos(eccentric));
    position[id] = at(eccentric);
    orbits[id] = planetTracks?.[id] ?? Array.from({ length: 96 }, (_, step) => at(step * TAU / 96));
  }
  for (const moon of MOONS) {
    const parent = WORLDS[moon.parent!];
    const relative = moon.orbitKm! / parent.radius;
    const distance = mode === 'real' ? moon.orbitKm! / KM_UNIT : radiusFor(parent, mode) * (1.6 + 1.25*Math.log(relative));
    const tilt = (moon.orbitTilt ?? 0)*RADIANS;
    const center = position[parent.id];
    const at = (a: number): Vec => add(center, [distance*Math.sin(a), distance*Math.cos(a)*Math.sin(tilt), distance*Math.cos(a)*Math.cos(tilt)]);
    position[moon.id] = at((moon.phase ?? 0)*RADIANS - days/moon.period!*TAU);
    orbits[moon.id] = Array.from({ length: 48 }, (_, step) => at(step*TAU/48));
  }
  return { position, orbits, scale: mode };
}

export function cameraBasis(camera: Camera, focus: Vec, aspect: number) {
  const back = direction(camera.yaw, camera.pitch);
  const right: Vec = [Math.cos(camera.yaw),0,-Math.sin(camera.yaw)];
  const up: Vec = [-Math.sin(camera.pitch)*Math.sin(camera.yaw),Math.cos(camera.pitch),-Math.sin(camera.pitch)*Math.cos(camera.yaw)];
  const eye = add(add(focus,camera.offset),scale(back,camera.distance));
  return { back, right, up, eye, f: [1/(FOV*aspect),1/FOV] as const };
}
export type Basis = ReturnType<typeof cameraBasis>;

export function project(point: Vec, basis: Basis) {
  const relative = sub(point, basis.eye);
  const depth = -dot(relative,basis.back);
  return { depth, x: dot(relative,basis.right)*basis.f[0]/depth, y: dot(relative,basis.up)*basis.f[1]/depth };
}

export function rayAt(basis: Basis, x: number, y: number) {
  return unit(add(scale(basis.back,-1),add(scale(basis.right,x/basis.f[0]),scale(basis.up,y/basis.f[1]))));
}

export function hitSphere(eye: Vec, ray: Vec, center: Vec, radius: number): number | null {
  const delta = sub(center,eye);
  const closest = dot(delta,ray);
  const discriminant = radius*radius - dot(delta,delta) + closest*closest;
  if (discriminant < 0) return null;
  const hit = closest-Math.sqrt(discriminant);
  return hit > 0 ? hit : null;
}

export function zoomCamera(camera: Camera, focus: Vec, radius: number, aspect: number, x: number, y: number, factor: number, max: number): Camera {
  const basis = cameraBasis(camera,focus,aspect);
  const ray = rayAt(basis,x,y);
  const hit = hitSphere(basis.eye,ray,focus,radius);
  const depth = hit === null ? camera.distance : -hit * dot(ray,basis.back);
  const requested = clamp(camera.distance*factor, radius*1.031, max);
  const nextDistance = hit === null ? requested : Math.max(requested, camera.distance-depth+radius*.03);
  const movement = camera.distance-nextDistance;
  const translation = scale(add(scale(basis.right,x/basis.f[0]),scale(basis.up,y/basis.f[1])),movement);
  // Translating along the projection ray holds its angle on screen. Bound travel so the eye stays outside the globe.
  const next = { ...camera, distance: nextDistance, offset: add(camera.offset,translation) };
  const nextEye = cameraBasis(next,focus,aspect).eye;
  if (movement > 0 && (length(sub(nextEye,focus)) < radius*1.028 || (hit !== null && movement > depth-radius*.025))) return camera;
  return next;
}

export const TYCHO = { lat: -43.37*RADIANS, longitude: -11.32*RADIANS, diameter: 85 };
export const tychoDirection = direction(TYCHO.longitude, TYCHO.lat);
export const olympusDirection = direction(-133.8*RADIANS,18.65*RADIANS);
