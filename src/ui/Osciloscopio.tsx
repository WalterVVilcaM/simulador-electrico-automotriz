import { useEffect, useRef } from 'react';
import uPlot from 'uplot';
import type { Historial } from '../sim/historial';

const GRID = { stroke: '#2d3036', width: 1 };
const TICKS = { stroke: '#2d3036', width: 1 };
export const CANALES_OSC = [
  { id: 'A', clave: 'vBat', nombre: 'Tensión batería G1', unidad: 'V', color: '#7fb0ff', solido: '#1f5fbf', escala: 'V', dec: 2 },
  { id: 'B', clave: 'iArr', nombre: 'Corriente motor de arranque M1', unidad: 'A', color: '#ff7a6b', solido: '#c0392b', escala: 'A', dec: 0 },
  { id: 'C', clave: 'rpm', nombre: 'Régimen del motor', unidad: 'rpm', color: '#6fd17a', solido: '#2e7d32', escala: 'rpm', dec: 0 },
  { id: 'D', clave: 'iBat', nombre: 'Corriente de batería', unidad: 'A', color: '#e0b040', solido: '#a87400', escala: 'A', dec: 1 },
] as const;

const fmt = (x: number, d: number) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : '—');

export function Osciloscopio({ hist, tick, ventana }: { hist: Historial; tick: number; ventana: number }) {
  const caja = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);

  useEffect(() => {
    const el = caja.current!;
    const opts: uPlot.Options = {
      width: el.clientWidth, height: el.clientHeight - 40,
      legend: { show: true },
      cursor: { drag: { x: true, y: false } },
      scales: { x: { time: false }, V: { range: [0, 16] }, A: { range: [-100, 400] }, rpm: { range: [0, 2000] } },
      axes: [
        { stroke: '#9a978e', grid: GRID, ticks: TICKS, font: '11px "IBM Plex Mono"', values: (_u, v) => v.map((x) => `${fmt(x, 1)} s`) },
        { scale: 'V', stroke: '#7fb0ff', grid: GRID, ticks: TICKS, font: '11px "IBM Plex Mono"', size: 44, label: 'A · V', labelFont: '600 11px "IBM Plex Mono"' },
        { scale: 'A', stroke: '#ff7a6b', grid: { show: false }, ticks: TICKS, font: '11px "IBM Plex Mono"', size: 50, values: (_u, v) => v.map((x) => String(x)), label: 'B, D · A', labelFont: '600 11px "IBM Plex Mono"' },
        { scale: 'rpm', side: 1, stroke: '#6fd17a', grid: { show: false }, ticks: TICKS, font: '11px "IBM Plex Mono"', size: 56, values: (_u, v) => v.map((x) => String(x)), label: 'C · rpm', labelFont: '600 11px "IBM Plex Mono"' },
      ],
      series: [
        { label: 't', value: (_u, v) => (v == null ? '—' : `${fmt(v, 3)} s`) },
        ...CANALES_OSC.map((c) => ({ label: `${c.id} ${c.nombre}`, scale: c.escala, stroke: c.color, width: 1.6, value: (_u: uPlot, v: number | null) => (v == null ? '—' : `${fmt(v, c.dec)} ${c.unidad}`) })),
      ],
    };
    plot.current = new uPlot(opts, [[], [], [], [], []], el);
    const ro = new ResizeObserver(() => plot.current?.setSize({ width: el.clientWidth, height: el.clientHeight - 40 }));
    ro.observe(el);
    return () => { ro.disconnect(); plot.current?.destroy(); };
  }, []);

  const w = hist.ventana(ventana, ventana > 10 ? 5 : 2);
  useEffect(() => {
    plot.current?.setData([w.t, w.vBat, w.iArr, w.rpm, w.iBat], true);
  }, [tick, ventana]); // eslint-disable-line react-hooks/exhaustive-deps

  const stats = (xs: number[]) => xs.length ? [Math.min(...xs), Math.max(...xs), xs.reduce((a, b) => a + b, 0) / xs.length] : [NaN, NaN, NaN];

  return (
    <div style={{ display: 'grid', gridTemplateRows: '1fr 190px', minHeight: 0, height: '100%' }}>
      <div className="scope"><div ref={caja} style={{ width: '100%', height: '100%' }} /></div>
      <div style={{ borderTop: '1px solid var(--rule)', overflow: 'auto', background: 'var(--panel)' }}>
        <div className="ph">Mediciones · últimos {ventana} s</div>
        <table className="meas">
          <thead><tr><th>Canal</th><th>Señal</th><th style={{ textAlign: 'right' }}>Mínimo</th><th style={{ textAlign: 'right' }}>Máximo</th><th style={{ textAlign: 'right' }}>Promedio</th><th>Unidad</th><th>Evaluación</th></tr></thead>
          <tbody>
            {CANALES_OSC.map((c) => {
              const [mi, ma, pr] = stats(w[c.clave]);
              let ev = '';
              if (c.clave === 'vBat' && Number.isFinite(mi)) ev = mi < 9.6 ? 'Bajó de 9,6 V: batería débil para arrancar' : ma > 14.8 ? 'Sobre 14,7 V: revisar regulador' : '';
              return (
                <tr key={c.id}>
                  <td><span className="sw" style={{ background: c.solido }} />{c.id}</td><td>{c.nombre}</td>
                  <td className="n">{fmt(mi, c.dec)}</td><td className="n">{fmt(ma, c.dec)}</td><td className="n">{fmt(pr, c.dec)}</td>
                  <td className="mono">{c.unidad}</td><td className={ev ? 'bad' : ''}>{ev}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
