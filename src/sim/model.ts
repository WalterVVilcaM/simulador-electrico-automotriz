// Modelo del sistema eléctrico de 12 V: batería, motor de arranque, motor de combustión,
// alternador con regulador, cableado y consumidores resistivos.
// Unidades SI en todo el modelo (V, A, Ω, s, rad/s). Las rpm solo se usan para mostrar.

export type Llave = 'OFF' | 'ACC' | 'ON' | 'START';

export type CargaId = 'luces' | 'ventilador' | 'desempanador' | 'limpia';

export interface Escenario {
  nombre: string;
  bateria: { capacidadAh: number; soc: number; tempC: number; rInt25: number; cca: number };
  arranque: { R: number; L: number; K: number; J: number; B: number; N: number; potenciaKW: number };
  motor: { torqueMedio: number; torqueCompresion: number; rpmRalenti: number; rpmMinEncendido: number; tiempoEncendido: number };
  alternador: { iMax: number; vReg: number; relacionPolea: number };
  cables: { rPositivo: number; rMasa: number; rContactos: number };
  cargas: Record<CargaId, { nombre: string; potenciaW: number; encendida: boolean }>;
  consumoFijoA: number;
}

export const escenarioBase = (): Escenario => ({
  nombre: 'Compacto gasolina 12 V',
  bateria: { capacidadAh: 60, soc: 0.85, tempC: 20, rInt25: 0.012, cca: 540 },
  arranque: { R: 0.044, L: 1e-4, K: 0.011, J: 0.0008, B: 2e-4, N: 15, potenciaKW: 1.2 },
  motor: { torqueMedio: 18, torqueCompresion: 13, rpmRalenti: 800, rpmMinEncendido: 150, tiempoEncendido: 0.8 },
  alternador: { iMax: 90, vReg: 14.2, relacionPolea: 2.5 },
  cables: { rPositivo: 0.0018, rMasa: 0.001, rContactos: 0.0005 },
  cargas: {
    luces: { nombre: 'Luces bajas', potenciaW: 110, encendida: false },
    ventilador: { nombre: 'Ventilador de cabina', potenciaW: 180, encendida: false },
    desempanador: { nombre: 'Desempañador trasero', potenciaW: 150, encendida: false },
    limpia: { nombre: 'Limpiaparabrisas', potenciaW: 60, encendida: false },
  },
  consumoFijoA: 0.6,
});

// Tensión en vacío de la batería según estado de carga (12,6 V llena, 12,2 V al 50 %).
export const tensionVacio = (soc: number) => 11.8 + 0.8 * Math.min(1, Math.max(0, soc));

// La resistencia interna sube con el frío y con la descarga.
export const resistenciaInterna = (r25: number, soc: number, tempC: number) =>
  r25 * (1 + 0.02 * Math.max(0, 25 - tempC)) * (1 + 0.5 * (1 - soc) ** 2);

// Al cargarse, la batería acepta corriente con más dificultad (polarización): resistencia efectiva mayor.
const FACTOR_R_CARGA = 4;

// Tensión en bornes resolviendo batería + consumidores + arranque + alternador.
function tensionBus(voc: number, rint: number, g: number, iArr: number, iAlt: number) {
  let r = rint;
  let v = (voc - r * (iArr - iAlt)) / (1 + r * g);
  if (iArr + v * g - iAlt < 0) {
    r = rint * FACTOR_R_CARGA;
    v = (voc - r * (iArr - iAlt)) / (1 + r * g);
  }
  return v;
}

const V_NOMINAL_CARGA = 13.5; // tensión a la que se especifica la potencia de un consumidor

export interface Estado {
  t: number;
  iArr: number; // corriente del motor de arranque (A)
  wMotor: number; // velocidad del motor de combustión (rad/s)
  thetaMotor: number; // ángulo del cigüeñal (rad)
  soc: number;
  iAlt: number; // corriente entregada por el alternador (A)
  enMarcha: boolean;
  tAcumEncendido: number;
  tDesdeArranque: number;
}

export interface Lecturas {
  t: number;
  vBat: number; // tensión en bornes de batería (borne 30)
  iBat: number; // positiva = la batería entrega corriente
  v15: number;
  iArr: number;
  iCargas: number;
  iAlt: number;
  rpm: number;
  soc: number;
  vBorne30Arranque: number; // potencial del borne 30 del motor de arranque respecto al negativo de batería
  vBloque: number; // potencial del bloque del motor respecto al negativo de batería
  vBorneMotor: number; // borne del motor de arranque, después de los contactos del solenoide
  enMarcha: boolean;
  arrancando: boolean;
}

export class Simulador {
  esc: Escenario;
  llave: Llave = 'OFF';
  s: Estado;
  lect!: Lecturas;

  constructor(esc: Escenario) {
    this.esc = esc;
    this.s = { t: 0, iArr: 0, wMotor: 0, thetaMotor: 0, soc: esc.bateria.soc, iAlt: 0, enMarcha: false, tAcumEncendido: 0, tDesdeArranque: 0 };
    this.lect = this.calcularLecturas();
  }

  conductanciaCargas(): number {
    if (this.llave === 'OFF') return 0;
    let g = 0;
    for (const c of Object.values(this.esc.cargas)) if (c.encendida) g += c.potenciaW / V_NOMINAL_CARGA ** 2;
    g += this.esc.consumoFijoA / 12.6;
    return g;
  }

  private arranqueAcoplado() {
    return this.llave === 'START' && !this.s.enMarcha;
  }

  // Avanza dt segundos. La corriente del arranque se integra de forma implícita (es la parte rápida).
  paso(dt: number) {
    const { esc, s } = this;
    const b = esc.bateria, a = esc.arranque, m = esc.motor, al = esc.alternador, c = esc.cables;
    const voc = tensionVacio(s.soc);
    const rint = resistenciaInterna(b.rInt25, s.soc, b.tempC);
    const g = this.conductanciaCargas();
    const den = 1 + rint * g;

    if (this.arranqueAcoplado()) {
      const wArr = a.N * s.wMotor;
      // Tensión en el arranque = aV - bV * i
      const aV = (voc + rint * s.iAlt) / den;
      const bV = rint / den + c.rPositivo + c.rMasa + (c.rContactos ?? 0);
      s.iArr = (s.iArr + (dt / a.L) * (aV - a.K * wArr)) / (1 + (dt * (bV + a.R)) / a.L);
      const tCarga = (m.torqueMedio + m.torqueCompresion * Math.sin(2 * s.thetaMotor)) / a.N;
      const dw = (a.K * s.iArr - a.B * wArr - tCarga) / a.J;
      const wArrNueva = Math.max(0, wArr + dw * dt);
      s.wMotor = wArrNueva / a.N;
      const rpm = (s.wMotor * 60) / (2 * Math.PI);
      if (rpm > m.rpmMinEncendido) s.tAcumEncendido += dt;
      if (s.tAcumEncendido >= m.tiempoEncendido && this.llave !== 'OFF') {
        s.enMarcha = true;
        s.tDesdeArranque = 0;
      }
    } else {
      s.iArr = s.iArr * Math.exp(-dt / 0.002);
      if (s.iArr < 1e-3) s.iArr = 0;
      if (s.enMarcha && (this.llave === 'ON' || this.llave === 'START')) {
        s.tDesdeArranque += dt;
        const objetivo = m.rpmRalenti + 400 * Math.exp(-s.tDesdeArranque / 0.8);
        const wObj = (objetivo * 2 * Math.PI) / 60;
        s.wMotor += ((wObj - s.wMotor) * dt) / 0.25;
      } else {
        s.enMarcha = false;
        s.tAcumEncendido = 0;
        s.wMotor = Math.max(0, s.wMotor - ((5 + 0.02 * s.wMotor) / 0.15) * dt);
      }
    }
    s.thetaMotor += s.wMotor * dt;

    // Alternador: entrega la corriente que mantiene vReg, limitada por las rpm.
    if (s.enMarcha) {
      const rpmAlt = ((s.wMotor * 60) / (2 * Math.PI)) * al.relacionPolea;
      const iMax = rpmAlt > 1000 ? al.iMax * (1 - Math.exp(-(rpmAlt - 1000) / 1500)) : 0;
      const rc = rint * FACTOR_R_CARGA;
      const iReq = (al.vReg * (1 + rc * g) - voc) / rc + s.iArr;
      const iObj = Math.min(iMax, Math.max(0, iReq));
      s.iAlt += ((iObj - s.iAlt) * dt) / 0.15;
    } else {
      s.iAlt += ((0 - s.iAlt) * dt) / 0.05;
    }

    const vBat = tensionBus(voc, rint, g, s.iArr, s.iAlt);
    const iBat = s.iArr + vBat * g - s.iAlt;
    s.soc = Math.min(1, Math.max(0, s.soc - (iBat * dt) / (3600 * b.capacidadAh)));
    s.t += dt;
  }

  calcularLecturas(): Lecturas {
    const { esc, s } = this;
    const voc = tensionVacio(s.soc);
    const rint = resistenciaInterna(esc.bateria.rInt25, s.soc, esc.bateria.tempC);
    const g = this.conductanciaCargas();
    const vBat = tensionBus(voc, rint, g, s.iArr, s.iAlt);
    const iCargas = vBat * g;
    return {
      t: s.t,
      vBat,
      iBat: s.iArr + iCargas - s.iAlt,
      v15: this.llave === 'OFF' ? 0 : vBat - 0.008 * iCargas,
      iArr: s.iArr,
      iCargas,
      iAlt: s.iAlt,
      rpm: (s.wMotor * 60) / (2 * Math.PI),
      soc: s.soc,
      vBorne30Arranque: vBat - esc.cables.rPositivo * s.iArr,
      vBloque: esc.cables.rMasa * s.iArr,
      // Con K1 abierto el borne del motor queda unido a masa a través del devanado.
      vBorneMotor: this.arranqueAcoplado() ? vBat - (esc.cables.rPositivo + (esc.cables.rContactos ?? 0)) * s.iArr : esc.cables.rMasa * s.iArr,
      enMarcha: s.enMarcha,
      arrancando: this.arranqueAcoplado(),
    };
  }

  avanzar(segundos: number, dt = 2e-5) {
    const n = Math.max(1, Math.round(segundos / dt));
    for (let k = 0; k < n; k++) this.paso(dt);
    this.lect = this.calcularLecturas();
    return this.lect;
  }
}

export const ETIQUETA_TP: Record<string, string> = { 'bat+': 'TP1', 'arr30': 'TP2', 'bat-': 'TP3', 'bloque': 'TP4', 'b15': 'TP5', 'mot': 'TP6' };

// Puntos de prueba para el multímetro: potencial respecto al negativo de batería.
export const PUNTOS = {
  'bat+': 'Borne + de batería (30)',
  'bat-': 'Borne − de batería (31)',
  'arr30': 'Borne 30 del arranque',
  'mot': 'Borne del motor (tras K1)',
  'bloque': 'Bloque del motor',
  'b15': 'Borne 15 (tras la llave)',
} as const;
export type Punto = keyof typeof PUNTOS;

export const potencial = (l: Lecturas, p: Punto): number => {
  switch (p) {
    case 'bat+': return l.vBat;
    case 'bat-': return 0;
    case 'arr30': return l.vBorne30Arranque;
    case 'mot': return l.vBorneMotor;
    case 'bloque': return l.vBloque;
    case 'b15': return l.v15;
  }
};
