export function crearColaEventos({
  uuid = () => crypto.randomUUID(),
  esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms)),
} = {}) {
  let pendientes = [];
  return {
    get pendientes() { return pendientes.length; },
    agregar(codigo, idContenedor) {
      pendientes.push(Object.freeze({
        codigo, id_contenedor: idContenedor, clave_evento: uuid(),
      }));
    },
    reconciliar(estaConfirmado) {
      pendientes = pendientes.filter((evento) => !estaConfirmado(evento));
    },
    async enviar(solicitar, confirmar, actualizar) {
      while (pendientes.length) {
        const evento = pendientes[0];
        let respuesta;
        for (let reintento = 0; ; reintento++) {
          try {
            respuesta = await solicitar(evento);
            break;
          } catch (error) {
            if (!error.transitorio || reintento === 3) throw error;
            // Una fila de la cola conserva su clave aunque se pierda la respuesta HTTP.
            await esperar(500 * 2 ** reintento);
          }
        }
        confirmar(evento, respuesta);
        pendientes.shift();
        actualizar();
      }
    },
  };
}
