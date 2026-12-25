# Simulador eléctrico automotriz (Banco 12V)

Simulador del sistema eléctrico de un vehículo para el aula de **sistemas automotrices**. Corre en el navegador, sin servidor ni instalación para los alumnos.

## Qué hace

- Esquema del sistema de arranque y carga de 12 V con bornes DIN (30, 15, 31, 50) y corriente en vivo.
- Batería con estado de carga, temperatura y resistencia interna; motor de arranque; motor de combustión; alternador con regulador; cables y consumidores.
- Llave OFF / ACC / ON / START (START se mantiene presionado, como la llave real).
- Multímetro virtual entre cinco puntos de prueba (clic = punta roja, clic derecho = punta negra).
- Osciloscopio de 4 canales (tensión de batería, corriente del arranque, rpm y corriente de batería) con mediciones y exportación a CSV.
- Cámara lenta ×0,25 y ×0,1 para ver el arranque.
- Modo libre: cualquier componente se edita desde el panel de propiedades. Los escenarios se guardan y abren como archivos JSON.

- **Fallas (Fase 2):** 7 fallas típicas (batería descargada o sulfatada, borne positivo, masa, contactos del solenoide, regulador, diodo del alternador). En modo libre se inyectan a la vista; en la pestaña Práctica quedan ocultas.
- **Modo práctica (Fase 2):** orden de trabajo con el síntoma del cliente, pasos sugeridos, hoja de mediciones, diagnóstico con 2 intentos y explicación final. El profesor puede elegir la falla o dejarla aleatoria.
- Teclado: mantener la barra espaciadora = llave en START; R = registrar lectura.

- **Editor de circuitos (etapa 1):** el alumno arma su propio circuito desde cero con batería, masa, fusible, interruptor, relé de 4 pines, foco, motor y resistencia. Cableado con clic de borne a borne, cables coloreados por tensión, fusibles que se funden, multímetro con puntas y 3 circuitos de ejemplo. El cálculo (análisis nodal) resuelve cualquier circuito de CC que armen.

Siguiente: etapa 2, sensor MAF en la biblioteca del editor. Ver `docs/requerimientos.md`.

## Cómo correrlo en tu computadora

Necesitas [Node.js](https://nodejs.org) 20 o más nuevo.

```bash
npm install
npm run dev      # abre http://localhost:5173
npm test         # pruebas del modelo eléctrico
npm run build    # genera la versión publicable en dist/
```

## Publicación

Al subir a la rama `main` de GitHub, el flujo `.github/workflows/deploy.yml` corre las pruebas y publica la app en GitHub Pages (hay que activar Pages con origen "GitHub Actions" en la configuración del repositorio).

## Estructura

- `src/sim/model.ts`: modelo eléctrico y mecánico, con pruebas en `model.test.ts`.
- `src/sim/fallas.ts`: catálogo de fallas, con pruebas en `fallas.test.ts`.
- `src/ui/Practica.tsx`: orden de trabajo, hoja de mediciones y diagnóstico.
- `src/sim/historial.ts`: muestras para el osciloscopio y el CSV.
- `src/ui/Esquema.tsx`, `src/ui/Osciloscopio.tsx`: pantallas.
- `src/App.tsx`: menús, barra de herramientas, paneles y bucle de simulación.
- `docs/`: requerimientos. `vistas/`: bocetos de diseño.
