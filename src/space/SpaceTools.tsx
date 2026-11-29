import { useMemo } from 'react';
import { useLocale } from '../i18n/LocaleContext';
import { AU_KM, WORLDS } from './spaceData';
import { project, sceneAt, type Basis, type Scene } from './spaceMath';
import { distanceKm, type Pair } from './spaceObservation';

export function MeasurementLine({ pair, scene, basis }: { pair: Pair; scene: Scene; basis: Basis }) {
  if (pair[0]===pair[1]) return null;
  const points = pair.map(id=>project(scene.position[id],basis));
  if (points.some(point=>point.depth<=0 || Math.abs(point.x)>8 || Math.abs(point.y)>8)) return null;
  const [start,end] = points.map(({ x,y })=>({ x: (x+1)*50+'%', y: (1-y)*50+'%' }));
  return <svg className="space-measurement" aria-hidden="true">
    <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} />
    <circle cx={start.x} cy={start.y} r="5" /><circle cx={end.x} cy={end.y} r="5" />
  </svg>;
}

const worlds = Object.values(WORLDS);

type DistanceProps = { pair: Pair; days: number; scene?: Scene; measuring: boolean; noGl: boolean;
  onToggle: (value: boolean) => void; onPair: (pair: Pair) => void; onFrame: () => void };

export function DistanceTool({ pair, days, scene, measuring, noGl, onToggle, onPair, onFrame }: DistanceProps) {
  const { locale, t } = useLocale();
  const distinct = pair[0]!==pair[1];
  const km = useMemo(() => {
    if (!measuring || !distinct) return 0;
    const real = scene?.scale==='real' ? scene : sceneAt(days,'real');
    return distanceKm(real,pair);
  },[days,distinct,measuring,pair,scene]);
  const lightSeconds = km/299792.458;
  const useMinutes = lightSeconds>=120;
  const numeric = (value: number, digits: number) => value.toLocaleString(locale,{ maximumFractionDigits: digits });

  return <details className="space-observer-tools space-distance" open={measuring} onToggle={event=>onToggle(event.currentTarget.open)}>
    <summary>{t('천체 거리 재기','Measure distance')}</summary>
    <div className="space-distance-pair">
      <label>{t('시작 천체','First world')}<select value={pair[0]} onChange={event=>onPair([event.target.value,pair[1]])}>
        {worlds.map(world=><option value={world.id} key={world.id}>{t(...world.name)}</option>)}
      </select></label>
      <label>{t('도착 천체','Second world')}<select value={pair[1]} onChange={event=>onPair([pair[0],event.target.value])}>
        {worlds.map(world=><option value={world.id} key={world.id}>{t(...world.name)}</option>)}
      </select></label>
      <button onClick={onFrame} disabled={!distinct || noGl}>{t('두 천체 담기','Frame both worlds')}</button>
    </div>
    {distinct ? <>
      <dl className="space-distance-values">
        <div><dt>{t('중심 사이 거리','Center-to-center distance')}</dt><dd>{numeric(km,0)} km <small>· {numeric(km/AU_KM,5)} AU</small></dd></div>
        <div><dt>{t('빛의 편도 이동 시간','One-way light time')}</dt><dd>{numeric(useMinutes ? lightSeconds/60 : lightSeconds,2)} {useMinutes ? t('분','min') : t('초','s')}</dd></div>
      </dl>
      <p className="space-caption">{t('관측 시각의 모형 좌표로 계산한 거리예요. 탐색 지도의 점선은 화면에 보이는 위치를 연결해요.', 'Distances use the model positions at the observation time. The dashed line connects the positions as displayed.')}</p>
    </> : <p className="space-caption">{t('서로 다른 두 천체를 고르세요.','Choose two different worlds.')}</p>}
  </details>;
}
