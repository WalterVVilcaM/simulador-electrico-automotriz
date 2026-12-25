# Requerimientos del simulador de sistema eléctrico para motor

Dec 15, 2026 · @Walter Vilca

## Resumen y supuestos

El simulador es una herramienta de aula para alumnos de **sistemas automotrices**. Se construye en **TypeScript** como **aplicación web** que se abre desde el navegador, y empieza por el **sistema eléctrico de 12 V del vehículo**: batería, motor de arranque, alternador, cableado y cargas. En una etapa posterior se añade el **sistema de tracción de un vehículo eléctrico**.

El objetivo didáctico es que el alumno vea qué pasa con tensiones y corrientes cuando arranca el motor, cuando carga el alternador o cuando hay una falla, y que practique el diagnóstico con un multímetro virtual.

Supuestos (se confirman en Preguntas abiertas):

- **Uso:** clases de sistemas automotrices, con el profesor proyectando y los alumnos practicando en las computadoras del laboratorio. Confirmado.
- **Alumnos:** nivel técnico, conocen la ley de Ohm y el circuito eléctrico del auto, pero no ecuaciones diferenciales. La matemática queda dentro del simulador.
- **Vehículo de referencia:** auto de gasolina con sistema de 12 V. Camiones de 24 V se pueden configurar cambiando parámetros.
- **Precisión:** suficiente para que los valores se parezcan a los que el alumno medirá en el taller (por ejemplo, la caída de tensión al arrancar), no para diseñar componentes.

## Alcance

El simulador reproduce el sistema eléctrico del vehículo en el tiempo: cómo se reparten tensión y corriente entre batería, motor de arranque, alternador y cargas. No modela la electrónica de control del motor ni las redes de comunicación.

### Qué simula

| Área | Qué simula | Versión |
| --- | --- | --- |
| Batería 12 V | Estado de carga, resistencia interna, efecto del frío, tensión en reposo y bajo carga | 1 |
| Motor de arranque | Motor DC con piñón que mueve el motor de combustión; corriente pico, caída de tensión y rpm de arranque | 1 |
| Alternador y regulador | Corriente de carga según las rpm del motor, regulación de tensión (13,8 a 14,7 V) | 1 |
| Cableado | Resistencia de cables, bornes y masa; caída de tensión en cada tramo | 1 |
| Cargas | Luces, ventilador, limpiaparabrisas, desempañador; balance de corriente con el motor encendido o apagado | 1 |
| Mediciones | Multímetro virtual en cualquier punto del circuito, gráficas en el tiempo, exportar CSV | 1 |
| Fallas | Batería descargada o sulfatada, borne flojo, masa defectuosa, regulador averiado, diodo del alternador abierto | 2 |
| Modo práctica | El profesor oculta una falla y el alumno la diagnostica midiendo | 2 |
| Vehículo eléctrico | Batería de alta tensión, inversor (como fuente promedio), motor de imanes permanentes, frenado regenerativo, consumo en un recorrido simple | 3 |

### Qué no simula (fuera de alcance)

- Electrónica de control: ECU, inyección, encendido electrónico y sensores.
- Redes de comunicación (CAN, LIN) y diagnóstico OBD.
- El cableado completo de una marca o modelo real de auto.
- Conmutación de transistores en el inversor (PWM a nivel de interruptor).
- Modelo térmico detallado y campos magnéticos dentro de los motores.
- Conexión con hardware real o equipos de taller.

## Lenguaje y stack

El simulador se hace por completo en **TypeScript** y corre dentro del navegador. Así se puede lograr la interfaz de los bocetos (esquema interactivo, osciloscopio, paneles), no necesita servidor y funciona sin internet una vez abierto. El sistema de ecuaciones es pequeño, así que el navegador lo resuelve sin problema.

| Capa | Herramienta | Para qué |
| --- | --- | --- |
| Lenguaje | TypeScript | JavaScript con tipos: detecta errores antes de ejecutar |
| Interfaz | React | Menús, barras de herramientas, paneles y tablas |
| Esquema | SVG | Dibujar el circuito y marcar la corriente en vivo |
| Osciloscopio | uPlot | Gráficas rápidas de series de tiempo con varios canales |
| Cálculo | Integrador implícito propio en un Web Worker | Resolver las ecuaciones sin congelar la pantalla |
| Tipografía | IBM Plex Sans y Plex Mono | Interfaz técnica y lecturas numéricas legibles |
| Escenarios | Archivos JSON | Guardar y compartir prácticas y casos |
| Construcción y pruebas | Vite y Vitest | Empaquetar la app y verificar los modelos |

### Alternativas consideradas

| Opción | A favor | En contra |
| --- | --- | --- |
| Python con Streamlit | Muy rápido de programar, buenas librerías numéricas | Interfaz limitada, no logra el diseño de los bocetos, necesita servidor |
| Núcleo en Python con frontend web | Logra el diseño y conserva SciPy | Dos lenguajes, más trabajo y necesita servidor |
| MATLAB / Simulink | Estándar en ingeniería | Licencia de pago, difícil de dar a los alumnos |
| Modelica (OpenModelica) | Modelado físico muy preciso | Interfaz poco amigable para el aula |

## Dónde correrá

El simulador se publica como **página web estática**: los alumnos la abren con un enlace y todo el cálculo ocurre en su propia computadora. No hay servidor que mantener ni costo.

| Opción | Ventaja | Uso |
| --- | --- | --- |
| GitHub Pages | Gratis, un enlace para todo el curso | Principal, desde la Fase 1 |
| Instalable sin internet (PWA) | Tras abrirla una vez, funciona sin conexión y se puede fijar como app | Para laboratorios con internet inestable |
| Copia local en la computadora del profesor | Funciona sin internet desde el primer día | Respaldo para proyectar en clase |

Requisitos mínimos: navegador actualizado (Chrome, Edge o Firefox) y pantalla de 1366 × 768 o mayor. Una simulación de 10 segundos debería tardar menos de 2 segundos.

## Cómo se construirá

El simulador separa la interfaz del cálculo: la interfaz solo recoge parámetros y muestra resultados, y el núcleo de simulación no sabe nada de pantallas. Así el núcleo se puede probar solo y reutilizar con otra interfaz más adelante.

*Diagram: El núcleo resuelve todo el circuito dentro del navegador (arquitectura · interfaz, núcleo de simulación y resultados)*

Cada componente (fuente, motor, carga) es un módulo con la misma forma: recibe el estado actual y devuelve cómo cambia. El solver los une y avanza en el tiempo. Añadir un motor nuevo es escribir un módulo más, sin tocar el resto.

### Modelos matemáticos

**Batería 12 V.** Fuente con tensión en vacío que depende del estado de carga (SOC) y una resistencia interna que sube con el frío y la descarga.

```latex
V_b = V_{oc}(SOC,\,T) - R_{int}(SOC,\,T)\,i_b
\qquad
\frac{dSOC}{dt} = -\frac{i_b}{3600\,C_{Ah}}
```

**Motor de arranque.** Motor DC alimentado por la batería a través de los cables, que mueve el motor de combustión por medio del piñón y la corona.

```latex
V_b - R_{cable}\,i = R\,i + L\,\frac{di}{dt} + K_e\,\omega
\qquad
J_{eq}\,\frac{d\omega}{dt} = K_t\,i - B\,\omega - \frac{T_{comb}(\theta)}{N}
```

i es la corriente del arranque, ω su velocidad, R y L la resistencia e inductancia del motor, K\_e y K\_t sus constantes, N la relación piñón-corona, J\_eq la inercia total vista desde el arranque y T\_comb(θ) el torque del motor de combustión, que sube en cada compresión de los cilindros.

**Alternador y regulador.** Se modela como fuente de corriente: entrega lo que pida el regulador para mantener la tensión fijada (por ejemplo 14,2 V), sin pasar de la corriente máxima que permiten las rpm del motor. Esa curva de corriente máxima contra rpm sale de la ficha técnica del alternador.

**Cableado y cargas.** Cables, bornes, masa y cargas son resistencias (las luces y el desempañador) o motores DC pequeños (ventilador, limpiaparabrisas). En cada instante se resuelve la red con las leyes de Kirchhoff. Una falla es simplemente un valor cambiado: un borne sulfatado es una resistencia de contacto alta, una masa defectuosa es un tramo con resistencia elevada.

**Vehículo eléctrico (versión 3).** Motor síncrono de imanes permanentes en ejes d-q, alimentado por un inversor que se representa como fuente de tensión promedio, y la dinámica del vehículo.

```latex
\begin{aligned}
v_d &= R_s\,i_d + L_d\,\frac{di_d}{dt} - \omega_e\,L_q\,i_q
&\quad
v_q &= R_s\,i_q + L_q\,\frac{di_q}{dt} + \omega_e\,(L_d\,i_d + \psi_f) \\
T_e &= \tfrac{3}{2}\,p\,\big(\psi_f\,i_q + (L_d - L_q)\,i_d\,i_q\big)
&\quad
m\,\frac{dv}{dt} &= \frac{T_e\,G}{r} - F_{rod} - F_{aero} - F_{pend}
\end{aligned}
```

G es la relación de la transmisión, r el radio de la rueda y las fuerzas de la derecha son la resistencia a la rodadura, la aerodinámica y la pendiente. Con esto se calcula el consumo y la energía recuperada al frenar.

### Método numérico

- Integrador implícito propio (Euler implícito o Rosenbrock), ejecutado en un Web Worker, porque la parte eléctrica cambia mucho más rápido que la mecánica.
- Paso máximo ajustable; por defecto, una décima parte de la constante de tiempo eléctrica L/R.
- Los cambios bruscos (girar la llave, encender una carga, aparecer una falla) se tratan como eventos que reinician la integración en ese instante.
- Cada simulación guarda tiempo, estados y variables derivadas (potencia, eficiencia) en una tabla exportable.

## Requerimientos funcionales y no funcionales

La versión 1 se da por terminada cuando cumple todos los requerimientos marcados como Fase 1.

### Funcionales

| ID | Requerimiento | Fase |
| --- | --- | --- |
| RF-01 | Mostrar el circuito eléctrico del vehículo (batería, llave, arranque, alternador, cargas) con valores en vivo | 1 |
| RF-02 | Ajustar la batería: capacidad (Ah), estado de carga y temperatura ambiente | 1 |
| RF-03 | Simular el arranque: corriente pico, caída de tensión y rpm de arranque | 1 |
| RF-04 | Simular la carga del alternador según las rpm del motor | 1 |
| RF-05 | Encender y apagar cargas y ver el balance de corriente de la batería | 1 |
| RF-06 | Multímetro virtual: medir tensión entre dos puntos y corriente en un cable | 1 |
| RF-07 | Graficar en el tiempo tensión, corriente, rpm y estado de carga | 1 |
| RF-08 | Guardar y cargar escenarios en archivo | 1 |
| RF-09 | Exportar resultados a CSV y las gráficas a PNG | 1 |
| RF-10 | Inyectar fallas: batería descargada o sulfatada, borne flojo, masa defectuosa, regulador averiado | 2 |
| RF-11 | Modo práctica: el profesor prepara un escenario con falla oculta y el alumno la encuentra midiendo | 2 |
| RF-12 | Biblioteca de vehículos tipo (auto compacto de gasolina, camioneta diésel, camión de 24 V) | 2 |
| RF-13 | Simular la tracción de un vehículo eléctrico: batería de alta tensión, inversor y motor | 3 |
| RF-14 | Mostrar frenado regenerativo y consumo en un recorrido simple | 3 |
| RF-15 | Modo libre: combinar cualquier valor, carga, falla y medición sin seguir un caso; los casos de estudio son solo escenarios guardados | 1 |

### No funcionales

| ID | Requerimiento |
| --- | --- |
| RNF-01 | Una simulación de 10 s termina en menos de 2 s |
| RNF-02 | Interfaz en español con términos de taller, unidades del Sistema Internacional y valores típicos automotrices como referencia |
| RNF-03 | Legible en proyector: textos y gráficas grandes, modo de pantalla completa |
| RNF-04 | Se abre desde el navegador del laboratorio sin instalar nada |
| RNF-05 | Valida los parámetros y avisa de valores imposibles (capacidad negativa, tensión fuera de rango) |
| RNF-06 | El núcleo de cálculo no depende de la interfaz y tiene pruebas automáticas |
| RNF-07 | Código abierto en un repositorio Git, para que otros profesores lo adapten |

## Fases y entregables

El trabajo se divide en cuatro fases de 9 a 13 semanas en total, estimadas para una persona a medio tiempo. La Fase 1 ya deja una versión publicada que se puede usar en clase; no se avanza a la siguiente fase sin pasar su validación.

*Diagram: Cuatro fases, con el sistema de 12 V en clase desde la primera (fases del proyecto · 4 fases, 2 puertas de validación)*

Entregable de cada fase: el código en el repositorio, sus pruebas automáticas pasando, y un escenario de ejemplo que muestra lo nuevo. Las duraciones son una estimación inicial y se ajustan al cerrar la Fase 1.

## Validación y criterios de aceptación

El simulador se acepta cuando sus resultados coinciden con los valores que se usan en el taller y con cálculos de referencia.

| Prueba | Referencia | Criterio de aceptación |
| --- | --- | --- |
| Tensión de batería en reposo | Tabla típica: 12,6 V con carga completa, cerca de 12,2 V al 50 % | Diferencia menor a 0,1 V en cada punto de la tabla |
| Tensión durante el arranque | Prueba de taller: una batería sana no baja de 9,6 V al arrancar | Batería sana queda sobre 9,6 V; batería débil o con frío cae por debajo |
| Corriente de arranque | Ficha técnica del motor de arranque del vehículo tipo | Diferencia menor a 10 % |
| Tensión de carga con motor en marcha | Rango del regulador: 13,8 a 14,7 V | Se mantiene en el rango con las cargas típicas encendidas |
| Balance de energía | Energía entregada = consumida + pérdidas | Diferencia menor a 0,5 % |
| Vehículo eléctrico | Velocidad máxima y consumo de la ficha técnica del vehículo tipo | Diferencia menor a 10 % |

Si el taller tiene un vehículo disponible, se suma una prueba real: medir con multímetro y pinza amperimétrica durante el arranque y comparar con el simulador.

## Preguntas abiertas

Resuelto: el simulador es para el aula, con alumnos de sistemas automotrices. Quedan estas preguntas; la suposición actual está entre paréntesis.

- [ ] ¿Es un curso técnico o universitario? (técnico; sin ecuaciones a la vista del alumno)
- [ ] ¿Las computadoras del laboratorio tienen internet? (sí; versión publicada en la web)
- [ ] ¿Cada alumno usa su computadora o el profesor proyecta? (ambos)
- [ ] ¿Qué vehículo de referencia usan en el curso: gasolina, diésel, camión de 24 V? (auto de gasolina de 12 V)
- [ ] ¿Interesa el vehículo eléctrico o basta con el sistema de 12 V? (sí, como Fase 3)
- [ ] ¿Qué fallas son las más importantes para el curso? (las cinco de RF-10)
- [ ] ¿Hay un vehículo o banco de pruebas en el taller para validar? (no; se usan fichas técnicas)
- [ ] ¿Quién lo va a programar y para cuándo se necesita? (una persona a medio tiempo; 9 a 13 semanas)
