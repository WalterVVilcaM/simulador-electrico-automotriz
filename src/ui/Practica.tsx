import { useState } from 'react';
import type { Lecturas, Llave, Punto } from '../sim/model';
import { ETIQUETA_TP, potencial, PUNTOS } from '../sim/model';
import { FALLAS, type Falla } from '../sim/fallas';

const fmt = (x: number, d = 2) => x.toFixed(d).replace('.', ',');

export interface Registro { roja: Punto; negra: Punto; condicion: string; lectura: number; t: number }
export interface Practica { numero: number; falla: Falla; registros: Registro[]; intentos: number; resultado: null | 'correcto' | 'agotado'; elegido: string | null }

export const PASOS: { texto: string; roja: Punto; negra: Punto; cond: (c: string) => boolean; ref: string }[] = [
  { texto: 'Batería en reposo', roja: 'bat+', negra: 'bat-', cond: (c) => c.includes('parado') && !c.includes('START'), ref: '12,4 V o más' },
  { texto: 'Batería durante el arranque', roja: 'bat+', negra: 'bat-', cond: (c) => c.includes('START'), ref: '9,6 V o más' },
  { texto: 'Caída en el lado positivo', roja: 'bat+', negra: 'arr30', cond: (c) => c.includes('START'), ref: 'menos de 0,5 V' },
  { texto: 'Caída en el solenoide', roja: 'arr30', negra: 'mot', cond: (c) => c.includes('START'), ref: 'menos de 0,2 V' },
  { texto: 'Caída en el lado de masa', roja: 'bloque', negra: 'bat-', cond: (c) => c.includes('START'), ref: 'menos de 0,3 V' },
  { texto: 'Tensión de carga con motor en marcha', roja: 'bat+', negra: 'bat-', cond: (c) => c.includes('en marcha'), ref: '13,8 a 14,7 V' },
];

export const condicion = (llave: Llave, l: Lecturas) => `${llave} · ${l.enMarcha ? 'motor en marcha' : l.arrancando ? 'arrancando' : 'motor parado'}`;
const refPara = (r: Registro) => PASOS.find((p) => p.roja === r.roja && p.negra === r.negra && p.cond(r.condicion))?.ref ?? '—';

export function PanelOrden({ p, eleccionProfesor, setEleccionProfesor, onNueva, onSalir }: { p: Practica; eleccionProfesor: string; setEleccionProfesor: (s: string) => void; onNueva: () => void; onSalir: () => void }) {
  const hecho = (i: number) => p.registros.some((r) => r.roja === PASOS[i].roja && r.negra === PASOS[i].negra && PASOS[i].cond(r.condicion));
  return (
    <div className="pane">
      <div className="ph">Orden de trabajo OT-{String(340 + p.numero).padStart(4, '0')}</div>
      <table className="form"><tbody>
        <tr><td>Vehículo</td><td>Compacto 1.6 · 12 V</td></tr>
        <tr><td>Kilometraje</td><td className="mono">{(98000 + p.numero * 12347) % 200000} km</td></tr>
      </tbody></table>
      <div className="quote"><span className="qh">SÍNTOMA DEL CLIENTE</span><br />“{p.falla.sintoma}”</div>
      <div className="ph">Pasos sugeridos</div>
      {PASOS.map((s, i) => (
        <div key={i} className={`step ${hecho(i) ? 'done' : ''}`}>
          <input type="checkbox" readOnly checked={hecho(i)} />
          <span>{s.texto}<br /><small className="mono">{ETIQUETA_TP[s.roja]} – {ETIQUETA_TP[s.negra]}</small></span>
        </div>
      ))}
      <div className="ph" style={{ marginTop: 6 }}>Profesor</div>
      <div style={{ padding: 10, display: 'grid', gap: 6 }}>
        <span className="lab" style={{ margin: 0 }}>Falla de la siguiente orden</span>
        <select className="tb" style={{ width: "100%", minWidth: 0 }} value={eleccionProfesor} onChange={(e) => setEleccionProfesor(e.target.value)}>
          <option value="aleatoria">aleatoria (oculta)</option>
          {FALLAS.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}
        </select>
        <button className="tb" style={{ justifyContent: 'center' }} onClick={onNueva}>Nueva orden de trabajo</button>
        <button className="tb" style={{ justifyContent: 'center' }} onClick={onSalir}>Salir a modo libre</button>
      </div>
    </div>
  );
}

export function PanelMediciones({ p, l, llave, roja, negra, setRoja, setNegra, onRegistrar, onDiagnosticar, onBorrar }: {
  p: Practica; l: Lecturas; llave: Llave; roja: Punto; negra: Punto; setRoja: (x: Punto) => void; setNegra: (x: Punto) => void;
  onRegistrar: () => void; onDiagnosticar: (id: string) => void; onBorrar: (i: number) => void;
}) {
  const [eleccion, setEleccion] = useState<string | null>(null);
  const [verRef, setVerRef] = useState(false);
  const lectura = potencial(l, roja) - potencial(l, negra);
  const terminado = p.resultado !== null;
  return (
    <div className="pane" style={{ borderRight: 0 }}>
      <div className="ph">Multímetro · V⎓</div>
      <div style={{ padding: 10 }}>
        <div className="lcd"><span style={{ fontSize: 11, color: '#9aa58a' }}>V DC</span><span className="v">{fmt(lectura)}</span><span>V</span></div>
        <table className="props" style={{ marginTop: 6 }}><tbody>
          <tr><td>Punta roja</td><td><select value={roja} onChange={(e) => setRoja(e.target.value as Punto)}>{Object.entries(PUNTOS).map(([k, n]) => <option key={k} value={k}>{ETIQUETA_TP[k]} · {n}</option>)}</select></td><td /></tr>
          <tr><td>Punta negra</td><td><select value={negra} onChange={(e) => setNegra(e.target.value as Punto)}>{Object.entries(PUNTOS).map(([k, n]) => <option key={k} value={k}>{ETIQUETA_TP[k]} · {n}</option>)}</select></td><td /></tr>
          <tr><td>Condición</td><td style={{ fontFamily: 'var(--sans)' }}>{condicion(llave, l)}</td><td /></tr>
        </tbody></table>
        <button className="tb" style={{ marginTop: 8, width: '100%', justifyContent: 'center' }} onClick={onRegistrar} disabled={terminado}>Registrar lectura actual (R)</button>
        <div className="hint" style={{ padding: '6px 0 0' }}>Para medir durante el arranque: mantén la barra espaciadora (START) y presiona R.</div>
      </div>
      <div className="ph" style={{ display: 'flex', justifyContent: 'space-between' }}>Hoja de mediciones
        <label style={{ textTransform: 'none', letterSpacing: 0, fontFamily: 'var(--sans)', fontWeight: 400, display: 'flex', gap: 5 }}><input type="checkbox" checked={verRef} onChange={() => setVerRef(!verRef)} />referencias</label>
      </div>
      <table className="sheet"><thead><tr><th>#</th><th>Puntos</th><th>Condición</th><th style={{ textAlign: 'right' }}>Lectura</th>{verRef && <th>Referencia</th>}<th /></tr></thead>
        <tbody>
          {p.registros.length === 0 && <tr><td colSpan={6} style={{ color: 'var(--mute)' }}>Aún no hay lecturas registradas.</td></tr>}
          {p.registros.map((r, i) => (
            <tr key={i}><td>{i + 1}</td><td className="mono">{ETIQUETA_TP[r.roja]} – {ETIQUETA_TP[r.negra]}</td><td>{r.condicion.replace(' · ', ', ')}</td><td className="n">{fmt(r.lectura)} V</td>
              {verRef && <td>{refPara(r)}</td>}<td><button className="x" title="Borrar" onClick={() => onBorrar(i)} disabled={terminado}>×</button></td></tr>
          ))}
        </tbody>
      </table>
      <div className="ph" style={{ marginTop: 8 }}>Diagnóstico · intento {Math.min(p.intentos + 1, 2)} de 2</div>
      {FALLAS.map((f) => (
        <label key={f.id} className="radio"><input type="radio" name="diag" disabled={terminado} checked={eleccion === f.id} onChange={() => setEleccion(f.id)} />{f.nombre}</label>
      ))}
      {!terminado && (
        <button className="submit" disabled={!eleccion || p.registros.length < 2} onClick={() => eleccion && onDiagnosticar(eleccion)}>
          {p.registros.length < 2 ? `Registra al menos 2 lecturas (llevas ${p.registros.length})` : !eleccion ? 'Elige un diagnóstico' : 'Enviar diagnóstico'}
        </button>
      )}
      {p.intentos === 1 && !terminado && <div className="aviso bad">Ese no es el diagnóstico. Revisa tus mediciones: te queda un intento.</div>}
      {terminado && (
        <div className={`aviso ${p.resultado === 'correcto' ? 'ok' : 'bad'}`}>
          <b>{p.resultado === 'correcto' ? '✓ Diagnóstico correcto' : '✗ Intentos agotados'}</b><br />
          Falla: {p.falla.nombre}.<br />{p.falla.explicacion}
        </div>
      )}
    </div>
  );
}
