import { crearClienteApi } from '../api/cliente-api.js';
import { REST_BASE_URL } from '../api/config-api.js';

const prefijos = ['ESF', 'CUB', 'PIR', 'HEX'];
const tipos = ['Esfera', 'Cubo', 'Pirámide', 'Prisma hexagonal'];
const nombres = ['Esferas', 'Cubos', 'Pirámides', 'Prismas hexagonales'];
const json = (valor, status = 200) => new Response(JSON.stringify(valor), { status });

export function crearBackendSimulado({ antes = () => {}, despues = (_, respuesta) => respuesta } = {}) {
  const intentos = new Map();
  const solicitudes = [];
  let eventoId = 0;

  function responder({ ruta, method, headers, datos }) {
    if (method === 'GET' && ruta === '/api/health') return json({ status: 'ok' });
    if (method === 'GET' && ruta === '/api/ready') return json({ estado: 'ok' });
    if (method === 'POST' && ruta === '/api/intentos') {
      if (datos !== undefined) return json({}, 422);
      const id_intento = intentos.size + 1;
      const token = id_intento.toString(16).padStart(64, '0');
      intentos.set(id_intento, { token, inicio: Date.now(), fin: null, estado: 'EN_CURSO', eventos: new Map() });
      return json({ id_intento, token }, 201);
    }
    const segmentos = ruta.match(/^\/api\/intentos\/(\d+)\/(dashboard|eventos|finalizar|cancelar)$/);
    if (!segmentos) return json({}, 404);
    const id = Number(segmentos[1]);
    const recurso = segmentos[2];
    const intento = intentos.get(id);
    if (!intento) return json({}, 404);
    const eventos = [...intento.eventos.values()];
    const ms = () => (intento.fin ?? Date.now()) - intento.inicio;
    function resumen() {
      const aciertos = [...intento.eventos.values()].filter((evento) => evento.es_correcto).length;
      const total = intento.eventos.size;
      return {
        id_intento: id, estado: intento.estado, total_objetos: 20, aciertos, errores: total - aciertos,
        fecha_hora_inicio: new Date(intento.inicio).toISOString(),
        fecha_hora_fin: intento.fin === null ? null : new Date(intento.fin).toISOString(),
        progreso: aciertos * 5, precision_pct: total ? Math.round(10000 * aciertos / total) / 100 : null,
        tiempo_transcurrido_ms: ms(),
      };
    }

    if (method === 'GET' && recurso === 'dashboard') {
      return json({ resumen: resumen(), contenedores: nombres.map((nombre, i) => {
        const filas = eventos.filter((evento) => evento.contenedor === nombre);
        const aciertos = filas.filter((evento) => evento.es_correcto).length;
        return { id_contenedor: i + 1, nombre, aciertos, errores: filas.length - aciertos, total_esperado: 5 };
      }) });
    }
    if (method === 'GET' && recurso === 'eventos') return json(eventos.reverse());
    if (headers.Authorization !== 'Bearer ' + intento.token) return json({}, 403);

    if (method === 'POST' && recurso === 'eventos') {
      const { codigo, id_contenedor, clave_evento } = datos ?? {};
      const contenedor = nombres[id_contenedor - 1];
      const tipo = prefijos.indexOf(codigo?.slice(0, 3));
      if (tipo < 0 || !contenedor || !clave_evento || headers['Content-Type'] !== 'application/json') return json({}, 422);
      const previo = intento.eventos.get(clave_evento);
      if (previo) return previo.codigo === codigo && previo.contenedor === contenedor ? json(previo) : json({}, 409);
      if (intento.estado !== 'EN_CURSO' || eventos.some((evento) => evento.codigo === codigo && evento.es_correcto)) {
        return json({}, 409);
      }
      const evento = {
        id_evento: ++eventoId, id_intento: id, clave_evento, codigo, contenedor, tipo_objeto: tipos[tipo],
        es_correcto: tipo + 1 === id_contenedor, fecha_hora: new Date().toISOString(), tiempo_transcurrido_ms: ms(),
      };
      intento.eventos.set(clave_evento, evento);
      return json(evento);
    }

    if (method === 'PUT' && (recurso === 'finalizar' || recurso === 'cancelar')) {
      const estado = recurso === 'finalizar' ? 'FINALIZADO' : 'CANCELADO';
      if (intento.estado !== 'EN_CURSO' && intento.estado !== estado) return json({}, 403);
      if (estado === 'FINALIZADO' && resumen().aciertos !== 20) return json({}, 409);
      intento.estado = estado;
      intento.fin ??= Date.now();
      return json(resumen());
    }
    return json({}, 404);
  }

  return {
    solicitudes,
    async solicitar(url, { method, headers, body, signal }) {
      if (!url.startsWith(REST_BASE_URL + '/api/')) throw new Error('El simulador solo acepta la API del proxy');
      const solicitud = { ruta: new URL(url).pathname, method, headers, datos: body && JSON.parse(body), signal };
      solicitudes.push(solicitud);
      const respuesta = await antes(solicitud) ?? responder(solicitud);
      return despues(solicitud, respuesta);
    },
  };
}

export function crearApiSimulada() {
  return { ...crearClienteApi(crearBackendSimulado()), simulado: true };
}
