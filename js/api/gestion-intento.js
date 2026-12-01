import { ErrorApi } from './cliente-api.js';
import { crearColaEventos } from './cola-eventos.js';

const nombresContenedores = ['Esferas', 'Cubos', 'Pirámides', 'Prismas hexagonales'];

function validarEvento(id, enviado, recibido) {
  if (recibido?.id_intento !== id || recibido.clave_evento !== enviado.clave_evento
    || recibido.codigo !== enviado.codigo || recibido.contenedor !== nombresContenedores[enviado.id_contenedor - 1]
    || typeof recibido.es_correcto !== 'boolean' || !Number.isFinite(recibido.tiempo_transcurrido_ms)) {
    throw new ErrorApi('Respuesta de clasificación incompatible · sincroniza de nuevo');
  }
}

export function crearGestionIntento(api, informar = () => {}, opcionesCola) {
  let intento;
  let inicioEnCurso = false;
  let revisionSondeo = 0;
  let cerrado = false;
  let estado = 'conectando';
  let mensaje = 'Conectando con el backend…';

  function vista() {
    return {
      estado, mensaje, id: intento?.id ?? null, oficial: intento?.oficial ?? null,
      pendientes: intento?.cola.pendientes ?? 0,
      recuperable: Boolean(intento?.fallo && !intento.trabajo),
      reintentoAutomatico: Boolean(intento?.fallo?.transitorio && !intento.trabajo),
      iniciando: inicioEnCurso,
    };
  }

  function publicar(siguiente = estado, texto = mensaje) {
    estado = siguiente;
    mensaje = texto;
    if (!cerrado) informar(vista());
  }

  function reflejarError(error, texto = error.message) {
    publicar(error.transitorio && !error.estado ? 'sin-conexion' : 'error', texto);
  }

  function aplicarResumen(actual, resumen) {
    if (resumen?.id_intento !== actual.id || !['EN_CURSO', 'FINALIZADO', 'CANCELADO'].includes(resumen.estado)
      || ![resumen.aciertos, resumen.errores, resumen.total_objetos, resumen.tiempo_transcurrido_ms].every(Number.isFinite)
      || (resumen.precision_pct !== null && !Number.isFinite(resumen.precision_pct))) {
      throw new ErrorApi('Resumen oficial incompatible');
    }
    actual.oficial = resumen;
    if (resumen.estado !== 'EN_CURSO') actual.token = null;
    return resumen;
  }

  function confirmar(actual, enviado, resultado) {
    validarEvento(actual.id, enviado, resultado);
    if (actual.confirmadas.has(enviado.clave_evento)) return;
    actual.confirmadas.add(enviado.clave_evento);
    const { oficial } = actual;
    const aciertos = oficial.aciertos + Number(resultado.es_correcto);
    const errores = oficial.errores + Number(!resultado.es_correcto);
    actual.oficial = {
      ...oficial, aciertos, errores, precision_pct: 100 * aciertos / (aciertos + errores),
      tiempo_transcurrido_ms: Math.max(oficial.tiempo_transcurrido_ms, resultado.tiempo_transcurrido_ms),
    };
  }

  async function reconciliarDesdeServidor(actual) {
    const eventos = await api.eventos(actual.id);
    if (!Array.isArray(eventos) || eventos.some((evento) => evento.id_intento !== actual.id)) {
      throw new ErrorApi('Histórico oficial incompatible');
    }
    const porClave = new Map(eventos.map((evento) => [evento.clave_evento, evento]));
    const { resumen } = await api.dashboard(actual.id);
    aplicarResumen(actual, resumen);
    actual.cola.reconciliar((pendiente) => {
      const evento = porClave.get(pendiente.clave_evento);
      if (!evento) return false;
      validarEvento(actual.id, pendiente, evento);
      return true;
    });
    actual.confirmadas = new Set(porClave.keys());
  }

  function informarTerminal(actual) {
    const finalizado = actual.oficial.estado === 'FINALIZADO';
    publicar(finalizado ? 'finalizado' : 'cancelado',
      (finalizado ? 'Intento finalizado' : 'Intento cancelado') + ' · #' + actual.id);
  }

  async function cerrarEnServidor(actual) {
    if (cerrado) return;
    const { resumen } = await api.dashboard(actual.id);
    aplicarResumen(actual, resumen);
    if (cerrado || resumen.estado !== 'EN_CURSO') return;
    const cancelar = actual.cierre === 'cancelar';
    if (!cancelar && (resumen.aciertos !== 20 || resumen.total_objetos !== 20)) {
      throw new ErrorApi('Faltan aciertos oficiales · revisa la sincronización');
    }
    publicar('sincronizando', cancelar ? 'Confirmando cancelación…' : 'Confirmando finalización…');
    const esperado = cancelar ? 'CANCELADO' : 'FINALIZADO';
    try {
      const resultado = await (cancelar ? api.cancelar(actual.id, actual.token) : api.finalizar(actual.id, actual.token));
      if (aplicarResumen(actual, resultado).estado !== esperado) {
        throw new ErrorApi('Cierre sin confirmar · vuelve a sincronizar', { incierto: true });
      }
    } catch (error) {
      if (!error.incierto) throw error;
      const consulta = await api.dashboard(actual.id);
      if (aplicarResumen(actual, consulta.resumen).estado === 'EN_CURSO') throw error;
    }
  }

  function procesar(actual, consultar = false) {
    if (actual.trabajo) return actual.trabajo;
    actual.fallo = null;
    const trabajo = Promise.resolve().then(async () => {
      try {
        publicar('sincronizando', actual.cierre === 'cancelar' ? 'Sincronizando antes de cancelar…' : 'Sincronizando…');
        if (consultar) await reconciliarDesdeServidor(actual);
        if (actual.oficial.estado === 'EN_CURSO') {
          await actual.cola.enviar(
            (evento) => {
              if (cerrado) throw new ErrorApi('Vista cerrada');
              return api.registrar(actual.id, actual.token, evento);
            },
            (enviado, recibido) => confirmar(actual, enviado, recibido),
            () => publicar(),
          );
          if (actual.cierre) await cerrarEnServidor(actual);
        }
        if (actual.oficial.estado !== 'EN_CURSO') {
          if (actual.cola.pendientes) throw new ErrorApi('Intento cerrado en el servidor · siguen existiendo eventos pendientes');
          informarTerminal(actual);
        } else {
          publicar('activo', 'Intento activo · #' + actual.id);
        }
      } catch (error) {
        actual.fallo = error;
        reflejarError(error);
      } finally {
        actual.trabajo = null;
        publicar();
      }
      return !actual.fallo;
    });
    actual.trabajo = trabajo;
    return trabajo;
  }

  return {
    vista,
    async comprobar() {
      if (intento || inicioEnCurso || cerrado) return;
      const revision = ++revisionSondeo;
      publicar('conectando', 'Conectando con el backend…');
      try {
        const health = await api.health();
        const ready = await api.ready();
        if (health?.status !== 'ok' || ready?.estado !== 'ok') throw new ErrorApi('Backend sin disponibilidad confirmada');
        if (revision === revisionSondeo) publicar('conectado', 'Backend conectado');
      } catch (error) {
        if (revision === revisionSondeo) reflejarError(error);
      }
    },
    async iniciar() {
      if (cerrado || inicioEnCurso || intento?.oficial.estado === 'EN_CURSO' || intento?.cola.pendientes) return false;
      if (typeof globalThis.crypto?.randomUUID !== 'function') {
        publicar('error', 'Usa HTTPS o localhost para iniciar el intento');
        return false;
      }
      revisionSondeo++;
      intento = undefined;
      inicioEnCurso = true;
      publicar('conectando', 'Creando intento…');
      try {
        const creado = await api.iniciar();
        if (!Number.isSafeInteger(creado?.id_intento) || creado.id_intento < 1 || !/^[0-9a-f]{64}$/.test(creado.token)) {
          throw new ErrorApi('Inicio sin confirmación válida', { incierto: true });
        }
        if (cerrado) return false;
        const id = creado.id_intento;
        intento = {
          id, token: creado.token, cola: crearColaEventos(opcionesCola), confirmadas: new Set(),
          oficial: { id_intento: id, estado: 'EN_CURSO', aciertos: 0, errores: 0, total_objetos: 20,
            precision_pct: null, tiempo_transcurrido_ms: null },
          cierre: null, trabajo: null, fallo: null,
        };
        publicar('activo', 'Intento activo · #' + id);
        return true;
      } catch (error) {
        reflejarError(error, error.incierto
          ? 'Inicio sin confirmar · reintentar puede crear otro intento'
          : 'No se pudo iniciar · ' + error.message);
        return false;
      } finally {
        inicioEnCurso = false;
        publicar();
      }
    },
    registrar({ codigo, idContenedor, tipo }) {
      const actual = intento;
      if (!actual || actual.cierre || actual.oficial.estado !== 'EN_CURSO' || cerrado) return;
      actual.cola.agregar(codigo, idContenedor);
      if (tipo === 'final') actual.cierre = 'finalizar';
      if (actual.fallo) publicar();
      else {
        publicar('sincronizando', 'Sincronizando…');
        void procesar(actual);
      }
    },
    async cancelar() {
      const actual = intento;
      if (!actual) return !inicioEnCurso;
      if (actual.oficial.estado === 'EN_CURSO') actual.cierre = 'cancelar';
      await procesar(actual, Boolean(actual.fallo));
      return actual.oficial.estado !== 'EN_CURSO' && actual.cola.pendientes === 0;
    },
    reconciliar() {
      if (!intento || cerrado) return;
      return procesar(intento, true);
    },
    indicarSinRed() {
      publicar('sin-conexion', 'Sin conexión');
    },
    liberar() {
      cerrado = true;
      revisionSondeo++;
    },
  };
}
