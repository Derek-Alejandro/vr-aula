import { Scene } from 'three';
import { crearClienteApi } from '../api/cliente-api.js';
import { crearGestionIntento } from '../api/gestion-intento.js';
import { crearFisica, PASO_FISICO } from '../fisica.js';
import { crearMobiliario } from '../mobiliario.js';
import { crearObjetos, colocarCuerpo } from '../objetos.js';
import { crearLaboratorio } from '../laboratorio.js';
import { crearBackendSimulado } from './simulador.js';

function exigir(condicion, mensaje) {
  if (!condicion) throw new Error(mensaje);
}

function diferida() {
  let resolver;
  const promesa = new Promise((resolve) => { resolver = resolve; });
  return { promesa, resolver };
}

async function hasta(condicion) {
  const limite = performance.now() + 2000;
  while (!condicion()) {
    if (performance.now() >= limite) throw new Error('Tiempo agotado esperando estado');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function entorno(fallos, opcionesCola) {
  const doble = crearBackendSimulado(fallos);
  const api = crearClienteApi({ ...doble, timeoutMs: 1000 });
  const cambios = [];
  const gestion = crearGestionIntento(api, (estado) => cambios.push(estado), {
    esperar: async () => {}, ...opcionesCola,
  });
  const escrituras = () => doble.solicitudes.filter(({ method, ruta }) => method === 'POST' && ruta.endsWith('/eventos'));
  return { gestion, api, cambios, escrituras, solicitudes: doble.solicitudes };
}

const aviso = (codigo, idContenedor, tipo = 'exito') => ({ codigo, idContenedor, tipo });
const depositar = ({ gestion }, numero = 1) => gestion.registrar(aviso('ESF-0' + numero, 1));

export async function ejecutarPruebasApi() {
  const resultados = [];
  async function verificar(prueba, caso) {
    try {
      await caso();
      resultados.push({ prueba, resultado: 'OK' });
    } catch (error) {
      resultados.push({ prueba, resultado: 'ERROR', detalle: error.message });
    }
  }

  await verificar('Health, Ready e inicio autorizado sin body; doble pulsación', async () => {
    const puerta = diferida();
    const { gestion, solicitudes } = entorno({ antes: ({ ruta }) => ruta === '/api/intentos' ? puerta.promesa : undefined });
    await gestion.comprobar();
    exigir(gestion.vista().estado === 'conectado', 'Sondeo incompleto');
    const inicio = gestion.iniciar();
    exigir(!await gestion.iniciar() && gestion.vista().iniciando, 'Inicio duplicado o no bloqueado');
    exigir(gestion.vista().id === null, 'Adoptó ID sin esperar 201');
    puerta.resolver();
    exigir(await inicio && gestion.vista().id === 1, 'No se activó el intento');
    const posts = solicitudes.filter(({ method }) => method === 'POST');
    exigir(posts.length === 1 && posts[0].datos === undefined && !posts[0].headers.Authorization,
      'El inicio debe enviar un único POST sin datos ni token');
  });

  await verificar('Inicio fallido y respuesta perdida sin recreación automática', async () => {
    const { gestion, solicitudes } = entorno({
      despues: ({ ruta }, respuesta) => {
        if (ruta === '/api/intentos') throw new TypeError('Transporte interrumpido');
        return respuesta;
      },
    });
    exigir(!await gestion.iniciar() && gestion.vista().id === null, 'El intento fallido se activó');
    exigir(gestion.vista().mensaje.includes('otro intento') && solicitudes.length === 1, 'Creación incierta sin aviso o duplicada');
  });

  await verificar('Confirmación física, acierto y error, contenedor observado y UUID', async () => {
    const prueba = entorno();
    const { gestion, escrituras } = prueba;
    const escena = new Scene();
    const fisica = crearFisica();
    const lab = crearLaboratorio(fisica, crearObjetos(escena, fisica), crearMobiliario(escena, fisica), 12345);
    try {
      let reloj = 1000;
      let confirmaciones = 0;
      function dejar(pieza, recipiente) {
        const { min, max } = recipiente.volumen;
        colocarCuerpo(pieza.cuerpo, (min.x + max.x) / 2, max.y + 0.22, (min.z + max.z) / 2);
        lab.clasificacion.liberar(pieza);
        for (let i = 0; i < 150; i++) {
          fisica.mundo.step(PASO_FISICO);
          reloj += PASO_FISICO * 1000;
          lab.clasificacion.evaluar(PASO_FISICO, reloj, (resultado) => {
            confirmaciones++;
            gestion.registrar(resultado);
          });
        }
      }
      lab.probarCaida();
      exigir(!escrituras().length, 'La demostración generó tráfico');
      exigir(await gestion.iniciar() && lab.comenzar(reloj), 'Falló el inicio');
      const [primera, segunda] = lab.piezas.filter(({ categoria }) => categoria === 'esfera');
      dejar(primera, lab.recipientes[0]);
      dejar(segunda, lab.recipientes[1]);
      await hasta(() => gestion.vista().estado === 'activo' && gestion.vista().pendientes === 0);
      const envios = escrituras();
      exigir(confirmaciones === 2 && envios.length === 2, 'La confirmación física dejó un envío de más o de menos');
      exigir(envios[0].datos.codigo === 'ESF-01' && envios[1].datos.id_contenedor === 2, 'Se ignoró el recipiente real');
      exigir(envios.every(({ datos, headers }) => Object.keys(datos).length === 3
        && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(datos.clave_evento)
        && /^Bearer [0-9a-f]{64}$/.test(headers.Authorization)), 'UUID o Bearer incorrectos');
      exigir(new Set(envios.map(({ datos }) => datos.clave_evento)).size === 2, 'UUID repetido entre depósitos');
      const { oficial } = gestion.vista();
      exigir(oficial.aciertos === 1 && oficial.errores === 1 && oficial.precision_pct === 50,
        'El resultado oficial no refleja el acierto y el error');
      lab.clasificacion.pausar(reloj);
      const antes = escrituras().length;
      exigir(lab.clasificacion.resumen(reloj + 5000).tiempoMs === lab.clasificacion.resumen(reloj).tiempoMs,
        'El reloj local siguió avanzando durante la pausa');
      lab.clasificacion.reanudar(reloj + 5000);
      exigir(lab.clasificacion.resumen(reloj + 5100).tiempoMs > lab.clasificacion.resumen(reloj + 5000).tiempoMs
        && gestion.vista().oficial.estado === 'EN_CURSO' && escrituras().length === antes
        && !prueba.solicitudes.some(({ ruta }) => ruta.endsWith('/cancelar')), 'Pausa o reanudación alteró el intento REST');
    } finally {
      fisica.liberar();
    }
  });

  await verificar('Respuesta perdida, reintento idempotente con el mismo UUID y FIFO', async () => {
    let perdida = true;
    const prueba = entorno({
      despues: ({ method, datos }, respuesta) => {
        if (method === 'POST' && datos && perdida) {
          perdida = false;
          throw new TypeError('Respuesta perdida después de escribir');
        }
        return respuesta;
      },
    });
    await prueba.gestion.iniciar();
    depositar(prueba);
    depositar(prueba, 2);
    await hasta(() => prueba.gestion.vista().oficial.aciertos === 2);
    const [a, b, c] = prueba.escrituras().map(({ datos }) => datos);
    exigir(a.codigo === 'ESF-01' && a.clave_evento === b.clave_evento && c.codigo === 'ESF-02',
      'El orden o la clave del reintento cambiaron');
    exigir((await prueba.api.eventos(1)).length === 2, 'El reintento duplicó el resultado');
  });

  await verificar('Caída de red, retroceso exponencial y recuperación por histórico', async () => {
    let sinRed = true;
    const esperas = [];
    const prueba = entorno({
      despues: ({ datos }, respuesta) => {
        if (datos && sinRed) throw new TypeError('Red interrumpida');
        return respuesta;
      },
    }, { esperar: async (ms) => { esperas.push(ms); } });
    await prueba.gestion.iniciar();
    depositar(prueba);
    await hasta(() => prueba.gestion.vista().recuperable);
    exigir(prueba.gestion.vista().estado === 'sin-conexion' && prueba.gestion.vista().pendientes === 1,
      'Se perdió el pendiente tras agotar los reintentos');
    exigir(esperas.join() === '500,1000,2000', 'Retroceso o límite de reintentos incorrecto');
    sinRed = false;
    exigir(await prueba.gestion.reconciliar(), 'La reconciliación falló');
    exigir(prueba.gestion.vista().oficial.aciertos === 1 && !prueba.gestion.vista().pendientes
      && prueba.escrituras().length === 4, 'El histórico no resolvió el reintento ya registrado');
  });

  await verificar('Errores permanentes conservan FIFO sin reintento automático', async () => {
    const prueba = entorno({ antes: ({ datos }) => datos ? new Response('{}', { status: 409 }) : undefined });
    await prueba.gestion.iniciar();
    depositar(prueba);
    depositar(prueba, 2);
    await hasta(() => prueba.gestion.vista().recuperable);
    exigir(prueba.escrituras().length === 1 && prueba.gestion.vista().pendientes === 2
      && !prueba.gestion.vista().reintentoAutomatico, 'El conflicto se volvió a enviar o borró la cola');
  });

  await verificar('Respuestas duplicadas o de intentos anteriores son rechazadas', async () => {
    let primera;
    let sustituir = true;
    const prueba = entorno({
      despues: async ({ datos }, respuesta) => {
        if (!datos || !respuesta.ok) return respuesta;
        if (!primera) {
          primera = await respuesta.clone().json();
          return respuesta;
        }
        return sustituir ? new Response(JSON.stringify(primera), { status: 200 }) : respuesta;
      },
    });
    await prueba.gestion.iniciar();
    depositar(prueba);
    await hasta(() => prueba.gestion.vista().oficial.aciertos === 1);
    depositar(prueba, 2);
    await hasta(() => prueba.gestion.vista().recuperable);
    exigir(prueba.gestion.vista().oficial.aciertos === 1, 'La respuesta duplicada infló el resumen');
    sustituir = false;
    await prueba.gestion.reconciliar();
    exigir(await prueba.gestion.cancelar() && await prueba.gestion.iniciar(), 'No se abrió un segundo intento');
    sustituir = true;
    depositar(prueba);
    await hasta(() => prueba.gestion.vista().recuperable);
    exigir(prueba.gestion.vista().id === 2 && prueba.gestion.vista().oficial.aciertos === 0,
      'Una respuesta del intento previo cambió el marcador');
    sustituir = false;
    exigir(await prueba.gestion.reconciliar() && prueba.gestion.vista().oficial.aciertos === 1,
      'No se recuperó el estado oficial del segundo intento');
  });

  await verificar('Finalización tras 20 confirmaciones y reconciliación de respuesta perdida', async () => {
    const prueba = entorno({
      despues: ({ ruta }, respuesta) => {
        if (ruta.endsWith('/finalizar')) throw new TypeError('Respuesta de cierre perdida');
        return respuesta;
      },
    });
    await prueba.gestion.iniciar();
    for (const [i, prefijo] of ['ESF', 'CUB', 'PIR', 'HEX'].entries()) {
      for (let n = 1; n <= 5; n++) {
        prueba.gestion.registrar(aviso(prefijo + '-0' + n, i + 1, i === 3 && n === 5 ? 'final' : 'exito'));
      }
    }
    depositar(prueba);
    await hasta(() => prueba.gestion.vista().estado === 'finalizado');
    exigir(prueba.escrituras().length === 20 && prueba.gestion.vista().oficial.aciertos === 20,
      'Cierre prematuro o envío posterior al último acierto');
    const llamadas = prueba.solicitudes.map(({ method, ruta }) => method + ' ' + ruta);
    exigir(llamadas.slice(-3).join('|') === 'GET /api/intentos/1/dashboard|PUT /api/intentos/1/finalizar|GET /api/intentos/1/dashboard',
      'No se verificó/reconcilió la finalización sin duplicarla');
    exigir(await prueba.gestion.cancelar() && !prueba.solicitudes.some(({ ruta }) => ruta.endsWith('/cancelar')),
      'Se intentó cancelar un intento ya finalizado');
  });

  await verificar('Reinicio pendiente espera FIFO, bloquea nuevos depósitos y cancela', async () => {
    const puerta = diferida();
    const prueba = entorno({ antes: ({ datos }) => datos ? puerta.promesa : undefined });
    await prueba.gestion.iniciar();
    depositar(prueba);
    depositar(prueba, 2);
    const cierre = prueba.gestion.cancelar();
    depositar(prueba, 3);
    await hasta(() => prueba.escrituras().length === 1);
    exigir(!prueba.solicitudes.some(({ ruta }) => ruta.endsWith('/cancelar')), 'Cancelación anterior a la cola');
    puerta.resolver();
    exigir(await cierre && prueba.gestion.vista().estado === 'cancelado', 'No se confirmó la cancelación');
    exigir(prueba.escrituras().length === 2 && !prueba.gestion.vista().pendientes, 'Cierre envió o descartó depósitos');
  });

  await verificar('Datos en memoria sin credenciales en estado público ni almacenamiento', async () => {
    const capacidades = [
      [Storage.prototype, 'setItem'], [IDBFactory.prototype, 'open'], [IDBFactory.prototype, 'deleteDatabase'],
    ];
    const cambios = capacidades.map(([objeto, nombre]) => [objeto, nombre, objeto[nombre]]);
    const cookie = document.cookie;
    for (const [objeto, nombre] of cambios) objeto[nombre] = () => { throw new Error('Intento de persistir credenciales'); };
    try {
      const prueba = entorno();
      await prueba.gestion.iniciar();
      depositar(prueba);
      await hasta(() => prueba.gestion.vista().oficial.aciertos === 1);
      const token = prueba.escrituras()[0].headers.Authorization.split(' ')[1];
      exigir(!JSON.stringify(prueba.cambios).includes(token) && document.cookie === cookie,
        'Se expuso el token fuera del gestor');
    } finally {
      for (const [objeto, nombre, original] of cambios) objeto[nombre] = original;
    }
  });

  console.table(resultados);
  return resultados;
}
