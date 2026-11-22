import { moonsOf, PLANETS, WORLDS } from './spaceData';
import { cameraBasis, direction, length, project, radiusFor, RADIANS, sub, tychoDirection, unit, type Basis, type Camera, type Scene, type Vec } from './spaceMath';

const VERTEX = `
attribute vec3 aPosition;
attribute vec2 aUv;
uniform vec3 uRight, uUp, uBack, uCenter;
uniform vec2 uProjection;
uniform float uRadius, uTilt, uForm;
// ELEVATION_UNIFORMS
varying vec2 vUv;
varying vec3 vNormal;
varying float vDepth;
void main() {
  vec3 v = aPosition;
  // ELEVATION_SAMPLE
  if (uForm > 0.5 && uForm < 1.5) {
    float lump = 1.0 + 0.095*sin(8.0*v.x+3.0*v.y)*cos(6.0*v.z-5.0*v.y);
    v *= vec3(1.23,.81,.93)*lump;
  }
  float c = cos(uTilt), s = sin(uTilt);
  mat3 tilt = mat3(c,s,0., -s,c,0., 0.,0.,1.);
  vec3 p = uCenter + tilt*v*uRadius;
  float d = -dot(p,uBack);
  gl_Position = vec4(dot(p,uRight)*uProjection.x,dot(p,uUp)*uProjection.y,d-0.0009,d);
  vUv=aUv;
  vNormal=tilt*aPosition;
  vDepth=d;
}`;

const FRAGMENT = `
precision highp float;
uniform sampler2D uMap, uHeight;
uniform vec3 uColor, uLight;
uniform float uKind, uHasMap, uHasHeight, uForm, uTilt, uNear;
varying vec2 vUv;
varying vec3 vNormal;
varying float vDepth;
float noise(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float grains(vec2 p) {
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(noise(i),noise(i+vec2(1,0)),f.x),mix(noise(i+vec2(0,1)),noise(i+1.),f.x),f.y);
}
void main(){
  if (uKind > 1.5) { gl_FragColor=vec4(uColor,.5); return; }
  if (uKind > .5) {
    float r=vUv.x;
    float cassini=1.-smoothstep(.016,.022,abs(r-.68));
    float bands=.66+.16*sin(r*47.)+.1*sin(r*222.);
    float edge=smoothstep(0.,.045,r)*(1.-smoothstep(.97,1.,r));
    gl_FragColor=vec4(uColor*bands,edge*(1.-cassini*.96)*(.49+bands*.36)); return;
  }
  vec3 n=normalize(vNormal), base=uColor;
  if (uHasMap > .5) base=texture2D(uMap,vUv).rgb;
  else if (uForm > .5) {
    vec2 uv=vUv;
    float ground=grains(uv*vec2(33.,17.))*.42+grains(uv*vec2(117.,63.))*.16;
    base*=.55+ground;
    if (uForm > 1.5 && uForm < 2.5) {
      float trail=abs(sin(135.*uv.x+11.*sin(uv.y*14.)+ground*12.));
      base=mix(base*1.5,base*vec3(.78,.45,.35),1.-smoothstep(.035,.23,trail));
    } else if (uForm > 2.5 && uForm < 3.5) {
      base=mix(vec3(.35,.14,.08),base*1.8,smoothstep(.17,.31,ground));
    } else if (uForm > 3.5 && uForm < 4.5) {
      base=uColor*(.84+.16*sin(uv.y*33.+ground));
    } else {
      float marks=grains(uv*vec2(84.,41.));
      base*=.88+.42*smoothstep(.61,.9,marks);
    }
  }
  if (uHasHeight > .5) {
    vec2 dx=vec2(1./1024.,0.), dy=vec2(0.,1./512.);
    float hx=texture2D(uHeight,vUv+dx).r-texture2D(uHeight,vUv-dx).r;
    float hy=texture2D(uHeight,vUv+dy).r-texture2D(uHeight,vUv-dy).r;
    vec3 north=vec3(-sin(uTilt),cos(uTilt),0.);
    vec3 east=normalize(cross(north,n)+vec3(.000001));
    vec3 up=normalize(cross(n,east));
    n=normalize(n-(east*hx+up*hy)*mix(1.1,5.0,uNear));
  }
  float sun=clamp(dot(n,uLight),0.,1.);
  float lit=.12+.92*pow(sun,.72);
  if (uForm < -.5) lit=1.19;
  gl_FragColor=vec4(base*lit,1.);
}`;

type Mesh = { buffer: WebGLBuffer; count: number };
type Texture = { texture: WebGLTexture; ready: boolean };
type PointLabel = { id: string; x: number; y: number; depth: number; diameter: number };
export type View = { basis: Basis; labels: PointLabel[]; height: number };
export type Frame = { scene: Scene; camera: Camera; selected: string; focus: string | null; light: number | null; axis: boolean; width: number; height: number };

const bodyForms = { potato: 1, ice: 2, volcanic: 3, haze: 4, broken: 5 };
const ASSET_ROOT = import.meta.env.BASE_URL + 'space/';

function sphere(columns: number, rows: number) {
  const data: number[] = [];
  const point = (x: number,y: number) => {
    const angle = direction((x/columns-.5)*2*Math.PI,(y/rows-.5)*Math.PI);
    data.push(...angle,x/columns,y/rows);
  };
  for (let y=0;y<rows;y++) for (let x=0;x<columns;x++) {
    point(x,y); point(x+1,y); point(x,y+1);
    point(x+1,y); point(x+1,y+1); point(x,y+1);
  }
  return data;
}

function ring() {
  const data: number[] = [];
  for (let i=0;i<=160;i++) {
    const a = 2*Math.PI*i/160;
    for (const [r,uv] of [[1.22,0],[2.31,1]]) data.push(r*Math.sin(a),0,r*Math.cos(a),uv,0);
  }
  return data;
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
    .replace('// ELEVATION_UNIFORMS','uniform sampler2D uHeight; uniform float uHasHeight, uKind;')
    .replace('// ELEVATION_SAMPLE','if (uHasHeight > .5 && uKind < .5) v *= 1.0 + (texture2D(uHeight,aUv).r - .5)*.014;')
    : VERTEX;
  const vertex = shader(gl.VERTEX_SHADER,vertexSource), fragment = shader(gl.FRAGMENT_SHADER,FRAGMENT);
  const program = gl.createProgram()!;
  gl.attachShader(program,vertex);
  gl.attachShader(program,fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Program failed');
  gl.useProgram(program);

  const names = ['Right','Up','Back','Center','Projection','Radius','Tilt','Form','Map','Height','Color','Light','Kind','HasMap','HasHeight','Near'];
  const u = Object.fromEntries(names.map(name => [name,gl.getUniformLocation(program,'u'+name)]));
  const p = gl.getAttribLocation(program,'aPosition'), uv = gl.getAttribLocation(program,'aUv');
  const mesh = (data: number[]): Mesh => {
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
    return { buffer, count: data.length/5 };
  };
  const coarse = mesh(sphere(28,16)), fine = mesh(sphere(96,56)), rings = mesh(ring());
  const lines = gl.createBuffer()!;
  const placeholder = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D,placeholder);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([128,128,128,255]));
  const textures = new Map<string,Texture>();
  let disposed = false;

  const textureFor = (name: string) => {
    const existing = textures.get(name);
    if (existing) return existing;
    const asset = { texture: gl.createTexture()!, ready: false };
    const image = new Image();
    image.onload = () => {
      if (disposed) return;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,asset.texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      asset.ready = true;
      invalidate();
    };
    image.src = ASSET_ROOT + name + '.jpg';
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
    gl.drawArrays(kind,0,geometry.count);
  };
  gl.uniform1i(u.Map,0);
  gl.uniform1i(u.Height,1);

  function render(frame: Frame): View {
    const { camera, scene, selected, focus, light } = frame;
    const dpr = Math.min(window.devicePixelRatio || 1,1.65);
    const width = Math.max(1,Math.floor(frame.width*dpr)), height = Math.max(1,Math.floor(frame.height*dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width=width; canvas.height=height;
    }
    gl.viewport(0,0,width,height);
    gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);

    const center = scene.position[focus ?? 'sun'];
    const basis = cameraBasis(camera,center,width/height);
    const factor = 1/camera.distance;
    gl.uniform3fv(u.Right,basis.right); gl.uniform3fv(u.Up,basis.up); gl.uniform3fv(u.Back,basis.back);
    gl.uniform2f(u.Projection,...basis.f);

    function stroke(points: Vec[], tint: Vec, closed: boolean) {
      const data = new Float32Array(points.length*5);
      for (let i=0;i<points.length;i++) {
        const pos = sub(points[i],basis.eye);
        data.set(pos.map(value => value*factor),i*5);
      }
      gl.uniform3f(u.Center,0,0,0);
      gl.uniform1f(u.Kind,2); gl.uniform1f(u.Tilt,0); gl.uniform1f(u.Form,0); gl.uniform1f(u.Radius,1);
      setColor(tint);
      setMesh(lines);
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
      gl.drawArrays(closed ? gl.LINE_LOOP : gl.LINES,0,points.length);
    }

    const family = WORLDS[selected].parent ?? selected;
    const moonIds = focus && camera.distance < radiusFor(WORLDS[family],scene.scale)*55 ? moonsOf(family).map(x=>x.id) : [];
    gl.depthMask(false);
    for (const id of [...PLANETS,...moonIds]) {
      if (camera.distance > radiusFor(WORLDS[selected],scene.scale)*1.85 || !focus) {
        stroke(scene.orbits[id],id === family ? [.32,.52,.79] : [.19,.28,.43],true);
      }
    }
    gl.depthMask(true);

    const labels: PointLabel[] = [];
    const visible = ['sun',...PLANETS,...moonIds];
    const labelCandidates = [];
    for (const id of visible) {
      const world = WORLDS[id];
      const pos = scene.position[id], radius = radiusFor(world,scene.scale);
      const projected = project(pos,basis);
      const screenSize = radius*basis.f[1]*frame.height/projected.depth;
      if (projected.depth <= -radius || (projected.depth>radius && (Math.abs(projected.x)>1+screenSize/frame.width || Math.abs(projected.y)>1+screenSize/frame.height))) continue;
      if (projected.depth>0 && Math.abs(projected.x)<.99 && Math.abs(projected.y)<.98) {
        labelCandidates.push({ id, x: (projected.x+1)/2*frame.width, y: (1-projected.y)/2*frame.height, depth: projected.depth, diameter: screenSize });
      }
      if (screenSize < .6 && projected.depth > radius) continue;
      const map = world.texture && screenSize > 4 ? textureFor(world.texture) : null;
      const heightMap = id === 'moon' && screenSize > 75 ? textureFor('moon-height') : null;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,map && map.ready ? map.texture : placeholder);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,heightMap?.ready ? heightMap.texture : placeholder);
      const lighting = light !== null && id === 'moon'
        ? unit([Math.cos(light*RADIANS), Math.sin(light*RADIANS)*.6,Math.sin(light*RADIANS)])
        : unit(sub(scene.position.sun,pos));
      gl.uniform3fv(u.Center,sub(pos,basis.eye).map(value => value*factor));
      gl.uniform3fv(u.Light,lighting);
      gl.uniform1f(u.Kind,0); gl.uniform1f(u.Radius,radius*factor);
      gl.uniform1f(u.Tilt,(world.tilt ?? 0)*RADIANS);
      gl.uniform1f(u.Form,id === 'sun' ? -1 : world.form ? bodyForms[world.form] : 0);
      gl.uniform1f(u.HasMap,map && map.ready ? 1 : 0);
      gl.uniform1f(u.HasHeight,heightMap?.ready ? 1 : 0);
      gl.uniform1f(u.Near,camera.distance/radius < 1.3 ? 1 : 0);
      setColor(colorVector(world.color));
      draw(id === selected || screenSize > 115 ? fine : coarse,gl.TRIANGLES);
    }

    if (visible.includes('saturn')) {
      const saturn = WORLDS.saturn, radius = radiusFor(saturn,scene.scale);
      gl.uniform3fv(u.Center,sub(scene.position.saturn,basis.eye).map(value => value*factor));
      gl.uniform1f(u.Kind,1); gl.uniform1f(u.Form,0); gl.uniform1f(u.Tilt,saturn.tilt!*RADIANS); gl.uniform1f(u.Radius,radius*factor);
      setColor([.95,.82,.65]);
      gl.depthMask(false);
      draw(rings,gl.TRIANGLE_STRIP);
      gl.depthMask(true);
    }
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
    return { basis, labels, height: frame.height };
  }

  return {
    render,
    dispose() {
      disposed = true;
      for (const geometry of [coarse,fine,rings]) gl.deleteBuffer(geometry.buffer);
      gl.deleteBuffer(lines); gl.deleteTexture(placeholder);
      for (const asset of textures.values()) gl.deleteTexture(asset.texture);
      gl.deleteProgram(program);
    }
  };
}

export function tychoMarker(view: View, center: Vec, radius: number, width: number) {
  const surface = center.map((value,i)=>value+tychoDirection[i]*radius*1.0005) as Vec;
  const point = project(surface,view.basis);
  const fromCenter = sub(view.basis.eye,center);
  const visibility = fromCenter[0]*tychoDirection[0]+fromCenter[1]*tychoDirection[1]+fromCenter[2]*tychoDirection[2];
  if (point.depth <= 0 || visibility <= radius || length(fromCenter) > 5*radius || Math.abs(point.x)>.94 || Math.abs(point.y)>.9) return null;
  return { x: (point.x+1)*width/2, y: (1-point.y)*view.height/2 };
}
