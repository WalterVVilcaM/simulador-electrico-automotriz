import type { Lecturas } from './model';

export const CANALES = ['t', 'vBat', 'iArr', 'rpm', 'iBat', 'iAlt', 'soc'] as const;
export type Canal = (typeof CANALES)[number];

// Guarda una muestra por milisegundo de los últimos `capacidad` segundos.
export class Historial {
  cap: number;
  n = 0;
  inicio = 0;
  datos: Record<Canal, Float64Array>;

  constructor(segundos = 60) {
    this.cap = Math.round(segundos * 1000);
    this.datos = Object.fromEntries(CANALES.map((c) => [c, new Float64Array(this.cap)])) as Record<Canal, Float64Array>;
  }

  agregar(l: Lecturas) {
    const i = (this.inicio + this.n) % this.cap;
    for (const c of CANALES) this.datos[c][i] = l[c as keyof Lecturas] as number;
    if (this.n < this.cap) this.n++;
    else this.inicio = (this.inicio + 1) % this.cap;
  }

  limpiar() { this.n = 0; this.inicio = 0; }

  // Devuelve los últimos `segundos`, cada `paso` muestras.
  ventana(segundos: number, paso = 1): Record<Canal, number[]> {
    const cuantos = Math.min(this.n, Math.round(segundos * 1000));
    const out = Object.fromEntries(CANALES.map((c) => [c, [] as number[]])) as Record<Canal, number[]>;
    for (let k = this.n - cuantos; k < this.n; k += paso) {
      const i = (this.inicio + k) % this.cap;
      for (const c of CANALES) out[c].push(this.datos[c][i]);
    }
    return out;
  }

  csv(): string {
    const w = this.ventana(this.n / 1000);
    const enc = 't_s;v_bateria_V;i_arranque_A;rpm_motor;i_bateria_A;i_alternador_A;soc_pct';
    const filas = w.t.map((_, k) =>
      [w.t[k].toFixed(3), w.vBat[k].toFixed(3), w.iArr[k].toFixed(2), w.rpm[k].toFixed(0), w.iBat[k].toFixed(2), w.iAlt[k].toFixed(2), (w.soc[k] * 100).toFixed(2)]
        .join(';').replace(/\./g, ','));
    return [enc, ...filas].join('\n');
  }
}
