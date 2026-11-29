export const VERTEX = `
attribute vec3 aPosition;
attribute vec2 aUv;
uniform vec3 uRight, uUp, uBack, uCenter;
uniform vec2 uProjection, uShape;
uniform float uRadius, uTilt, uForm, uSpin, uKind, uPixelRatio;
// ELEVATION_UNIFORMS
varying vec2 vUv;
varying vec3 vNormal, vBody;

void main() {
  vUv = aUv;
  vNormal = aPosition;
  vBody = aPosition;
  if (uKind > 4.5) {
    float depth = -dot(aPosition, uBack);
    gl_Position = vec4(dot(aPosition,uRight)*uProjection.x, dot(aPosition,uUp)*uProjection.y, .9999*depth, depth);
    gl_PointSize = uPixelRatio * (1.15 + 3.1 * pow(aUv.x, 3.));
    return;
  }

  vec3 vertex = aPosition;
  vec3 normal = aPosition;
  if (uKind < .5) {
    // ELEVATION_SAMPLE
    if (uForm > .5 && uForm < 1.5) {
      float bumps = .055*sin(8.*vertex.x+3.*vertex.y)*cos(6.*vertex.z-5.*vertex.y)
                  + .022*sin(19.*vertex.y+13.*vertex.z)*cos(15.*vertex.x);
      float craterAngle = length(aPosition - vec3(.74,.18,.65));
      float basin = -.13*(1.-smoothstep(.13,.45,craterAngle));
      float rim = .024*(1.-smoothstep(.03,.10,abs(craterAngle-.45)));
      vec3 irregular = vec3(1.23,.82,.94);
      vertex *= irregular*(1.+bumps+basin+rim);
      normal /= irregular;
    }
  }

  float c = cos(uTilt), s = sin(uTilt);
  mat3 tilt = mat3(c,s,0., -s,c,0., 0.,0.,1.);
  float a = cos(uSpin), b = sin(uSpin);
  mat3 spin = mat3(a,0.,-b, 0.,1.,0., b,0.,a);
  vec3 shape = vec3(uShape.x, uShape.y, uShape.x);
  if (uKind > .5 && uKind < 1.5) shape = vec3(uShape.x);
  vBody = tilt*(spin*vertex*shape);
  vNormal = tilt*(spin*normal/shape);
  vec3 point = uCenter + vBody*uRadius;
  float depth = -dot(point,uBack);
  gl_Position = vec4(dot(point,uRight)*uProjection.x,dot(point,uUp)*uProjection.y,depth-.0009,depth);
}`;

export const FRAGMENT = `
precision highp float;
uniform sampler2D uMap, uHeight;
uniform vec3 uColor, uLight, uCenter, uNorth;
uniform vec2 uShape;
uniform float uKind, uHasMap, uHasHeight, uForm, uNear, uMaterial, uRadius, uPhase;
varying vec2 vUv;
varying vec3 vNormal, vBody;

vec3 hash(vec2 p) {
  vec3 n = fract(p.xyx*vec3(.1031,.1030,.0973));
  n += dot(n,n.yxz+33.33);
  return fract((n.xxy+n.yzz)*n.zyx);
}

float grain(vec2 p, float period) {
  vec2 cell = floor(p), f = fract(p);
  vec2 a = vec2(mod(cell.x,period),cell.y), b = vec2(mod(cell.x+1.,period),cell.y);
  f = f*f*(3.-2.*f);
  return mix(mix(hash(a).x,hash(b).x,f.x),mix(hash(a+vec2(0.,1.)).x,hash(b+vec2(0.,1.)).x,f.x),f.y);
}

// Return the dark bowl and illuminated rim, plus the two relief gradients.
vec3 impact(vec2 uv, vec2 frequency) {
  vec2 point = uv*frequency, cell = floor(point);
  vec3 seed = hash(vec2(mod(cell.x,frequency.x),cell.y));
  vec2 delta = fract(point)-(.28+.44*seed.xy);
  float diameter = .11+.49*seed.z;
  float r = length(delta)/diameter;
  float lip = 1.-smoothstep(.04,.20,abs(r-.79));
  float bowl = 1.-smoothstep(.24,.77,r);
  float edge = (1.-smoothstep(.43,.49,max(abs(fract(point.x)-.5),abs(fract(point.y)-.5))));
  return vec3(edge*(lip*.38-bowl*.63), edge*delta*(bowl*.65-lip*.95)/max(length(delta),.01));
}

float annulus(float radius, float inner, float outer, float edge) {
  return smoothstep(inner-edge,inner+edge,radius)*(1.-smoothstep(outer-edge,outer+edge,radius));
}

float ringDensity(float r, float pixelWidth) {
  float c = .27*annulus(r,1.239,1.526,max(.005,pixelWidth));
  float b = .92*annulus(r,1.527,1.950,max(.004,pixelWidth));
  float a = .68*annulus(r,2.030,2.270,max(.003,pixelWidth));
  float f = .40*annulus(r,2.315,2.323,max(.002,pixelWidth));
  float gaps = annulus(r,2.210,2.218,max(.0015,pixelWidth)) + .55*annulus(r,2.264,2.267,max(.0009,pixelWidth));
  float fine = 1.-smoothstep(.001,.016,pixelWidth);
  return (c+b+a+f) * (1.-gaps) * (.87+fine*(.09*sin(r*128.)+.04*sin(r*330.)));
}

void main() {
  if (uKind > 4.5) {
    float r = length(gl_PointCoord-.5);
    float core = (1.-smoothstep(.05,.46,r))*(.25+.74*vUv.x);
    vec3 tint = mix(vec3(1.,.79,.61),vec3(.64,.81,1.),vUv.y);
    gl_FragColor = vec4(tint,core);
    return;
  }
  if (uKind > 1.5 && uKind < 2.5) { gl_FragColor = vec4(uColor,.5); return; }

  vec3 eye = normalize(-uCenter-vBody*uRadius);
  vec3 n = normalize(vNormal);
  if (uKind > 3.5) {
    float ray = .69+.16*sin(vUv.x*389.+uPhase*6.28)+.15*cos(vUv.x*143.-uPhase*6.28);
    float falloff = pow(abs(dot(n,eye)),2.7);
    gl_FragColor = vec4(mix(vec3(1.,.29,.035),vec3(1.,.71,.24),falloff),falloff*ray*.81);
    return;
  }
  if (uKind > 2.5) {
    float towardLight = smoothstep(-.24,.62,dot(n,uLight));
    float rim = pow(clamp(abs(dot(n,eye)),0.,1.),.78);
    gl_FragColor = vec4(uColor,rim * uMaterial * mix(.10,1.,towardLight));
    return;
  }
  if (uKind > .5) {
    float r = vUv.x;
    float illumination = .24+.76*sqrt(abs(dot(uNorth,uLight)));
    float behind = -dot(vBody,uLight);
    vec3 nearest = vBody + max(0.,behind)*uLight;
    float vertical = dot(nearest,uNorth);
    float hit = length(vec2(length(nearest-vertical*uNorth)/uShape.x,vertical/uShape.y));
    float shadow = behind > 0. ? mix(.065,1.,smoothstep(.96,1.04,hit)) : 1.;
    vec3 ice = mix(vec3(.84,.72,.59),vec3(1.,.91,.77),.52+.27*sin(r*39.)+.17*sin(r*182.));
    gl_FragColor = vec4(ice*illumination*shadow,ringDensity(r,/* RING_EDGE */ .001));
    return;
  }

  vec3 base = uHasMap > .5 ? texture2D(uMap,vUv).rgb : uColor;
  vec2 slope = vec2(0.);
  float polar = 1.-smoothstep(.38,.49,abs(vUv.y-.5));
  if (uForm < -.5) {
    float granules = grain((vUv+vec2(uPhase,sin(uPhase*6.283185)*.065))*vec2(95.,52.),95.);
    float flow = grain((vUv+vec2(-uPhase,.0))*vec2(28.,19.),28.);
    vec3 plasma = vec3(1.,.43+.38*flow,.075+.13*flow);
    base = mix(plasma,base,uHasMap*.69) * (.84+.34*granules);
    gl_FragColor = vec4(clamp(base + vec3(.12,.055,0.),0.,1.),1.);
    return;
  }

  if (uForm > .5 && uHasMap < .5) {
    vec2 uv = vUv;
    float macro = grain(uv*vec2(28.,19.),28.);
    float chips = grain(uv*vec2(106.,68.),106.);
    float grit = .65*macro+.35*chips;
    if (uForm < 1.5 || uForm > 4.5) {
      vec3 terrain = impact(uv,vec2(22.,15.))*.67 + impact(uv,vec2(67.,41.))*.40;
      base *= .66+.39*grit+terrain.x*.55*polar;
      slope = terrain.yz*.30*polar;
    } else if (uForm < 2.5) {
      float fault = abs(sin(uv.x*100.531+6.*sin(uv.y*12.+macro*2.)+2.1*sin(uv.x*31.416-uv.y*27.)));
      float branching = abs(sin(uv.x*175.929-uv.y*48.+macro*2.));
      float cracks = (1.-smoothstep(.07,.46,fault))*(.62+.38*macro) + .20*(1.-smoothstep(.06,.19,branching));
      base = mix(base*(.86+.23*grit),vec3(.37,.23,.18),clamp(cracks*polar,0.,.83));
      slope = vec2((1.-fault)*.12, cracks*.09)*polar;
    } else if (uForm < 3.5) {
      float flow = grain(uv*vec2(12.,9.),12.);
      vec3 deposits = mix(vec3(.43,.19,.08),vec3(.99,.86,.39),smoothstep(.23,.71,grit));
      vec3 calderas = impact(uv,vec2(34.,18.));
      base = mix(deposits,vec3(.95,.79,.62),smoothstep(.49,.82,flow)*.82) * (1.+calderas.x*.67*polar);
      slope = calderas.yz*.16*polar;
    } else {
      float haze = grain((uv+vec2(uPhase,0.))*vec2(17.,10.),17.);
      base = mix(base*.80,vec3(.98,.70,.43),.27+.66*haze);
    }
  }

  vec3 east = normalize(cross(uNorth,n)+vec3(.000001));
  if (uHasHeight > .5) {
    vec2 dx = vec2(1./1024.,0.), dy = vec2(0.,1./512.);
    vec2 gradient = vec2(texture2D(uHeight,vUv+dx).r-texture2D(uHeight,vUv-dx).r,
                         texture2D(uHeight,vUv+dy).r-texture2D(uHeight,vUv-dy).r);
    slope -= gradient*mix(1.2,4.5,uNear);
  }
  vec3 surfaceNormal = normalize(n + slope.x*east + slope.y*normalize(cross(n,east)));
  float sun = max(dot(surfaceNormal,uLight),0.);
  float diffuse = .065+.91*pow(sun,.77);
  float sheen = 0.;
  if (uMaterial > .5 && uMaterial < 1.5 && uHasMap > .5) {
    vec2 clouds = vUv + vec2(uPhase,0.);
    float cover = .62*grain(clouds*vec2(18.,13.),18.)+.25*grain(clouds*vec2(51.,34.),51.)+.13*grain(clouds*vec2(122.,82.),122.);
    float cloud = smoothstep(.48,.74,cover) * (.60+.40*polar) * clamp(uNear+.32,0.,1.);
    float sea = smoothstep(.01,.23,base.b-base.r);
    sheen = sea*(1.-cloud)*sun*.27*pow(max(dot(surfaceNormal,normalize(eye+uLight)),0.),26.);
    base = mix(base,vec3(.94,.96,1.),cloud*.86);
  }
  if (uMaterial > 1.5 && uMaterial < 2.5) {
    float lightSide = dot(uLight,uNorth);
    float t = -dot(vBody,uNorth) / (abs(lightSide) < .001 ? .001 : lightSide);
    if (t > 0. && abs(lightSide) >= .001) {
      float ringRadius = length(vBody+uLight*t)/uShape.x;
      diffuse *= 1.-ringDensity(ringRadius,.003)*.75;
    }
  }
  vec3 linear = base*base*diffuse + vec3(.66,.79,1.)*sheen;
  gl_FragColor = vec4(sqrt(clamp(linear,0.,1.)),1.);
}`;
