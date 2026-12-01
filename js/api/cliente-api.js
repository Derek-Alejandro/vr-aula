import { REST_BASE_URL } from './config-api.js';

export class ErrorApi extends Error {
  constructor(mensaje, { estado = 0, transitorio = false, incierto = false } = {}) {
    super(mensaje);
    this.estado = estado;
    this.transitorio = transitorio;
    this.incierto = incierto;
  }
}

export function crearClienteApi({ solicitar = globalThis.fetch.bind(globalThis), timeoutMs = 8000 } = {}) {
  async function pedir(ruta, { metodo = 'GET', token, datos, esperado = 200 } = {}) {
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), timeoutMs);
    const headers = { Accept: 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    if (datos) headers['Content-Type'] = 'application/json';
    try {
      const respuesta = await solicitar(REST_BASE_URL + ruta, {
        method: metodo, headers, signal: controlador.signal, cache: 'no-store', credentials: 'omit', redirect: 'error',
        body: datos ? JSON.stringify(datos) : undefined,
      });
      if (respuesta.status !== esperado) {
        const estado = respuesta.status;
        const transitorio = estado === 408 || estado === 429 || estado >= 500;
        throw new ErrorApi('Error de comunicación · HTTP ' + estado, {
          estado, transitorio, incierto: estado === 408 || estado >= 500 || respuesta.ok,
        });
      }
      try {
        return await respuesta.json();
      } catch {
        throw new ErrorApi('Respuesta del servidor incompleta', { transitorio: true, incierto: true });
      }
    } catch (error) {
      if (error instanceof ErrorApi) throw error;
      throw new ErrorApi('Sin conexión o sin respuesta del servidor', { transitorio: true, incierto: true });
    } finally {
      clearTimeout(temporizador);
    }
  }

  const ruta = (id, recurso) => '/api/intentos/' + id + '/' + recurso;
  return {
    health: () => pedir('/api/health'),
    ready: () => pedir('/api/ready'),
    iniciar: () => pedir('/api/intentos', { metodo: 'POST', esperado: 201 }),
    dashboard: (id) => pedir(ruta(id, 'dashboard')),
    eventos: (id) => pedir(ruta(id, 'eventos')),
    registrar: (id, token, datos) => pedir(ruta(id, 'eventos'), { metodo: 'POST', token, datos }),
    finalizar: (id, token) => pedir(ruta(id, 'finalizar'), { metodo: 'PUT', token }),
    cancelar: (id, token) => pedir(ruta(id, 'cancelar'), { metodo: 'PUT', token }),
  };
}
