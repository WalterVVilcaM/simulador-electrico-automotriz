import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFS, EJEMPLOS, validarCircuito, nuevaPieza, posBorne, resolver, type Borne, type Cable, type Circuito, type Pieza, type Rot, type Tipo } from './circuito';

const fmt = (x: number, d = 2) => x.toFixed(d).replace('.', ',');
const INK = '#1d1d1b', MUTE = '#6a675f', PAPER = '#fbfaf6';
const ANCHO = 1000, ALTO = 700;
const CLAVE = 'banco12v.editor';
const BORDE = 50; // margen para que la pieza y sus bornes queden siempre dentro del lienzo
const limX = (x: number) => Math.min(ANCHO - BORDE, Math.max(BORDE, Math.round(x / 10) * 10));
const limY = (y: number) => Math.min(ALTO - BORDE, Math.max(BORDE, Math.round(y / 10) * 10));
const TIPOS: Tipo[] = ['bateria', 'tierra', 'fusible', 'interruptor', 'rele', 'foco', 'motor', 'resistencia'];
type Herramienta = 'mover' | 'roja' | 'negra';
type Seleccion = { tipo: 'pieza' | 'cable'; id: string } | null;

/** Color del cable según su tensión, como en los diagramas de niveles de tensión: azul 0 V → rojo 12 V. */
function colorTension(v: number | null | undefined) {
  if (v === null || v === undefined) return '#9a978e';
  const t = Math.max(0, Math.min(1, v / 12.6));
  const a = [43, 89, 195], b = [208, 52, 44];
  return `rgb(${a.map((c, k) => Math.round(c + (b[k] - c) * t)).join(',')})`;
}

type P2 = [number, number];
/** Dirección hacia afuera de un borne (desde el centro de su pieza). */
const normal = (pz: Pieza, borne: string): P2 => {
  const [x, y] = posBorne(pz, borne);
  const dx = x - pz.x, dy = y - pz.y;
  return Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dy) || 1];
};
/** Ruta ortogonal: sale de cada borne hacia afuera y se une con un tramo en L. */
const ruta = (a: P2, na: P2 | null, b: P2, nb: P2 | null) => {
  if (a[0] === b[0] || a[1] === b[1]) {
    // en línea recta sólo si los bornes se miran de frente
    const recta = !na || !nb || (na[0] * (b[0] - a[0]) + na[1] * (b[1] - a[1]) >= 0 && nb[0] * (a[0] - b[0]) + nb[1] * (a[1] - b[1]) >= 0);
    if (recta) return `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
  }
  const L = 20;
  const a2: P2 = na ? [a[0] + na[0] * L, a[1] + na[1] * L] : a;
  const b2: P2 = nb ? [b[0] + nb[0] * L, b[1] + nb[1] * L] : b;
  // de los dos codos posibles, el que no regresa por encima de las piezas
  const malo = (k: P2) => {
    let m = 0;
    const s1: P2 = [Math.sign(k[0] - a2[0]), Math.sign(k[1] - a2[1])];
    const s2: P2 = [Math.sign(b2[0] - k[0]), Math.sign(b2[1] - k[1])];
    if (na && s1[0] * na[0] + s1[1] * na[1] < 0) m++;
    if (nb && s2[0] * nb[0] + s2[1] * nb[1] > 0) m++;
    return m;
  };
  const c1: P2 = [b2[0], a2[1]], c2: P2 = [a2[0], b2[1]];
  const preferido = na && na[1] === 0 ? c1 : c2, otro = preferido === c1 ? c2 : c1;
  if (malo(preferido) && malo(otro) && na) {
    // ambos codos regresan sobre una pieza: rodear por un costado
    if (na[1] !== 0) { const X = Math.max(a2[0], b2[0]) + 50; return `M${a[0]} ${a[1]}L${a2[0]} ${a2[1]}L${X} ${a2[1]}L${X} ${b2[1]}L${b2[0]} ${b2[1]}L${b[0]} ${b[1]}`; }
    const Y = Math.max(a2[1], b2[1]) + 50; return `M${a[0]} ${a[1]}L${a2[0]} ${a2[1]}L${a2[0]} ${Y}L${b2[0]} ${Y}L${b2[0]} ${b2[1]}L${b[0]} ${b[1]}`;
  }
  const codo = malo(otro) < malo(preferido) ? otro : preferido;
  return `M${a[0]} ${a[1]}L${a2[0]} ${a2[1]}L${codo[0]} ${codo[1]}L${b2[0]} ${b2[1]}L${b[0]} ${b[1]}`;
};

function cargar(): Circuito {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) ?? 'null');
    if (g) return validarCircuito(g);
  } catch { /* datos dañados: se empieza con el ejemplo */ }
  return structuredClone(EJEMPLOS[0].circuito);
}

function descargar(nombre: string, contenido: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenido], { type: 'application/json' }));
  a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Símbolo de cada pieza dibujado en su origen (0,0); el grupo que lo contiene aplica posición y giro. */
function Simbolo({ pz, i, energizado }: { pz: Pieza; i: number; energizado: boolean }) {
  const s = { stroke: INK, strokeWidth: 1.8, fill: 'none' };
  switch (pz.tipo) {
    case 'bateria':
      return (<g>
        <path d="M0 -40V-12M0 12V40" {...s} />
        <path d="M-22 -12h44M-11 -4h22M-22 4h44M-11 12h22" stroke={INK} strokeWidth={2.2} />
        <text x={-30} y={-16} className="m" fontSize={13}>+</text>
      </g>);
    case 'tierra':
      return <path d="M0 -20V0M-16 0h32M-10 7h20M-4 14h8" {...s} />;
    case 'fusible': {
      const f = !!pz.p.fundido;
      return (<g>
        <path d="M-40 0H-16M16 0H40" {...s} />
        <rect x={-16} y={-7} width={32} height={14} fill={PAPER} stroke={f ? '#c0392b' : INK} strokeWidth={1.6} />
        {f ? <path d="M-16 0h10l6 -6M16 0h-10l-6 6" stroke="#c0392b" strokeWidth={1.6} fill="none" /> : <path d="M-16 0H16" stroke={INK} strokeWidth={1} />}
      </g>);
    }
    case 'interruptor':
      return (<g>
        <path d="M-40 0H-16M16 0H40" {...s} />
        <circle cx={-16} cy={0} r={2.6} fill={INK} /><circle cx={16} cy={0} r={2.6} fill={INK} />
        <path d={pz.p.cerrado ? 'M-16 0L17 -2' : 'M-16 0L12 -18'} stroke={INK} strokeWidth={2} />
      </g>);
    case 'rele':
      return (<g>
        <rect x={-32} y={-34} width={64} height={68} fill={PAPER} stroke={INK} strokeWidth={1.4} strokeDasharray="4 3" />
        <path d="M-40 -20H-20V-10M-20 10V20H-40" {...s} />
        <rect x={-26} y={-10} width={12} height={20} fill={energizado ? '#fff4d6' : PAPER} stroke={INK} strokeWidth={1.6} />
        <path d="M40 -20H20V-12M40 20H20V12" {...s} />
        <path d={energizado ? 'M20 -12L21 12' : 'M20 -12L8 8'} stroke={INK} strokeWidth={2} />
        <path d="M-14 0H14" stroke={MUTE} strokeWidth={1} strokeDasharray="2 2" />
        <g className="m" fontSize={9} fill={MUTE}>
          <text x={-29} y={-24}>86</text><text x={-29} y={31}>85</text><text x={19} y={-24}>30</text><text x={19} y={31}>87</text>
        </g>
      </g>);
    case 'foco': {
      const brillo = Math.min(1, (i * i * (144 / Number(pz.p.watts))) / Number(pz.p.watts));
      return (<g>
        <path d="M-40 0H-16M16 0H40" {...s} />
        {brillo > 0.02 && <circle r={26} fill="#ffd54a" opacity={0.35 * brillo} />}
        <circle r={16} fill={brillo > 0.02 ? `rgba(255,213,74,${0.3 + 0.7 * brillo})` : PAPER} stroke={INK} strokeWidth={1.8} />
        <path d="M-11 -11L11 11M11 -11L-11 11" stroke={INK} strokeWidth={1.8} />
      </g>);
    }
    case 'motor':
      return (<g>
        <path d="M-40 0H-18M18 0H40" {...s} />
        <circle r={18} fill={PAPER} stroke={INK} strokeWidth={1.8} />
        <text y={6} textAnchor="middle" fontSize={16} fontWeight={600}>M</text>
        {Math.abs(i) > 0.3 && <path d="M-12 -24A26 26 0 0 1 12 -24" stroke="#1f5fbf" strokeWidth={1.6} fill="none" markerEnd="url(#flecha-ed)" className="gira" />}
      </g>);
    case 'resistencia':
      return (<g>
        <path d="M-40 0H-20M20 0H40" {...s} />
        <rect x={-20} y={-7} width={40} height={14} fill={PAPER} stroke={INK} strokeWidth={1.8} />
      </g>);
  }
}

/** Icono pequeño para la biblioteca. */
function Icono({ tipo }: { tipo: Tipo }) {
  const pz: Pieza = { id: 'i', tipo, x: 0, y: 0, rot: 0, nombre: '', p: { ...DEFS[tipo].props } };
  return <svg viewBox="-46 -46 92 92" width={34} height={34}><Simbolo pz={pz} i={0} energizado={false} /></svg>;
}

const CAMPOS: Partial<Record<Tipo, { k: string; etiqueta: string; unidad: string; paso: number; min: number; max: number }[]>> = {
  bateria: [{ k: 'tension', etiqueta: 'Tensión', unidad: 'V', paso: 0.1, min: 0.5, max: 48 }, { k: 'rInt', etiqueta: 'Resistencia interna', unidad: 'Ω', paso: 0.005, min: 0.001, max: 10 }],
  fusible: [{ k: 'amperes', etiqueta: 'Corriente nominal', unidad: 'A', paso: 1, min: 1, max: 200 }],
  rele: [{ k: 'rBobina', etiqueta: 'Resistencia de bobina', unidad: 'Ω', paso: 5, min: 10, max: 1000 }],
  foco: [{ k: 'watts', etiqueta: 'Potencia', unidad: 'W', paso: 1, min: 1, max: 2000 }],
  motor: [{ k: 'watts', etiqueta: 'Potencia', unidad: 'W', paso: 5, min: 1, max: 3000 }],
  resistencia: [{ k: 'ohms', etiqueta: 'Resistencia', unidad: 'Ω', paso: 0.5, min: 0.1, max: 1000000 }],
};

export function Editor() {
  const [c, setC] = useState<Circuito>(cargar);
  const [sel, setSel] = useState<Seleccion>(null);
  const [herr, setHerr] = useState<Herramienta>('mover');
  const [desde, setDesde] = useState<Borne | null>(null);
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const [roja, setRoja] = useState<Borne | null>(null);
  const [negra, setNegra] = useState<Borne | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const arrastre = useRef<{ id: string; dx: number; dy: number; x0: number; y0: number; movido: boolean } | null>(null);
  const ultimoClic = useRef<{ id: string; t: number }>({ id: '', t: 0 });

  useEffect(() => { try { localStorage.setItem(CLAVE, JSON.stringify(c)); } catch { /* sin almacenamiento */ } }, [c]);

  const r = useMemo(() => resolver(c), [c]);
  // Un fusible que se funde queda fundido hasta que el alumno lo reponga.
  useEffect(() => {
    if (r.fundidos.length) setC((k) => ({ ...k, piezas: k.piezas.map((p) => (r.fundidos.includes(p.id) ? { ...p, p: { ...p.p, fundido: true } } : p)) }));
  }, [r]);

  const piezaSel = sel?.tipo === 'pieza' ? c.piezas.find((p) => p.id === sel.id) : undefined;
  const pzPorId = useMemo(() => new Map(c.piezas.map((p) => [p.id, p])), [c.piezas]);
  const vDe = (b: Borne | null) => (b ? r.v.get(`${b.pieza}:${b.borne}`) : undefined);

  // ---------- edición ----------
  const cambiar = (id: string, f: (p: Pieza) => Pieza) => setC((k) => ({ ...k, piezas: k.piezas.map((p) => (p.id === id ? f(p) : p)) }));
  const agregar = (tipo: Tipo, x?: number, y?: number) => {
    let px = x, py = y;
    if (px === undefined || py === undefined) {
      // primer lugar libre de la cuadrícula, para no dejar la pieza encima de otra
      const libre = (a: number, b: number) => c.piezas.every((q) => Math.abs(q.x - a) > 100 || Math.abs(q.y - b) > 100);
      outer: for (let fy = 120; fy <= ALTO - 80; fy += 120) for (let fx = 120; fx <= ANCHO - 80; fx += 120) if (libre(fx, fy)) { px = fx; py = fy; break outer; }
      px ??= ANCHO / 2; py ??= ALTO / 2;
    }
    const pz = nuevaPieza(tipo, limX(px), limY(py), c.piezas);
    setC((k) => ({ ...k, piezas: [...k.piezas, pz] }));
    setSel({ tipo: 'pieza', id: pz.id });
  };
  const borrar = () => {
    if (!sel) return;
    if (sel.tipo === 'pieza') {
      setC((k) => ({ piezas: k.piezas.filter((p) => p.id !== sel.id), cables: k.cables.filter((w) => w.a.pieza !== sel.id && w.b.pieza !== sel.id) }));
      if (roja?.pieza === sel.id) setRoja(null);
      if (negra?.pieza === sel.id) setNegra(null);
    } else setC((k) => ({ ...k, cables: k.cables.filter((w) => w.id !== sel.id) }));
    setSel(null);
  };
  const rotar = () => piezaSel && cambiar(piezaSel.id, (p) => ({ ...p, rot: (((p.rot + 90) % 360) as Rot) }));
  const accionar = (id: string) => cambiar(id, (p) => (p.tipo === 'interruptor' ? { ...p, p: { ...p.p, cerrado: !p.p.cerrado } } : p));

  const clicBorne = (b: Borne) => {
    if (herr === 'roja') { setRoja(b); return; }
    if (herr === 'negra') { setNegra(b); return; }
    if (!desde) { setDesde(b); return; }
    if (desde.pieza === b.pieza && desde.borne === b.borne) { setDesde(null); return; }
    const existe = c.cables.some((w) => (w.a.pieza === desde.pieza && w.a.borne === desde.borne && w.b.pieza === b.pieza && w.b.borne === b.borne) || (w.b.pieza === desde.pieza && w.b.borne === desde.borne && w.a.pieza === b.pieza && w.a.borne === b.borne));
    if (!existe) setC((k) => ({ ...k, cables: [...k.cables, { id: `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, a: desde, b }] }));
    setDesde(null);
  };

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = (e.target as HTMLElement)?.tagName;
      if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
      if (e.key === 'Escape') { setDesde(null); setHerr('mover'); }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); borrar(); }
      if ((e.key === 'r' || e.key === 'R') && piezaSel) rotar();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  });

  // ---------- puntero ----------
  const aSvg = (x: number, y: number) => {
    const p = svg.current!.createSVGPoint();
    p.x = x; p.y = y;
    const q = p.matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [q.x, q.y] as [number, number];
  };
  const empezar = (pz: Pieza) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    const [x, y] = aSvg(e.clientX, e.clientY);
    arrastre.current = { id: pz.id, dx: x - pz.x, dy: y - pz.y, x0: x, y0: y, movido: false };
    svg.current!.setPointerCapture(e.pointerId);
    setSel({ tipo: 'pieza', id: pz.id });
    // doble clic (se detecta aquí porque la captura del puntero impide el evento dblclick)
    const ahora = performance.now();
    if (ultimoClic.current.id === pz.id && ahora - ultimoClic.current.t < 400) { accionar(pz.id); ultimoClic.current = { id: '', t: 0 }; }
    else ultimoClic.current = { id: pz.id, t: ahora };
  };
  const mover = (e: React.PointerEvent) => {
    const [x, y] = aSvg(e.clientX, e.clientY);
    if (desde) setCursor([x, y]);
    const a = arrastre.current;
    if (!a) return;
    if (!a.movido && Math.hypot(x - a.x0, y - a.y0) < 4) return;
    a.movido = true;
    const nx = limX(x - a.dx), ny = limY(y - a.dy);
    cambiar(a.id, (p) => (p.x === nx && p.y === ny ? p : { ...p, x: nx, y: ny }));
  };
  const soltar = () => { arrastre.current = null; };
  const soltarNuevo = (e: React.DragEvent) => {
    const tipo = e.dataTransfer.getData('text/x-pieza') as Tipo;
    if (!DEFS[tipo]) return;
    e.preventDefault();
    const [x, y] = aSvg(e.clientX, e.clientY);
    agregar(tipo, x, y);
  };

  const abrir = async (f: File) => {
    try {
      let g: unknown;
      try { g = JSON.parse(await f.text()); } catch { throw new Error('el archivo está dañado o no es JSON'); }
      setC(validarCircuito(g)); setSel(null); setRoja(null); setNegra(null);
    } catch (err) { alert(`No se pudo abrir el archivo: ${(err as Error).message}`); }
  };

  const lectura = (() => {
    if (!roja || !negra) return null;
    const ka = `${roja.pieza}:${roja.borne}`, kb = `${negra.pieza}:${negra.borne}`;
    // bornes de redes distintas (sin camino entre ellos): el multímetro marca fuera de rango
    if (!r.red.has(ka) || !r.red.has(kb) || r.red.get(ka) !== r.red.get(kb)) return 'abierto';
    return r.vRel.get(ka)! - r.vRel.get(kb)!;
  })();
  const nombreBorne = (b: Borne | null) => { if (!b) return '—'; const p = pzPorId.get(b.pieza); return p ? `${p.nombre} · ${b.borne}` : '—'; };

  return (
    <div className="editor">
      <div className="pane">
        <div className="ph">Biblioteca</div>
        <div className="biblio">
          {TIPOS.map((t) => (
            <button key={t} draggable onDragStart={(e) => e.dataTransfer.setData('text/x-pieza', t)} onClick={() => agregar(t)} title={DEFS[t].descripcion}>
              <Icono tipo={t} /><span>{DEFS[t].nombre}</span>
            </button>
          ))}
        </div>
        <div className="hint">Arrastra una pieza al lienzo (o haz clic para agregarla). Para cablear, haz clic en un borne y luego en otro. Doble clic en un interruptor lo acciona.</div>
        <div className="ph" style={{ marginTop: 6 }}>Circuitos de ejemplo</div>
        <div className="tree">
          {EJEMPLOS.map((ej) => <button key={ej.nombre} onClick={() => { setC(structuredClone(ej.circuito)); setSel(null); setRoja(null); setNegra(null); }}>{ej.nombre}</button>)}
        </div>
      </div>

      <div className="ed-centro">
        <div className="ed-barra">
          <div className="segm">
            <button className={herr === 'mover' ? 'on' : ''} onClick={() => setHerr('mover')} title="Mover piezas y cablear">Editar</button>
            <button className={herr === 'roja' ? 'on' : ''} onClick={() => { setHerr('roja'); setDesde(null); }} title="Clic en un borne para poner la punta roja">Punta roja</button>
            <button className={herr === 'negra' ? 'on' : ''} onClick={() => { setHerr('negra'); setDesde(null); }} title="Clic en un borne para poner la punta negra">Punta negra</button>
          </div>
          <div className="sep" />
          <button className="tb" onClick={rotar} disabled={!piezaSel} title="Rotar la pieza (R)">⟳ Rotar</button>
          <button className="tb" onClick={borrar} disabled={!sel} title="Borrar la pieza o el cable seleccionado (Supr)">Eliminar</button>
          <div className="sep" />
          <button className="tb" onClick={() => { if (confirm('¿Borrar todo el circuito?')) { setC({ piezas: [], cables: [] }); setSel(null); setRoja(null); setNegra(null); } }}>Nuevo</button>
          <button className="tb" onClick={() => archivo.current?.click()}>Abrir…</button>
          <button className="tb" onClick={() => descargar('circuito.circ.json', JSON.stringify(c, null, 2))}>Guardar…</button>
          <input ref={archivo} type="file" accept=".json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) abrir(f); e.target.value = ''; }} />
        </div>
        <div className="paper" onDragOver={(e) => e.preventDefault()} onDrop={soltarNuevo}>
          {desde && <div className="ed-estado">Cableando desde {nombreBorne(desde)} · clic en otro borne (Esc cancela)</div>}
          <svg ref={svg} viewBox={`0 0 ${ANCHO} ${ALTO}`} preserveAspectRatio="xMidYMid meet" style={{ touchAction: 'none', userSelect: 'none' }}
            onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} onPointerLeave={() => setCursor(null)}
            onPointerDown={() => { setSel(null); setDesde(null); }}>
            <defs><marker id="flecha-ed" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 1L9 5L0 9z" fill="#1f5fbf" /></marker></defs>

            {/* cables, coloreados por tensión */}
            {c.cables.map((w: Cable) => {
              const pa = pzPorId.get(w.a.pieza), pb = pzPorId.get(w.b.pieza);
              if (!pa || !pb) return null;
              const d = ruta(posBorne(pa, w.a.borne), normal(pa, w.a.borne), posBorne(pb, w.b.borne), normal(pb, w.b.borne));
              const v = vDe(w.a);
              const esSel = sel?.tipo === 'cable' && sel.id === w.id;
              return (
                <g key={w.id} style={{ cursor: 'pointer' }} onPointerDown={(e) => { e.stopPropagation(); setSel({ tipo: 'cable', id: w.id }); }}>
                  <path d={d} stroke="transparent" strokeWidth={12} fill="none" />
                  {esSel && <path d={d} stroke="#f0c040" strokeWidth={7} fill="none" opacity={0.7} />}
                  <path d={d} stroke={colorTension(v)} strokeWidth={2.4} fill="none" strokeDasharray={v === null ? '5 4' : undefined} />
                </g>
              );
            })}
            {desde && cursor && (() => { const p = pzPorId.get(desde.pieza); return p ? <path d={ruta(posBorne(p, desde.borne), normal(p, desde.borne), [Math.round(cursor[0]), Math.round(cursor[1])], null)} stroke={INK} strokeWidth={1.4} strokeDasharray="4 3" fill="none" pointerEvents="none" /> : null; })()}

            {/* piezas */}
            {c.piezas.map((pz) => {
              const i = r.i.get(pz.id) ?? 0;
              const esSel = sel?.tipo === 'pieza' && sel.id === pz.id;
              const vert = (pz.rot === 90 || pz.rot === 270) !== (pz.tipo === 'bateria');
              const [lx, ly] = pz.tipo === 'rele' ? [pz.x - 30, pz.y - 44] : vert ? [pz.x + 26, pz.y - 14] : [pz.x - 18, pz.y - 28];
              const [ix, iy] = pz.tipo === 'bateria' ? [lx, ly + 32] : vert ? [lx, ly + 16] : [pz.x - 18, pz.y + 38];
              const muestraI = pz.tipo !== 'tierra' && pz.tipo !== 'rele' && Math.abs(i) > 0.005;
              return (
                <g key={pz.id}>
                  <g transform={`translate(${pz.x} ${pz.y}) rotate(${pz.rot})`} onPointerDown={empezar(pz)}
                    style={{ cursor: pz.tipo === 'interruptor' ? 'pointer' : 'grab' }}>
                    <rect x={-44} y={pz.tipo === 'rele' || pz.tipo === 'bateria' ? -44 : -26} width={88} height={pz.tipo === 'rele' || pz.tipo === 'bateria' ? 88 : 52}
                      fill={esSel ? 'rgba(31,78,156,.08)' : 'transparent'} stroke={esSel ? '#1f4e9c' : 'none'} strokeDasharray="3 3" />
                    <Simbolo pz={pz} i={i} energizado={r.reles.has(pz.id)} />
                  </g>
                  {pz.tipo !== 'tierra' && <text x={lx} y={ly} className="m" fontSize={12} fontWeight={600} pointerEvents="none">{pz.nombre}</text>}
                  {muestraI && <text x={ix} y={iy} className="m" fontSize={11} fill="#1f5fbf" pointerEvents="none">{fmt(Math.abs(i), Math.abs(i) < 10 ? 2 : 1)} A</text>}
                  {pz.tipo === 'bateria' && <text x={lx} y={ly + 16} className="m" fontSize={11} fill={MUTE} pointerEvents="none">{fmt(Number(pz.p.tension), 1)} V</text>}
                </g>
              );
            })}

            {/* bornes: clic para cablear o para poner las puntas */}
            {c.piezas.map((pz) => Object.keys(DEFS[pz.tipo].bornes).map((b) => {
              const [x, y] = posBorne(pz, b);
              const esR = roja?.pieza === pz.id && roja.borne === b, esN = negra?.pieza === pz.id && negra.borne === b;
              const esDesde = desde?.pieza === pz.id && desde.borne === b;
              const conectado = c.cables.some((w) => (w.a.pieza === pz.id && w.a.borne === b) || (w.b.pieza === pz.id && w.b.borne === b));
              return (
                <g key={`${pz.id}:${b}`} className="borne" style={{ cursor: herr === 'mover' ? 'crosshair' : 'cell' }}
                  onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); clicBorne({ pieza: pz.id, borne: b }); }}>
                  <circle cx={x} cy={y} r={9} fill="transparent" />
                  <circle cx={x} cy={y} r={esDesde ? 5 : 3.6} fill={conectado ? INK : '#fff'} stroke={esDesde ? '#1f4e9c' : INK} strokeWidth={esDesde ? 2.4 : 1.3} />
                  {esR && <circle cx={x} cy={y} r={8} fill="none" stroke="#c0392b" strokeWidth={2.4} />}
                  {esN && <circle cx={x} cy={y} r={8} fill="none" stroke={INK} strokeWidth={2.4} />}
                </g>
              );
            }))}
            {!c.piezas.length && <text x={ANCHO / 2} y={ALTO / 2} textAnchor="middle" fill={MUTE} fontSize={15}>Arrastra piezas desde la biblioteca para armar tu circuito</text>}
          </svg>
        </div>
      </div>

      <div className="pane" style={{ borderRight: 0 }}>
        <div className="ph">Multímetro · V⎓</div>
        <div style={{ padding: 10 }}>
          <div className="lcd"><span style={{ fontSize: 11, color: '#9aa58a' }}>V DC</span><span className="v">{lectura === null ? '----' : lectura === 'abierto' ? 'O.L' : fmt(lectura)}</span><span>V</span></div>
          <table className="props" style={{ marginTop: 6 }}><tbody>
            <tr><td><span style={{ color: '#c0392b', fontWeight: 600 }}>●</span> Punta roja</td><td style={{ textAlign: 'left' }}>{nombreBorne(roja)}</td></tr>
            <tr><td>● Punta negra</td><td style={{ textAlign: 'left' }}>{nombreBorne(negra)}</td></tr>
          </tbody></table>
          <div className="hint" style={{ padding: '6px 0' }}>Elige "Punta roja" o "Punta negra" arriba del lienzo y haz clic en un borne. Para medir contra masa, pon la negra en un borne de masa.</div>
        </div>

        <div className="ph">Propiedades{piezaSel ? ` · ${piezaSel.nombre}` : ''}</div>
        {piezaSel ? (<>
          <table className="props"><tbody>
            <tr><td>Nombre</td><td><input type="text" maxLength={20} value={piezaSel.nombre} onChange={(e) => cambiar(piezaSel.id, (p) => ({ ...p, nombre: e.target.value }))} /></td><td /></tr>
            {(CAMPOS[piezaSel.tipo] ?? []).map((f) => (
              <tr key={f.k}><td>{f.etiqueta}</td><td>
                <input type="number" step={f.paso} min={f.min} max={f.max} defaultValue={Number(piezaSel.p[f.k])} key={`${piezaSel.id}-${f.k}`}
                  onChange={(e) => { const v = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(v) && v >= f.min && v <= f.max) cambiar(piezaSel.id, (p) => ({ ...p, p: { ...p.p, [f.k]: v } })); }}
                  onBlur={(e) => { e.target.value = String(Number(piezaSel.p[f.k])); }} />
              </td><td>{f.unidad}</td></tr>
            ))}
            {piezaSel.tipo !== 'tierra' && (() => {
              const bs = Object.keys(DEFS[piezaSel.tipo].bornes);
              const i = r.i.get(piezaSel.id) ?? 0;
              const va = r.v.get(`${piezaSel.id}:${bs[0]}`), vb = r.v.get(`${piezaSel.id}:${bs[1]}`);
              const caida = va != null && vb != null ? va - vb : null;
              return (<>
                <tr className="grp"><td colSpan={3}>Lecturas</td></tr>
                {bs.map((b) => { const v = r.v.get(`${piezaSel.id}:${b}`); return <tr key={b}><td>Borne {b} a masa</td><td>{v == null ? 'sin masa' : fmt(v)}</td><td>V</td></tr>; })}
                {piezaSel.tipo !== 'rele' && <tr><td>Corriente</td><td>{fmt(Math.abs(i))}</td><td>A</td></tr>}
                {['foco', 'motor', 'resistencia'].includes(piezaSel.tipo) && caida !== null && <tr><td>Potencia</td><td>{fmt(Math.abs(caida * i), 1)}</td><td>W</td></tr>}
                {piezaSel.tipo === 'rele' && <tr><td>Estado</td><td>{r.reles.has(piezaSel.id) ? 'activado' : 'en reposo'}</td><td /></tr>}
              </>);
            })()}
          </tbody></table>
          {(() => {
            const propios = c.cables.filter((w) => w.a.pieza === piezaSel.id || w.b.pieza === piezaSel.id);
            if (!propios.length) return null;
            return (<table className="props"><tbody>
              <tr className="grp"><td colSpan={3}>Cables conectados</td></tr>
              {propios.map((w) => {
                const [mio, otro] = w.a.pieza === piezaSel.id ? [w.a, w.b] : [w.b, w.a];
                return (<tr key={w.id} className={sel?.id === w.id ? 'sel' : ''}>
                  <td>{mio.borne} → {nombreBorne(otro)}</td><td />
                  <td><button className="x" title="Quitar este cable" onClick={() => setC((k) => ({ ...k, cables: k.cables.filter((q) => q.id !== w.id) }))}>×</button></td>
                </tr>);
              })}
            </tbody></table>);
          })()}
          <div style={{ display: 'flex', gap: 6, padding: 10, flexWrap: 'wrap' }}>
            {piezaSel.tipo === 'interruptor' && <button className="tb" onClick={() => accionar(piezaSel.id)}>{piezaSel.p.cerrado ? 'Abrir' : 'Cerrar'} interruptor</button>}
            {piezaSel.tipo === 'fusible' && piezaSel.p.fundido && <button className="tb" onClick={() => cambiar(piezaSel.id, (p) => ({ ...p, p: { ...p.p, fundido: false } }))}>Reponer fusible</button>}
            <button className="tb" onClick={rotar}>⟳ Rotar</button>
            <button className="tb" onClick={borrar}>Eliminar</button>
          </div>
          <div className="hint">{DEFS[piezaSel.tipo].descripcion}.</div>
        </>) : <div className="hint">Selecciona una pieza para ver sus valores y lecturas.</div>}

        {r.avisos.length > 0 && (<>
          <div className="ph" style={{ marginTop: 6 }}>Avisos</div>
          {r.avisos.map((a) => <div key={a} className="aviso bad" style={{ margin: '8px 10px' }}>{a}</div>)}
        </>)}
      </div>
    </div>
  );
}
