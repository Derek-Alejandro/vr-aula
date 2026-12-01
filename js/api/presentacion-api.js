export function textoEstadoREST({ mensaje, id, pendientes }) {
  return mensaje + (id && !mensaje.endsWith('#' + id) ? ' · #' + id : '')
    + (id ? ' · ' + pendientes + ' pendientes' : '');
}

export function textoResumenOficial(oficial) {
  if (!oficial) return 'Resultados oficiales · sin intento';
  const ms = oficial.tiempo_transcurrido_ms;
  const segundos = Math.floor(ms / 1000);
  const tiempo = ms === null ? '—' : [Math.floor(segundos / 60), segundos % 60]
    .map((valor) => String(valor).padStart(2, '0')).join(':');
  const precision = oficial.precision_pct === null ? '—' : oficial.precision_pct.toFixed(1).replace('.', ',') + ' %';
  return 'Oficial · ' + oficial.aciertos + '/' + oficial.total_objetos + ' aciertos · '
    + oficial.errores + ' errores · ' + precision + ' precisión · ' + tiempo + ' RDS';
}
