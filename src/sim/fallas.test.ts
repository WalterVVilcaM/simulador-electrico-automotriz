import { describe, it, expect } from 'vitest';
import { Simulador, escenarioBase, potencial } from './model';
import { FALLAS, fallaPorId } from './fallas';

// Arranca el motor con la falla y mide en el punto más bajo del arranque.
function medir(id?: string, cargas = false) {
  const e = escenarioBase();
  if (cargas) { e.cargas.luces.encendida = true; e.cargas.ventilador.encendida = true; e.cargas.desempanador.encendida = true; }
  if (id) fallaPorId(id)!.aplicar(e);
  const sim = new Simulador(e);
  const reposo = sim.avanzar(0.2).vBat;
  sim.llave = 'ON'; sim.avanzar(0.3);
  sim.llave = 'START';
  let peor = sim.lect, t = 0;
  while (!sim.s.enMarcha && t < 6) { const l = sim.avanzar(0.001); if (t > 0.3 && l.vBat < peor.vBat) peor = l; t += 0.001; }
  sim.llave = 'ON';
  const marcha = sim.avanzar(8);
  const caida = (a: Parameters<typeof potencial>[1], b: Parameters<typeof potencial>[1]) => potencial(peor, a) - potencial(peor, b);
  return { reposo, vArr: peor.vBat, pos: caida('bat+', 'arr30'), masa: caida('bloque', 'bat-'), sol: caida('arr30', 'mot'), marcha, arranco: sim.s.enMarcha };
}

describe('sin falla, todo dentro de los valores de taller', () => {
  const r = medir();
  it('caídas normales', () => { expect(r.pos).toBeLessThan(0.5); expect(r.masa).toBeLessThan(0.3); expect(r.sol).toBeLessThan(0.2); });
  it('arranca', () => expect(r.arranco).toBe(true));
  it('una batería sana no baja de 9,6 V al arrancar', () => expect(r.vArr).toBeGreaterThan(9.6));
});

describe('cada falla deja una huella medible', () => {
  it('batería descargada: reposo bajo y arranque bajo 9,6 V', () => { const r = medir('bateria-descargada'); expect(r.reposo).toBeLessThan(12.15); expect(r.vArr).toBeLessThan(9.6); });
  it('batería sulfatada: reposo bien, arranque bajo 9,6 V', () => { const r = medir('bateria-sulfatada'); expect(r.reposo).toBeGreaterThan(12.4); expect(r.vArr).toBeLessThan(9.6); expect(r.masa).toBeLessThan(0.3); });
  it('borne positivo: caída lado positivo > 0,5 V', () => { const r = medir('borne-positivo'); expect(r.pos).toBeGreaterThan(0.5); expect(r.masa).toBeLessThan(0.3); });
  it('masa: caída lado masa > 0,3 V', () => { const r = medir('masa-motor'); expect(r.masa).toBeGreaterThan(0.3); expect(r.pos).toBeLessThan(0.5); });
  it('contactos del solenoide: caída TP2–TP6', () => { const r = medir('contactos-solenoide'); expect(r.sol).toBeGreaterThan(0.5); });
  it('regulador alto: más de 14,7 V en marcha', () => { const r = medir('regulador-alto'); expect(r.marcha.vBat).toBeGreaterThan(14.7); });
  it('diodo abierto: bajo 13,8 V con cargas y batería entregando', () => { const r = medir('diodo-alternador', true); expect(r.marcha.vBat).toBeLessThan(13.8); expect(r.marcha.iBat).toBeGreaterThan(0); });
  it('hay 7 fallas con síntoma y explicación', () => { expect(FALLAS).toHaveLength(7); for (const f of FALLAS) { expect(f.sintoma.length).toBeGreaterThan(10); expect(f.explicacion.length).toBeGreaterThan(10); } });
});
