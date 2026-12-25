import { useEffect, useRef, useState } from 'react';
import type { Escenario, Lecturas, Llave, Punto } from '../sim/model';

const fmt = (x: number, d = 1) => x.toFixed(d).replace('.', ',');
const INK = '#1d1d1b', MUTE = '#6a675f', LIVE = '#1f5fbf', PAPER = '#fbfaf6';

// Barras fijas del esquema (DIN 72552): 30 = positivo directo, 15 = tras la llave, 31 = masa.
const Y30 = 90, Y15 = 170, Y31 = 520;
const ANCHO = 960, ALTO = 662;

export type IdMovible = 'G1' | 'S1' | 'M1' | 'G2' | 'E1' | 'M2' | 'R1' | 'M3';
export type Posiciones = Record<IdMovible, { x: number; y: number }>;

export const POSICIONES_INICIALES: Posiciones = {
  G1: { x: 90, y: 277 },
  S1: { x: 210, y: 160 },
  M1: { x: 380, y: 265 },
  G2: { x: 480, y: 370 },
  E1: { x: 640, y: 360 },
  M2: { x: 730, y: 360 },
  R1: { x: 820, y: 360 },
  M3: { x: 900, y: 360 },
};

// Hasta dónde puede subir o bajar cada componente para que sus cables sigan llegando a las barras.
const LIMITE_Y: Record<IdMovible, [number, number]> = {
  G1: [130, 480], S1: [140, 300], M1: [130, 365], G2: [130, 470],
  E1: [280, 480], M2: [280, 480], R1: [290, 470], M3: [280, 480],
};

const CLAVE = 'banco12v.esquema';
const SEPARACION = 70; // distancia horizontal mínima entre componentes

/** Posiciones de los componentes, guardadas en el navegador para que no se pierdan al recargar. */
export function usePosiciones() {
  const [pos, setPos] = useState<Posiciones>(() => {
    try {
      const g = JSON.parse(localStorage.getItem(CLAVE) ?? 'null');
      const p = { ...POSICIONES_INICIALES };
      // Solo se aceptan posiciones válidas: datos viejos o dañados no deben romper el esquema.
      if (g && typeof g === 'object') for (const id of Object.keys(p) as IdMovible[]) {
        const v = g[id];
        if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) p[id] = { x: v.x, y: v.y };
      }
      return p;
    } catch {
      return POSICIONES_INICIALES;
    }
  });
  useEffect(() => { try { localStorage.setItem(CLAVE, JSON.stringify(pos)); } catch { /* sin almacenamiento */ } }, [pos]);
  return { pos, setPos, restablecer: () => setPos(POSICIONES_INICIALES) };
}

interface Props {
  l: Lecturas;
  esc: Escenario;
  llave: Llave;
  roja: Punto;
  negra: Punto;
  pos?: Posiciones;
  setPos?: (p: Posiciones) => void;
  onPunto: (p: Punto, punta: 'roja' | 'negra') => void;
  onSeleccion: (id: string) => void;
}

export function Esquema({ l, esc, llave, roja, negra, pos = POSICIONES_INICIALES, setPos = () => {}, onPunto, onSeleccion }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const arrastre = useRef<{ id: IdMovible; dx: number; dy: number; x0: number; y0: number; movido: boolean } | null>(null);
  const [arrastrando, setArrastrando] = useState<IdMovible | null>(null);

  const on = (i: number) => Math.abs(i) > 0.3;
  const carga = (id: keyof Escenario['cargas']) => llave !== 'OFF' && esc.cargas[id].encendida;
  const iDe = (id: keyof Escenario['cargas']) => (carga(id) ? (l.v15 * esc.cargas[id].potenciaW) / 13.5 ** 2 : 0);
  const iLuces = iDe('luces'), iVent = iDe('ventilador'), iDes = iDe('desempanador'), iLimpia = iDe('limpia');
  const hayCargas = l.iCargas > 0.3;
  const w = (activo: boolean) => ({ stroke: activo ? LIVE : INK, strokeWidth: activo ? 2.8 : 1.6, fill: 'none' });

  // ---------- arrastre ----------
  const aSvg = (e: React.PointerEvent) => {
    const p = svg.current!.createSVGPoint();
    p.x = e.clientX; p.y = e.clientY;
    return p.matrixTransform(svg.current!.getScreenCTM()!.inverse());
  };
  const empezar = (id: IdMovible) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault(); // evita que el navegador seleccione el texto del componente
    const p = aSvg(e);
    arrastre.current = { id, dx: p.x - pos[id].x, dy: p.y - pos[id].y, x0: p.x, y0: p.y, movido: false };
    svg.current!.setPointerCapture(e.pointerId);
  };
  const mover = (e: React.PointerEvent) => {
    const a = arrastre.current;
    if (!a) return;
    const p = aSvg(e);
    if (!a.movido && Math.hypot(p.x - a.x0, p.y - a.y0) < 4) return;
    if (!a.movido) { a.movido = true; setArrastrando(a.id); }
    const [ymin, ymax] = LIMITE_Y[a.id];
    let x = Math.min(ANCHO - 40, Math.max(40, Math.round((p.x - a.dx) / 10) * 10));
    // Cada componente ocupa su propia columna (sus cables bajan de barra a barra): no se permite encimarlos.
    const choca = (Object.keys(pos) as IdMovible[]).some((o) => o !== a.id && Math.abs(pos[o].x - x) < SEPARACION);
    if (choca) x = pos[a.id].x;
    const y = Math.min(ymax, Math.max(ymin, Math.round((p.y - a.dy) / 10) * 10));
    if (x !== pos[a.id].x || y !== pos[a.id].y) setPos({ ...pos, [a.id]: { x, y } });
  };
  const soltar = () => {
    const a = arrastre.current;
    if (!a) return;
    arrastre.current = null;
    setArrastrando(null);
    onSeleccion(a.id); // un clic sin arrastrar también selecciona
  };
  const movible = (id: IdMovible) => ({
    onPointerDown: empezar(id),
    style: { cursor: arrastrando === id ? 'grabbing' : 'grab' } as React.CSSProperties,
    opacity: arrastrando === id ? 0.85 : 1,
  });

  // ---------- geometría derivada de las posiciones ----------
  const { G1, S1, M1, G2, E1, M2, R1, M3 } = pos;
  const g1Arriba = G1.y - 15, g1Abajo = G1.y + 15;
  const s1Borne30 = { x: S1.x, y: S1.y - 40 }, s1Borne15 = { x: S1.x + 40, y: S1.y + 10 }, s1Borne50 = { x: S1.x - 10, y: S1.y + 40 };
  const k1Arriba = M1.y - 20, k1Abajo = M1.y + 20, mCentro = M1.y + 105, mArriba = mCentro - 28, mAbajo = mCentro + 28;
  const g2Arriba = G2.y - 28, g2Abajo = G2.y + 28;
  const cargasDib = [
    { id: 'E1' as const, p: E1, i: iLuces, fusible: 'F1 10A', mitad: 18 },
    { id: 'M2' as const, p: M2, i: iVent, fusible: 'F2 15A', mitad: 18 },
    { id: 'R1' as const, p: R1, i: iDes, fusible: 'F3 20A', mitad: 25 },
    { id: 'M3' as const, p: M3, i: iLimpia, fusible: 'F4 10A', mitad: 18 },
  ];
  const xs30 = [G1.x, S1.x, M1.x, G2.x];
  const xs31 = [G1.x, M1.x, G2.x, ...cargasDib.map((c) => c.p.x)];
  const xs15 = [s1Borne15.x, ...cargasDib.map((c) => c.p.x)];
  const r30 = [Math.min(...xs30), Math.max(...xs30)], r31 = [Math.min(...xs31), Math.max(...xs31)], r15 = [Math.min(...xs15), Math.max(...xs15)];
  // TP5 en la barra 15, entre la llave y el primer consumidor
  const primerConsumidor = Math.min(...cargasDib.map((c) => c.p.x));
  const tp5x = Math.round((s1Borne15.x + Math.max(primerConsumidor, s1Borne15.x + 40)) / 2);
  const derecha = Math.max(r30[1], r15[1], r31[1], tp5x);
  const nodos = [
    ...xs30.filter((x) => x > r30[0] && x < r30[1]).map((x) => [x, Y30]),
    ...xs31.filter((x) => x > r31[0] && x < r31[1]).map((x) => [x, Y31]),
    ...xs15.filter((x) => x > r15[0] && x < r15[1]).map((x) => [x, Y15]),
  ];

  const tp = (p: Punto, x: number, y: number, etiqueta: string, dx = 10, anchor: 'start' | 'end' = 'start') => {
    const esR = roja === p, esN = negra === p;
    return (
      <g className="tp" onClick={() => onPunto(p, 'roja')} onContextMenu={(e) => { e.preventDefault(); onPunto(p, 'negra'); }}>
        <circle cx={x} cy={y} r={14} fill="transparent" />
        <circle cx={x} cy={y} r={6} fill={esR ? '#c0392b' : esN ? INK : '#fff'} stroke={esR ? '#c0392b' : INK} strokeWidth={1.6} />
        <text x={x + dx} y={y - 8} className="m" fontSize={11} fontWeight={600} textAnchor={anchor} fill={esR ? '#c0392b' : MUTE}>{etiqueta}</text>
      </g>
    );
  };
  // cable con una zona de clic más ancha (para seleccionar W1 y W2)
  const cable = (d: string, activo: boolean, id?: string) => (
    <g onClick={id ? () => onSeleccion(id) : undefined} style={id ? { cursor: 'pointer' } : undefined}>
      {id && <path d={d} stroke="transparent" strokeWidth={12} fill="none" />}
      <path d={d} {...w(activo)} />
    </g>
  );

  return (
    <svg ref={svg} viewBox={`0 0 ${ANCHO} ${ALTO}`} preserveAspectRatio="xMidYMid meet"
      onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} style={{ touchAction: 'none', userSelect: 'none' }}>
      <defs>
        <marker id="flecha" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L9 5L0 9z" fill={LIVE} /></marker>
      </defs>

      {/* barras 30, 15 y 31 */}
      <path d={`M${r30[0]} ${Y30}H${derecha}`} {...w(hayCargas || on(l.iArr) || on(l.iAlt))} />
      <path d={`M${r15[0]} ${Y15}H${Math.max(r15[1], tp5x)}`} {...w(hayCargas)} />
      <path d={`M${r31[0]} ${Y31}H${derecha}`} {...w(on(l.iBat) || hayCargas || on(l.iArr))} />
      <g fill={INK}>{nodos.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={3.2} />)}</g>

      {/* cables de cada componente a las barras */}
      {cable(`M${G1.x} ${Y30}V${g1Arriba}`, on(l.iBat))}
      {cable(`M${G1.x} ${g1Abajo}V${Y31}`, on(l.iBat))}
      {cable(`M${s1Borne30.x} ${Y30}V${s1Borne30.y}`, hayCargas)}
      {cable(`M${s1Borne15.x} ${s1Borne15.y}V${Y15}`, hayCargas)}
      {cable(`M${s1Borne50.x} ${s1Borne50.y}V${M1.y}H${M1.x - 40}`, llave === 'START')}
      {cable(`M${M1.x} ${Y30}V${k1Arriba}`, on(l.iArr), 'W1')}
      {cable(`M${M1.x} ${k1Abajo}V${mArriba}`, on(l.iArr))}
      {cable(`M${M1.x} ${mAbajo}V${Y31}`, on(l.iArr), 'W2')}
      {cable(`M${G2.x} ${Y30}V${g2Arriba}`, on(l.iAlt))}
      {cable(`M${G2.x} ${g2Abajo}V${Y31}`, on(l.iAlt))}
      {cargasDib.map((c) => (
        <g key={c.id}>
          {cable(`M${c.p.x} ${Y15}V${Y15 + 35}M${c.p.x} ${Y15 + 65}V${c.p.y - c.mitad}M${c.p.x} ${c.p.y + c.mitad}V${Y31}`, c.i > 0.3)}
          <rect x={c.p.x - 6} y={Y15 + 35} width={12} height={30} fill={PAPER} stroke={INK} strokeWidth={1.4} />
          <path d={`M${c.p.x} ${Y15 + 35}V${Y15 + 65}`} stroke={INK} strokeWidth={1} />
          <text x={c.p.x - 12} y={Y15 + 54} className="m" fontSize={11} fill={MUTE} textAnchor="end">{c.fusible}</text>
        </g>
      ))}
      {hayCargas && <path d={`M${tp5x - 40} ${Y15}H${tp5x - 39}`} stroke={LIVE} markerEnd="url(#flecha)" />}
      {on(l.iArr) && <path d={`M${M1.x} ${Y30 + 30}V${Y30 + 31}`} stroke={LIVE} markerEnd="url(#flecha)" />}
      {on(l.iAlt) && <path d={`M${G2.x} ${Y30 + 50}V${Y30 + 49}`} stroke={LIVE} markerEnd="url(#flecha)" />}

      {/* G1 batería */}
      <g {...movible('G1')}>
        <rect x={G1.x - 30} y={G1.y - 27} width={200} height={70} fill="transparent" />
        <path d={`M${G1.x - 22} ${G1.y - 15}h44M${G1.x - 11} ${G1.y - 5}h22M${G1.x - 22} ${G1.y + 5}h44M${G1.x - 11} ${G1.y + 15}h22`} stroke={INK} strokeWidth={2} />
        <text x={G1.x - 28} y={G1.y - 19} className="m" fontSize={12}>+</text>
        <text x={G1.x + 34} y={G1.y - 15} className="m" fontWeight={600} fontSize={13}>G1</text>
        <text x={G1.x + 34} y={G1.y + 2} fontSize={12.5}>Batería 12 V · {esc.bateria.capacidadAh} Ah</text>
        <text x={G1.x + 34} y={G1.y + 23} className="m" fontWeight={600} fontSize={14} fill={l.vBat < 9.6 ? '#c0392b' : LIVE}>{fmt(l.vBat, 2)} V</text>
        <text x={G1.x + 34} y={G1.y + 41} className="m" fontSize={12} fill={MUTE}>{l.iBat >= 0 ? 'entrega' : 'recibe'} {fmt(Math.abs(l.iBat), 1)} A</text>
      </g>
      <path d={`M${r31[0] - 16} ${Y31}h32M${r31[0] - 10} ${Y31 + 8}h20M${r31[0] - 4} ${Y31 + 16}h8`} stroke={INK} strokeWidth={1.6} />

      {/* S1 llave */}
      <g {...movible('S1')}>
        <rect x={S1.x - 40} y={S1.y - 40} width={80} height={80} fill={PAPER} stroke={INK} strokeWidth={1.4} strokeDasharray="5 3" />
        <path d={`M${S1.x} ${S1.y - 28}` + (llave === 'OFF' ? 'l22 30' : llave === 'START' ? 'l-10 64' : 'l36 36')} stroke={INK} strokeWidth={1.8} />
        <circle cx={S1.x} cy={S1.y - 28} r={2.5} fill={INK} />
        <text x={S1.x - 32} y={S1.y + 30} className="m" fontWeight={600} fontSize={13}>S1</text>
        <text x={S1.x + 26} y={S1.y + 30} className="m" fontSize={10.5} fill={MUTE} textAnchor="end">{llave}</text>
        <text x={S1.x + 6} y={S1.y - 46} className="m" fontSize={11} fill={MUTE}>30</text>
        <text x={S1.x + 44} y={S1.y + 4} className="m" fontSize={11} fill={MUTE}>15</text>
        <text x={S1.x - 4} y={S1.y + 56} className="m" fontSize={11} fill={MUTE}>50</text>
        <text x={S1.x + 48} y={S1.y + 34} fontSize={12}>Llave de encendido</text>
      </g>

      {/* K1 y M1 */}
      <g {...movible('M1')}>
        <rect x={M1.x - 40} y={k1Arriba} width={80} height={40} fill={llave === 'START' ? '#fff8e6' : PAPER} stroke={INK} strokeWidth={1.6} />
        <text x={M1.x} y={M1.y + 5} textAnchor="middle" className="m" fontWeight={600} fontSize={13}>K1</text>
        <text x={M1.x - 46} y={k1Arriba - 7} textAnchor="end" fontSize={12}>Solenoide</text>
        <rect x={M1.x - 130} y={mCentro - 30} width={160} height={120} fill="transparent" />
        <circle cx={M1.x} cy={mCentro} r={28} fill={PAPER} stroke={on(l.iArr) ? LIVE : INK} strokeWidth={on(l.iArr) ? 2.6 : 1.8} />
        <text x={M1.x} y={mCentro + 7} textAnchor="middle" fontSize={19} fontWeight={600}>M</text>
        <text x={M1.x - 48} y={mCentro + 50} textAnchor="end" className="m" fontWeight={600} fontSize={13}>M1</text>
        <text x={M1.x - 48} y={mCentro + 66} textAnchor="end" fontSize={12}>Motor de arranque</text>
        <text x={M1.x - 48} y={mCentro + 82} textAnchor="end" className="m" fontSize={12} fill={on(l.iArr) ? LIVE : MUTE} fontWeight={on(l.iArr) ? 600 : 400}>{fmt(esc.arranque.potenciaKW, 1)} kW · {fmt(l.iArr, 0)} A</text>
      </g>
      <text x={M1.x + 6} y={Y31 - 20} className="m" fontSize={10.5} fill={MUTE}>W2</text>
      <text x={M1.x + 6} y={Y30 + 22} className="m" fontSize={10.5} fill={MUTE}>W1</text>

      {/* G2 alternador */}
      <g {...movible('G2')}>
        <rect x={G2.x - 30} y={G2.y - 30} width={170} height={135} fill="transparent" />
        <circle cx={G2.x} cy={G2.y} r={28} fill={PAPER} stroke={on(l.iAlt) ? LIVE : INK} strokeWidth={on(l.iAlt) ? 2.6 : 1.8} />
        <text x={G2.x} y={G2.y + 7} textAnchor="middle" fontSize={19} fontWeight={600}>G</text>
        <text x={G2.x + 10} y={G2.y + 50} className="m" fontWeight={600} fontSize={13}>G2</text>
        <text x={G2.x + 10} y={G2.y + 66} fontSize={12}>Alternador</text>
        <text x={G2.x + 10} y={G2.y + 82} className="m" fontSize={12} fill={on(l.iAlt) ? LIVE : MUTE} fontWeight={on(l.iAlt) ? 600 : 400}>{esc.alternador.iMax} A máx · {fmt(l.iAlt, 1)} A</text>
        <text x={G2.x + 10} y={G2.y + 100} className="m" fontSize={12} fill={MUTE}>{l.enMarcha ? `motor ${fmt(l.rpm, 0)} rpm` : 'motor parado'}</text>
      </g>
      <text x={G2.x + 10} y={Y30 + 30} className="m" fontSize={11} fill={MUTE}>B+</text>

      {/* consumidores */}
      {cargasDib.map(({ id, p, i }) => {
        const act = i > 0.3, trazo = act ? LIVE : INK, grosor = act ? 2.4 : 1.8;
        return (
          <g key={id} {...movible(id)}>
            <rect x={p.x - 22} y={p.y - 28} width={70} height={98} fill="transparent" />
            {id === 'E1' && (<>
              <circle cx={p.x} cy={p.y} r={18} fill={act ? '#fff4d6' : PAPER} stroke={trazo} strokeWidth={grosor} />
              <path d={`M${p.x - 13} ${p.y - 13}l26 26m0 -26l-26 26`} stroke={trazo} strokeWidth={2} />
            </>)}
            {(id === 'M2' || id === 'M3') && (<>
              <circle cx={p.x} cy={p.y} r={18} fill={PAPER} stroke={trazo} strokeWidth={grosor} />
              <text x={p.x} y={p.y + 6} textAnchor="middle" fontSize={15} fontWeight={600}>M</text>
            </>)}
            {id === 'R1' && <rect x={p.x - 8} y={p.y - 25} width={16} height={50} fill={PAPER} stroke={trazo} strokeWidth={grosor} />}
            <text x={p.x + 8} y={p.y + 50} className="m" fontSize={12} fontWeight={600}>{id}</text>
            <text x={p.x + 8} y={p.y + 68} className="m" fontSize={12.5} fontWeight={act ? 600 : 400} fill={act ? LIVE : MUTE}>{fmt(i, 1)} A</text>
          </g>
        );
      })}

      {/* etiquetas de barras */}
      <g className="m" fontSize={11} fontWeight={600}>
        <rect x={derecha + 6} y={Y30 - 9} width={24} height={18} fill={INK} /><text x={derecha + 18} y={Y30 + 4} fill="#fff" textAnchor="middle">30</text>
        <rect x={Math.max(r15[1], tp5x) + 6} y={Y15 - 9} width={24} height={18} fill={INK} /><text x={Math.max(r15[1], tp5x) + 18} y={Y15 + 4} fill="#fff" textAnchor="middle">15</text>
        <rect x={derecha + 6} y={Y31 - 9} width={24} height={18} fill={INK} /><text x={derecha + 18} y={Y31 + 4} fill="#fff" textAnchor="middle">31</text>
      </g>

      {/* puntos de prueba: siguen a su componente */}
      {tp('bat+', G1.x, Math.round((Y30 + g1Arriba) / 2) + 20, 'TP1')}
      {tp('bat-', G1.x, Math.round((g1Abajo + Y31) / 2) + 40, 'TP3')}
      {tp('arr30', M1.x, Math.round((Y30 + k1Arriba) / 2) + 20, 'TP2')}
      {tp('bloque', M1.x, Math.round((mAbajo + Y31) / 2) + 10, 'TP4')}
      {tp('b15', tp5x, Y15, 'TP5')}
      {tp('mot', M1.x, Math.round((k1Abajo + mArriba) / 2), 'TP6')}

      {/* cuadro de datos */}
      <g transform={`translate(${ANCHO - 340},566)`}>
        <rect width={320} height={78} fill={PAPER} stroke={INK} strokeWidth={1.2} />
        <path d="M0 30H320M200 30V78M0 54H200" stroke={INK} strokeWidth={0.8} />
        <text x={10} y={20} fontSize={13} fontWeight={600}>Sistema de arranque y carga 12 V</text>
        <text x={10} y={47} fontSize={11.5} fill={MUTE}>Vehículo: {esc.nombre}</text>
        <text x={10} y={71} fontSize={11.5} fill={MUTE}>Arrastra para mover</text>
        <text x={210} y={47} className="m" fontSize={11.5}>Hoja 1/1</text>
        <text x={210} y={71} className="m" fontSize={11.5}>t = {fmt(l.t, 3)} s</text>
      </g>
    </svg>
  );
}
