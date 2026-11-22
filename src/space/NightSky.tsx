import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../i18n/LocaleContext';
import { clamp, RADIANS } from './spaceMath';
import type { Copy } from './spaceData';

type Star = { name: string; ra: number; dec: number; magnitude: number; years?: number };
type Pattern = { name: Copy; date: string; direction: number; hint: Copy; stars: Star[]; lines: [number,number][] };
const CITIES = [
  { label: ['서울','Seoul'], lat: 37.5665, lon: 126.978 },
  { label: ['대전','Daejeon'], lat: 36.3504, lon: 127.3845 },
  { label: ['부산','Busan'], lat: 35.1796, lon: 129.0756 },
  { label: ['제주','Jeju'], lat: 33.4996, lon: 126.5312 }
] as const;
const ORION: Pattern = {
  name: ['오리온자리','Orion'], date: '01-25T21:00', direction: 180,
  hint: ['가운데 밝은 별 세 개를 찾아요. 오리온의 허리띠예요.','Look for three bright stars in the middle. They form Orion’s Belt.'],
  stars: [
    {name:'Betelgeuse',ra:5.9195,dec:7.407,magnitude:.5,years:550},
    {name:'Bellatrix',ra:5.4189,dec:6.350,magnitude:1.64,years:250},
    {name:'Mintaka',ra:5.5334,dec:-.299,magnitude:2.23,years:1200},
    {name:'Alnilam',ra:5.6036,dec:-1.202,magnitude:1.69,years:2000},
    {name:'Alnitak',ra:5.6793,dec:-1.943,magnitude:1.77,years:800},
    {name:'Rigel',ra:5.2423,dec:-8.202,magnitude:.13,years:860},
    {name:'Saiph',ra:5.7959,dec:-9.670,magnitude:2.06,years:650}
  ],
  lines: [[0,1],[0,4],[1,2],[2,3],[3,4],[2,5],[4,6],[5,6]]
};
const PATTERNS: Pattern[] = [
  ORION,
  { name:['큰곰자리','Ursa Major'], date:'04-24T21:00',direction:0,
    hint:['국자처럼 이어진 일곱 별은 큰곰자리의 일부인 북두칠성이에요.','The seven stars that make the ladle are the Big Dipper, part of Ursa Major.'],
    stars:[
      {name:'Dubhe',ra:11.0621,dec:61.751,magnitude:1.79},{name:'Merak',ra:11.0307,dec:56.382,magnitude:2.37},
      {name:'Phecda',ra:11.8972,dec:53.695,magnitude:2.44},{name:'Megrez',ra:12.2571,dec:57.033,magnitude:3.31},
      {name:'Alioth',ra:12.9005,dec:55.960,magnitude:1.77},{name:'Mizar',ra:13.3987,dec:54.926,magnitude:2.23},
      {name:'Alkaid',ra:13.7923,dec:49.313,magnitude:1.86}],
    lines:[[0,1],[1,2],[2,3],[3,0],[3,4],[4,5],[5,6]] },
  { name:['백조자리','Cygnus'],date:'08-25T21:00',direction:15,
    hint:['데네브에서 시작해 십자가처럼 만나는 별을 찾아요.','Start at Deneb and look for stars that form a cross.'],
    stars:[
      {name:'Deneb',ra:20.6905,dec:45.280,magnitude:1.25},{name:'Sadr',ra:20.3705,dec:40.257,magnitude:2.23},
      {name:'Gienah',ra:20.7702,dec:33.970,magnitude:2.48},{name:'Delta Cygni',ra:19.7496,dec:45.131,magnitude:2.87},
      {name:'Albireo',ra:19.5120,dec:27.960,magnitude:3.08}],
    lines:[[0,1],[1,2],[1,3],[1,4]] },
  { name:['카시오페이아자리','Cassiopeia'],date:'10-21T21:00',direction:5,
    hint:['별 다섯 개가 그리는 W 모양을 찾아요. 방향을 바꾸면 M처럼 보이기도 해요.','Find five stars in a W shape. Turn your view and it can look like an M.'],
    stars:[
      {name:'Caph',ra:.1530,dec:59.150,magnitude:2.27},{name:'Schedar',ra:.6751,dec:56.537,magnitude:2.24},
      {name:'Gamma Cassiopeiae',ra:.9451,dec:60.717,magnitude:2.49},{name:'Ruchbah',ra:1.4303,dec:60.235,magnitude:2.68},
      {name:'Segin',ra:1.9066,dec:63.670,magnitude:3.35}],
    lines:[[0,1],[1,2],[2,3],[3,4]] }
];
const FIELD: Star[] = [
  {name:'Polaris',ra:2.53,dec:89.26,magnitude:1.98},{name:'Sirius',ra:6.752,dec:-16.716,magnitude:-1.46},
  {name:'Procyon',ra:7.655,dec:5.225,magnitude:.34},{name:'Aldebaran',ra:4.599,dec:16.509,magnitude:.85},
  {name:'Capella',ra:5.278,dec:45.998,magnitude:.08},{name:'Vega',ra:18.615,dec:38.784,magnitude:.03},
  {name:'Altair',ra:19.846,dec:8.867,magnitude:.77},{name:'Arcturus',ra:14.261,dec:19.182,magnitude:-.05},
  {name:'Spica',ra:13.420,dec:-11.161,magnitude:.98},{name:'Regulus',ra:10.1395,dec:11.967,magnitude:1.35},
  {name:'Fomalhaut',ra:22.9608,dec:-29.622,magnitude:1.16},{name:'Enif',ra:21.7364,dec:9.875,magnitude:2.39},
  {name:'Castor',ra:7.5767,dec:31.888,magnitude:1.58},{name:'Pollux',ra:7.7553,dec:28.026,magnitude:1.14},
  {name:'Mirach',ra:1.1622,dec:35.621,magnitude:2.05},{name:'Alpheratz',ra:.1398,dec:29.091,magnitude:2.06},
  {name:'Rasalhague',ra:17.582,dec:12.56,magnitude:2.07},{name:'Acrux',ra:12.4433,dec:-63.1,magnitude:.76}
];
const wrap = (value: number) => (value%360+360)%360;
const angularDelta = (value: number, from: number) => wrap(value-from+180)-180;

export function horizontal(ra: number, declination: number, lat: number, lon: number, time: number) {
  const days = (time-Date.UTC(2000,0,1,12))/86400000;
  const hour = wrap((18.697374558+24.06570982441908*days)*15+lon-ra*15)*RADIANS;
  const dec = declination*RADIANS, latitude = lat*RADIANS;
  const north = Math.sin(dec)*Math.cos(latitude)-Math.cos(dec)*Math.cos(hour)*Math.sin(latitude);
  const east = -Math.cos(dec)*Math.sin(hour);
  const up = Math.sin(dec)*Math.sin(latitude)+Math.cos(dec)*Math.cos(hour)*Math.cos(latitude);
  return { alt: Math.asin(clamp(up,-1,1))/RADIANS, az: wrap(Math.atan2(east,north)/RADIANS) };
}
const thisYear = () => new Date(Date.now()+9*3600000).getUTCFullYear();
const seasonDate = (pattern: Pattern) => thisYear()+'-'+pattern.date;

export function NightSky() {
  const { t,locale } = useLocale();
  const [patternIndex,setPattern] = useState(0);
  const [city,setCity] = useState(0);
  const [date,setDate] = useState(()=>seasonDate(ORION));
  const [heading,setHeading] = useState(ORION.direction);
  const [lines,setLines] = useState(true);
  const [deep,setDeep] = useState(false);
  const [angle,setAngle] = useState(0);
  const [renderSize,setRenderSize] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<number | null>(null);
  const pattern = PATTERNS[patternIndex];
  const timestamp = Date.parse(date+':00+09:00');
  const visibility = pattern.stars.filter(s=>horizontal(s.ra,s.dec,CITIES[city].lat,CITIES[city].lon,timestamp).alt>0).length;

  useEffect(()=>{
    const observer = new ResizeObserver(()=>setRenderSize(value=>value+1));
    if (canvas.current) observer.observe(canvas.current);
    return ()=>observer.disconnect();
  },[]);

  useEffect(()=>{
    const element=canvas.current;
    if(!element) return;
    const ctx=element.getContext('2d');
    if(!ctx) return;
    const width=element.clientWidth, height=element.clientHeight;
    const ratio=Math.min(window.devicePixelRatio || 1,2);
    element.width=Math.round(width*ratio);
    element.height=Math.round(height*ratio);
    ctx.scale(ratio,ratio);
    const sky=ctx.createLinearGradient(0,0,0,height);
    sky.addColorStop(0,'#060c25'); sky.addColorStop(1,deep?'#0b1834':'#283b69');
    ctx.fillStyle=sky; ctx.fillRect(0,0,width,height);
    const horizon=height-31;
    const {lat,lon}=CITIES[city];
    const at = (star: Star) => {
      if (deep) {
        const ra=(star.ra-5.58)*15*RADIANS, dec=(star.dec+.7)*RADIANS;
        const radius=star.years ?? 700;
        const x=radius*Math.cos(dec)*Math.sin(ra);
        const y=radius*Math.sin(dec);
        const z=radius*Math.cos(dec)*Math.cos(ra);
        const tilt=angle*RADIANS;
        // The side view projects the stars' 3D positions around the center of the group.
        const distance = 900+1400*Math.sin(tilt)-x*Math.sin(tilt)+(z-900)*Math.cos(tilt);
        const frameX=x*Math.cos(tilt)+(z-900)*Math.sin(tilt);
        const focal=Math.min(width,height)*(2.1-1.05*Math.sin(tilt));
        return { x: width/2+focal*frameX/distance, y: height*.48-focal*y/distance, show: distance>0 };
      }
      const point=horizontal(star.ra,star.dec,lat,lon,timestamp);
      const relative=angularDelta(point.az,heading);
      return { x: width/2+relative*width/190, y: horizon-point.alt*(horizon-32)/90, show: point.alt>=0 && Math.abs(relative)<97 };
    };
    const starPoints=pattern.stars.map(at);
    if(!deep) {
      ctx.strokeStyle='#9db5e8'; ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(0,horizon);ctx.lineTo(width,horizon);ctx.stroke();
      ctx.fillStyle='#8196bb';ctx.font='12px sans-serif';ctx.textAlign='center';
      for(const [index,label] of [t('북','N'),t('동','E'),t('남','S'),t('서','W')].entries()){
        const dx=angularDelta(index*90,heading);
        if (Math.abs(dx)<92) ctx.fillText(label,width/2+dx*width/190,horizon+21);
      }
    }
    if(lines) {
      ctx.strokeStyle='#83b8ff';ctx.lineWidth=2;
      for(const [a,b] of pattern.lines){
        const p=starPoints[a],q=starPoints[b];
        if(!p.show || !q.show)continue;
        ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();
      }
    }
    const stars=deep ? pattern.stars : [...FIELD,...PATTERNS.flatMap(item=>item.stars)];
    for(const star of stars){
      const p=at(star);
      if(!p.show)continue;
      const radius=clamp(3-star.magnitude*.55,1,4.6);
      ctx.fillStyle=pattern.stars.includes(star)?'#f7efff':'#a1b1d1';
      ctx.beginPath();ctx.arc(p.x,p.y,radius,0,2*Math.PI);ctx.fill();
      if(lines && pattern.stars.includes(star) && (deep || star.magnitude<1.5)){
        ctx.font='11px sans-serif';ctx.textAlign='left';ctx.fillText(star.name,p.x+7,p.y-6);
      }
    }
  },[angle,city,deep,heading,lines,pattern,renderSize,t,timestamp]);

  function pick(index: number) {
    const next=PATTERNS[index];
    setPattern(index);setDate(seasonDate(next));setHeading(next.direction);setDeep(false);setAngle(0);
  }

  function changeTime(hours: number) {
    if (!Number.isFinite(timestamp)) return;
    const next=new Date(timestamp+(hours+9)*3600000);
    if(next.getUTCFullYear()>=1900 && next.getUTCFullYear()<=2099) setDate(next.toISOString().slice(0,16));
  }

  return <section className="space-activity">
    <div className="space-activity-header"><h2>{t('별자리 관측실','Night sky')}</h2>
      <div className="space-segments" aria-label={t('별자리 고르기','Choose a constellation')}>
        {PATTERNS.map((option,index)=><button key={option.name[1]} aria-pressed={patternIndex===index} onClick={()=>pick(index)}>{t(...option.name)}</button>)}
      </div>
    </div>
    <h3>{t(...pattern.name)}</h3><p>{t(...pattern.hint)}</p>
    <canvas className="space-sky-canvas" role="img" aria-label={deep ? t('오리온 별들의 거리 모형','Orion star depth model') : t('별자리와 지평선','Stars and the horizon')}
      ref={canvas} onPointerDown={event=>{if(deep)return; drag.current=event.clientX;event.currentTarget.setPointerCapture(event.pointerId);}}
      onPointerMove={event=>{if(drag.current===null || deep)return;const delta=event.clientX-drag.current;drag.current=event.clientX;setHeading(value=>wrap(value-delta*.45));}}
      onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} />
    <div className="space-experiment-control">
      <button aria-pressed={lines} onClick={()=>setLines(!lines)}>{t('별 연결선','Star lines')}</button>
      {pattern===ORION && <button aria-pressed={deep} onClick={()=>{setDeep(!deep);setAngle(0);}}>{deep ? t('지구 시점으로','Return to Earth') : t('옆에서 보기','See from the side')}</button>}
      {!deep && <button onClick={()=>{setDate(seasonDate(pattern));setHeading(pattern.direction);}}>{t('잘 보이는 시각으로','Go to a good viewing time')}</button>}
    </div>
    {deep ? <>
      <label>{t('관측 방향','Viewing angle')} {angle}°<input aria-label={t('관측 방향','Viewing angle')} type="range" min="0" max="90" value={angle} onChange={e=>setAngle(Number(e.target.value))} /></label>
      <p>{t('시점을 옆으로 옮겨 허리띠의 별 세 개가 서로 다른 깊이에 놓인 것을 확인해요. 별까지의 거리는 반올림한 추정치예요.','Move sideways and see how the three Belt stars separate in depth. Distances are rounded estimates.')}</p>
      <ul className="space-distance-stars">{pattern.stars.slice(2,5).map(star=><li key={star.name}>{star.name} <strong>{star.years?.toLocaleString(locale)} {t('광년','light-years')}</strong></li>)}</ul>
    </> : <>
      <div className="space-experiment-control">
        <label>{t('관측 도시','Observing city')}<select value={city} onChange={e=>setCity(Number(e.target.value))}>{CITIES.map((place,i)=><option value={i} key={i}>{t(place.label[0],place.label[1])}</option>)}</select></label>
        <label>{t('관측 시각 (한국 표준시)','Time (KST)')}<input type="datetime-local" min="1900-01-01T00:00" max="2099-12-31T23:59" value={date} onChange={e=>{if(Number.isFinite(Date.parse(e.target.value+':00+09:00')))setDate(e.target.value);}} /></label>
        <button onClick={()=>changeTime(-1)}>{t('한 시간 전','−1 hour')}</button><button onClick={()=>changeTime(1)}>{t('한 시간 후','+1 hour')}</button>
        <label>{t('바라보는 방향','Heading')} {Math.round(heading)}°<input aria-label={t('바라보는 방향','Heading')} type="range" min="0" max="359" value={heading} onChange={e=>setHeading(Number(e.target.value))} /></label>
      </div>
      <p role="status">{t('선택한 별 중 지평선 위','Selected stars above the horizon')} {visibility}/{pattern.stars.length}</p>
    </>}
    <p className="space-caption">{t('밝은 별을 골라 담은 학습용 별 지도예요. 낮이나 구름, 도시 불빛은 적용하지 않아요.','This teaching chart shows selected bright stars and omits daylight, clouds and light pollution.')} <a href="https://aa.usno.navy.mil/data/siderealtime">USNO</a> · <a href="https://science.nasa.gov/asset/hubble/the-true-shape-of-orion/">NASA</a></p>
  </section>;
}
