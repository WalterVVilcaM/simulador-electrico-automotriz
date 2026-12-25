import type { Escenario } from './model';

export interface Falla {
  id: string;
  nombre: string; // opción de diagnóstico
  sintoma: string; // lo que dice el cliente
  aplicar: (e: Escenario) => void;
  explicacion: string; // qué medición la delata
}

export const FALLAS: Falla[] = [
  {
    id: 'bateria-descargada', nombre: 'Batería descargada',
    sintoma: 'Dejé las luces prendidas toda la noche y en la mañana el auto casi no arrancó.',
    aplicar: (e) => { e.bateria.soc = 0.3; },
    explicacion: 'En reposo la batería marca cerca de 12,0 V (lo normal con carga completa es 12,6 V) y durante el arranque cae muy por debajo de 9,6 V. Las caídas en cables y masa son normales.',
  },
  {
    id: 'bateria-sulfatada', nombre: 'Batería sulfatada (al final de su vida útil)',
    sintoma: 'La batería tiene 5 años. En reposo parece bien, pero arranca cada vez más lento.',
    aplicar: (e) => { e.bateria.rInt25 *= 4; e.bateria.capacidadAh *= 0.5; e.bateria.soc = 0.95; },
    explicacion: 'En reposo la tensión es buena (cerca de 12,6 V), pero al arrancar cae bajo 9,6 V aunque los cables y la masa estén bien: la resistencia interna de la batería es alta.',
  },
  {
    id: 'borne-positivo', nombre: 'Borne o cable positivo con alta resistencia',
    sintoma: 'A veces solo se escucha un clic; otras veces arranca, pero lento.',
    aplicar: (e) => { e.cables.rPositivo += 0.012; },
    explicacion: 'La caída de tensión entre el borne + de la batería (TP1) y el borne 30 del arranque (TP2) durante el arranque supera 0,5 V. La batería y la masa están bien.',
  },
  {
    id: 'masa-motor', nombre: 'Cable de masa con alta resistencia',
    sintoma: 'Arranca lento, sobre todo en las mañanas. Ya cargué la batería y sigue igual.',
    aplicar: (e) => { e.cables.rMasa += 0.01; },
    explicacion: 'La caída de tensión entre el bloque del motor (TP4) y el borne − de la batería (TP3) durante el arranque supera 0,3 V. El lado positivo está bien.',
  },
  {
    id: 'contactos-solenoide', nombre: 'Contactos del solenoide gastados',
    sintoma: 'Al girar la llave suena un clic fuerte y el motor gira muy despacio.',
    aplicar: (e) => { e.cables.rContactos = 0.02; },
    explicacion: 'La tensión cae entre el borne 30 del arranque (TP2) y el borne del motor (TP6) durante el arranque: la corriente atraviesa unos contactos gastados dentro del solenoide.',
  },
  {
    id: 'regulador-alto', nombre: 'Regulador de tensión averiado (sobrecarga)',
    sintoma: 'Se me funden los focos seguido y la batería huele a ácido.',
    aplicar: (e) => { e.alternador.vReg = 15.6; },
    explicacion: 'Con el motor en marcha la tensión en la batería supera 14,7 V. El rango normal del regulador es de 13,8 a 14,7 V.',
  },
  {
    id: 'diodo-alternador', nombre: 'Alternador con diodo abierto (carga insuficiente)',
    sintoma: 'Uso el auto a diario, pero la batería se descarga. De noche, con todo prendido, las luces se ven débiles.',
    aplicar: (e) => { e.alternador.iMax *= 0.3; },
    explicacion: 'Con el motor en marcha y varios consumidores encendidos, la tensión no llega a 13,8 V y la batería sigue entregando corriente en lugar de recibirla.',
  },
];

export const fallaPorId = (id: string) => FALLAS.find((f) => f.id === id);
