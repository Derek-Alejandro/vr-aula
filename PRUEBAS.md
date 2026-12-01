# Pruebas de aceptación · NEXUS XR

## Práctica 3.3 · REST simulado y emulador WebXR

1. Abre el repositorio del aula con Live Server en el puerto **5500**. En Chrome visita `http://127.0.0.1:5500/?diagnosticoXR=1&apiSimulada=1` y confirma que la portada dice **API simulada**. Este modo se activa explícitamente en loopback y utiliza datos de prueba en memoria. Fuera del modo simulado, **Comenzar** crea un intento real.
2. En la consola de Chrome ejecuta las dos suites:

```js
const { ejecutarPruebasLaboratorio } = await import('./js/pruebas-laboratorio.js');
ejecutarPruebasLaboratorio();
const { ejecutarPruebasApi } = await import('./js/pruebas-api/pruebas.js');
await ejecutarPruebasApi();
```

3. Confirma que la vista muestra **Aula cargada**. Orbita, prueba una caída y redistribuye. Los botones de diagnóstico permiten comprobar **Comenzar** y **Reiniciar** sin visor. Un inicio correcto muestra el ID simulado y un reinicio durante la partida muestra **Intento cancelado**.
4. Para probar las manos, activa Immersive Web Emulator, elige un perfil Quest con entrada **Hands**, recarga y entra a realidad virtual. Con cada mano apunta, agarra con pinza y suelta una pieza dentro del recipiente. Alterna un acierto y un error. Confirma que el marcador distingue el reloj local y los resultados de la API simulada.
5. Oculta la sesión o termina la sesión desde el emulador y vuelve a entrar. Comprueba que conserva el ID y retoma el reloj. Luego prueba **Salir de VR** desde el pizarrón para verificar la cancelación explícita. Repite con **Reiniciar**.

La suite REST simula cortes de red, disputas de UUID y respuestas perdidas. El modo Offline de DevTools no provoca esos cortes en el simulador porque este no depende de la red. Las pruebas de escritura contra AWS y la verificación física con Quest 3 requieren su propia sesión autorizada.

## Suite física en Chrome

Abre el laboratorio mediante Live Server. En DevTools → Console, ejecuta:

```js
const { ejecutarPruebasLaboratorio } = await import('./js/pruebas-laboratorio.js');
ejecutarPruebasLaboratorio();
```

La suite crea un mundo aislado con los módulos reales y devuelve una tabla con el resultado observado. Comprueba gravedad e inventario, 64 inicializaciones, paso fijo e interrupciones, reposo en las cuatro mesas, choques, piso, paredes y capacidad de los recipientes. La etapa 4 añade oclusión del rayo, exclusión por pieza, movimiento 3D, liberación, resistencia de una pared durante el agarre y recuperación sin restricciones huérfanas. Utiliza rayos y objetivos de prueba sobre el código de producción sin abrir una sesión WebXR.

**Resultado registrado el 18 de noviembre de 2026:** 7/7 en Chrome headless con un servidor HTTP local de prueba, tanto desde la raíz como desde el subdirectorio `/nexus-xr-clasificacion-32/`. La vista previa llegó al estado `ready`, cargó Three.js, cannon-es y Bootstrap desde jsDelivr, y los controles **Probar caída** y **Redistribuir** respondieron sin excepciones de aplicación registradas. La revisión visual de escritorio confirmó el encuadre de las cuatro mesas. La ejecución mediante la extensión Live Server, el despliegue en GitHub Pages y las pruebas en Quest 3 quedan pendientes.

**Resultado de la etapa 4:** 11/11 en Chrome headless con un servidor HTTP local y el CDN real. La vista previa cargó y respondió a **Probar caída** y **Redistribuir**. Las pruebas con Immersive Web Emulator y en Meta Quest 3 quedan pendientes.

## Checklist manual reproducible

Registra URL, revisión, navegador, dispositivo y resultado observado al ejecutar cada fila.

| # | Verificación | Evidencia esperada |
|---:|---|---|
| 1 | Abrir Network y recargar. | Se carga el módulo de cannon-es 0.20.0 por HTTPS, junto con Three.js 0.183.0 y Bootstrap 5.3.8. |
| 2 | Pulsar **Probar caída**. | Las cuatro figuras descienden hasta el fondo de los recipientes por efecto de la gravedad. |
| 3 | Orbitar alrededor de las cuatro mesas. | Las cuatro cubiertas son visibles y sostienen las figuras. |
| 4 | Contar las piezas después de **Redistribuir**. | Hay veinte figuras. |
| 5 | Contar las piezas por mesa. | Hay cinco por mesa y todas las categorías están representadas. |
| 6 | Contar las piezas por categoría. | Hay cinco esferas, cinco cubos, cinco pirámides y cinco prismas hexagonales, con los colores requeridos. |
| 7 | Pulsar varias veces **Redistribuir**. | Las piezas aparecen separadas y cerca de la superficie; ninguna invade un recipiente. |
| 8 | Orbitar por encima y pulsar **Probar caída**. | Se distinguen los fondos y las cuatro bocas abiertas. Una figura entra por cada boca. |
| 9 | Esperar el asentamiento tras redistribuir. | Las figuras reposan sobre la cubierta, sin flotación visible. |
| 10 | Ejecutar el caso de choque entre cuerpos. | El choque se registra y la segunda esfera se desplaza. |
| 11 | Ejecutar los casos de piso, paredes y capacidad. | El piso y los recipientes contienen las figuras bajo las velocidades y posiciones de la prueba. |
| 12 | Pulsar **Redistribuir** tras una caída. | Los recipientes quedan vacíos y las veinte figuras vuelven a las mesas con otra distribución válida. |
| 13 | Abrir la carpeta con **Live Server**, orbitar, acercar, activar pantalla completa y salir con Escape. | Vista previa operativa y encuadre correcto al restaurar la ventana. |
| 14 | Inspeccionar Console y Network. | Sin excepciones de aplicación ni errores de módulos, rutas, MIME o CORS. |
| 15 | Servir una copia desde el subdirectorio HTTPS del repositorio de 3.2. | Los módulos, CSS, favicon y CDN se resuelven desde GitHub Pages. Registrar la URL al publicar. |

## Immersive Web Emulator en Chrome

1. Abre la página en `localhost` con Live Server. Activa la extensión **Immersive Web Emulator** en esa pestaña y recarga.
2. Selecciona un perfil de Quest y cambia el modo de entrada a **Hands**. Abre DevTools en la pestaña **WebXR** para revisar la configuración de la extensión.
3. Pulsa **Entrar a Realidad Virtual**. Usa los controles de pose de la extensión para orientar y mover la mano izquierda o derecha y su control de pinza para cerrar y abrir. Apunta a una figura, ciérrala, eleva la mano, cambia su orientación y abre la pinza sobre un recipiente.
4. Repite con la otra mano. Prueba ambas pinzas sobre la misma figura. Si tu versión permite desconectar una mano, hazlo durante un agarre. Reinicia o sal mediante el panel y vuelve a entrar.

[Documentación oficial de Immersive Web Emulator](https://github.com/meta-quest/immersive-web-emulator)

## Meta Quest 3

Abre una **URL HTTPS** en Meta Quest Browser con el seguimiento de manos activado. Pulsa **Entrar a Realidad Virtual** y recorre la checklist sentado y de pie, con ambas manos y desde las cuatro mesas. Usa una pinza cómoda con la palma orientada hacia el laboratorio. Los gestos de sistema pueden interrumpir la entrada. Registra versión del navegador, URL, revisión y resultado de cada fila.

| # | Verificación | Resultado esperado en emulador y visor |
|---:|---|---|
| 1 | Entrar a VR desde la portada. | Comienza `immersive-vr`, con piso alineado y diagnóstico de sesión. |
| 2 | Mostrar primero una mano y luego la otra. | El panel distingue ambas manos y sus rayos. |
| 3 | Apuntar a piezas de las cuatro mesas y detrás de un obstáculo. | Se resalta la figura visible. Una mesa o pared opaca bloquea la selección detrás de ella. |
| 4 | Cerrar una pinza sobre cada categoría. | La pieza capturada cambia de brillo y aparece un único inicio de agarre en Console. |
| 5 | Desplazar la mano y cambiar el rumbo del rayo. | La figura se mueve en X, Y y Z. Un cambio de pose abrupto produce una transición limitada. |
| 6 | Abrir la pinza sobre una mesa, un recipiente y el piso. | Se registra una sola liberación y la figura cae por gravedad. Si se estabiliza en el piso vuelve a una posición libre de su mesa. |
| 7 | Empujar contra cubiertas, bordes y paredes. | La figura conserva la colisión durante el agarre y al soltarla. |
| 8 | Agarrar la misma figura con ambas manos. | La primera mantiene el control. Las dos manos pueden sujetar piezas distintas. |
| 9 | Ocultar la mano o abrir el menú del sistema durante el agarre. | La figura deja de seguir la mano y cae sin impulso de cancelación. Se puede volver a tomar tras recuperar seguimiento. |
| 10 | Reiniciar con la otra mano, salir durante un agarre y volver a entrar. | Las capturas se cancelan, el reinicio redistribuye y la sesión siguiente permite agarrar de nuevo. Probar salida del HUD y del sistema. |

En **Console**, filtra por `NEXUS XR` para ver sesión, mano detectada o perdida, figura apuntada, agarre activo, liberación, recuperación y fallos de simulación. El diagnóstico de puntería se emite al cambiar de figura.

### Limitaciones de la etapa 4

- El agarre conserva la profundidad inicial del rayo. El movimiento de la mano y su ángulo modifican el objetivo. La figura puede girar como resultado de la restricción y los contactos.
- Las colisiones son discretas y la contención se comprobó en escenarios controlados. Las pruebas del visor deben cubrir distintos ángulos de contacto, movimientos bruscos y el rendimiento con las dos manos activas.
- La extensión verifica el camino de eventos WebXR. La precisión del tracking, las oclusiones reales y el confort requieren el visor.

## Corrección de clasificación y gravedad · Etapa 5

La primera prueba física de la etapa 4, realizada por el usuario, confirmó entrada a VR, visualización, seguimiento de manos y manipulación de figuras. La nueva corrección requiere otra ronda en Quest 3.

| Prueba | Procedimiento en Quest 3 | Resultado esperado |
|---|---|---|
| Inicio y reloj | Entra por HTTPS, espera y activa **Comenzar**. | Antes de comenzar, 00:00, 0/20 de progreso y 20/20 puntos. El reloj arranca al comenzar. |
| Depósito con la pinza dentro | Mantén una esfera dentro del recipiente cian con la pinza cerrada. Luego abre la pinza y espera a que se asiente. | Mientras está sujeta no cuenta. Al asentarse una vez liberada, aparece la confirmación, progreso 1/20 y 20/20 puntos. |
| Entrada desde arriba y rebotes | Suelta una figura desde encima de la boca. Repite con una que toque un borde y acabe fuera. | La que se asienta dentro cuenta una vez. La que sale del recipiente deja las estadísticas intactas. |
| Penalización y reintento | Deposita una esfera en el recipiente ámbar. Déjala varios segundos. Recupérala y deposítala de nuevo. | Cada depósito equivocado confirmado resta un punto. La permanencia en el recipiente no vuelve a penalizar. |
| Gravedad y liberación | Alterna ambas manos. Deja caer y lanza suavemente hacia una mesa y un recipiente desde varias alturas. | Caída más suave, lanzamientos cortos y contactos físicos. Una figura que acaba en el piso regresa a un lugar libre sin afectar las métricas. |
| Suspensión y regreso | Sal de VR durante la partida. Espera y vuelve a entrar. | El tiempo fuera de VR queda excluido y se conserva el avance. |
| Final y reinicio | Completa los cuatro recipientes. Pulsa **Reiniciar**. | 20/20 congela el reloj y muestra los cuatro tiempos. Tras reiniciar se vacían los recipientes y se restauran todos los indicadores. |

La suite de Chrome incluye el uso del colisionador real, casos con rebote y salida, límites de velocidad, fórmulas, pausa, reinicio y comprobación del texto que se dibuja en la textura del HUD. Las pruebas de pausa de la suite ejercitan el reloj de actividad. La salida y reentrada de una sesión real se comprueban con el emulador o el visor.

**Resultado del 19 de noviembre de 2026:** 16/16 casos pasaron en Chrome headless, con los CDN reales y el proyecto servido desde el subdirectorio `/nexus-xr-clasificacion-32/`. La vista previa llegó a `ready` y se creó el lienzo. La prueba automatizada verificó depósitos desde dentro y desde arriba, HUD, penalización de un punto, rechazo de duplicados, finalización 20/20 y restauración completa. La corrección en Quest 3 sigue pendiente.

Para diagnosticar depósitos, filtra **NEXUS XR · Clasificación** en Console. Cada fase se registra una sola vez por intento e incluye figura, categoría, recipiente, coordenadas, contención, velocidades y tiempo de estabilización. Cambia `CLASIFICACION.diagnostico` a `false` en `js/config.js` para desactivar estos mensajes.

### Ajuste de tolerancia y agilidad · 19 de noviembre de 2026

**Resultado en Chrome headless:** 18/18 casos con los CDN reales. Se verificaron un depósito físico junto a una pared, el rechazo de una figura sobre el borde, la admisión de un colisionador girado con holgura y velocidad residual, el agarre 3D en menos pasos y la contención al empujar una pared con la figura sujeta. También pasaron los casos de duplicados, finalización y reinicio.

El clasificador comprueba 0,25 s continuos con velocidades de hasta 0,26 m/s y 1,0 rad/s. El margen espacial es de 2,5 cm. La comprobación usa la caja envolvente del colisionador orientado en el espacio local del recipiente. Exige al menos 65 % de solapamiento con el interior real y que el cuerpo se adentre 4,5 cm por debajo de la boca, medidos hasta su origen. Esto admite depósitos junto a las paredes y excluye una figura que solo descansa sobre el borde.

**Pendiente en Quest 3:** deposita una figura al centro y otra contra una pared, mantén una tercera sujeta dentro y comprueba que solo cuenta al soltarla. Prueba una figura que toque el borde y salga antes de confirmar. Con ambas manos, compara elevaciones rápidas, lanzamientos cortos y el contacto al empujar contra el recipiente. Termina con un depósito incorrecto y un reinicio para comprobar que los puntos y el reloj conservan su comportamiento.

### Ajuste de gravedad, detección y ambiente · 19 de noviembre de 2026

**Resultado en Chrome headless:** 19/19 casos con CDN reales y el sitio servido desde su subdirectorio. La suite comprobó −3,6 m/s² tanto en la configuración del mundo como en la aceleración de un cuerpo dinámico. Pasaron depósitos cerca del centro y de las paredes, colisionador girado con velocidad residual, borde exterior, salida antes de validar, pieza sujeta, penalizaciones, HUD, inventario, colisiones y reinicio. Una captura de escritorio confirmó que las cuatro mesas, los recipientes y el HUD quedan visibles en el nuevo ambiente. La decoración tiene cinco lotes estáticos y dos luces sin sombras dinámicas.

La configuración vigente confirma después de 0,18 s de permanencia, con una holgura de 3,5 cm y velocidades de hasta 0,30 m/s y 1,25 rad/s. El origen del cuerpo debe estar en la planta real del recipiente y 3,5 cm bajo la boca. La caja envolvente del colisionador orientado debe tener al menos 6,5 cm de inmersión y un 52 % de solapamiento con el interior real.

**Pendiente en Meta Quest 3:** abre la URL HTTPS y prueba depósitos inclinados junto a las paredes, una pieza sobre el borde y otra que rebote fuera. Alterna las manos, prueba lanzamientos cortos y comprueba salida y reentrada. Evalúa el contraste del panel sentado y de pie y comprueba la fluidez con ambas manos en movimiento. La suite de escritorio no mide el rendimiento del visor ni inicia una sesión WebXR.
