import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocale } from '../i18n/LocaleContext';
import { WORLDS } from './spaceData';
import {
  elevationAt, GALILEAN_MOONS, galileanPosition, HORIZONS, MISSION_HOURS, MISSION_START,
  positionOnTerrain, readMoonVectors, readTerrain, TERRAIN, terrainGrid, terrainProfile, type MapPoint, type TerrainId
} from './spaceDetailData';
import { clamp } from './spaceMath';

function useSpaceAsset<T>(file: string, parse: (bytes: ArrayBuffer) => T) {
  const [result, setResult] = useState<T | 'failed' | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    const load = async () => {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}space/${file}`, { signal: request.signal });
        if (!response.ok) throw new Error(`Space asset returned HTTP ${response.status}`);
        const data = parse(await response.arrayBuffer());
        if (!request.signal.aborted) setResult(data);
      } catch {
        if (!request.signal.aborted) setResult('failed');
      }
    };
    void load();
    return () => request.abort();
  }, [attempt, file, parse]);
  return [result, () => { setResult(null); setAttempt(current => current + 1); }] as const;
}

function DataStatus({ failed, retry }: { failed: boolean; retry: () => void }) {
  const { t } = useLocale();
  return <div className="space-data-status">
    <p role="status">{failed ? t('관측 자료를 불러오지 못했어요. 연결을 확인하고 다시 시도해 보세요.', 'The observation data could not load. Check your connection and try again.') : t('관측 자료를 불러오는 중이에요.', 'Loading observation data.')}</p>
    {failed && <button onClick={retry}>{t('다시 시도', 'Try again')}</button>}
  </div>;
}

export function TerrainViewer({ id, onBack }: { id: TerrainId; onBack: () => void }) {
  const { t, locale } = useLocale();
  const region = TERRAIN[id];
  const grid = useMemo(() => terrainGrid(region), [region]);
  const parse = useMemo(() => (bytes: ArrayBuffer) => readTerrain(bytes, grid.columns, grid.rows), [grid]);
  const [elevation, retry] = useSpaceAsset(`${id}-terrain-v1.bin`, parse);
  const [points, setPoints] = useState<[MapPoint | null, MapPoint | null]>([null, null]);
  const [editing, setEditing] = useState<0 | 1>(0);
  const [cursor, setCursor] = useState<MapPoint>({ x: .5, y: .5 });
  const canvas = useRef<HTMLCanvasElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const limits = useMemo(() => {
    if (!elevation || elevation === 'failed') return null;
    return { low: Math.min(...elevation.meters), high: Math.max(...elevation.meters) };
  }, [elevation]);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (!elevation || elevation === 'failed' || !limits) return;
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const { columns, rows, meters } = elevation;
    const image = context.createImageData(columns, rows);
    const lowColor = id === 'tycho' ? [29, 43, 64] : [51, 26, 30];
    const highColor = id === 'tycho' ? [223, 221, 207] : [255, 211, 126];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const index = y * columns + x;
        const dx = (meters[y * columns + Math.min(x + 1, columns - 1)] - meters[y * columns + Math.max(0, x - 1)]) / (grid.eastSampleKm * 2000);
        const dy = (meters[Math.min(y + 1, rows - 1) * columns + x] - meters[Math.max(0, y - 1) * columns + x]) / (grid.northSampleKm * 2000);
        const shade = clamp((dx + dy) * .8, -.25, .25);
        const fraction = (meters[index] - limits.low) / (limits.high - limits.low);
        for (let channel = 0; channel < 3; channel++) {
          image.data[index * 4 + channel] = lowColor[channel] + (highColor[channel] - lowColor[channel]) * fraction + shade * 190;
        }
        image.data[index * 4 + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
  }, [elevation, grid, id, limits]);

  function place(point: MapPoint) {
    setPoints(current => editing === 0 ? [point, current[1]] : [current[0], point]);
    setEditing(editing === 0 ? 1 : 0);
    setCursor(point);
  }

  const [a, b] = points;
  const measurement = a && b && elevation && elevation !== 'failed' ? terrainProfile(region, a, b, elevation) : null;
  const numbers = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const km = (value: number) => `${numbers.format(value)} km`;
  const coordinates = (point: MapPoint) => {
    const { latitude, longitude } = positionOnTerrain(region, point);
    return `${Math.abs(latitude).toFixed(2)}°${latitude < 0 ? 'S' : 'N'} · ${Math.abs(longitude).toFixed(2)}°${longitude < 0 ? 'W' : 'E'}`;
  };

  return <section className="space-detail" aria-labelledby="space-detail-title">
    <div className="space-detail-heading"><div>
      <h2 id="space-detail-title" ref={heading} tabIndex={-1}>{t(...region.name)}</h2>
      <p>{t('지점을 두 곳 골라 높이와 거리를 재 보세요.', 'Choose two spots to measure their elevations and distance.')}</p>
    </div><button onClick={onBack}>{t('태양계로 돌아가기', 'Back to the solar system')}</button></div>
    {!elevation || elevation === 'failed' || !limits ? <DataStatus failed={elevation === 'failed'} retry={retry} /> : <div className="space-detail-grid">
      <div>
        <div className="space-terrain-map" style={{ aspectRatio: grid.widthKm / grid.heightKm }} tabIndex={0}
          role="group" aria-label={t('측정 지도', 'Measurement map')} aria-describedby="space-terrain-keys"
          onPointerUp={event => {
            if (event.button !== 0) return;
            const rect = event.currentTarget.getBoundingClientRect();
            place({ x: clamp((event.clientX - rect.left) / rect.width, 0, 1), y: clamp((event.clientY - rect.top) / rect.height, 0, 1) });
          }} onKeyDown={event => {
            const { key } = event;
            if (key === 'Enter' || key === ' ') {
              event.preventDefault();
              place(cursor);
              return;
            }
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) return;
            event.preventDefault();
            const step = event.shiftKey ? .1 : .025;
            setCursor(current => ({
              x: clamp(current.x + (Number(key === 'ArrowRight') - Number(key === 'ArrowLeft')) * step, 0, 1),
              y: clamp(current.y + (Number(key === 'ArrowDown') - Number(key === 'ArrowUp')) * step, 0, 1)
            }));
          }}>
          <canvas ref={canvas} width={grid.columns} height={grid.rows} aria-hidden="true" />
          {a && b && <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <line x1={a.x * 100} y1={a.y * 100} x2={b.x * 100} y2={b.y * 100} vectorEffect="non-scaling-stroke" />
          </svg>}
          <span className="space-terrain-north" aria-hidden="true">N ↑</span>
          <span className="space-terrain-scale" style={{ width: `${region.scaleKm / grid.widthKm * 100}%` }}>{region.scaleKm} km</span>
          <span className="space-terrain-cursor" style={{ left: `${cursor.x * 100}%`, top: `${cursor.y * 100}%` }} aria-hidden="true">+</span>
          {points.map((point, index) => point && <b key={index} className="space-terrain-pin" style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}>{index === 0 ? 'A' : 'B'}</b>)}
        </div>
        <div className="space-terrain-legend" data-terrain={id}>
          <span>{km(limits.low / 1000)}</span><i aria-hidden="true" /><span>{km(limits.high / 1000)}</span>
        </div>
        <p className="space-caption" id="space-terrain-keys">{t('지도를 누르거나 방향키로 십자선을 움직인 뒤 Enter로 표시해요.', 'Tap the map, or move the crosshair with the arrow keys and press Enter.')}</p>
      </div>
      <div className="space-measurements">
        <div className="space-detail-actions">
          <button aria-pressed={editing === 0} onClick={() => setEditing(0)}>{t('A 지점 고르기', 'Choose point A')}</button>
          <button aria-pressed={editing === 1} onClick={() => setEditing(1)}>{t('B 지점 고르기', 'Choose point B')}</button>
          <button onClick={() => { setPoints(region.endpoints); setEditing(0); }}>{t('예시로 재기', 'Measure an example')}</button>
          <button disabled={!a && !b} onClick={() => { setPoints([null, null]); setEditing(0); }}>{t('지우기', 'Clear points')}</button>
        </div>
        <dl className="space-facts" aria-live="polite">
          {points.map((point, index) => <div key={index}><dt>{index === 0 ? 'A' : 'B'} · {t('고도', 'Elevation')}</dt><dd>{point ? <>{km(elevationAt(elevation, point) / 1000)}<small>{coordinates(point)}</small></> : '—'}</dd></div>)}
          <div><dt>{t('A → B 거리', 'A → B distance')}</dt><dd>{measurement ? km(measurement.distanceKm) : '—'}</dd></div>
          <div><dt>{t('A → B 고도 차', 'A → B elevation change')}</dt><dd>{a && b ? km((elevationAt(elevation, b) - elevationAt(elevation, a)) / 1000) : '—'}</dd></div>
        </dl>
        {measurement && measurement.distanceKm > 0 && <figure className="space-profile">
          <figcaption>{t('A에서 B까지의 지형 단면', 'Terrain profile from A to B')}</figcaption>
          <div><span>{km(limits.high / 1000)}</span><span>{km(limits.low / 1000)}</span></div>
          <svg viewBox="0 0 320 95" preserveAspectRatio="none" role="img" aria-label={t('가로축 거리, 세로축 고도', 'Distance along the horizontal axis and elevation along the vertical axis')}>
            <polyline points={measurement.profile.map((height, i) => `${4 + i * 3.9},${90 - 84 * ((height - limits.low) / (limits.high - limits.low))}`).join(' ')} vectorEffect="non-scaling-stroke" />
          </svg>
          <footer><span>A · 0 km</span><span>B · {km(measurement.distanceKm)}</span></footer>
        </figure>}
      </div>
    </div>}
    <p className="space-caption">{t('고도 기준', 'Elevation reference')} · {t(...region.reference)}. {t('거리는 지도에서 그은 선을 기준 구면 위에서 잰 값이에요.', 'Distance follows the drawn line on a reference sphere.')}</p>
    <p className="space-caption">{t('자료 간격', 'Grid spacing')} · {km(grid.eastSampleKm)} {t('동서', 'east–west')} × {km(grid.northSampleKm)} {t('남북', 'north–south')}. {t('보기 범위', 'Coverage')} · {coordinates({ x: 0, y: 0 })} → {coordinates({ x: 1, y: 1 })}. <a href={region.source}>{region.sourceName}</a></p>
  </section>;
}

export function JupiterClock({ motion, onBack }: { motion: boolean; onBack: () => void }) {
  const { t, locale } = useLocale();
  const heading = useRef<HTMLHeadingElement>(null);
  const [vectors, retry] = useSpaceAsset('galilean-vectors-v1.bin', readMoonVectors);
  const [hours, setHours] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (!playing || !motion || hours >= MISSION_HOURS) return;
    const timer = window.setTimeout(() => {
      if (document.hidden) setPlaying(false);
      else setHours(current => Math.min(current + .5, MISSION_HOURS));
    }, 125);
    return () => window.clearTimeout(timer);
  }, [hours, motion, playing]);

  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  const date = `${format.format(MISSION_START + hours * 3_600_000)} UTC`;
  const displayDistance = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const bodies = vectors && vectors !== 'failed' ? GALILEAN_MOONS.map(id => ({ id, world: WORLDS[id], position: galileanPosition(vectors, id, hours) })) : [];
  const chartScale = 138 / 2_000_000;
  const isPlaying = playing && motion && hours < MISSION_HOURS;

  function goTo(hour: number) {
    setPlaying(false);
    setHours(clamp(hour, 0, MISSION_HOURS));
  }

  return <section className="space-detail" aria-labelledby="space-detail-title">
    <div className="space-detail-heading"><div>
      <h2 id="space-detail-title" ref={heading} tabIndex={-1}>{t('목성 위성 시계', 'Jupiter’s Moon Clock')}</h2>
      <p>{t('시간을 움직여 보세요. 네 위성 중 누가 가장 빨리 한 바퀴 돌까요?', 'Move through time. Which of the four moons completes an orbit fastest?')}</p>
    </div><button onClick={onBack}>{t('태양계로 돌아가기', 'Back to the solar system')}</button></div>
    {!vectors || vectors === 'failed' ? <DataStatus failed={vectors === 'failed'} retry={retry} /> : <div className="space-detail-grid">
      <svg className="space-orbit-chart" viewBox="-154 -154 308 308" role="img" aria-label={t('목성 북극 위에서 본 네 위성의 위치', 'The four moons as viewed from above Jupiter’s north pole')}>
        {bodies.map(({ id, world }) => <circle key={id} r={world.orbitKm! * chartScale} fill="none" stroke="#455882" strokeDasharray="2 3" />)}
        <circle r={71492 * chartScale} fill="#f6c79b" />
        {bodies.map(({ id, world, position }, index) => <g key={id} transform={`translate(${position[0] * chartScale} ${-position[1] * chartScale})`}>
          <circle r="5" fill={world.color} stroke="#f6f8ff" strokeWidth="1" />
          <text y="-9" textAnchor="middle" fill="#f6f8ff" fontSize="10">{index + 1}</text>
        </g>)}
      </svg>
      <div className="space-moon-readout">
        <label htmlFor="space-jupiter-time">{t('관측 시각 (UTC)', 'Observation time (UTC)')}</label>
        <output htmlFor="space-jupiter-time">{date}</output>
        <input id="space-jupiter-time" type="range" min="0" max={MISSION_HOURS} step=".5" value={hours} aria-valuetext={date} onChange={event => goTo(Number(event.target.value))} />
        <div className="space-detail-actions">
          <button disabled={hours === 0} onClick={() => goTo(hours - 6)}>{t('6시간 전', '−6 hours')}</button>
          {motion && <button onClick={() => {
            if (hours >= MISSION_HOURS) setHours(0);
            setPlaying(!isPlaying);
          }}>{isPlaying ? t('일시 정지', 'Pause') : t('재생', 'Play')}</button>}
          <button disabled={hours === MISSION_HOURS} onClick={() => goTo(hours + 6)}>{t('6시간 뒤', '+6 hours')}</button>
        </div>
        <dl className="space-facts">
          {bodies.map(({ id, world, position }, index) => <div key={id}>
            <dt><span style={{ background: world.color }}>{index + 1}</span>{t(...world.name)}</dt>
            <dd>{displayDistance.format(Math.round(Math.hypot(...position) / 1000) * 1000)} km<small>{t(`공전 약 ${world.period!.toFixed(2)}일`, `~${world.period!.toFixed(2)} days per orbit`)}</small></dd>
          </div>)}
        </dl>
      </div>
    </div>}
    <p className="space-caption">{t('목성 중심의 실제 거리 비율이에요. 위성 점만 알아보기 쉽게 키웠고, 점선은 평균 거리예요.', 'Distances use the same scale from Jupiter’s center. Moon markers are enlarged and dashed circles show mean distances.')}</p>
    <p className="space-caption">{t('2026년 11월 22일~12월 10일 UTC의 6시간 간격 표본을 보간해요.', 'Interpolated from 6-hour samples, Nov 22–Dec 10, 2026 UTC.')} <a href={HORIZONS}>NASA/JPL Horizons</a></p>
  </section>;
}
