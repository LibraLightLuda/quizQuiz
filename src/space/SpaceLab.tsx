import { useEffect, useState } from 'react';
import { useLocale } from '../i18n/LocaleContext';
import { AU_KM, NASA_FACTS, NASA_TEMPERATURES, PLANETS, WORLDS } from './spaceData';
import { clamp, length, sceneAt, sub } from './spaceMath';

type Experiment = 'gravity' | 'size' | 'heat' | 'signal';
const fallTime = (gravity: number) => Math.sqrt(4 / gravity);
const TEMPERATURES = PLANETS.map(id => WORLDS[id]);
const pin = (temperature: number) => (temperature+225)/725*100;

export function SpaceLab({ selected, motion }: { selected: string; motion: boolean }) {
  const { t, locale } = useLocale();
  const [experiment,setExperiment] = useState<Experiment>('gravity');
  const [time,setTime] = useState(0);
  const [falling,setFalling] = useState(false);
  const [sizeWorld,setSizeWorld] = useState(selected==='earth' ? 'jupiter' : selected);
  const [units,setUnits] = useState(false);
  const [count,setCount] = useState(0);
  const [mercuryDay,setMercuryDay] = useState(true);
  const [greenhouse,setGreenhouse] = useState(false);
  const [signalWorld,setSignalWorld] = useState('moon');
  const [sent,setSent] = useState(false);
  const [arrival,setArrival] = useState(0);

  useEffect(()=>{
    if (experiment!=='gravity' || !falling) return;
    let frame = 0;
    const start = performance.now()-time*2700;
    const tick = (now: number) => {
      const next = Math.min(1.6,(now-start)/2700);
      setTime(next);
      if (next<1.6) frame=requestAnimationFrame(tick);
      else setFalling(false);
    };
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  // Resume uses the time at the moment Play is pressed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[falling,experiment]);

  useEffect(()=>{
    if (experiment!=='signal' || !sent) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const next=Math.min(1,(now-start)/3400);
      setArrival(next);
      if (next<1) frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[experiment,sent,signalWorld]);

  function open(next: Experiment) {
    setExperiment(next); setFalling(false); setSent(false); setArrival(0);
  }

  const diameterRatio = WORLDS[sizeWorld].radius/WORLDS.earth.radius;
  const visualMax = Math.max(1,diameterRatio);
  const sizeName = t(...WORLDS[sizeWorld].name);
  const diameterCount = Math.min(11,Math.floor(diameterRatio));
  const solar = sceneAt((Date.now()-Date.UTC(2000,0,1,12))/86400000,'real');
  const km = length(sub(solar.position.earth,solar.position[signalWorld]))*AU_KM/10;
  const oneWay = km/299792.458;
  const timeUnit = oneWay*2<100 ? 1 : 60;
  const signalDuration = (seconds: number) => (seconds/timeUnit).toLocaleString(locale,{ maximumFractionDigits: 2 })+' '+(timeUnit===1 ? t('초','s') : t('분','min'));

  return <section className="space-activity">
    <div className="space-activity-header"><h2>{t('비교 실험','Comparison lab')}</h2>
      <div className="space-segments" aria-label={t('실험 고르기','Choose an experiment')}>
        <button aria-pressed={experiment==='gravity'} onClick={()=>open('gravity')}>{t('중력','Gravity')}</button>
        <button aria-pressed={experiment==='size'} onClick={()=>open('size')}>{t('크기','Size')}</button>
        <button aria-pressed={experiment==='heat'} onClick={()=>open('heat')}>{t('온도','Temperature')}</button>
        <button aria-pressed={experiment==='signal'} onClick={()=>open('signal')}>{t('빛의 거리','Light travel')}</button>
      </div>
    </div>

    {experiment==='gravity' && <>
      <h3>{t('세 공 중 어느 공이 먼저 닿을까요?','Which ball lands first?')}</h3>
      <p>{t('같은 공 세 개를 2m 높이에서 동시에 놓아요. 공기 저항을 뺀 느린 재생이에요.','Release three identical balls from 2 m. The experiment ignores drag and plays in slow motion.')}</p>
      <div className="space-drop-grid">
        {['earth','mars','moon'].map(id=>{
          const body=WORLDS[id], gravity=body.gravity!, landing=fallTime(gravity);
          const traveled=clamp(gravity*time*time/4,0,1);
          return <article key={id} style={{ '--world-tint': body.color } as React.CSSProperties}>
            <strong>{t(...body.name)}</strong>
            <div className="space-drop-track"><span className="space-drop-ball" style={{ top: traveled*100+'%' }} /><span className="space-track-start">2 m</span><span className="space-track-end">0 m</span></div>
            <small>{landing.toFixed(2)} {t('초','s')} · {gravity} m/s²</small>
          </article>;
        })}
      </div>
      <div className="space-experiment-control">
        <button className="space-primary" onClick={()=>{ if(!motion){setTime(1.6);return;} if(time>=1.6)setTime(0); setFalling(!falling); }}>{falling ? t('일시 정지','Pause') : t('공 떨어뜨리기','Drop balls')}</button>
        <button onClick={()=>{setFalling(false);setTime(0);}}>{t('처음으로','Reset')}</button>
        <label>{t('실험 시간','Experiment time')} {time.toFixed(2)} {t('초','s')}<input type="range" min="0" max="1.6" step=".01" value={time} onChange={e=>{setFalling(false);setTime(Number(e.target.value));}} /></label>
      </div>
      <p className="space-caption"><a href={NASA_FACTS}>NASA Planetary Fact Sheet</a></p>
    </>}

    {experiment==='size' && <>
      <h3>{t('지구를 옆에 놓으면 얼마나 클까요?','How big is it beside Earth?')}</h3>
      <div className="space-experiment-control">
        <label>{t('비교할 천체','Compare Earth with')}<select value={sizeWorld} onChange={event=>{setSizeWorld(event.target.value);setCount(0);}}>
          {Object.values(WORLDS).filter(body=>body.id!=='earth').map(body=><option key={body.id} value={body.id}>{t(...body.name)}</option>)}
        </select></label>
        <button aria-pressed={units} onClick={()=>setUnits(!units)}>{t('지구가 지름 10cm라면?','Make Earth 10 cm wide')}</button>
      </div>
      <div className="space-size-grid">
        {[WORLDS.earth,WORLDS[sizeWorld]].map(body=>{
          const ratio=body.radius/WORLDS.earth.radius;
          return <article key={body.id}>
            <div className="space-size-disc-area"><div className="space-size-disc" style={{ '--disc': ratio/visualMax*100+'%', backgroundColor: body.color, backgroundImage: body.texture ? 'url('+import.meta.env.BASE_URL+'space/'+body.texture+'.jpg)' : undefined } as React.CSSProperties} /></div>
            <strong>{t(...body.name)}</strong>
            <small>{units ? (ratio*10).toLocaleString(locale,{maximumFractionDigits: 2})+' cm' : Math.round(body.radius*2).toLocaleString(locale)+' km'}</small>
          </article>;
        })}
      </div>
      <p><strong>{sizeName} ÷ {t('지구의 지름','Earth’s diameter')} = {diameterRatio.toLocaleString(locale,{maximumFractionDigits:3})}×</strong></p>
      {diameterCount>0 && diameterRatio<12 && <>
        <div className="space-ruler" role="img" aria-label={t('천체 지름 위에 놓은 지구','Earth discs laid across the selected diameter')}>{Array.from({length: count},(_,i)=><span key={i} style={{ width: 100/diameterRatio+'%' }} />)}</div>
        <button onClick={()=>setCount(count===diameterCount ? 0 : count+1)}>{count===diameterCount ? t('크기 자 비우기','Clear the ruler') : t('지구 하나 올리기','Add one Earth')}</button>
      </>}
    </>}

    {experiment==='heat' && <>
      <h3>{t('가장 뜨거운 행성은 어디일까요?','Which planet is hottest?')}</h3>
      <div className="space-experiment-control">
        <button aria-pressed={mercuryDay} onClick={()=>setMercuryDay(!mercuryDay)}>{mercuryDay ? t('수성의 밤 보기','Show Mercury’s night') : t('수성의 낮 보기','Show Mercury’s day')}</button>
        <button aria-pressed={greenhouse} onClick={()=>setGreenhouse(!greenhouse)}>{t('금성의 대기 펼치기','Show Venus’s atmosphere')}</button>
      </div>
      {greenhouse && <div className="space-greenhouse"><div aria-hidden="true"><i>☀</i><i>↘</i><i>◉</i><i>↶</i></div><p>{t('태양빛은 금성의 지표를 데워요. 두꺼운 이산화탄소 대기가 지표에서 나온 적외선을 흡수하고 여러 방향으로 다시 내보내요.','Sunlight warms Venus’s surface. Its thick carbon-dioxide atmosphere absorbs infrared energy from the ground and emits it in several directions.')}</p></div>}
      <div className="space-heat-axis"><span>−225 °C</span><span>0 °C</span><span>500 °C</span></div>
      <div className="space-heat-grid">
        {TEMPERATURES.map(body=><div className="space-heat-line" key={body.id}>
          <strong>{t(...body.name)}</strong>
          <div className="space-heat-bar">
            {body.id==='mercury' && <span className="space-heat-band" style={{left: pin(-180)+'%',width: (pin(430)-pin(-180))+'%'}} />}
            <span className="space-heat-pin" style={{left: pin(body.temperature!)+'%'}} />
            {body.id==='mercury' && <span className="space-heat-side" style={{left: pin(mercuryDay?430:-180)+'%'}} />}
          </div>
          <small>{body.temperature} °C{body.id==='mercury' && <em>{mercuryDay ? t('낮 ~430 °C','Day ~430 °C') : t('밤 ~−180 °C','Night ~−180 °C')}</em>}</small>
        </div>)}
      </div>
      <p className="space-caption">{t('흰 점은 평균, 띠는 수성의 낮과 밤 범위예요. 목성·토성·천왕성·해왕성은 약 1기압 대기층의 온도예요.','White dots show averages. Mercury’s stripe spans day and night. Giant-planet temperatures are from the atmospheric layer near 1 bar.')} <a href={NASA_TEMPERATURES}>NASA</a></p>
    </>}

    {experiment==='signal' && <>
      <h3>{t('지구에 답장이 돌아오는 데 얼마나 걸릴까요?','How long until the reply reaches Earth?')}</h3>
      <p>{t('관측 모형의 거리로 빛의 속도에 따른 편도와 왕복 시간을 계산해요. 재생은 빠르게 보여줘요.','The orbital model supplies the distance for a light-speed signal. Playback is sped up.')}</p>
      <label>{t('목적지','Destination')}<select value={signalWorld} onChange={event=>{setSignalWorld(event.target.value);setSent(false);setArrival(0);}}>
        {['moon','mars','jupiter'].map(id=><option key={id} value={id}>{t(...WORLDS[id].name)}</option>)}</select></label>
      <div className="space-signal-track">
        <strong>{t('지구','Earth')}</strong><div><span style={{ left: (arrival<.5 ? arrival*200 : (1-arrival)*200)+'%' }} /></div><strong>{t(...WORLDS[signalWorld].name)}</strong>
      </div>
      <div className="space-experiment-control">
        <button className="space-primary" onClick={()=>{setArrival(motion?0:1);setSent(motion);}} disabled={sent}>{t('신호 보내기','Send signal')}</button>
        <button onClick={()=>{setArrival(0);setSent(false);}}>{t('처음으로','Reset')}</button>
        <span>{km.toLocaleString(locale,{maximumFractionDigits:0})} km · {t('편도','One way')} {signalDuration(oneWay)} · {t('왕복','Round trip')} {signalDuration(oneWay*2)}</span>
      </div>
    </>}
  </section>;
}
