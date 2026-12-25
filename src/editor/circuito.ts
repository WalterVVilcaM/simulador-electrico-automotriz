// Modelo y cálculo del editor de circuitos: cualquier circuito de corriente continua que armen los alumnos.
// Método: análisis nodal. Cada pieza se reduce a conductancias (y la batería a su equivalente de Norton);
// los cables unen bornes en un mismo nodo. Fusibles y relés se resuelven por iteración.

export type Tipo = 'bateria' | 'tierra' | 'fusible' | 'interruptor' | 'rele' | 'foco' | 'motor' | 'resistencia';
export type Rot = 0 | 90 | 180 | 270;

export interface Pieza {
  id: string;
  tipo: Tipo;
  x: number;
  y: number;
  rot: Rot;
  nombre: string;
  /** Valores editables: tensión, amperaje, potencia, resistencia, estado del interruptor o del fusible. */
  p: Record<string, number | boolean>;
}
export interface Borne { pieza: string; borne: string }
export interface Cable { id: string; a: Borne; b: Borne }
export interface Circuito { piezas: Pieza[]; cables: Cable[] }

interface DefPieza {
  nombre: string;
  prefijo: string;
  bornes: Record<string, [number, number]>;
  props: Record<string, number | boolean>;
  descripcion: string;
}

export const DEFS: Record<Tipo, DefPieza> = {
  bateria: { nombre: 'Batería', prefijo: 'G', bornes: { '+': [0, -40], '-': [0, 40] }, props: { tension: 12.6, rInt: 0.02 }, descripcion: 'Fuente de 12 V con resistencia interna' },
  tierra: { nombre: 'Masa (31)', prefijo: 'GND', bornes: { m: [0, -20] }, props: {}, descripcion: 'Referencia de 0 V: carrocería o chasis' },
  fusible: { nombre: 'Fusible', prefijo: 'F', bornes: { a: [-40, 0], b: [40, 0] }, props: { amperes: 10, fundido: false }, descripcion: 'Se abre si la corriente pasa su valor nominal' },
  interruptor: { nombre: 'Interruptor', prefijo: 'S', bornes: { a: [-40, 0], b: [40, 0] }, props: { cerrado: false }, descripcion: 'Doble clic para abrir o cerrar' },
  rele: { nombre: 'Relé 4 pines', prefijo: 'K', bornes: { '86': [-40, -20], '85': [-40, 20], '30': [40, -20], '87': [40, 20] }, props: { rBobina: 80 }, descripcion: 'Bobina 85–86; cierra 30–87 con más de 7 V' },
  foco: { nombre: 'Foco', prefijo: 'E', bornes: { a: [-40, 0], b: [40, 0] }, props: { watts: 55 }, descripcion: 'Lámpara incandescente (potencia a 12 V)' },
  motor: { nombre: 'Motor', prefijo: 'M', bornes: { a: [-40, 0], b: [40, 0] }, props: { watts: 120 }, descripcion: 'Motor de CC: ventilador, limpiaparabrisas, bomba' },
  resistencia: { nombre: 'Resistencia', prefijo: 'R', bornes: { a: [-40, 0], b: [40, 0] }, props: { ohms: 10 }, descripcion: 'Resistor fijo' },
};

const R_CERRADO = 0.002; // contactos e interruptores cerrados
const R_FUSIBLE = 0.005;
const V_CIERRE_RELE = 7;

export function posBorne(pz: Pieza, borne: string): [number, number] {
  const [dx, dy] = DEFS[pz.tipo].bornes[borne];
  const r = (pz.rot * Math.PI) / 180;
  const c = Math.round(Math.cos(r)), s = Math.round(Math.sin(r));
  return [pz.x + dx * c - dy * s, pz.y + dx * s + dy * c];
}

export const resistenciaCarga = (pz: Pieza) =>
  pz.tipo === 'resistencia' ? Math.max(0.01, Number(pz.p.ohms)) : (12 * 12) / Math.max(0.1, Number(pz.p.watts));

export interface Resultado {
  /** Tensión de cada borne respecto a masa ("pieza:borne" → V); null si el borne está aislado. */
  v: Map<string, number | null>;
  /** Tensión respecto a la referencia de su propia red, y número de red: para medir entre dos bornes sin masa. */
  vRel: Map<string, number>;
  red: Map<string, number>;
  /** Corriente que atraviesa cada pieza (A, positiva de a→b o de + a − por fuera de la batería). */
  i: Map<string, number>;
  /** Relés con la bobina energizada. */
  reles: Set<string>;
  /** Fusibles que se fundieron en este cálculo. */
  fundidos: string[];
  /** Avisos para el alumno: falta masa, cortocircuito, etc. */
  avisos: string[];
}

const clave = (b: Borne) => `${b.pieza}:${b.borne}`;

export function resolver(c: Circuito): Resultado {
  const piezas = new Map(c.piezas.map((p) => [p.id, p]));
  // 1) Nodos: unión de bornes por cables
  const padre = new Map<string, string>();
  const raiz = (k: string): string => { let r = k; while (padre.get(r) !== r) r = padre.get(r)!; padre.set(k, r); return r; };
  for (const p of c.piezas) for (const b of Object.keys(DEFS[p.tipo].bornes)) padre.set(`${p.id}:${b}`, `${p.id}:${b}`);
  for (const w of c.cables) {
    const a = clave(w.a), b = clave(w.b);
    if (!padre.has(a) || !padre.has(b)) continue;
    padre.set(raiz(a), raiz(b));
  }
  const nodoDe = (pz: string, b: string) => raiz(`${pz}:${b}`);

  // 2) Nodo de referencia: la masa; si no hay, el negativo de la primera batería
  const tierras = c.piezas.filter((p) => p.tipo === 'tierra');
  const avisos: string[] = [];
  const baterias = c.piezas.filter((p) => p.tipo === 'bateria');
  let ref: string | null = null;
  if (tierras.length) ref = nodoDe(tierras[0].id, 'm');
  else if (baterias.length) { ref = nodoDe(baterias[0].id, '-'); if (c.piezas.length > 1) avisos.push('No hay masa en el circuito: las tensiones se miden respecto al negativo de la batería.'); }
  for (const t of tierras.slice(1)) padre.set(raiz(nodoDe(t.id, 'm')), raiz(ref!)); // todas las masas son el mismo nodo
  if (ref) ref = raiz(ref);

  const fundidos = new Set(c.piezas.filter((p) => p.tipo === 'fusible' && p.p.fundido).map((p) => p.id));
  const reles = new Set<string>();
  let sol = new Map<string, number>();
  let compDe = new Map<string, number>();
  let compMasa: number | null = null;

  for (let iter = 0; iter < 12; iter++) {
    // Ramas: [nodoA, nodoB, conductancia, corrienteFuente(de B hacia A por dentro)]
    const ramas: { a: string; b: string; g: number; ifuente: number }[] = [];
    for (const p of c.piezas) {
      const n = (b: string) => nodoDe(p.id, b);
      switch (p.tipo) {
        case 'bateria': { const r = Math.max(1e-4, Number(p.p.rInt)); ramas.push({ a: n('+'), b: n('-'), g: 1 / r, ifuente: Number(p.p.tension) / r }); break; }
        case 'fusible': if (!fundidos.has(p.id)) ramas.push({ a: n('a'), b: n('b'), g: 1 / R_FUSIBLE, ifuente: 0 }); break;
        case 'interruptor': if (p.p.cerrado) ramas.push({ a: n('a'), b: n('b'), g: 1 / R_CERRADO, ifuente: 0 }); break;
        case 'rele':
          ramas.push({ a: n('86'), b: n('85'), g: 1 / Math.max(1, Number(p.p.rBobina)), ifuente: 0 });
          if (reles.has(p.id)) ramas.push({ a: n('30'), b: n('87'), g: 1 / R_CERRADO, ifuente: 0 });
          break;
        case 'foco': case 'motor': case 'resistencia': ramas.push({ a: n('a'), b: n('b'), g: 1 / resistenciaCarga(p), ifuente: 0 }); break;
      }
    }
    // Redes separadas: cada una se resuelve con su propia referencia (la masa, o el negativo de su batería).
    // Así una batería suelta o un circuito sin masa no aparenta un cortocircuito.
    const ady = new Map<string, string[]>();
    const todos = new Set<string>();
    for (const r of ramas) { todos.add(r.a); todos.add(r.b); ady.set(r.a, [...(ady.get(r.a) ?? []), r.b]); ady.set(r.b, [...(ady.get(r.b) ?? []), r.a]); }
    for (const p of c.piezas) for (const b of Object.keys(DEFS[p.tipo].bornes)) todos.add(nodoDe(p.id, b));
    compDe = new Map<string, number>();
    const refs: string[] = [];
    const negativos = new Set(baterias.map((b) => nodoDe(b.id, '-')));
    const orden = ref ? [ref, ...[...todos].filter((k) => k !== ref)] : [...todos];
    for (const inicio of orden) {
      if (compDe.has(inicio)) continue;
      const id = refs.length;
      const miembros = [inicio]; compDe.set(inicio, id);
      for (let k = 0; k < miembros.length; k++) for (const m of ady.get(miembros[k]) ?? []) if (!compDe.has(m)) { compDe.set(m, id); miembros.push(m); }
      refs.push(inicio === ref ? ref : miembros.find((m) => negativos.has(m)) ?? inicio);
    }
    compMasa = ref ? compDe.get(ref)! : null;
    const esRef = new Set(refs);
    const incog = [...todos].filter((k) => !esRef.has(k));
    const idx = new Map(incog.map((k, i) => [k, i]));
    const N = incog.length;
    const G = Array.from({ length: N }, () => new Float64Array(N));
    const I = new Float64Array(N);
    for (const r of ramas) {
      const ia = idx.get(r.a), ib = idx.get(r.b);
      if (ia !== undefined) { G[ia][ia] += r.g; I[ia] += r.ifuente; }
      if (ib !== undefined) { G[ib][ib] += r.g; I[ib] -= r.ifuente; }
      if (ia !== undefined && ib !== undefined) { G[ia][ib] -= r.g; G[ib][ia] -= r.g; }
    }
    const x = gauss(G, I);
    sol = new Map(incog.map((k, i) => [k, x[i]]));
    for (const k of refs) sol.set(k, 0);

    // Fusibles y relés
    const V = (pz: string, b: string) => sol.get(nodoDe(pz, b)) ?? 0;
    let cambio = false;
    for (const p of c.piezas) {
      if (p.tipo === 'fusible' && !fundidos.has(p.id) && Math.abs((V(p.id, 'a') - V(p.id, 'b')) / R_FUSIBLE) > Number(p.p.amperes)) { fundidos.add(p.id); cambio = true; }
      if (p.tipo === 'rele') {
        const vb = Math.abs(V(p.id, '86') - V(p.id, '85'));
        const debe = reles.has(p.id) ? vb > 3 : vb > V_CIERRE_RELE;
        if (debe !== reles.has(p.id)) { if (debe) reles.add(p.id); else reles.delete(p.id); cambio = true; }
      }
    }
    if (!cambio) break;
  }

  const v = new Map<string, number | null>();
  const vRel = new Map<string, number>();
  const red = new Map<string, number>();
  const i = new Map<string, number>();
  for (const p of c.piezas) {
    for (const b of Object.keys(DEFS[p.tipo].bornes)) {
      const n = nodoDe(p.id, b), k = `${p.id}:${b}`;
      vRel.set(k, sol.get(n) ?? 0);
      red.set(k, compDe.get(n) ?? -1);
      v.set(k, compMasa !== null && compDe.get(n) === compMasa ? sol.get(n) ?? 0 : null);
    }
    const V = (b: string) => sol.get(nodoDe(p.id, b)) ?? 0;
    switch (p.tipo) {
      case 'bateria': i.set(p.id, (Number(p.p.tension) - (V('+') - V('-'))) / Math.max(1e-4, Number(p.p.rInt))); break;
      case 'fusible': i.set(p.id, fundidos.has(p.id) ? 0 : (V('a') - V('b')) / R_FUSIBLE); break;
      case 'interruptor': i.set(p.id, p.p.cerrado ? (V('a') - V('b')) / R_CERRADO : 0); break;
      case 'rele': i.set(p.id, reles.has(p.id) ? (V('30') - V('87')) / R_CERRADO : 0); break;
      case 'foco': case 'motor': case 'resistencia': i.set(p.id, (V('a') - V('b')) / resistenciaCarga(p)); break;
      default: i.set(p.id, 0);
    }
  }
  for (const b of baterias) {
    const ib = i.get(b.id) ?? 0;
    if (tierras.length && compDe.get(nodoDe(b.id, '-')) !== compMasa) avisos.push(`${b.nombre} no tiene su negativo conectado a masa (31).`);
    if (ib > 200) avisos.push(`Cortocircuito: ${b.nombre} entrega ${Math.round(ib)} A. Revisa el cableado o agrega un fusible.`);
  }
  if (!baterias.length && c.piezas.length) avisos.push('Agrega una batería para alimentar el circuito.');
  for (const p of c.piezas) if (p.tipo === 'fusible' && p.p.fundido) avisos.push(`El fusible ${p.nombre} está fundido. Busca la causa antes de reponerlo.`);
  const nuevos = [...fundidos].filter((id) => !piezas.get(id)!.p.fundido);
  for (const id of nuevos) avisos.push(`Se fundió el fusible ${piezas.get(id)!.nombre}.`);
  return { v, vRel, red, i, reles, fundidos: nuevos, avisos };
}

/** Eliminación de Gauss con pivoteo parcial; filas sin pivote quedan en 0 V. */
function gauss(A: Float64Array[], b: Float64Array): Float64Array {
  const n = b.length;
  const M = A.map((f) => Float64Array.from(f));
  const y = Float64Array.from(b);
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let r = k + 1; r < n; r++) if (Math.abs(M[r][k]) > Math.abs(M[p][k])) p = r;
    if (Math.abs(M[p][k]) < 1e-12) continue;
    [M[k], M[p]] = [M[p], M[k]]; [y[k], y[p]] = [y[p], y[k]];
    for (let r = k + 1; r < n; r++) {
      const f = M[r][k] / M[k][k];
      if (!f) continue;
      for (let c = k; c < n; c++) M[r][c] -= f * M[k][c];
      y[r] -= f * y[k];
    }
  }
  const x = new Float64Array(n);
  for (let k = n - 1; k >= 0; k--) {
    if (Math.abs(M[k][k]) < 1e-12) { x[k] = 0; continue; }
    let s = y[k];
    for (let c = k + 1; c < n; c++) s -= M[k][c] * x[c];
    x[k] = s / M[k][k];
  }
  return x;
}

// ---------- utilidades para el editor ----------

/** Revisa un circuito leído de un archivo o del navegador: descarta piezas desconocidas y cables rotos. */
export function validarCircuito(g: unknown): Circuito {
  if (!g || typeof g !== 'object' || !Array.isArray((g as Circuito).piezas) || !Array.isArray((g as Circuito).cables)) throw new Error('el archivo no es un circuito del editor');
  const piezas: Pieza[] = [];
  for (const x of (g as Circuito).piezas) {
    if (!x || typeof x !== 'object' || !(x.tipo in DEFS) || typeof x.id !== 'string') continue;
    if (piezas.some((p) => p.id === x.id)) continue;
    const d = DEFS[x.tipo as Tipo];
    const p: Record<string, number | boolean> = { ...d.props };
    for (const [k, v] of Object.entries(d.props)) {
      const nv = x.p?.[k];
      if (typeof v === 'boolean' ? typeof nv === 'boolean' : typeof nv === 'number' && Number.isFinite(nv) && nv > 0) p[k] = nv;
    }
    const num = (n: unknown, def: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(2000, Math.max(0, n)) : def);
    piezas.push({ id: x.id, tipo: x.tipo, x: num(x.x, 200), y: num(x.y, 200), rot: ([0, 90, 180, 270].includes(x.rot) ? x.rot : 0) as Rot, nombre: typeof x.nombre === 'string' ? x.nombre.slice(0, 20) : d.prefijo, p });
  }
  const ok = (b: Borne) => { const pz = piezas.find((p) => p.id === b?.pieza); return !!pz && typeof b.borne === 'string' && b.borne in DEFS[pz.tipo].bornes; };
  const cables = (g as Circuito).cables.filter((w) => w && typeof w.id === 'string' && ok(w.a) && ok(w.b)).map((w) => ({ id: w.id, a: { pieza: w.a.pieza, borne: w.a.borne }, b: { pieza: w.b.pieza, borne: w.b.borne } }));
  if ((g as Circuito).piezas.length && !piezas.length) throw new Error('no trae ninguna pieza válida');
  return { piezas, cables };
}

export function nuevaPieza(tipo: Tipo, x: number, y: number, existentes: Pieza[]): Pieza {
  const d = DEFS[tipo];
  let n = 1;
  while (existentes.some((p) => p.nombre === `${d.prefijo}${n}`)) n++;
  return { id: `${tipo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, tipo, x, y, rot: 0, nombre: tipo === 'tierra' ? 'Masa' : `${d.prefijo}${n}`, p: { ...d.props } };
}

const pz = (id: string, tipo: Tipo, x: number, y: number, rot: Rot, nombre: string, p: Record<string, number | boolean> = {}): Pieza => ({ id, tipo, x, y, rot, nombre, p: { ...DEFS[tipo].props, ...p } });
const w = (id: string, a: string, b: string): Cable => { const [pa, ba] = a.split(':'); const [pb, bb] = b.split(':'); return { id, a: { pieza: pa, borne: ba }, b: { pieza: pb, borne: bb } }; };

export const EJEMPLOS: { nombre: string; circuito: Circuito }[] = [
  {
    nombre: 'Foco con fusible e interruptor',
    circuito: {
      piezas: [pz('b', 'bateria', 100, 300, 0, 'G1'), pz('f', 'fusible', 240, 160, 0, 'F1'), pz('s', 'interruptor', 400, 160, 0, 'S1'), pz('e', 'foco', 560, 300, 90, 'E1'), pz('t1', 'tierra', 100, 440, 0, 'Masa'), pz('t2', 'tierra', 560, 440, 0, 'Masa')],
      cables: [w('c1', 'b:+', 'f:a'), w('c2', 'f:b', 's:a'), w('c3', 's:b', 'e:a'), w('c4', 'e:b', 't2:m'), w('c5', 'b:-', 't1:m')],
    },
  },
  {
    nombre: 'Faros controlados por relé',
    circuito: {
      piezas: [pz('b', 'bateria', 100, 300, 0, 'G1'), pz('f1', 'fusible', 240, 160, 0, 'F1', { amperes: 5 }), pz('s', 'interruptor', 400, 160, 0, 'S1'), pz('k', 'rele', 600, 300, 0, 'K1'),
        pz('f2', 'fusible', 240, 80, 0, 'F2', { amperes: 15 }), pz('e1', 'foco', 760, 380, 90, 'E1'), pz('e2', 'foco', 860, 380, 90, 'E2'),
        pz('t1', 'tierra', 100, 440, 0, 'Masa'), pz('t2', 'tierra', 540, 420, 0, 'Masa'), pz('t3', 'tierra', 810, 520, 0, 'Masa')],
      cables: [w('c1', 'b:+', 'f1:a'), w('c2', 'f1:b', 's:a'), w('c3', 's:b', 'k:86'), w('c4', 'k:85', 't2:m'), w('c5', 'b:+', 'f2:a'), w('c6', 'f2:b', 'k:30'),
        w('c7', 'k:87', 'e1:a'), w('c8', 'k:87', 'e2:a'), w('c9', 'e1:b', 't3:m'), w('c10', 'e2:b', 't3:m'), w('c11', 'b:-', 't1:m')],
    },
  },
  {
    nombre: 'Resistencias en serie y en paralelo',
    circuito: {
      piezas: [pz('b', 'bateria', 100, 300, 0, 'G1'), pz('r1', 'resistencia', 260, 160, 0, 'R1', { ohms: 4 }), pz('r2', 'resistencia', 460, 160, 0, 'R2', { ohms: 6 }),
        pz('r3', 'resistencia', 460, 260, 0, 'R3', { ohms: 6 }), pz('t', 'tierra', 100, 440, 0, 'Masa'), pz('t2', 'tierra', 600, 360, 0, 'Masa')],
      cables: [w('c1', 'b:+', 'r1:a'), w('c2', 'r1:b', 'r2:a'), w('c3', 'r1:b', 'r3:a'), w('c4', 'r2:b', 't2:m'), w('c5', 'r3:b', 't2:m'), w('c6', 'b:-', 't:m')],
    },
  },
];
