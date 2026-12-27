# PiliRun · revisión visual y de jugabilidad

## Actualización de la campaña · Las tres luces

Esta sección actualiza los hallazgos originales de abajo. La campaña tiene 18 recorridos diseñados en `src/lib/adventures.ts`. Se conservan los IDs de guardado, las seis ambientaciones y el generador libre. Los jefes predeterminados aparecen en las terceras pistas. La asignación manual de un jefe en un dispositivo prevalece sobre el valor inicial.

| Mundo | Acción principal | Decisión del jugador |
|---|---|---|
| Bosque Susurro | Leer la curva de monedas | Saltar o deslizarse |
| Dunas del Sol | Doble salto | Buscar la ruta elevada o asegurar el aterrizaje |
| Valle Lunar | Esquivar drones y gólems | Identificar la altura de cada amenaza |
| Metrópolis Neón | Resortes y aros | Aprovechar el impulso y anticipar su final |
| Cumbres Celestes | Encadenar vuelos | Alternar saltos propios y despegues automáticos |
| Cráter Ígneo | Combinar patrones | Conservar energía para el duelo |

Cada pista tiene tres cristales opcionales. Cada uno vale 200 puntos y el tercero activa siete segundos de escudo. Solo una victoria mejora el récord de cristales. El álbum suma los mejores resultados individuales, hasta 54. Repetir la pista no duplica el total. El escalado de tiempo asistido usa la misma simulación de paso fijo. Las ayudas de carrera ahora anticipan el salto en 490 ms y el deslizamiento en 350 ms antes del contacto previsto. Los avisos de proyectiles dependen de su trayectoria.

Para reproducir el ensayo de las 18 rutas, usar `npm test -- tests/adventures.test.ts`. Las entradas simuladas leen la pista, usan el paso de 1/120 s y cargan ataques. El ensayo prueba existencia de una ruta sin pérdida de corazones con valores iniciales, no una victoria garantizada con cualquier poder o configuración. Para las pruebas de interacción, usar el servidor local del paso 1 y ejecutar `$env:PILIRUN_TEST_PORT='3194'; node node_modules/playwright/cli.js test tests/e2e/adventure.spec.ts --project=android --workers=1 --output=test-results/adventure-e2e`. El recorrido de Bosque 1 incluye corte de red y repetición. Bosque 3 entra desde Mundos para comprobar el duelo sin desbloquear artificialmente la historia.

La primera entrega comprobaba principalmente persistencia, acceso y arranque. Esas pruebas podían pasar incluso con Jugar debajo del pliegue. Esta revisión sigue el recorrido desde un perfil nuevo hasta la primera pausa y contrasta los capítulos 9, 11 y 12 del [estudio](INVESTIGACION_PLATAFORMAS_Y_RUNNERS.md) con lo observado.

## Evidencia

| Caso | Fallo reproducido | Cambio y criterio |
|---|---|---|
| Campamento | A 740 × 360 el botón principal quedaba fuera de la vista. A 360 × 740 el menú tapaba al héroe. | A16 y A19. Se simplificó la portada, con personaje seleccionable, pista y acceso a historia. Verificar centro visible de todos los botones principales. |
| Bosque | Las montañas planas y las plantas detalladas competían con el corredor. El paisaje apenas cambiaba al entrar a la carrera. | A23 parcial. Ilustración original, desplazamiento de fondo y contraste nocturno. Se conserva el suelo de colisión. Las otras cinco ambientaciones requieren dirección visual propia. |
| Antes de correr | Cinco descripciones se recortaban. El texto pedía saltar un tronco pero aparecía una roca. | A22. Una explicación por selección, indicador de poder elegido y aviso según el obstáculo real. Probar cada poder antes de comenzar. |
| Carrera | Un toque justo antes de aterrizar después del segundo salto se perdía. | A1 y A12 parciales. Se conserva una pulsación durante 110 ms en descenso. Las monedas admiten 12 unidades horizontales adicionales. Se mantienen las cajas de daño. |
| Obstáculos | La explicación inicial desaparecía antes de necesitarla. | A17 y A22 parciales. Aviso de salto o deslizamiento hasta 620 ms antes del contacto según velocidad. Se descartan peligros destruidos y se respeta el escudo. Medir comprensión con niños y adultos. |
| Pausa | La cámara y los botones táctiles cubrían la pausa incluso en 320 × 568. | A16. En pausa se ocultan los controles de carrera y se accede al zoom. Probar reanudación, cierre y reinicio. |
| Escenarios | La barra desplazable ocultaba Guardar y Probar incluso cuando la página no mostraba desbordamiento lateral. | Barra compacta y Opciones. Comprobar ambas acciones sin desplazamiento horizontal y la persistencia de un objeto. |

## Repetir

1. En PiliRun ejecutar `npm run typecheck`, `npm test` y `npm run build`. Para la comprobación aislada usar una terminal local con `$env:PILIRUN_INVITE=''; $env:PILIRUN_SERVER_TOKEN=''; node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3194`. Nunca aplicar estas variables en el servidor público.
2. En otra terminal ejecutar `node scripts/visual-review.mjs rc`. Los contextos son nuevos. Comprobar las capturas en test-results de portada, reparto, poderes, carrera y pausa. Las imágenes de más de 720 píxeles de ancho se reducen para revisión. Las medidas se toman a tamaño real.
3. Ejecutar `$env:PILIRUN_TEST_PORT='3194'; node node_modules/playwright/cli.js test tests/e2e/app.spec.ts --project=chromium --workers=1 --output=test-results/scenarios --grep 'mobile scenario editor exposes|scenario editor creates'`.
4. En el dominio privado usar `node --env-file=.env.local scripts/check-release.mjs` con las variables originales desde una consola distinta. Comprobar el acceso anónimo denegado, la selección antes y después de cortar la red y la caché actualizada.

## Criterios abiertos para el siguiente ciclo

- **P0 · Justicia de las 18 pistas.** El validador de distancias no demuestra una secuencia realizable. Simular con STEP y entradas grabadas. Guardar semilla, velocidad, acción, instante y primer impacto. Exigir una ruta sin daño en cada pista normal y asistida. Verificar aparte puertas, ataques de jefe y reinicio.
- **P0 · Progreso real.** Repetir la matriz de tamaños con partidas avanzadas, nombres largos, zoom, teclado virtual y rotación a mitad de un salto. Verificar que Continuar lleva al siguiente nivel y no pierde monedas ni duplica premios.
- **P1 · Ritmo y relato.** Medir dónde ocurre el primer fallo y si se comprende el objetivo sin leer instrucciones. A25 plantea 30 segundos sin peligro. Compararlo con una primera pista tutelada antes de eliminar todo el desafío inicial. Por capítulo introducir una acción, practicarla, combinarla y cerrar con una consecuencia visible en el álbum.
- **P1 · Fluidez.** El bucle usa pasos fijos. Evaluar A0 sobre mediciones y comparar interpolación con el render actual sin modificar colisiones. Registrar percentil 95 de cuadro y toque en Android físico de 3 GB. Mantener las metas de la tarea 17. Limitar el trabajo de dibujo del fondo oculto y comprobar movimiento reducido.
- **P1 · Lenguaje visual.** Repetir el contraste del bosque en los otros mundos, unificar siluetas, animación de acompañantes y suelo, y revisar legibilidad de obstáculos sobre fotos personalizadas. Validar que la opción de cielo afecte al paisaje esperado.

Las capturas y el toque emulado no miden rendimiento físico, retención, accesibilidad completa ni terminación de la campaña.
