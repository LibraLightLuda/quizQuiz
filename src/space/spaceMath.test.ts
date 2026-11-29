import { describe, expect, it } from 'vitest';
import { AU_KM, WORLDS } from './spaceData';
import { elevationAt, galileanPosition, MISSION_HOURS, readMoonVectors, readTerrain, TERRAIN, terrainProfile } from './spaceDetailData';
import { add, cameraBasis, hitSphere, length, project, radiusFor, rayAt, scale, sceneAt, sub, zoomCamera, type Camera, type Vec } from './spaceMath';
import { DEFAULT_LAYERS, distanceKm, pairCamera, readSharedObservation, sharedUrl, type Location, type Pair } from './spaceObservation';

describe('space viewer coordinates',()=>{
  it('keeps the point under an off-center pointer in place while zooming',()=>{
    const focus: Vec=[0,0,0];
    const camera: Camera={ yaw: .15, pitch: .2, distance: 4, offset: [0,0,0] };
    const aspect=1.4, x=.23, y=-.18;
    const before=cameraBasis(camera,focus,aspect);
    const ray=rayAt(before,x,y);
    const hit=hitSphere(before.eye,ray,focus,1);
    expect(hit).not.toBeNull();
    const surface=add(before.eye,scale(ray,hit!));
    const zoomed=zoomCamera(camera,focus,1,aspect,x,y,.73,300);
    expect(zoomed.distance).toBeLessThan(camera.distance);
    const projected=project(surface,cameraBasis(zoomed,focus,aspect));
    expect(projected.x).toBeCloseTo(x,6);
    expect(projected.y).toBeCloseTo(y,6);
  });

  it('uses one scale for distances and diameters in the real view',()=>{
    const scene=sceneAt(150,'real');
    const distance=length(sub(scene.position.moon,scene.position.earth))*AU_KM/10;
    expect(distance).toBeCloseTo(WORLDS.moon.orbitKm!,4);
    expect(radiusFor(WORLDS.earth,'real')*AU_KM/10).toBeCloseTo(WORLDS.earth.radius,5);
    expect(length(scene.position.neptune)*AU_KM/10).toBeGreaterThan(29*AU_KM);
  });

  it('advances moons by their periods and keeps the eye above the globe',()=>{
    const start=sceneAt(7,'real');
    const after=sceneAt(7+WORLDS.io.period!,'real');
    expect(length(sub(sub(start.position.io,start.position.jupiter),sub(after.position.io,after.position.jupiter)))).toBeLessThan(1e-10);
    const close: Camera={ yaw: 0,pitch: 0,distance: 1.12,offset: [0,0,0] };
    expect(zoomCamera(close,[0,0,0],1,1,0,0,.1,40).distance).toBeCloseTo(1.031);
  });
});

describe('observation data', () => {
  it('fits both measured bodies on a narrow screen and reads their physical distance', () => {
    const pair: Pair = ['earth','moon'];
    const aspect = .55;
    for (const viewScale of ['map','real'] as const) {
      const scene = sceneAt(420,viewScale);
      const camera = pairCamera(scene,pair,aspect);
      const basis = cameraBasis(camera,scene.position.earth,aspect);
      for (const id of pair) {
        const point = project(scene.position[id],basis);
        expect(Math.max(Math.abs(point.x),Math.abs(point.y))).toBeLessThan(.75);
      }
    }
    expect(distanceKm(sceneAt(420,'real'),pair)).toBeCloseTo(384400,3);
  });

  it('round trips a shared view on a Pages subpath and rejects invalid coordinates and worlds', () => {
    const location: Location = { focus: null, selected: 'moon', scale: 'real', days: 20.125, light: 28,
      camera: { offset: [1,2,3], distance: 4, yaw: .9, pitch: -.5 } };
    const observation = { location, layers: { ...DEFAULT_LAYERS, labels: false }, pair: ['earth','moon'] as Pair };
    const url = new URL(sharedUrl('https://example.test/quizQuiz/?lang=ko#other',observation));
    expect(url.pathname+url.search).toBe('/quizQuiz/?lang=ko');
    expect(readSharedObservation(url.hash)).toEqual(observation);
    expect(readSharedObservation('#space=%E0')).toBeNull();
    expect(readSharedObservation(url.hash.replace('moon','constructor'))).toBeNull();
    const invalid = { ...observation, location: { ...location, camera: { ...location.camera, distance: -1 } } };
    expect(readSharedObservation(new URL(sharedUrl(url.href,invalid)).hash)).toBeNull();
  });

  it('interpolates signed elevations and measures the transect in physical units', () => {
    const tycho = TERRAIN.tycho;
    const bytes = new DataView(new ArrayBuffer(12));
    [450, -3200, 675, 450, -3200, 675].forEach((height, index) => bytes.setInt16(index * 2, height, true));
    const lunar = readTerrain(bytes.buffer, 3, 2);
    const transect = terrainProfile(tycho, ...tycho.endpoints, lunar);
    expect(transect.distanceKm).toBeGreaterThan(89);
    expect(transect.distanceKm).toBeLessThan(91);
    expect(elevationAt(lunar, { x: .5, y: .5 })).toBe(-3200);
    expect(Math.min(...transect.profile)).toBeLessThan(-3000);
  });

  it('interpolates Io within 800 km of the independent Horizons midpoint', () => {
    const bytes = new DataView(new ArrayBuffer(3504));
    // Exported samples for 2026-11-22 at 00:00 and 06:00 UTC.
    [-2910, -3065, 0, 12593, -11865, -8, 538, -4176, -2, 17213, 2286, -4]
      .forEach((value, index) => bytes.setInt16(index * 2, value, true));
    const data = readMoonVectors(bytes.buffer);
    expect(galileanPosition(data, 'io', 0)).toEqual([-291000, -306500, 0]);
    const position = galileanPosition(data, 'io', 3);
    const reference = [-131278, -400928, -114];
    expect(Math.hypot(...position.map((value, axis) => value - reference[axis]))).toBeLessThan(800);
    expect(galileanPosition(data, 'io', MISSION_HOURS + 1)).toEqual(galileanPosition(data, 'io', MISSION_HOURS));
  });
});
