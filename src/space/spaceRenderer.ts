import { moonsOf, PLANETS, WORLDS } from './spaceData';
import { add, cameraBasis, direction, dot, length, olympusDirection, orientSurface, project, radiusFor, RADIANS, rotateLongitude, scale, spinAt, sub, tychoDirection, unit, type Basis, type Camera, type Scene, type Vec } from './spaceMath';

import { FRAGMENT, VERTEX } from './spaceShaders';
import type { Pair } from './spaceObservation';

type Mesh = { buffer: WebGLBuffer; count: number; indices?: WebGLBuffer };
type Texture = { texture: WebGLTexture; ready: boolean };
type PointLabel = { id: string; x: number; y: number; depth: number; diameter: number };
export type View = { basis: Basis; labels: PointLabel[]; height: number; reliefWorld?: string };
export type Frame = { scene: Scene; camera: Camera; selected: string; focus: string | null; light: number | null; axis: boolean; orbits: boolean; labels: boolean; width: number; height: number; days: number; measured: Pair | null };

const bodyForms = { potato: 1, ice: 2, volcanic: 3, haze: 4, broken: 5 };
const ASSET_ROOT = import.meta.env.BASE_URL + 'space/';
// Equatorial and polar radii relative to the catalog's mean radius.
const shapes: Record<string, [number, number]> = {
  earth: [1.001, .998], mars: [1.002,.996], jupiter: [1.023,.955],
  saturn: [1.035,.934], uranus: [1.008,.984], neptune: [1.006,.988]
};
const atmospheres: Record<string, { color: Vec; spread: number; density: number }> = {
  venus: { color: [1,.74,.37], spread: 1.045, density: .92 },
  earth: { color: [.22,.59,1], spread: 1.064, density: 1.14 },
  mars: { color: [1,.43,.21], spread: 1.029, density: .64 },
  jupiter: { color: [.83,.64,.46], spread: 1.023, density: .55 },
  saturn: { color: [1,.77,.44], spread: 1.024, density: .54 },
  uranus: { color: [.49,.94,1], spread: 1.043, density: .76 },
  neptune: { color: [.31,.58,1], spread: 1.047, density: .82 },
  titan: { color: [.98,.50,.21], spread: 1.10, density: 1.05 }
};

function sphere(columns: number, rows: number) {
  const stride = columns+1;
  const data = new Float32Array(stride*(rows+1)*5);
  const indices = new Uint16Array(columns*rows*6);
  for (let y=0;y<=rows;y++) for (let x=0;x<=columns;x++) {
    const point = direction((x/columns-.5)*2*Math.PI,(y/rows-.5)*Math.PI);
    const index = y*stride+x;
    data.set([...point,x/columns,y/rows],index*5);
    if (x<columns && y<rows) {
      indices.set([index,index+1,index+stride,index+1,index+stride+1,index+stride],(y*columns+x)*6);
    }
  }
  return { data, indices };
}

function ring() {
  const data: number[] = [];
  for (let i=0;i<=256;i++) {
    const a = 2*Math.PI*i/256;
    for (const r of [1.22,2.345]) data.push(r*Math.sin(a),0,r*Math.cos(a),r,i/256);
  }
  return new Float32Array(data);
}

function starField() {
  let seed = 62071;
  const random = () => {
    seed = (1664525*seed+1013904223) >>> 0;
    return seed/4294967296;
  };
  const data: number[] = [];
  for (let i=0;i<2600;i++) {
    const yaw = random()*2*Math.PI;
    const latitude = i<1700 ? Math.asin(random()*2-1) : .32*(random()+random()+random()-1.5);
    const [x,y,z] = direction(yaw,latitude);
    const point = i<1700 ? [x,y,z] : [x,y*.85-z*.527,y*.527+z*.85];
    data.push(...point,Math.pow(random(), i<1700 ? 2.1 : 4)*.94,random());
  }
  return new Float32Array(data);
}

function colorVector(color: string): Vec {
  const rgb = parseInt(color.slice(1),16);
  return [(rgb>>16)/255,((rgb>>8)&255)/255,(rgb&255)/255];
}

export function createRenderer(canvas: HTMLCanvasElement, invalidate: () => void) {
  const context = canvas.getContext('webgl', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!context) throw new Error('WebGL unavailable');
  const gl: WebGLRenderingContext = context;
  const shader = (kind: number, source: string) => {
    const result = gl.createShader(kind)!;
    gl.shaderSource(result,source);
    gl.compileShader(result);
    if (!gl.getShaderParameter(result,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(result) ?? 'Shader failed');
    return result;
  };
  const relief = gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) > 0;
  const vertexSource = relief ? VERTEX
    .replace('// ELEVATION_UNIFORMS','uniform sampler2D uHeight; uniform float uHasHeight; uniform vec2 uTerrainRange;')
    .replace('// ELEVATION_SAMPLE','if (uHasHeight > .5) vertex *= 1.0 + (texture2D(uHeight,aUv).r-uTerrainRange.x)*uTerrainRange.y;')
    : VERTEX;
  const antialiasRings = gl.getExtension('OES_standard_derivatives');
  const fragmentSource = antialiasRings
    ? '#extension GL_OES_standard_derivatives : enable\n' + FRAGMENT.replace('/* RING_EDGE */ .001', 'max(.001, .8*fwidth(r))')
    : FRAGMENT;
  const vertex = shader(gl.VERTEX_SHADER,vertexSource), fragment = shader(gl.FRAGMENT_SHADER,fragmentSource);
  const program = gl.createProgram()!;
  gl.attachShader(program,vertex);
  gl.attachShader(program,fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Program failed');
  gl.useProgram(program);

  const names = ['Right','Up','Back','Center','Projection','Radius','Tilt','Form','Map','Height','Color','Light','Kind','HasMap','HasHeight','Near','Spin','Shape','North','Phase','Material','PixelRatio','TerrainRange'];
  const u = Object.fromEntries(names.map(name => [name,gl.getUniformLocation(program,'u'+name)]));
  const p = gl.getAttribLocation(program,'aPosition'), uv = gl.getAttribLocation(program,'aUv');
  const mesh = (data: Float32Array<ArrayBuffer>, elements?: Uint16Array<ArrayBuffer>): Mesh => {
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    if (!elements) return { buffer, count: data.length/5 };
    const indices = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,elements,gl.STATIC_DRAW);
    return { buffer, indices, count: elements.length };
  };
  const globe = (columns: number, rows: number) => {
    const { data, indices } = sphere(columns, rows);
    return mesh(data,indices);
  };
  const coarse = globe(36,22), fine = globe(96,58), close = globe(168,100);
  const rings = mesh(ring()), stars = mesh(starField());
  const lines = gl.createBuffer()!;
  const placeholder = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D,placeholder);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([128,128,128,255]));
  const textures = new Map<string,Texture>();
  const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
  let disposed = false;

  const textureFor = (name: string, format = 'jpg') => {
    const existing = textures.get(name);
    if (existing) return existing;
    const asset = { texture: gl.createTexture()!, ready: false };
    const image = new Image();
    image.onload = () => {
      if (disposed) return;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,asset.texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,name.includes('-height') ? gl.NONE : gl.BROWSER_DEFAULT_WEBGL);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      if (anisotropy) gl.texParameterf(gl.TEXTURE_2D,anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      asset.ready = true;
      invalidate();
    };
    image.src = ASSET_ROOT + name + '.' + format;
    textures.set(name,asset);
    return asset;
  };

  const setColor = (color: Vec) => gl.uniform3fv(u.Color,color);
  const setMesh = (buffer: WebGLBuffer) => {
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p,3,gl.FLOAT,false,20,0);
    gl.enableVertexAttribArray(uv); gl.vertexAttribPointer(uv,2,gl.FLOAT,false,20,12);
  };
  const draw = (geometry: Mesh, kind: number) => {
    setMesh(geometry.buffer);
    if (geometry.indices) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,geometry.indices);
      gl.drawElements(kind,geometry.count,gl.UNSIGNED_SHORT,0);
    } else gl.drawArrays(kind,0,geometry.count);
  };
  gl.uniform1i(u.Map,0);
  gl.uniform1i(u.Height,1);

  function render(frame: Frame): View {
    const { camera, scene, selected, focus, light } = frame;
    const dpr = Math.min(window.devicePixelRatio || 1,frame.width < 560 ? 1.35 : 1.65);
    const width = Math.max(1,Math.floor(frame.width*dpr)), height = Math.max(1,Math.floor(frame.height*dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width=width; canvas.height=height;
    }
    gl.viewport(0,0,width,height);
    gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);

    const center = scene.position[focus ?? 'sun'];
    const basis = cameraBasis(camera,center,width/height);
    const factor = 1/camera.distance;
    gl.uniform3fv(u.Right,basis.right); gl.uniform3fv(u.Up,basis.up); gl.uniform3fv(u.Back,basis.back);
    gl.uniform2f(u.Projection,...basis.f);
    gl.uniform1f(u.PixelRatio,dpr);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.uniform1f(u.Kind,5);
    draw(stars,gl.POINTS);
    gl.enable(gl.DEPTH_TEST);

    function bodyUniforms(id: string, kind: number, size: number) {
      const world = WORLDS[id];
      const pos = scene.position[id];
      const tilt = (world.tilt ?? 0)*RADIANS;
      const spin = spinAt(world,frame.days,scene.position);
      let lighting = unit(sub(scene.position.sun,pos));
      if (light !== null && id === focus && (id === 'moon' || id === 'mars')) {
        const landmark = id === 'moon' ? tychoDirection : olympusDirection;
        const east = unit([landmark[2],0,-landmark[0]]);
        const inclination = light*RADIANS;
        lighting = orientSurface(world,spin,add(scale(landmark,Math.sin(inclination)),scale(east,Math.cos(inclination))));
      }
      gl.uniform3fv(u.Center,sub(pos,basis.eye).map(value => value*factor));
      gl.uniform3fv(u.Light,lighting);
      gl.uniform3f(u.North,-Math.sin(tilt),Math.cos(tilt),0);
      gl.uniform2fv(u.Shape,shapes[id] ?? [1,1]);
      gl.uniform1f(u.Kind,kind);
      gl.uniform1f(u.Tilt,tilt);
      gl.uniform1f(u.Radius,size*factor);
      gl.uniform1f(u.Form,id === 'sun' ? -1 : world.form ? bodyForms[world.form] : 0);
      gl.uniform1f(u.Spin,kind === 1 ? 0 : spin);
      const phase = (frame.days * (id === 'sun' ? .83 : .12)) % 1;
      gl.uniform1f(u.Phase,phase);
    }

    function stroke(points: Vec[], tint: Vec, closed: boolean) {
      const data = new Float32Array(points.length*5);
      for (let i=0;i<points.length;i++) {
        const pos = sub(points[i],basis.eye);
        data.set(pos.map(value => value*factor),i*5);
      }
      gl.uniform3f(u.Center,0,0,0);
      gl.uniform1f(u.Kind,2); gl.uniform1f(u.Tilt,0); gl.uniform1f(u.Form,0); gl.uniform1f(u.Radius,1);
      gl.uniform1f(u.Spin,0); gl.uniform2f(u.Shape,1,1);
      setColor(tint);
      setMesh(lines);
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
      gl.drawArrays(closed ? gl.LINE_LOOP : gl.LINES,0,points.length);
    }

    const family = WORLDS[selected].parent ?? selected;
    const familyRadius = radiusFor(WORLDS[family],scene.scale);
    const systemMoons = focus ? moonsOf(family) : [];
    const extent = Math.max(familyRadius*55,...systemMoons.map(moon=>length(sub(scene.position[family],scene.position[moon.id]))*6));
    const moonIds = camera.distance < extent ? systemMoons.map(moon=>moon.id) : [];
    const closeToFamily = focus && camera.distance < familyRadius*10;
    gl.depthMask(false);
    for (const id of frame.orbits ? [...(closeToFamily ? [] : PLANETS),...moonIds] : []) {
      if (camera.distance > radiusFor(WORLDS[selected],scene.scale)*1.85 || !focus) {
        stroke(scene.orbits[id],id === family ? [.32,.52,.79] : [.19,.28,.43],true);
      }
    }
    gl.depthMask(true);

    const labels: PointLabel[] = [];
    const visible = new Set(['sun',...PLANETS,...moonIds,...(frame.measured ?? [])]);
    const labelCandidates = [];
    const halos: { id: string; radius: number; mesh: Mesh }[] = [];
    let drawSaturnRings = false;
    let reliefWorld: string | undefined;
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    for (const id of visible) {
      const world = WORLDS[id];
      const pos = scene.position[id], radius = radiusFor(world,scene.scale);
      const projected = project(pos,basis);
      const screenSize = radius*basis.f[1]*frame.height/projected.depth;
      const extent = id === 'saturn' ? 2.5 : 1.35;
      if (projected.depth <= -radius*extent || (projected.depth>radius*extent && (Math.abs(projected.x)>1+extent*screenSize/frame.width || Math.abs(projected.y)>1+extent*screenSize/frame.height))) continue;
      if (frame.labels && id !== focus && projected.depth>0 && Math.abs(projected.x)<.99 && Math.abs(projected.y)<.98) {
        labelCandidates.push({ id, x: (projected.x+1)/2*frame.width, y: (1-projected.y)/2*frame.height, depth: projected.depth, diameter: screenSize });
      }
      if (screenSize < .6 && projected.depth > radius) continue;
      if (id === 'saturn') drawSaturnRings = true;
      const geometry = screenSize > 460 || projected.depth <= radius*1.8 ? close : screenSize > 90 ? fine : coarse;
      const map = world.texture && screenSize > 4 ? textureFor(world.texture) : null;
      const terrainVisible = screenSize > 75 || projected.depth <= radius*1.8;
      const heightMap = terrainVisible && id === 'moon' ? textureFor('moon-height') :
        terrainVisible && id === 'mars' ? textureFor('mars-height-v1','png') : null;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,map && map.ready ? map.texture : placeholder);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,heightMap?.ready ? heightMap.texture : placeholder);
      bodyUniforms(id,0,radius);
      gl.uniform1f(u.HasMap,map && map.ready ? 1 : 0);
      gl.uniform1f(u.HasHeight,heightMap?.ready ? 1 : 0);
      if (heightMap) gl.uniform2f(u.TerrainRange,id === 'mars' ? 10000/32000 : .5,id === 'mars' ? 32/world.radius : .014);
      if (heightMap?.ready && id === focus) reliefWorld = id;
      gl.uniform1f(u.Near,Math.min(1,Math.max(0,(screenSize-40)/160)));
      gl.uniform1f(u.Material,id === 'earth' ? 1 : id === 'saturn' ? 2 : 0);
      setColor(colorVector(world.color));
      draw(geometry,gl.TRIANGLES);
      const atmosphere = atmospheres[id];
      if ((id === 'sun' || atmosphere) && screenSize > 13 && length(sub(pos,basis.eye)) > radius*(atmosphere?.spread ?? 1.30)*1.04) {
        halos.push({ id, radius, mesh: screenSize > 145 ? fine : coarse });
      }
    }

    gl.depthMask(false);
    gl.cullFace(gl.FRONT);
    for (const halo of halos) {
      const atmosphere = atmospheres[halo.id];
      bodyUniforms(halo.id,atmosphere ? 3 : 4,halo.radius*(atmosphere?.spread ?? 1.27));
      if (atmosphere) {
        setColor(atmosphere.color);
        gl.uniform1f(u.Material,atmosphere.density);
      }
      draw(halo.mesh,gl.TRIANGLES);
    }
    gl.disable(gl.CULL_FACE);
    if (drawSaturnRings) {
      bodyUniforms('saturn',1,radiusFor(WORLDS.saturn,scene.scale));
      draw(rings,gl.TRIANGLE_STRIP);
    }
    gl.depthMask(true);
    if (frame.axis && WORLDS[selected].tilt !== undefined) {
      const tilt = WORLDS[selected].tilt!*RADIANS;
      const radius = radiusFor(WORLDS[selected],scene.scale)*1.7;
      const offset: Vec = [-Math.sin(tilt)*radius,Math.cos(tilt)*radius,0];
      const pos = scene.position[selected];
      stroke([sub(pos,offset),sub(pos,offset.map(x=>-x) as Vec)],[.53,.94,1],false);
    }

    for (const entry of labelCandidates.sort((a,b) => (b.id===selected?1:0)-(a.id===selected?1:0) || a.depth-b.depth)) {
      if (entry.diameter > frame.height*.65 || labels.some(item=>Math.abs(item.x-entry.x)<52 && Math.abs(item.y-entry.y)<26)) continue;
      labels.push(entry);
    }
    return { basis, labels, height: frame.height, reliefWorld };
  }

  return {
    render,
    dispose() {
      disposed = true;
      for (const geometry of [coarse,fine,close,rings,stars]) {
        gl.deleteBuffer(geometry.buffer);
        if (geometry.indices) gl.deleteBuffer(geometry.indices);
      }
      gl.deleteBuffer(lines); gl.deleteTexture(placeholder);
      for (const asset of textures.values()) gl.deleteTexture(asset.texture);
      gl.deleteProgram(program);
    }
  };
}

export function tychoMarker(view: View, center: Vec, radius: number, width: number, longitude: number) {
  const direction = rotateLongitude(tychoDirection,longitude);
  const surface = center.map((value,i)=>value+direction[i]*radius*1.0005) as Vec;
  const point = project(surface,view.basis);
  const fromCenter = sub(view.basis.eye,center);
  const visibility = dot(fromCenter,direction);
  if (point.depth <= 0 || visibility <= radius || length(fromCenter) > 5*radius || Math.abs(point.x)>.94 || Math.abs(point.y)>.9) return null;
  return { x: (point.x+1)*width/2, y: (1-point.y)*view.height/2 };
}
