import { describe, expect, it } from 'vitest';
import { EJEMPLOS, resolver, validarCircuito, type Circuito } from './circuito';

const ej = (n: number): Circuito => structuredClone(EJEMPLOS[n].circuito);
const pieza = (c: Circuito, id: string) => c.piezas.find((p) => p.id === id)!;

describe('editor: cálculo de circuitos', () => {
  it('foco apagado con el interruptor abierto; encendido al cerrarlo', () => {
    const c = ej(0);
    let r = resolver(c);
    expect(r.i.get('e')).toBeCloseTo(0, 6);
    expect(r.v.get('s:a')).toBeCloseTo(12.6, 1);
    expect(r.v.get('e:a')).toBeCloseTo(0, 6); // tras el interruptor abierto, el foco queda unido a masa por su filamento
    pieza(c, 's').p.cerrado = true;
    r = resolver(c);
    // 55 W a 12 V → 2,62 Ω → ~4,8 A
    expect(r.i.get('e')!).toBeGreaterThan(4.5);
    expect(r.i.get('e')!).toBeLessThan(5);
    expect(r.v.get('e:b')).toBeCloseTo(0, 3);
  });

  it('serie y paralelo: 4 Ω + (6 Ω ∥ 6 Ω) = 7 Ω', () => {
    const r = resolver(ej(2));
    const i = r.i.get('r1')!;
    expect(i).toBeCloseTo(12.6 / (7 + 0.02), 2);
    expect(r.i.get('r2')!).toBeCloseTo(i / 2, 3);
  });

  it('el relé cierra 30–87 sólo cuando se energiza la bobina', () => {
    const c = ej(1);
    let r = resolver(c);
    expect(r.reles.size).toBe(0);
    expect(r.i.get('e1')).toBeCloseTo(0, 6);
    pieza(c, 's').p.cerrado = true;
    r = resolver(c);
    expect(r.reles.has('k')).toBe(true);
    expect(r.i.get('e1')!).toBeGreaterThan(4);
    expect(r.i.get('f2')!).toBeCloseTo(r.i.get('e1')! + r.i.get('e2')!, 2);
  });

  it('un cortocircuito funde el fusible', () => {
    const c = ej(0);
    pieza(c, 's').p.cerrado = true;
    c.cables.push({ id: 'corto', a: { pieza: 's', borne: 'b' }, b: { pieza: 't2', borne: 'm' } });
    const r = resolver(c);
    expect(r.fundidos).toContain('f');
    expect(r.i.get('e')).toBeCloseTo(0, 6);
  });

  it('sin fusible, un corto avisa al alumno', () => {
    const c: Circuito = { piezas: [ej(0).piezas[0], ej(0).piezas[4]], cables: [{ id: 'x', a: { pieza: 'b', borne: '+' }, b: { pieza: 't1', borne: 'm' } }, { id: 'y', a: { pieza: 'b', borne: '-' }, b: { pieza: 't1', borne: 'm' } }] };
    const r = resolver(c);
    expect(r.avisos.some((a) => a.startsWith('Cortocircuito'))).toBe(true);
  });

  it('un circuito vacío o sin batería no truena', () => {
    expect(resolver({ piezas: [], cables: [] }).avisos).toEqual([]);
    const c = ej(2); c.piezas = c.piezas.filter((p) => p.tipo !== 'bateria');
    expect(() => resolver(c)).not.toThrow();
  });

  it('un archivo dañado no rompe el editor', () => {
    expect(() => validarCircuito({ hola: 1 })).toThrow();
    const c = validarCircuito({ piezas: [{ id: 'a', tipo: 'nave', x: 0, y: 0 }, { id: 'b', tipo: 'foco', x: 'x', p: { watts: -5 } }], cables: [{ id: 'w', a: { pieza: 'b', borne: 'zz' }, b: { pieza: 'b', borne: 'a' } }, null] });
    expect(c.piezas.map((p) => p.id)).toEqual(['b']);
    expect(c.piezas[0].p.watts).toBe(55);
    expect(c.cables).toEqual([]);
    expect(() => resolver(c)).not.toThrow();
  });

  it('una batería sin cablear no aparenta un cortocircuito', () => {
    const c: Circuito = { piezas: [ej(0).piezas[0], ej(0).piezas[4]], cables: [] };
    const r = resolver(c);
    expect(r.i.get('b')).toBeCloseTo(0, 6);
    expect(r.avisos.some((a) => a.startsWith('Cortocircuito'))).toBe(false);
    expect(r.avisos.some((a) => a.includes('no tiene su negativo conectado a masa'))).toBe(true);
  });

  it('un circuito sin masa funciona con su propia batería y se mide entre sus bornes', () => {
    const c = ej(0);
    pieza(c, 's').p.cerrado = true;
    c.cables = c.cables.filter((w) => w.id !== 'c5'); // el negativo de la batería ya no va a masa
    c.cables = c.cables.map((w) => (w.id === 'c4' ? { ...w, b: { pieza: 'b', borne: '-' } } : w)); // el foco regresa directo al negativo
    const r = resolver(c);
    expect(r.i.get('e')!).toBeGreaterThan(4.5);
    expect(r.v.get('e:a')).toBeNull(); // sin masa no hay tensión "a masa"
    expect(r.red.get('e:a')).toBe(r.red.get('b:-'));
    expect(r.vRel.get('e:a')! - r.vRel.get('b:-')!).toBeGreaterThan(12);
  });
});
