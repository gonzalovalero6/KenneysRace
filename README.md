# Mini Carrera

Carreras de 2 vueltas para el teléfono, contrarreloj o contra bots, con editor de pistas,, basado en el [Starter Kit Racing](https://github.com/KenneyNL/Starter-Kit-Racing)
de Kenney (código MIT; modelos y sonidos CC0) y su [versión web](https://github.com/mrdoob/Starter-Kit-Racing) de mrdoob.

- `npm install && npm run build` → `dist/index.html` (un solo archivo, funciona sin internet)
- `npm run apk` → `dist/mini-carrera.apk` (requisitos en `android/build.sh`)

Vueltas: `LAPS` en `src/main.js`. Manejo: `HANDLING` en `src/Vehicle.js`. Dificultad de los bots: `LEVELS` en `src/Bot.js`. Carrocerías y colores: `src/Cars.js`.
Guarda `android/key.jks`: sin esa clave no se puede actualizar la app ya instalada.

## Online

Las salas usan dos servidores MQTT públicos (`BROKERS` en `build.mjs`) con mensajes cifrados; ver `src/Online.js`.
Los enlaces de invitación apuntan a `WEB_URL` (en `build.mjs`), que GitHub Pages sirve desde `docs/`. Para actualizarla: `npm run web` y subir los cambios.
`node build.mjs --claude` genera la variante para la página de Claude, sin online.
`tools/sim.js` corre carreras sin gráficos para ajustar los bots.
