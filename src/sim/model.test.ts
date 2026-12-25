import { describe, it, expect } from 'vitest';
import { Simulador, escenarioBase, tensionVacio } from './model';

function pruebaArranque(mod?: (e: ReturnType<typeof escenarioBase>) => void) {
  const e = escenarioBase();
  e.bateria.soc = 1;
  mod?.(e);
  const sim = new Simulador(e);
  sim.llave = 'ON';
  sim.avanzar(0.5);
  sim.llave = 'START';
  let vMin = 99, iPico = 0, t = 0;
  while (!sim.s.enMarcha && t < 5) {
    const l = sim.avanzar(0.001);
    vMin = Math.min(vMin, l.vBat); iPico = Math.max(iPico, l.iArr); t += 0.001;
  }
  sim.llave = 'ON';
  const tArranque = t;
  sim.avanzar(6);
  return { sim, vMin, iPico, tArranque };
}

describe('batería en reposo', () => {
  it('sigue la tabla de tensión según carga', () => {
    expect(tensionVacio(1)).toBeCloseTo(12.6, 2);
    expect(tensionVacio(0.5)).toBeCloseTo(12.2, 2);
    const sim = new Simulador(escenarioBase());
    expect(Math.abs(sim.avanzar(0.1).vBat - tensionVacio(0.85))).toBeLessThan(0.1);
  });
});

describe('arranque con batería sana', () => {
  const r = pruebaArranque();
  it('no baja de 9,6 V', () => expect(r.vMin).toBeGreaterThan(9.6));
  it('corriente pico entre 150 y 300 A', () => { expect(r.iPico).toBeGreaterThan(150); expect(r.iPico).toBeLessThan(300); });
  it('el motor arranca en menos de 3 s', () => expect(r.tArranque).toBeLessThan(3));
  it('el alternador regula entre 13,8 y 14,7 V', () => {
    expect(r.sim.lect.vBat).toBeGreaterThan(13.8);
    expect(r.sim.lect.vBat).toBeLessThan(14.7);
  });
});

describe('arranque con batería débil en frío', () => {
  const r = pruebaArranque((e) => { e.bateria.soc = 0.6; e.bateria.tempC = -10; });
  it('cae por debajo de 9,6 V', () => expect(r.vMin).toBeLessThan(9.6));
});

describe('balance de energía', () => {
  it('la carga de la batería baja según la corriente consumida', () => {
    const e = escenarioBase();
    e.cargas.luces.encendida = true;
    const sim = new Simulador(e);
    sim.llave = 'ON';
    const soc0 = sim.s.soc;
    const l = sim.avanzar(60, 1e-3);
    const esperado = (l.iBat * 60) / (3600 * e.bateria.capacidadAh);
    expect(Math.abs(soc0 - sim.s.soc - esperado) / esperado).toBeLessThan(0.005);
  });
});
