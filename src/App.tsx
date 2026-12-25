import { useEffect, useRef, useState } from 'react';
import { Simulador, escenarioBase, potencial, PUNTOS, type Escenario, type Lecturas, type Llave, type Punto, type CargaId } from './sim/model';
import { Historial } from './sim/historial';
import { Esquema, usePosiciones } from './ui/Esquema';
import { Osciloscopio } from './ui/Osciloscopio';
import { Editor } from './editor/Editor';
import { FALLAS, fallaPorId } from './sim/fallas';
import { PanelOrden, PanelMediciones, condicion, type Practica } from './ui/Practica';

type Pestana = 'editor' | 'esquema' | 'osciloscopio' | 'practica';
const fmt = (x: number, d = 1) => x.toFixed(d).replace('.', ',');

interface Campo { etiqueta: string; unidad: string; get: (e: Escenario) => number; set: (e: Escenario, v: number) => void; dec: number; min: number; paso: number }
const campo = (etiqueta: string, unidad: string, dec: number, min: number, paso: number, get: Campo['get'], set: Campo['set']): Campo => ({ etiqueta, unidad, dec, min, paso, get, set });

const cargaCampos = (id: CargaId): Campo[] => [campo('Potencia', 'W', 0, 1, 5, (e) => e.cargas[id].potenciaW, (e, v) => { e.cargas[id].potenciaW = v; })];

const COMPONENTES: { id: string; nombre: string; campos: Campo[] }[] = [
  { id: 'G1', nombre: 'Batería', campos: [
    campo('Capacidad', 'Ah', 0, 10, 5, (e) => e.bateria.capacidadAh, (e, v) => { e.bateria.capacidadAh = v; }),
    campo('Estado de carga', '%', 1, 0, 5, (e) => e.bateria.soc * 100, (e, v) => { e.bateria.soc = Math.min(100, v) / 100; }),
    campo('Temperatura', '°C', 0, -40, 5, (e) => e.bateria.tempC, (e, v) => { e.bateria.tempC = Math.min(60, v); }),
    campo('Resistencia interna a 25 °C', 'mΩ', 1, 1, 0.5, (e) => e.bateria.rInt25 * 1000, (e, v) => { e.bateria.rInt25 = v / 1000; }),
    campo('CCA (referencia)', 'A', 0, 100, 10, (e) => e.bateria.cca, (e, v) => { e.bateria.cca = v; }),
  ] },
  { id: 'S1', nombre: 'Interruptor de encendido', campos: [] },
  { id: 'M1', nombre: 'Motor de arranque', campos: [
    campo('Potencia (referencia)', 'kW', 1, 0.3, 0.1, (e) => e.arranque.potenciaKW, (e, v) => { e.arranque.potenciaKW = v; }),
    campo('Resistencia', 'mΩ', 1, 5, 1, (e) => e.arranque.R * 1000, (e, v) => { e.arranque.R = v / 1000; }),
    campo('Constante K', 'V·s', 4, 0.002, 0.001, (e) => e.arranque.K, (e, v) => { e.arranque.K = v; }),
    campo('Resistencia contactos K1', 'mΩ', 1, 0.1, 0.5, (e) => (e.cables.rContactos ?? 0) * 1000, (e, v) => { e.cables.rContactos = v / 1000; }),
    campo('Relación piñón-corona', ':1', 0, 5, 1, (e) => e.arranque.N, (e, v) => { e.arranque.N = v; }),
    campo('Torque medio del motor', 'N·m', 0, 1, 1, (e) => e.motor.torqueMedio, (e, v) => { e.motor.torqueMedio = v; }),
    campo('Torque de compresión', 'N·m', 0, 0, 1, (e) => e.motor.torqueCompresion, (e, v) => { e.motor.torqueCompresion = v; }),
  ] },
  { id: 'G2', nombre: 'Alternador con regulador', campos: [
    campo('Corriente máxima', 'A', 0, 20, 5, (e) => e.alternador.iMax, (e, v) => { e.alternador.iMax = v; }),
    campo('Tensión de regulación', 'V', 2, 12, 0.1, (e) => e.alternador.vReg, (e, v) => { e.alternador.vReg = Math.min(16, v); }),
    campo('Relación de polea', ':1', 1, 1, 0.1, (e) => e.alternador.relacionPolea, (e, v) => { e.alternador.relacionPolea = v; }),
    campo('Ralentí del motor', 'rpm', 0, 500, 50, (e) => e.motor.rpmRalenti, (e, v) => { e.motor.rpmRalenti = v; }),
  ] },
  { id: 'W1', nombre: 'Cable positivo', campos: [campo('Resistencia', 'mΩ', 1, 0.1, 0.5, (e) => e.cables.rPositivo * 1000, (e, v) => { e.cables.rPositivo = v / 1000; })] },
  { id: 'W2', nombre: 'Cable de masa motor', campos: [campo('Resistencia', 'mΩ', 1, 0.1, 0.5, (e) => e.cables.rMasa * 1000, (e, v) => { e.cables.rMasa = v / 1000; })] },
  { id: 'E1', nombre: 'Luces bajas', campos: cargaCampos('luces') },
  { id: 'M2', nombre: 'Ventilador de cabina', campos: cargaCampos('ventilador') },
  { id: 'R1', nombre: 'Desempañador trasero', campos: cargaCampos('desempanador') },
  { id: 'M3', nombre: 'Limpiaparabrisas', campos: cargaCampos('limpia') },
];

function descargar(nombre: string, contenido: string, tipo: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  a.download = nombre;
  document.body.appendChild(a); // Firefox y Safari solo descargan si el enlace está en la página
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Copia del escenario base con los valores válidos del archivo (mismo tipo; números finitos y no negativos). */
function fusionar<T>(base: T, dato: unknown, clave = ''): T {
  if (base === null || typeof base !== 'object') {
    if (typeof base === 'number') {
      const ok = typeof dato === 'number' && Number.isFinite(dato) && (clave === 'tempC' ? dato >= -40 && dato <= 60 : clave === 'soc' ? dato > 0 && dato <= 1 : dato > 0);
      return (ok ? dato : base) as T;
    }
    return (typeof dato === typeof base ? dato : base) as T;
  }
  const r = { ...(base as Record<string, unknown>) };
  const d = dato && typeof dato === 'object' ? (dato as Record<string, unknown>) : {};
  for (const k of Object.keys(r)) r[k] = fusionar(r[k], d[k], k);
  return r as T;
}

function Menu({ nombre, items, abierto, setAbierto }: { nombre: string; items: ([string, () => void] | null)[]; abierto: string | null; setAbierto: (s: string | null) => void }) {
  return (
    <div className={`menu ${abierto === nombre ? 'open' : ''}`}>
      <button onClick={() => setAbierto(abierto === nombre ? null : nombre)} onMouseEnter={() => abierto && setAbierto(nombre)}>{nombre}</button>
      {abierto === nombre && (
        <div className="items">{items.map((it, k) => (it ? <button key={k} onClick={() => { setAbierto(null); it[1](); }}>{it[0]}</button> : <hr key={k} />))}</div>
      )}
    </div>
  );
}

export function App() {
  const sim = useRef(new Simulador(escenarioBase()));
  const hist = useRef(new Historial(60));
  const [, setTick] = useState(0);
  const [tick, setTickVal] = useState(0);
  const [corriendo, setCorriendo] = useState(true);
  const [velocidad, setVelocidad] = useState(1);
  const [pestana, setPestana] = useState<Pestana>('editor');
  const [sel, setSel] = useState('G1');
  const [roja, setRoja] = useState<Punto>('b15');
  const [negra, setNegra] = useState<Punto>('bat-');
  const rojaRef = useRef(roja); rojaRef.current = roja;
  const negraRef = useRef(negra); negraRef.current = negra;
  const [ventana, setVentana] = useState(10);
  const [menu, setMenu] = useState<string | null>(null);
  const esquemaPos = usePosiciones();
  const [ayuda, setAyuda] = useState<'uso' | 'atajos' | 'acerca' | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [log, setLog] = useState<{ t: number; msg: string; nivel?: 'warn' | 'bad' | 'ok' }[]>([]);
  const archivo = useRef<HTMLInputElement>(null);
  const prev = useRef<Lecturas | null>(null);
  const [practica, setPractica] = useState<Practica | null>(null);
  const [eleccionProfesor, setEleccionProfesor] = useState('aleatoria');
  const [fallaLibre, setFallaLibre] = useState('ninguna');
  const baseLibre = useRef<Escenario | null>(null);
  const contador = useRef(0);
  const vMinArranque = useRef(99);

  const anotar = (msg: string, nivel?: 'warn' | 'bad' | 'ok') => setLog((L) => [...L.slice(-200), { t: sim.current.s.t, msg, nivel }]);
  const refrescar = () => { sim.current.lect = sim.current.calcularLecturas(); setTick((x) => x + 1); };

  // Bucle de simulación: avanza en tiempo real (por la velocidad elegida) y guarda una muestra por milisegundo.
  useEffect(() => {
    let id = 0, ultimo = performance.now(), acum = 0;
    const cuadro = (ahora: number) => {
      const real = Math.min(0.05, (ahora - ultimo) / 1000);
      ultimo = ahora;
      if (corriendo) {
        acum += real * velocidad;
        while (acum >= 0.001) {
          const l = sim.current.avanzar(0.001);
          hist.current.agregar(l);
          acum -= 0.001;
          vigilar(l);
        }
        setTickVal((x) => x + 1);
      }
      id = requestAnimationFrame(cuadro);
    };
    id = requestAnimationFrame(cuadro);
    return () => cancelAnimationFrame(id);
  }, [corriendo, velocidad]); // eslint-disable-line react-hooks/exhaustive-deps

  function vigilar(l: Lecturas) {
    const p = prev.current;
    prev.current = l;
    if (!p) return;
    if (l.arrancando && !p.arrancando) { vMinArranque.current = 99; anotar('Motor de arranque acoplado (borne 50 con tensión)'); }
    if (l.arrancando) vMinArranque.current = Math.min(vMinArranque.current, l.vBat);
    if (!l.arrancando && p.arrancando && vMinArranque.current < 99) {
      const v = vMinArranque.current;
      anotar(`Tensión mínima durante el arranque: ${fmt(v, 2)} V${v < 9.6 ? ' · bajo 9,6 V' : ''}`, v < 9.6 ? 'bad' : 'ok');
    }
    if (l.enMarcha && !p.enMarcha) anotar('El motor arrancó', 'ok');
    if (!l.enMarcha && p.enMarcha) anotar('El motor se apagó');
    if (l.soc < 0.5 && p.soc >= 0.5) anotar('La batería bajó del 50 % de carga', 'warn');
    if (!l.enMarcha && l.iCargas > 3 && p.iCargas <= 3) anotar('Aviso: consumidores encendidos con el motor apagado · la batería se descarga', 'warn');
  }

  const cambiarLlave = (k: Llave) => {
    if (sim.current.llave === k) return;
    sim.current.llave = k;
    anotar(`Llave S1 → ${k}`);
    refrescar();
  };

  const nuevo = (e: Escenario) => {
    sim.current = new Simulador(e);
    hist.current.limpiar();
    prev.current = null;
    setLog([]);
    setVersion((v) => v + 1); // los campos de propiedades vuelven a leer los valores nuevos
    anotar(`Escenario cargado: ${e.nombre} · SOC ${fmt(e.bateria.soc * 100, 0)} % · ${e.bateria.tempC} °C`);
    refrescar();
  };
  useEffect(() => { nuevo(escenarioBase()); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const guardar = () => {
    const e = structuredClone(sim.current.esc);
    e.bateria.soc = sim.current.s.soc;
    descargar(`${e.nombre.replace(/\s+/g, '-').toLowerCase()}.esc.json`, JSON.stringify(e, null, 2), 'application/json');
    anotar('Escenario guardado');
  };
  const abrir = async (f: File) => {
    let e: unknown;
    try { e = JSON.parse(await f.text()); } catch { setNota('No se pudo abrir el archivo: está dañado o no es un escenario del banco (.esc.json).'); return; }
    const o = e as Partial<Escenario> | null;
    if (!o || typeof o !== 'object' || !o.bateria || !o.arranque || !o.alternador || !o.cargas) { setNota('No se pudo abrir el archivo: no es un escenario del banco o le faltan datos.'); return; }
    // Cada valor se toma del archivo sólo si es válido; si no, se usa el del escenario base.
    nuevo(fusionar(escenarioBase(), o));
    anotar(`Escenario abierto: ${f.name}`);
  };
  const exportarCSV = () => descargar('simulacion.csv', hist.current.csv(), 'text/csv');

  const nuevaPractica = () => {
    const falla = eleccionProfesor === 'aleatoria' ? FALLAS[Math.floor(Math.random() * FALLAS.length)] : fallaPorId(eleccionProfesor)!;
    const e = escenarioBase();
    falla.aplicar(e);
    e.nombre = 'Vehículo del cliente';
    contador.current += 1;
    nuevo(e);
    setLog([]);
    setFallaLibre('ninguna'); baseLibre.current = null;
    setRoja('bat+'); setNegra('bat-');
    setPractica({ numero: contador.current, falla, registros: [], intentos: 0, resultado: null, elegido: null });
    setEleccionProfesor('aleatoria'); // que la falla elegida no quede a la vista de los alumnos
    setPestana('practica');
  };
  const salirPractica = () => { setPractica(null); nuevo(escenarioBase()); setPestana('esquema'); };
  const irA = (k: Pestana) => { if (k === 'practica' && !practica) nuevaPractica(); else setPestana(k); };
  const inyectar = (id: string) => {
    const base = baseLibre.current ?? structuredClone(sim.current.esc);
    baseLibre.current = id === 'ninguna' ? null : base;
    const e = structuredClone(base);
    const f = fallaPorId(id);
    f?.aplicar(e);
    setFallaLibre(id);
    nuevo(e);
    anotar(f ? `Falla inyectada: ${f.nombre}` : 'Sin falla', f ? 'warn' : undefined);
  };

  const registrar = () => setPractica((p) => p && !p.resultado && !p.registros.some((x) => x.roja === rojaRef.current && x.negra === negraRef.current && x.condicion === condicion(sim.current.llave, sim.current.lect)) ? { ...p, registros: [...p.registros, { roja: rojaRef.current, negra: negraRef.current, condicion: condicion(sim.current.llave, sim.current.lect), lectura: potencial(sim.current.lect, rojaRef.current) - potencial(sim.current.lect, negraRef.current), t: sim.current.lect.t }] } : p);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.code === 'Escape') { setAyuda(null); setNota(null); setMenu(null); return; }
      if (ayuda || nota || pestana === 'editor') return;
      if (e.code === 'Space') { e.preventDefault(); if (e.type === 'keydown' && !e.repeat) cambiarLlave('START'); if (e.type === 'keyup') cambiarLlave('ON'); }
      if (e.code === 'KeyR' && e.type === 'keydown' && !e.repeat) registrar();
    };
    window.addEventListener('keydown', tecla); window.addEventListener('keyup', tecla);
    return () => { window.removeEventListener('keydown', tecla); window.removeEventListener('keyup', tecla); };
  }); // se vuelve a enlazar en cada render para usar el estado actual

  const S = sim.current, l = S.lect, esc = S.esc;
  const comp = COMPONENTES.find((c) => c.id === sel)!;
  const lecturaMult = potencial(l, roja) - potencial(l, negra);
  const toggleCarga = (id: CargaId) => { esc.cargas[id].encendida = !esc.cargas[id].encendida; anotar(`${esc.cargas[id].nombre} ${esc.cargas[id].encendida ? 'encendido' : 'apagado'}`); refrescar(); };

  return (
    <div className="app" onClick={() => menu && setMenu(null)}>
      <div className="menubar" onClick={(e) => e.stopPropagation()}>
        <span className="app-name">BANCO 12V</span>
        <Menu nombre="Archivo" abierto={menu} setAbierto={setMenu} items={[['Nuevo escenario', () => (practica ? salirPractica() : nuevo(escenarioBase()))],
          ['Abrir escenario…', () => (practica ? setNota('Sal de la práctica (Salir a modo libre) antes de abrir un escenario.') : archivo.current?.click())],
          ['Guardar escenario…', () => (practica ? setNota('No se puede guardar durante una práctica: el archivo mostraría la falla oculta.') : guardar())], null, ['Exportar mediciones CSV', exportarCSV]]} />
        <Menu nombre="Simulación" abierto={menu} setAbierto={setMenu} items={[[corriendo ? 'Pausar' : 'Ejecutar', () => setCorriendo(!corriendo)], ['Reiniciar escenario', () => nuevo(structuredClone({ ...esc, bateria: { ...esc.bateria } }))], null, [`${velocidad === 1 ? '✓ ' : ''}Velocidad real`, () => setVelocidad(1)], [`${velocidad === 0.25 ? '✓ ' : ''}Cámara lenta ×0,25`, () => setVelocidad(0.25)], [`${velocidad === 0.1 ? '✓ ' : ''}Cámara lenta ×0,1`, () => setVelocidad(0.1)]]} />
        <Menu nombre="Fallas" abierto={menu} setAbierto={setMenu} items={[['Nueva práctica con falla oculta', nuevaPractica], null, ['Quitar falla (modo libre)', () => { if (practica) salirPractica(); else inyectar('ninguna'); }], ...FALLAS.map((f) => [`Inyectar: ${f.nombre}`, () => { if (practica) salirPractica(); inyectar(f.id); }] as [string, () => void])]} />
        <Menu nombre="Ver" abierto={menu} setAbierto={setMenu} items={([['editor', 'Editor de circuitos'], ['esquema', 'Banco de arranque'], ['osciloscopio', 'Osciloscopio'], ['practica', 'Práctica']] as [Pestana, string][]).map(([k, n]) => [`${pestana === k ? '✓ ' : ''}${n}`, () => irA(k)] as [string, () => void] | null).concat([null, ['Restablecer posiciones del esquema', () => { esquemaPos.restablecer(); anotar('Esquema restablecido a su acomodo original'); }]])} />
        <Menu nombre="Ayuda" abierto={menu} setAbierto={setMenu} items={[['Cómo usar el simulador', () => setAyuda('uso')], ['Atajos de teclado', () => setAyuda('atajos')], null, ['Acerca de', () => setAyuda('acerca')]]} />
        <span className="r">{practica ? `Orden de trabajo OT-${String(340 + practica.numero).padStart(4, '0')} — práctica` : `${esc.nombre} — modo libre${fallaLibre !== 'ninguna' ? ' · con falla' : ''}`}</span>
        <input ref={archivo} type="file" accept=".json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) abrir(f); e.target.value = ''; }} />
      </div>

      <div className="toolbar">
        {pestana !== 'editor' && (<>
        <button className={`tb ${corriendo ? '' : 'run'}`} onClick={() => setCorriendo(true)}>▶ Ejecutar</button>
        <button className={`tb ${corriendo ? '' : 'on'}`} onClick={() => setCorriendo(false)}>❚❚</button>
        <button className="tb" title="Reiniciar" onClick={() => nuevo(structuredClone({ ...esc, bateria: { ...esc.bateria } }))}>■</button>
        <div className="sep" />
        <span className="lab">Llave</span>
        <div className="segm">
          {(['OFF', 'ACC', 'ON'] as Llave[]).map((k) => <button key={k} className={S.llave === k ? 'on' : ''} onClick={() => cambiarLlave(k)}>{k}</button>)}
          <button className={`hold ${S.llave === 'START' ? 'on' : ''}`} title="Mantén presionado para arrancar (o mantén la barra espaciadora)"
            onPointerDown={() => cambiarLlave('START')} onPointerUp={() => cambiarLlave('ON')} onPointerLeave={() => S.llave === 'START' && cambiarLlave('ON')}>START</button>
        </div>
        <div className="sep" />
        <span className="lab">Velocidad</span>
        <select className="tb mono" value={velocidad} onChange={(e) => setVelocidad(Number(e.target.value))}>
          <option value={1}>×1</option><option value={0.25}>×0,25</option><option value={0.1}>×0,1</option>
        </select>
        </>)}
        {pestana === 'osciloscopio' && (<>
          <span className="lab">Ventana</span>
          <select className="tb mono" value={ventana} onChange={(e) => setVentana(Number(e.target.value))}>
            {[2, 5, 10, 30, 60].map((s) => <option key={s} value={s}>{s} s</option>)}
          </select>
          <button className="tb" onClick={exportarCSV}>Exportar CSV</button>
        </>)}
        <div className="sheettabs">
          {([['editor', 'Editor'], ['esquema', 'Banco de arranque'], ['osciloscopio', 'Osciloscopio'], ['practica', 'Práctica']] as [Pestana, string][]).map(([k, n]) =>
            <button key={k} className={pestana === k ? 'on' : ''} onClick={() => irA(k)}>{n}</button>)}
        </div>
      </div>

      {pestana === 'editor' ? <div className="body"><Editor /></div> : <div className="body" style={{ gridTemplateColumns: pestana === 'esquema' ? '270px 1fr 290px' : pestana === 'practica' ? '270px 1fr 340px' : '270px 1fr' }}>
        {pestana === 'practica' && practica ? (
          <PanelOrden p={practica} eleccionProfesor={eleccionProfesor} setEleccionProfesor={setEleccionProfesor} onNueva={nuevaPractica} onSalir={salirPractica} />
        ) : (
        <div className="pane">
          <div className="ph">Componentes</div>
          <div className="tree">{COMPONENTES.map((c) => <button key={c.id} className={sel === c.id ? 'on' : ''} onClick={() => setSel(c.id)}><i>{c.id}</i>{c.nombre}</button>)}</div>
          <div className="ph" style={{ marginTop: 6 }}>Propiedades · {comp.id} {comp.nombre}</div>
          {practica ? <div className="hint">Propiedades bloqueadas durante la práctica: la falla está oculta. Usa el multímetro para encontrarla.</div> : comp.campos.length ? (
            <table className="props"><tbody>
              {comp.campos.map((c) => (
                <tr key={c.etiqueta}><td>{c.etiqueta}</td><td>
                  <input type="number" step={c.paso} min={c.min} defaultValue={Number(c.get(esc).toFixed(c.dec))} key={`${sel}-${c.etiqueta}-${version}`}
                    onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v >= c.min) { c.set(esc, v); if (c.etiqueta === 'Estado de carga') S.s.soc = esc.bateria.soc; refrescar(); } }} />
                </td><td>{c.unidad}</td></tr>
              ))}
            </tbody></table>
          ) : <div className="hint">Usa los botones de la llave en la barra de herramientas. START se mantiene presionado, como la llave real.</div>}
          <div className="ph" style={{ marginTop: 6 }}>Consumidores en 15</div>
          <div className="tree">
            {(Object.keys(esc.cargas) as CargaId[]).map((id) => (
              <label key={id}><input type="checkbox" checked={esc.cargas[id].encendida} onChange={() => toggleCarga(id)} />{esc.cargas[id].nombre} · {esc.cargas[id].potenciaW} W</label>
            ))}
          </div>
          {!practica && (<>
            <div className="ph" style={{ marginTop: 6 }}>Falla inyectada</div>
            <table className="props"><tbody><tr><td colSpan={3} style={{ textAlign: 'left' }}>
              <select style={{ width: '100%' }} value={fallaLibre} onChange={(e) => inyectar(e.target.value)}>
                <option value="ninguna">ninguna</option>
                {FALLAS.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}
              </select></td></tr></tbody></table>
            <div className="hint">Visible para estudiar el efecto de cada falla. Para una falla oculta usa la pestaña Práctica.</div>
          </>)}
        </div>
        )}

        {pestana === 'esquema' && (<>
          <div style={{ display: 'grid', gridTemplateRows: '1fr 150px', borderRight: '1px solid var(--rule)', minHeight: 0 }}>
            <div className="paper">
              <Esquema l={l} esc={esc} llave={S.llave} roja={roja} negra={negra} pos={esquemaPos.pos} setPos={esquemaPos.setPos} onSeleccion={setSel}
                onPunto={(p, punta) => (punta === 'roja' ? setRoja(p) : setNegra(p))} />
            </div>
            <div className="pane" style={{ borderRight: 0, display: 'flex', flexDirection: 'column' }}>
              <div className="ph">Registro</div>
              <div className="log">
                {[...log].reverse().map((e, k) => <div key={k} className={e.nivel}>{fmt(e.t, 3)} s&nbsp;&nbsp;{e.msg}</div>)}
              </div>
            </div>
          </div>
          <div className="pane" style={{ borderRight: 0 }}>
            <div className="ph">Lecturas en vivo</div>
            <table className="props"><tbody>
              <tr className="grp"><td colSpan={3}>Batería G1</td></tr>
              <tr><td>Tensión en bornes</td><td className={l.vBat < 9.6 ? 'bad' : ''}>{fmt(l.vBat, 2)}</td><td>V</td></tr>
              <tr><td>{l.iBat >= 0 ? 'Corriente que entrega' : 'Corriente de carga'}</td><td className={l.iBat > 0.3 ? 'bad' : l.iBat < -0.3 ? 'ok' : ''}>{fmt(Math.abs(l.iBat), 1)}</td><td>A</td></tr>
              <tr><td>Estado de carga</td><td>{practica ? 'oculto' : fmt(l.soc * 100, 1)}</td><td>%</td></tr>
              <tr><td>Tiempo hasta 50 %</td><td>{!practica && l.iBat > 0.3 && l.soc > 0.5 ? (() => { const h = ((l.soc - 0.5) * esc.bateria.capacidadAh) / l.iBat; return `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')} min`; })() : '—'}</td><td /></tr>
              <tr className="grp"><td colSpan={3}>Borne 15</td></tr>
              <tr><td>Tensión</td><td>{fmt(l.v15, 2)}</td><td>V</td></tr>
              <tr><td>Corriente de consumidores</td><td>{fmt(l.iCargas, 1)}</td><td>A</td></tr>
              <tr className="grp"><td colSpan={3}>Motor</td></tr>
              <tr><td>Régimen</td><td>{fmt(l.rpm, 0)}</td><td>rpm</td></tr>
              <tr><td>Corriente M1</td><td>{fmt(l.iArr, 0)}</td><td>A</td></tr>
              <tr><td>Corriente G2</td><td>{fmt(l.iAlt, 1)}</td><td>A</td></tr>
            </tbody></table>
            <div className="ph" style={{ marginTop: 6 }}>Multímetro · V⎓</div>
            <div style={{ padding: 10 }}>
              <div className="lcd"><span style={{ fontSize: 11, color: '#9aa58a' }}>V DC</span><span className="v">{fmt(lecturaMult, 2)}</span><span>V</span></div>
              <table className="props" style={{ marginTop: 6 }}><tbody>
                <tr><td>Punta roja</td><td><select style={{ maxWidth: 150 }} value={roja} onChange={(e) => setRoja(e.target.value as Punto)}>{Object.entries(PUNTOS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></td><td /></tr>
                <tr><td>Punta negra</td><td><select style={{ maxWidth: 150 }} value={negra} onChange={(e) => setNegra(e.target.value as Punto)}>{Object.entries(PUNTOS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></td><td /></tr>
              </tbody></table>
              <div className="hint">En el esquema: clic en un punto TP = punta roja, clic derecho = punta negra.</div>
            </div>
          </div>
        </>)}

        {pestana === 'osciloscopio' && <Osciloscopio hist={hist.current} tick={tick} ventana={ventana} />}

        {pestana === 'practica' && practica && (<>
          <div className="paper" style={{ borderRight: '1px solid var(--rule)' }}>
            <Esquema l={l} esc={esc} llave={S.llave} roja={roja} negra={negra} pos={esquemaPos.pos} setPos={esquemaPos.setPos} onSeleccion={() => {}}
              onPunto={(p, punta) => (punta === 'roja' ? setRoja(p) : setNegra(p))} />
          </div>
          <PanelMediciones key={practica.numero} p={practica} l={l} llave={S.llave} roja={roja} negra={negra} setRoja={setRoja} setNegra={setNegra}
            onBorrar={(i) => setPractica({ ...practica, registros: practica.registros.filter((_, k) => k !== i) })}
            onRegistrar={registrar}
            onDiagnosticar={(id) => {
              const ok = id === practica.falla.id;
              const intentos = practica.intentos + 1;
              setPractica({ ...practica, intentos, elegido: id, resultado: ok ? 'correcto' : intentos >= 2 ? 'agotado' : null });
              anotar(ok ? 'Diagnóstico correcto' : 'Diagnóstico incorrecto', ok ? 'ok' : 'bad');
            }} />
        </>)}
      </div>}

      {ayuda && (
        <div className="modal-fondo" onClick={() => setAyuda(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="ph">{ayuda === 'uso' ? 'Cómo usar el simulador' : ayuda === 'atajos' ? 'Atajos de teclado' : 'Acerca de'}<button className="x" title="Cerrar (Esc)" onClick={() => setAyuda(null)}>×</button></div>
            {ayuda === 'uso' && (<ol>
              <li>En <b>Editor de circuitos</b> arma tu propio circuito: arrastra piezas desde la biblioteca, haz clic en un borne y luego en otro para cablear, R rota y Supr borra. Los cables se colorean por tensión (azul 0 V, rojo 12 V). Mide con las puntas roja y negra.</li>
              <li>Gira la llave con los botones <b>OFF · ACC · ON</b> de la barra de herramientas.</li>
              <li>Para arrancar, <b>mantén presionado START</b> (o la barra espaciadora) hasta que el motor encienda, y suéltalo, como una llave real.</li>
              <li>En el esquema, <b>clic en un punto TP</b> coloca la punta roja del multímetro y <b>clic derecho</b> la punta negra.</li>
              <li>Clic en un componente (o en la lista de la izquierda) para ver y cambiar sus propiedades. <b>Arrástralo</b> para moverlo: los cables lo siguen. Ver → Restablecer posiciones lo devuelve a su lugar.</li>
              <li>Activa consumidores (luces, ventilador, desempañador, limpiaparabrisas) y observa la batería y el alternador.</li>
              <li>En modo libre puedes inyectar una falla visible desde el panel izquierdo o el menú Fallas.</li>
              <li>La pestaña <b>Práctica</b> genera una orden de trabajo con una falla oculta: mide, registra lecturas con <b>R</b> y envía tu diagnóstico.</li>
              <li>La pestaña <b>Osciloscopio</b> muestra la tensión y las corrientes en el tiempo; usa cámara lenta para ver el arranque con detalle.</li>
            </ol>)}
            {ayuda === 'atajos' && (<table className="props"><tbody>
              <tr><td>Barra espaciadora (mantener)</td><td>START</td></tr>
              <tr><td>R</td><td>Registrar lectura (práctica)</td></tr>
              <tr><td>Clic en TP</td><td>Punta roja</td></tr>
              <tr><td>Clic derecho en TP</td><td>Punta negra</td></tr>
              <tr><td>Arrastrar componente</td><td>Moverlo en el esquema</td></tr>
              <tr><td>Esc</td><td>Cerrar menús y ventanas; cancelar un cable en el editor</td></tr>
              <tr className="grp"><td colSpan={2}>Editor de circuitos</td></tr>
              <tr><td>Clic en un borne y luego en otro</td><td>Tender un cable</td></tr>
              <tr><td>R</td><td>Rotar la pieza seleccionada</td></tr>
              <tr><td>Supr</td><td>Borrar la pieza o el cable seleccionado</td></tr>
              <tr><td>Doble clic en interruptor</td><td>Abrirlo o cerrarlo</td></tr>
            </tbody></table>)}
            {ayuda === 'acerca' && <p>Banco 12 V · simulador del sistema eléctrico de arranque y carga para la materia de sistemas automotrices. Modelo en tiempo real con paso de 20 µs; los valores son didácticos y pueden diferir de un vehículo concreto.</p>}
          </div>
        </div>
      )}

      {nota && (
        <div className="modal-fondo" onClick={() => setNota(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="ph">Aviso<button className="x" title="Cerrar (Esc)" onClick={() => setNota(null)}>×</button></div>
            <p>{nota}</p>
            <div style={{ padding: '0 14px 14px', textAlign: 'right' }}><button className="tb" onClick={() => setNota(null)}>Entendido</button></div>
          </div>
        </div>
      )}

      <div className="status">
        {pestana === 'editor' ? <span>Editor de circuitos · cálculo en vivo de corriente continua</span> : (<>
        <span className={corriendo ? 'ok' : ''}>● {corriendo ? 'Simulando' : 'En pausa'}</span>
        <span>t = {fmt(l.t, 3)} s</span>
        <span>paso 20 µs · ×{fmt(velocidad, velocidad < 1 ? 2 : 0)}</span>
        {!practica && <span>SOC {fmt(l.soc * 100, 1)} %</span>}
        <span>{l.enMarcha ? `Motor en marcha · ${fmt(l.rpm, 0)} rpm` : l.arrancando ? 'Arrancando…' : 'Motor parado'}</span>
        <span style={{ marginLeft: 'auto', borderLeft: '1px solid var(--rule2)' }}>{practica ? `Práctica · falla oculta activa · lecturas: ${practica.registros.length}` : fallaLibre !== 'ninguna' ? `Modo libre · falla: ${fallaPorId(fallaLibre)?.nombre}` : 'Modo libre'}</span>
        </>)}
      </div>
    </div>
  );
}
