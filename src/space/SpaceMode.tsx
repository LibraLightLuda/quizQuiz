import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { SpeechRate } from '../domain/types';
import { useLocale } from '../i18n/LocaleContext';
import { cancelSpeech, speak, speechSupported } from '../services/speechService';
import { JPL, LUNAR_MAP, MOONS, NASA_FACTS, NASA_MOONS, NASA_TEMPERATURES, PLANETS, SCOPE, WORLDS } from './spaceData';
import { add, angles, cameraBasis, clamp, FOV, hitSphere, LIVE_DAYS_PER_SECOND, olympusDirection, orientSurface, radiusFor, rayAt, scale, sceneAt, spinAt, sub, tychoDirection, TYCHO, unit, zoomCamera, type Camera, type Scene, type Vec } from './spaceMath';
import { createRenderer, tychoMarker, type View } from './spaceRenderer';
import { asLocation, DAY, DEFAULT_LAYERS, EPOCH, FIRST_DAY, GUIDES, isoAt, LAST_DAY, moonSystemCamera, origin, pairCamera, readSharedObservation, sharedUrl, today, type Guide, type Layers, type Location, type Pair } from './spaceObservation';
import { DistanceTool, MeasurementLine } from './SpaceTools';
import { SpaceLab } from './SpaceLab';
import { NightSky } from './NightSky';
import { JupiterClock, TerrainViewer } from './SpaceDetails';
import './space.css';

type Tab = 'observe' | 'lab' | 'sky' | 'tycho' | 'olympus' | 'jupiter-clock';
type Saved = { title: string; location: Location };
type Point = { x: number; y: number };
type Playback = 'live' | 0 | -20 | -1 | 1 | 20;
type ObservationFrame = { view: View; scene: Scene; days: number };
const SAVE_KEY = 'numbercal.space.observations.v1';
const INTRO_KEY = 'numbercal.space.intro.v1';

function initialLocation(): Location {
  const days = today();
  const scene = sceneAt(days,'map');
  const sunward = angles(unit(sub(scene.position.sun,scene.position.earth)));
  return { focus: 'earth', selected: 'earth', scale: 'map', days, light: null, camera: { offset: origin, distance: 6.2, pitch: .32, yaw: sunward.yaw+.33 } };
}

function notes(): Saved[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter(item=>typeof item?.title === 'string' && asLocation(item.location)).slice(0,8);
  } catch { return []; }
}

export default function SpaceMode({ onExit, animationsEnabled, ttsEnabled, speechRate }: { onExit: () => void; animationsEnabled: boolean; ttsEnabled: boolean; speechRate: SpeechRate }) {
  const { t, locale } = useLocale();
  const [shared] = useState(()=>readSharedObservation(window.location.hash));
  const [tab,setTab] = useState<Tab>('observe');
  const [showIntro, setShowIntro] = useState(() => {
    try { return !shared && localStorage.getItem(INTRO_KEY) !== 'seen'; }
    catch { return true; }
  });
  const [location,setLocation] = useState(()=>shared?.location ?? initialLocation());
  const [previous,setPrevious] = useState<Location>();
  const [observations,setObservations] = useState(notes);
  const [noteStatus,setNoteStatus] = useState('');
  const [speaking,setSpeaking] = useState(false);
  const [layers,setLayers] = useState<Layers>(shared?.layers ?? DEFAULT_LAYERS);
  const [speed,setSpeed] = useState<Playback>(shared ? 0 : 'live');
  const [stepHours,setStepHours] = useState(1);
  const [pair,setPair] = useState<Pair>(shared?.pair ?? ['earth','moon']);
  const [measuring,setMeasuring] = useState(Boolean(shared?.pair));
  const [guide,setGuide] = useState<Guide>();
  const [shareLink,setShareLink] = useState('');
  const [shareStatus,setShareStatus] = useState('');
  const [query,setQuery] = useState('');
  const [finder,setFinder] = useState(false);
  const [displayedFrame,setDisplayedFrame] = useState<ObservationFrame>();
  const [onScreen,setOnScreen] = useState(true);
  const [noGl,setNoGl] = useState(false);
  const [revision,setRevision] = useState(0);
  const [size,setSize] = useState({ width: 1, height: 1 });
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof createRenderer>>(null);
  const clock = useRef(location.days);
  const drawnFrame = useRef<ObservationFrame>(undefined);
  const flight = useRef(0);
  const points = useRef(new Map<number,Point>());
  const moved = useRef(false);
  const world = WORLDS[location.selected];
  const name = t(...world.name);
  const reference = useMemo(() => sceneAt(location.days,location.scale),[location.days,location.scale]);
  const view = displayedFrame?.view;
  const days = noGl ? location.days : displayedFrame?.days ?? location.days;
  const dateIso = isoAt(days);
  const dayFormat = useMemo(() => new Intl.DateTimeFormat(locale,{ dateStyle: 'medium',timeZone: 'UTC' }),[locale]);
  const timeFormat = useMemo(() => new Intl.DateTimeFormat(locale,{ hour: '2-digit',minute: '2-digit',hourCycle: 'h23',timeZone: 'UTC' }),[locale]);
  const rate = !animationsEnabled || noGl ? 0 : speed === 'live' ? LIVE_DAYS_PER_SECOND : speed;
  const maxDistance = Math.max(location.camera.distance,location.scale === 'real' ? 2150 : 450);

  useEffect(() => {
    const stop = () => cancelAnimationFrame(flight.current);
    return stop;
  }, []);

  useEffect(() => {
    if (tab !== 'observe') return;
    return () => cancelSpeech();
  }, [tab,world.id]);

  useEffect(() => {
    if (tab !== 'observe' || !stage.current || !canvas.current) return;
    const element = stage.current;
    const targetCanvas = canvas.current;
    const visibility = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    visibility.observe(element);
    let active: ReturnType<typeof createRenderer> | undefined;
    const restored = () => {
      active?.dispose();
      try {
        active = createRenderer(targetCanvas,()=>setRevision(value=>value+1));
        renderer.current=active;
        setNoGl(false);
        setRevision(value=>value+1);
      } catch { setNoGl(true); }
    };
    const lost = (event: Event) => {
      event.preventDefault();
      renderer.current=null;
      setNoGl(true);
    };
    const resize = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    restored();
    targetCanvas.addEventListener('webglcontextlost',lost);
    targetCanvas.addEventListener('webglcontextrestored',restored);
    return () => {
      observer.disconnect();
      visibility.disconnect();
      targetCanvas.removeEventListener('webglcontextlost',lost);
      targetCanvas.removeEventListener('webglcontextrestored',restored);
      active?.dispose();
      renderer.current=null;
    };
  },[tab]);

  useEffect(() => {
    if (tab !== 'observe' || !size.width || !size.height) return;
    const draw = (publish: boolean) => {
      const active = renderer.current;
      const days = clock.current;
      if (!active) return;
      const scene = days === location.days ? reference : sceneAt(days,location.scale,reference.orbits);
      const snapshot = { view: active.render({ scene, ...location, ...layers, ...size, days, measured: measuring ? pair : null }), scene, days };
      drawnFrame.current = snapshot;
      if (publish) setDisplayedFrame(snapshot);
    };
    draw(true);
    if (!rate || !onScreen) return;
    let request = 0;
    let last = 0;
    let published = 0;
    const tick = (now: number) => {
      request = requestAnimationFrame(tick);
      if (document.hidden) return;
      if (!last) { last = now; return; }
      const delta = now - last;
      if (delta < 30) return;
      last = now;
      const next = clamp(clock.current + Math.min(delta,100)*rate/1000,FIRST_DAY,LAST_DAY);
      if (next === clock.current) {
        cancelAnimationFrame(request);
        setSpeed(0);
        return;
      }
      clock.current = next;
      const publish = now-published >= 125;
      if (publish) published = now;
      draw(publish);
    };
    const resetClock = () => { last = 0; };
    document.addEventListener('visibilitychange',resetClock);
    request = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(request);
      document.removeEventListener('visibilitychange',resetClock);
    };
  },[layers,location,measuring,onScreen,pair,rate,reference,revision,size,tab]);

  function currentScene() {
    const frame = drawnFrame.current;
    return frame?.scene.scale === location.scale ? frame.scene : reference;
  }

  function collisionRadius(id: string, mode: Scene['scale']) {
    const body = WORLDS[id];
    const extent = body.form === 'potato' ? 1.28 : id === 'saturn' ? 1.035 : 1;
    return radiusFor(body,mode)*extent;
  }

  function moveCamera(change: (camera: Camera,current: Location) => Camera) {
    cancelAnimationFrame(flight.current);
    setLocation(current=>({ ...current, camera: change(current.camera,current) }));
  }

  function openTab(next: Tab) {
    cancelAnimationFrame(flight.current);
    points.current.clear();
    setTab(next);
  }

  function dismissIntro() {
    setShowIntro(false);
    try { localStorage.setItem(INTRO_KEY, 'seen'); }
    catch { /* The activity also works without storage. */ }
  }

  function navigate(next: Location, remember = true, restoreTime = false) {
    cancelAnimationFrame(flight.current);
    const days = clock.current;
    if (remember) setPrevious({ ...location, days });
    if (restoreTime) clock.current = clamp(next.days,FIRST_DAY,LAST_DAY);
    next = { ...next, days: clock.current };
    if (!animationsEnabled || next.scale !== location.scale || noGl || next.days !== days) {
      setLocation(next);
      return;
    }
    const scene = currentScene();
    const start = location.camera;
    const originShift = sub(scene.position[location.focus ?? 'sun'],scene.position[next.focus ?? 'sun']);
    const startOffset = add(start.offset,originShift);
    const yawDelta = Math.atan2(Math.sin(next.camera.yaw-start.yaw),Math.cos(next.camera.yaw-start.yaw));
    const time = performance.now();
    const tick = (now: number) => {
      const progress = clamp((now-time)/540,0,1);
      const amount = progress*progress*(3-2*progress);
      const camera: Camera = {
        yaw: start.yaw+yawDelta*amount, pitch: start.pitch+(next.camera.pitch-start.pitch)*amount,
        offset: add(scale(startOffset,1-amount),scale(next.camera.offset,amount)),
        distance: Math.exp(Math.log(start.distance)*(1-amount)+Math.log(next.camera.distance)*amount)
      };
      setLocation({ ...next, camera });
      if (progress < 1) flight.current = requestAnimationFrame(tick);
    };
    flight.current = requestAnimationFrame(tick);
  }

  function choose(id: string, landmark?: 'tycho' | 'olympus') {
    setGuide(undefined);
    const body = WORLDS[id];
    const radius = radiusFor(body,location.scale);
    const scene = currentScene();
    const sunward = unit(sub(scene.position.sun,scene.position[id]));
    const posture = landmark ? angles(orientSurface(body,spinAt(body,clock.current,scene.position),landmark === 'tycho' ? tychoDirection : olympusDirection)) : id === 'sun' ? { yaw: -.3, pitch: .28 } :
      { yaw: angles(sunward).yaw + .4, pitch: .34 };
    const distance = radius*(landmark === 'tycho' ? 1.062 : landmark === 'olympus' ? 1.24 : id === 'saturn' ? 7.3 : body.parent ? 3.75 : 5.35);
    if (landmark) setSpeed(0);
    navigate({ ...location, selected: id, focus: id, light: landmark ? 25 : null, camera: { ...posture, offset: origin, distance } });
    setFinder(false);
    setQuery('');
  }

  function overview() {
    setGuide(undefined);
    const aspect = Math.max(.5,size.width/size.height);
    const extent = location.scale === 'real' ? 315 : 62;
    navigate({ ...location, focus: null, light: null, camera: { offset: origin, distance: extent*(2.15/Math.min(1,aspect)+.8), yaw: .1, pitch: 1.22 } });
  }

  function orbitalView(above: boolean) {
    moveCamera(camera=>({ ...camera, pitch: above ? 1.52 : .045 }));
  }

  function toggleLayer(layer: keyof Layers) {
    setLayers(current=>({ ...current, [layer]: !current[layer] }));
  }

  function frameMeasurement(selection: Pair) {
    const scene = currentScene();
    setSpeed(0);
    navigate({ ...location, focus: selection[0], selected: selection[0], light: null,
      camera: pairCamera(scene,selection,Math.max(.4,size.width/size.height)) });
  }

  function guideLocation(id: Guide, scene: Scene): Pick<Location,'focus'|'selected'|'camera'> {
    const aspect = Math.max(.4,size.width/size.height);
    if (id==='lunar') return { focus: 'earth', selected: 'earth', camera: pairCamera(scene,['earth','moon'],aspect) };
    if (id==='jovian') return { focus: 'jupiter', selected: 'jupiter', camera: moonSystemCamera(scene,'jupiter','callisto',aspect) };
    const extent = scene.scale==='real' ? 17 : 19;
    return { focus: null, selected: 'mercury',
      camera: { offset: origin, yaw: .12, pitch: 1.52, distance: extent*1.20/(FOV*Math.min(aspect,1)) } };
  }

  function openGuide(id: Guide) {
    if (showIntro) dismissIntro();
    setGuide(id);
    setLayers(current=>({ ...current, orbits: true, labels: true }));
    setFinder(false);
    setSpeed(0);
    setStepHours(id==='lunar' ? 1 : 24);
    setMeasuring(id==='lunar');
    if (id==='lunar') setPair(['earth','moon']);
    navigate({ ...location, ...guideLocation(id,currentScene()), light: null });
  }

  function changeScale(next: Scene['scale']) {
    if (next === location.scale) return;
    if (guide) {
      navigate({ ...location, ...guideLocation(guide,sceneAt(clock.current,next)), scale: next });
      return;
    }
    const focusWorld = WORLDS[location.focus ?? 'sun'];
    const ratio = location.focus
      ? radiusFor(focusWorld,next)/radiusFor(focusWorld,location.scale)
      : next === 'real' ? 5.2 : 1/5.2;
    navigate({ ...location, scale: next, camera: { ...location.camera, distance: location.camera.distance*ratio, offset: scale(location.camera.offset,ratio) } });
  }

  function zoomRatio(factor: number, x = 0, y = 0) {
    moveCamera((camera,current) => {
      const center = currentScene().position[current.focus ?? 'sun'];
      const radius = collisionRadius(current.focus ?? 'sun',current.scale);
      return zoomCamera(camera,center,radius,size.width/Math.max(1,size.height),x,y,factor,maxDistance);
    });
  }

  useEffect(() => {
    if (tab !== 'observe' || !stage.current) return;
    const element = stage.current;
    const wheel = (event: WheelEvent) => {
      if (noGl || (event.target instanceof Element && event.target.closest('button'))) return;
      event.preventDefault();
      const bounds = element.getBoundingClientRect();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1);
      zoomRatio(Math.exp(clamp(delta,-170,170)*.0025),2*(event.clientX-bounds.left)/bounds.width-1,1-2*(event.clientY-bounds.top)/bounds.height);
    };
    element.addEventListener('wheel',wheel,{ passive: false });
    return () => element.removeEventListener('wheel',wheel);
  });

  function pan(camera: Camera, dx: number, dy: number, focus: Vec) {
    const basis = cameraBasis(camera,focus,size.width/Math.max(1,size.height));
    const perPixel = camera.distance*FOV*2/Math.max(1,size.height);
    return { ...camera, offset: add(camera.offset,add(scale(basis.right,-dx*perPixel),scale(basis.up,dy*perPixel))) };
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (noGl || (event.target as Element).closest('button,.space-finder') || ![0,2].includes(event.button)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (!points.current.size) moved.current = false;
    points.current.set(event.pointerId,{ x: event.clientX, y: event.clientY });
    if (points.current.size>1) moved.current = true;
    cancelAnimationFrame(flight.current);
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const before = points.current.get(event.pointerId);
    if (!before) return;
    const point = { x: event.clientX, y: event.clientY };
    const dx = point.x-before.x, dy = point.y-before.y;
    if (!moved.current && Math.hypot(dx,dy)<4) return;
    moved.current=true;
    points.current.set(event.pointerId,point);
    const other = [...points.current.entries()].find(([id])=>id!==event.pointerId)?.[1];
    const rect = event.currentTarget.getBoundingClientRect();
    const panning = event.shiftKey || (event.buttons & 2)!==0;
    moveCamera((camera,current) => {
      const center = currentScene().position[current.focus ?? 'sun'];
      if (other) {
        const previousGap = Math.hypot(before.x-other.x,before.y-other.y);
        const newGap = Math.hypot(point.x-other.x,point.y-other.y);
        const x = 2*((point.x+other.x)/2-rect.left)/rect.width-1;
        const y = 1-2*((point.y+other.y)/2-rect.top)/rect.height;
        const shifted = pan(camera,dx/2,dy/2,center);
        return zoomCamera(shifted,center,collisionRadius(current.focus ?? 'sun',current.scale),rect.width/rect.height,x,y,clamp(previousGap/Math.max(1,newGap),.65,1.6),maxDistance);
      }
      if (panning) return pan(camera,dx,dy,center);
      return { ...camera, yaw: camera.yaw-dx*.008, pitch: clamp(camera.pitch+dy*.008,-1.54,1.54) };
    });
  }

  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    const frame = drawnFrame.current;
    if (!points.current.delete(event.pointerId) || moved.current || points.current.size || !frame || event.button!==0) return;
    const { view, scene } = frame;
    const bounds = event.currentTarget.getBoundingClientRect();
    const ray = rayAt(view.basis,2*(event.clientX-bounds.left)/bounds.width-1,1-2*(event.clientY-bounds.top)/bounds.height);
    const family = world.parent ?? world.id;
    const candidates = new Set(['sun',...PLANETS,...MOONS.filter(moon=>moon.parent===family).map(moon=>moon.id),...(measuring ? pair : [])]);
    let nearest: { id: string; distance: number } | undefined;
    for(const id of candidates) {
      const distance = hitSphere(view.basis.eye,ray,scene.position[id],radiusFor(WORLDS[id],location.scale));
      if (distance !== null && (!nearest || distance<nearest.distance)) nearest={ id,distance };
    }
    if (nearest && nearest.id !== location.focus) choose(nearest.id);
  }

  function nudge(key: string, shift = false) {
    const dx = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
    const dy = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
    moveCamera((camera,current)=>shift ? pan(camera,dx*28,dy*28,currentScene().position[current.focus ?? 'sun']) :
      { ...camera, yaw: camera.yaw-dx*.15, pitch: clamp(camera.pitch+dy*.15,-1.54,1.54) });
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target!==event.currentTarget || noGl) return;
    if (event.key==='+' || event.key==='=' || event.key==='-') {
      event.preventDefault();
      zoomRatio(event.key==='-' ? 1.27 : .79);
    } else if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) {
      event.preventDefault();
      nudge(event.key,event.shiftKey);
    } else if (event.key==='Home') {
      event.preventDefault();
      overview();
    }
  }

  function setMoment(next: number) {
    if (!Number.isFinite(next)) return;
    cancelAnimationFrame(flight.current);
    setSpeed(0);
    clock.current = clamp(next,FIRST_DAY,LAST_DAY);
    setLocation(current=>({ ...current, days: clock.current }));
  }

  function setDate(date: string, time: string) {
    if (date && time) setMoment((Date.parse(date+'T'+time+'Z')-EPOCH)/DAY);
  }

  async function shareObservation() {
    const url = sharedUrl(window.location.href,{ location: { ...location, days: clock.current }, layers, pair: measuring && pair[0]!==pair[1] ? pair : null });
    setShareLink(url);
    try {
      await navigator.clipboard.writeText(url);
      setShareStatus(t('관측 링크를 복사했어요.','Observation link copied.'));
    } catch {
      setShareStatus(t('아래 주소를 선택해 복사하세요.','Select and copy the address below.'));
    }
  }

  function saveObservation() {
    const days = clock.current;
    const dateText = dayFormat.format(EPOCH+days*DAY);
    const next = [{ title: name+' · '+dateText, location: { ...location, days } },...observations].slice(0,8);
    try {
      localStorage.setItem(SAVE_KEY,JSON.stringify(next));
      setObservations(next);
      setNoteStatus(t('관측 장면을 저장했어요.','Observation saved.'));
    } catch { setNoteStatus(t('이 기기에 관측을 저장할 수 없어요.','Observations could not be saved on this device.')); }
  }

  const marker = displayedFrame && world.id==='moon'
    ? tychoMarker(displayedFrame.view,displayedFrame.scene.position.moon,radiusFor(world,displayedFrame.scene.scale),size.width,
        spinAt(world,displayedFrame.days,displayedFrame.scene.position))
    : null;
  const companions = MOONS.filter(moon=>moon.parent===(world.parent ?? world.id));
  const visibleWorlds = Object.values(WORLDS).filter(value=>value.name.some(label=>label.toLowerCase().includes(query.trim().toLowerCase())));
  const realRadius = radiusFor(world,location.scale);
  const height = location.focus === world.id ? Math.max(0,(Math.hypot(...add(location.camera.offset,scale(cameraBasis(location.camera,origin,1).back,location.camera.distance)))/realRadius-1)*world.radius) : null;
  const portrait = world.texture ? import.meta.env.BASE_URL+'space/'+world.texture+'.jpg' : null;
  const activeGuide = GUIDES.find(item=>item.id===guide);

  return <main className="space-screen">
    <header className="space-top">
      <button className="space-back" onClick={onExit} aria-label={t('홈으로 돌아가기','Return home')}>‹</button>
      <h1>{t('우주 체험','Space Explorer')}</h1>
      <nav aria-label={t('우주 체험 메뉴','Space Explorer sections')}>
        <button aria-pressed={tab!=='lab' && tab!=='sky'} onClick={()=>{ if (tab !== 'observe') openTab('observe'); }}>{t('태양계','Solar system')}</button>
        <button aria-pressed={tab==='lab'} onClick={()=>openTab('lab')}>{t('비교 실험','Lab')}</button>
        <button aria-pressed={tab==='sky'} onClick={()=>openTab('sky')}>{t('별자리','Night sky')}</button>
      </nav>
    </header>

    {tab==='lab' && <SpaceLab selected={location.selected} motion={animationsEnabled} />}
    {tab==='sky' && <NightSky />}
    {(tab==='tycho' || tab==='olympus') && <TerrainViewer key={tab} id={tab} onBack={()=>openTab('observe')} />}
    {tab==='jupiter-clock' && <JupiterClock motion={animationsEnabled} onBack={()=>openTab('observe')} />}
    {tab==='observe' && <>
      {showIntro && <aside className="space-intro" aria-label={t('첫 관측 질문', 'First observation question')}>
        <strong>{t('달과 지구에서 공을 같이 놓으면 어느 쪽이 먼저 바닥에 닿을까요?', 'If you drop a ball on Earth and the Moon at the same time, which hits the ground first?')}</strong>
        <div className="space-detail-actions">
          <button className="space-primary" onClick={()=>{ dismissIntro(); openTab('lab'); }}>{t('공 떨어뜨려 보기', 'Try dropping a ball')}</button>
          <button onClick={()=>{ dismissIntro(); stage.current?.focus(); }}>{t('자유 관측', 'Explore freely')}</button>
        </div>
      </aside>}
      <section className="space-guides" aria-labelledby="space-guide-title">
        <h2 id="space-guide-title">{t('추천 관측','Guided observations')}</h2>
        <div className="space-detail-actions">{GUIDES.map(item=><button key={item.id} disabled={noGl}
          aria-pressed={guide===item.id} onClick={()=>openGuide(item.id)}>{t(item.title[0],item.title[1])}</button>)}</div>
        {activeGuide && <p role="status">{t(activeGuide.prompt[0],activeGuide.prompt[1])}</p>}
      </section>
      <div className="space-layout">
        <section className="space-observatory" aria-label={t('태양계 관측실','Solar System viewer')}>
          <div className="space-stage" data-fallback={noGl} ref={stage} tabIndex={0} role="region" aria-label={t('3D 관측 화면','3D observing canvas')}
            onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}
            onPointerCancel={event=>points.current.delete(event.pointerId)} onLostPointerCapture={event=>points.current.delete(event.pointerId)}
            onContextMenu={event=>event.preventDefault()} onKeyDown={keyboard}>
            <canvas ref={canvas} data-relief-world={view?.reliefWorld} aria-hidden="true" />
            {noGl && <div className="space-fallback">
              <div className="space-fallback-globe" style={{ backgroundColor: world.color, backgroundImage: portrait ? 'url('+portrait+')' : undefined }} />
              <p>{t('이 브라우저에서는 천체 이미지와 비교 실험을 볼 수 있어요.','Explore world images and lab activities on this browser.')}</p>
            </div>}
            {!noGl && view?.labels.map(point=><button key={point.id} className="space-tag" data-selected={point.id===world.id} style={{ left: point.x, top: point.y }}
              onClick={()=>choose(point.id)}>{t(...WORLDS[point.id].name)}</button>)}
            {!noGl && marker && layers.labels && <button className="space-tag landmark" style={{ left: marker.x, top: marker.y }} onClick={()=>choose('moon','tycho')}>{t('티코 충돌구','Tycho crater')}</button>}
            {!noGl && measuring && view && displayedFrame && <MeasurementLine pair={pair} basis={view.basis} scene={displayedFrame.scene} />}
            <div className="space-stage-top">
              <div className="space-stage-title"><span className="space-live" data-playing={Boolean(rate)} aria-hidden="true" /><strong>{location.focus ? name : t('태양계 전체','Solar System')}</strong><small>{location.scale==='real' ? t('실제 비율','True scale') : t('탐색 지도','Explorer scale')}</small></div>
              <div className="space-stage-actions">
                {!noGl && animationsEnabled && <button className="space-playback" aria-label={rate ? t('자동 관측 멈추기','Pause live view') : t('자동 관측 시작','Start live view')}
                  onClick={()=>setSpeed(rate ? 0 : 'live')}><span aria-hidden="true">{rate ? 'Ⅱ' : '▶'}</span></button>}
                <button aria-expanded={finder} onClick={()=>setFinder(!finder)}>{t('천체 찾기','Find a world')} <span aria-hidden="true">⌕</span></button>
              </div>
            </div>
            {finder && <div className="space-finder" onKeyDown={event=>{ if (event.key==='Escape') setFinder(false); }}>
              <label>{t('천체 이름','World name')}<input autoFocus value={query} onChange={event=>setQuery(event.target.value)}
                onKeyDown={event=>{ if (event.key==='Enter' && visibleWorlds.length===1 && !event.nativeEvent.isComposing) choose(visibleWorlds[0].id); }}
                placeholder={t('예: 목성, 유로파','e.g. Jupiter, Europa')} /></label>
              <div>{visibleWorlds.map(body=><button key={body.id} onClick={()=>choose(body.id)}><i style={{ background: body.color }} />{t(...body.name)}{body.parent && <small>{t(...WORLDS[body.parent].name)}</small>}</button>)}</div>
              {!visibleWorlds.length && <p className="space-caption">{t('일치하는 천체가 없어요.','No matching worlds.')}</p>}
              <button onClick={()=>setFinder(false)}>{t('닫기','Close')}</button>
            </div>}
            {!noGl && <div className="space-stage-tools">
              <button aria-label={t('확대','Zoom in')} onClick={()=>zoomRatio(.76)}>+</button>
              <button aria-label={t('축소','Zoom out')} onClick={()=>zoomRatio(1.31)}>−</button>
              <button aria-label={t('왼쪽으로 회전','Rotate left')} onClick={()=>nudge('ArrowLeft')}>↶</button>
              <button aria-label={t('오른쪽으로 회전','Rotate right')} onClick={()=>nudge('ArrowRight')}>↷</button>
            </div>}
            {!noGl && <div className="space-navigation">
              <button onClick={overview}>{t('태양계 전체','Whole system')}</button>
              <button onClick={()=>choose(world.id)}>{t('선택 천체로','Center on world')}</button>
              {previous && <button onClick={()=>{ setGuide(undefined); setPrevious({ ...location, days: clock.current }); navigate(previous,false,true); }}>{t('이전 시점','Previous view')}</button>}
            </div>}
          </div>
          <div className="space-time">
            <button aria-pressed={location.scale==='real'} onClick={()=>changeScale(location.scale==='map' ? 'real' : 'map')}>{location.scale==='map' ? t('실제 비율로','Show true scale') : t('탐색 지도로','Show explorer scale')}</button>
            <label><span>{t('관측 날짜 (UTC)','Date (UTC)')}</span><input aria-label={t('관측 날짜','Observation date')} type="date" min={isoAt(FIRST_DAY).slice(0,10)} max={isoAt(LAST_DAY).slice(0,10)} value={dateIso.slice(0,10)} onChange={event=>setDate(event.target.value,dateIso.slice(11,16))} /></label>
            <label><span>{t('시·분 (UTC)','Hour and minute (UTC)')}</span><input aria-label={t('관측 시·분','Observation hour and minute')} type="time" value={dateIso.slice(11,16)} onChange={event=>setDate(dateIso.slice(0,10),event.target.value)} /></label>
            <label><span>{t('시간 재생','Time speed')}</span><select aria-label={t('시간 재생','Time speed')} value={rate ? speed : 0} disabled={!animationsEnabled || noGl}
              onChange={event=>setSpeed(event.target.value === 'live' ? 'live' : Number(event.target.value) as Exclude<Playback,'live'>)}>
              <option value="live">{t('자동 관측 · 초당 1시간','Live view · 1 hour/sec')}</option><option value="0">{t('일시 정지','Paused')}</option><option value="-20">{t('빠르게 뒤로','−20 days/sec')}</option><option value="-1">{t('하루씩 뒤로','−1 day/sec')}</option><option value="1">{t('하루씩 앞으로','1 day/sec')}</option><option value="20">{t('빠르게 앞으로','20 days/sec')}</option>
            </select></label>
            <time className="space-observation-clock" aria-label={t('모형 시각','Simulation clock')} dateTime={dateIso}>{timeFormat.format(new Date(dateIso))} UTC</time>
          </div>
          <div className="space-time space-time-steps" role="group" aria-label={t('시간 한 단계 이동','Step through time')}>
            <label><span>{t('이동 간격','Step size')}</span><select value={stepHours} onChange={event=>setStepHours(Number(event.target.value))}>
              <option value={1}>{t('1시간','1 hour')}</option><option value={24}>{t('1일','1 day')}</option><option value={168}>{t('7일','7 days')}</option>
            </select></label>
            <button aria-label={t('한 단계 이전','Step backward')} disabled={days<=FIRST_DAY} onClick={()=>setMoment(clock.current-stepHours/24)}>−</button>
            <button aria-label={t('한 단계 이후','Step forward')} disabled={days>=LAST_DAY} onClick={()=>setMoment(clock.current+stepHours/24)}>+</button>
            <button onClick={()=>setMoment(today())}>{t('현재 시각으로','Jump to now')}</button>
          </div>
          <details className="space-observer-tools">
            <summary>{t('보기 설정','View settings')}</summary>
            <div className="space-detail-actions">
              <button disabled={noGl} onClick={()=>orbitalView(true)}>{t('궤도 위에서','Above the orbits')}</button>
              <button disabled={noGl} onClick={()=>orbitalView(false)}>{t('궤도 옆에서','Along the orbit plane')}</button>
              <button disabled={noGl} aria-pressed={layers.orbits} onClick={()=>toggleLayer('orbits')}>{t('궤도선 표시','Orbit paths')}</button>
              <button disabled={noGl} aria-pressed={layers.labels} onClick={()=>toggleLayer('labels')}>{t('이름표 표시','World labels')}</button>
            </div>
          </details>
          <DistanceTool pair={pair} days={days} scene={displayedFrame?.days===days ? displayedFrame.scene : undefined} measuring={measuring} onToggle={setMeasuring}
            onPair={next=>{setGuide(undefined);setPair(next);}} onFrame={()=>frameMeasurement(pair)} noGl={noGl} />
          <p className="space-caption">{location.scale==='map' ? t('탐색 지도는 행성을 키워 거리 간격을 줄였어요.','Explorer scale enlarges worlds and compresses distances.') : t('천체 지름과 거리에 같은 축척을 적용했어요.','Diameters and distances use the same scale.')} {t('행성은 JPL 근사 위치, 위성은 학습용 궤도예요.','Planet positions are JPL approximations. Moon orbits are teaching models.')}{!animationsEnabled && <> {t('동작 줄이기가 켜져 있어요.','Reduced motion is on.')}</>}</p>
        </section>

        <aside className="space-panel">
          <span className="space-class">{world.parent ? t(...WORLDS[world.parent].name)+' · '+t('위성','Moon') : world.id==='sun' ? t('항성','Star') : t('행성','Planet')}</span>
          <h2>{name}</h2>
          <h3>{t(...world.feature)}</h3>
          <p>{t(...world.description)}</p>
          {ttsEnabled && speechSupported() && <button disabled={speaking} onClick={async ()=>{
            setSpeaking(true);
            await speak(t(...world.description),locale==='ko' ? 'ko-KR' : 'en-US',speechRate);
            setSpeaking(false);
          }}>{t('설명 듣기','Read aloud')}</button>}
          {world.parent && !world.texture && <p className="space-caption">{t('이 위성의 형태와 표면은 학습용 시각 모형이에요.','This moon’s shape and surface are a teaching visualization.')}</p>}
          {world.id==='venus' && <p className="space-caption">{t('레이더 자료 기반 지표 지도','Terrain map based on radar data')}</p>}
          {world.id==='moon' && <div className="space-landmark">
            <button onClick={()=>choose('moon','tycho')}>{t('티코 충돌구로','Fly to Tycho crater')}</button>
            <strong>{t('지름 약','Diameter about')} {TYCHO.diameter} km</strong>
            <button onClick={()=>openTab('tycho')}>{t('티코 충돌구 재기','Measure Tycho crater')}</button>
          </div>}
          {world.id==='mars' && <div className="space-landmark">
            {!noGl && <button onClick={()=>choose('mars','olympus')}>{t('올림푸스산으로','Fly to Olympus Mons')}</button>}
            <button onClick={()=>openTab('olympus')}>{t('올림푸스산 재기','Measure Olympus Mons')}</button>
          </div>}
          {!noGl && location.light !== null && location.focus===world.id && <label>{t('비추는 빛의 방향','Light direction')}<input type="range" min="-135" max="135" value={location.light} onChange={event=>setLocation(current=>({ ...current, light: Number(event.target.value) }))} /></label>}
          {(world.parent ?? world.id)==='jupiter' && <button onClick={()=>openTab('jupiter-clock')}>{t('목성 위성 시계','Jupiter’s Moon Clock')}</button>}
          {world.tilt!==undefined && <button aria-pressed={layers.axis} onClick={()=>toggleLayer('axis')}>{t('자전축 표시','Show spin axis')}</button>}
          <button className="space-primary" onClick={()=>openTab('lab')}>{t('비교 실험 열기','Open comparison lab')}</button>
          {companions.length>0 && <div className="space-moons"><strong>{t('위성 둘러보기','Explore moons')}</strong>
            <div>{world.parent && <button onClick={()=>choose(world.parent!)}>{t(...WORLDS[world.parent].name)}</button>}
              {companions.map(moon=><button key={moon.id} aria-pressed={moon.id===world.id} onClick={()=>choose(moon.id)}>{t(...moon.name)}</button>)}</div>
          </div>}
          <details>
            <summary>{t('크기와 관측 자료','Size and observation data')}</summary>
            <dl className="space-facts">
              <div><dt>{t('평균 지름','Mean diameter')}</dt><dd>{Math.round(world.radius*2).toLocaleString(locale)} km</dd></div>
              {world.gravity!==undefined && <div><dt>{world.rocky ? t('표면 중력','Surface gravity') : t('기준 중력','Reference gravity')}</dt><dd>{world.gravity} m/s²</dd></div>}
              {world.temperature!==undefined && <div><dt>{world.rocky ? t('평균 표면온도','Mean surface temperature') : t('약 1기압 대기층','Atmosphere near 1 bar')}</dt><dd>{world.temperature} °C</dd></div>}
              {height!==null && location.scale==='real' && <div><dt>{t('구체 기준 카메라 고도','Camera altitude above sphere')}</dt><dd>{Math.round(height).toLocaleString(locale)} km</dd></div>}
            </dl>
          </details>
        </aside>
      </div>

      <div className="space-destinations" aria-label={t('태양계 천체 바로 가기','Solar System destinations')}>
        {['sun',...PLANETS].map(id=><button key={id} aria-pressed={world.id===id} onClick={()=>choose(id)}><span style={{ backgroundColor: WORLDS[id].color, backgroundImage: 'url('+import.meta.env.BASE_URL+'space/'+id+'.jpg)' }} />{t(...WORLDS[id].name)}</button>)}
      </div>
      <section className="space-bottom">
        <details><summary>{t('조작 방법','Controls')}</summary>
          <p>{t('드래그로 회전하고 휠이나 핀치로 가리키는 지점을 확대해요. 오른쪽 드래그, Shift+드래그, 두 손가락 밀기로 이동해요. 키보드는 방향키, +/−, Home을 써요.','Drag to orbit. Scroll or pinch to zoom where you are pointing. Pan with right drag, Shift+drag or two fingers. Use arrows, +/− and Home from the keyboard.')}</p>
        </details>
        <details><summary>{t('관측 노트','Observation notebook')}</summary>
          <div className="space-notes">
            <button onClick={saveObservation}>{t('지금 장면 저장','Save this view')}</button>
            <button onClick={shareObservation}>{t('관측 링크 공유','Share observation link')}</button>
            <span role="status">{noteStatus}</span>
            {observations.map((note,index)=><button key={index} onClick={()=>{ setGuide(undefined); setSpeed(0); navigate(note.location,true,true); }}>{note.title}</button>)}
          </div>
          {shareLink && <div className="space-share">
            <label>{t('공유 주소','Share URL')}<input readOnly value={shareLink} onFocus={event=>event.currentTarget.select()} /></label>
            <p className="space-caption" role="status">{shareStatus}</p>
          </div>}
        </details>
        <details><summary>{t('과학 자료와 이미지 출처','Science and image credits')}</summary>
          <p><a href={NASA_FACTS}>NASA Planetary Fact Sheet</a> · <a href={NASA_TEMPERATURES}>{t('온도 자료','Temperature data')}</a> · <a href={NASA_MOONS}>{t('위성 자료','Moon facts')}</a> · <a href={JPL}>{t('JPL 행성 궤도','JPL planetary orbits')}</a> · <a href="https://nssdc.gsfc.nasa.gov/planetary/factsheet/satringfact.html">{t('토성 고리 자료','Saturn ring data')}</a></p>
          <p>{t('태양·행성 지도','Sun and planet maps')}: <a href={SCOPE}>Solar System Scope</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · {t('웹용으로 크기를 줄였어요.','Resized for the web.')}</p>
          <p>{t('달 색·고도 지도','Lunar color and relief maps')}: <a href={LUNAR_MAP}>NASA Scientific Visualization Studio</a> · Ernie Wright (USRA), Noah Petro (NASA/GSFC), LRO/LROC and LOLA.</p>
        </details>
      </section>
    </>}
  </main>;
}
