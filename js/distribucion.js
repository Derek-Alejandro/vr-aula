import { Quaternion, Vec3 } from 'cannon-es';
import { CATALOGO, MESA, MESAS, RECIPIENTE } from './config.js';
import { puntoDeMesa } from './coordenadas-mesa.js';
import { colocarCuerpo, sincronizarObjetos } from './objetos.js';

const MARGEN = 0.02;
const FRENTE_CAJA = RECIPIENTE.z + RECIPIENTE.fondo / 2 + RECIPIENTE.grosor;

function barajar(lista, azar) {
  for (let i = lista.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [lista[i], lista[j]] = [lista[j], lista[i]];
  }
  return lista;
}

function crearAzar(semilla) {
  let estado = semilla >>> 0;
  return () => {
    estado = (Math.imul(1664525, estado) + 1013904223) >>> 0;
    return estado / 4294967296;
  };
}

export function distribucionValida(distribucion) {
  return distribucion.every(({ pieza, x, z }, indice) => {
    const { radio } = pieza;
    return Math.abs(x) + radio + MARGEN <= MESA.ancho / 2
      && z + radio + MARGEN <= MESA.fondo / 2
      && z - radio - MARGEN >= FRENTE_CAJA
      && distribucion.slice(0, indice).every((otra) =>
        Math.hypot(x - otra.x, z - otra.z) >= radio + otra.pieza.radio + 0.008);
  });
}

export function distribuirPiezas(piezas, recipientes, semilla) {
  const azar = crearAzar(semilla);
  const categorias = CATALOGO.map(({ id }) => id);
  const extras = barajar([...categorias], azar);
  const bolsas = new Map(categorias.map((id) => [id, barajar(piezas.filter((pieza) => pieza.categoria === id), azar)]));
  const margenCentro = Math.max(...piezas.map(({ radio }) => radio)) + MARGEN + 0.005;
  const pasoX = (MESA.ancho / 2 - margenCentro) * 0.88;
  const zTrasero = FRENTE_CAJA + margenCentro;
  const zFrontal = MESA.fondo / 2 - margenCentro;
  const cajas = recipientes.map(({ cuerpo }) => {
    cuerpo.updateAABB();
    return cuerpo.aabb;
  });
  const posiciones = [];
  const posicion = new Vec3();
  const rotacion = new Quaternion();
  const arriba = new Vec3(0, 1, 0);
  const min = new Vec3();
  const max = new Vec3();

  for (const [indice, mesa] of MESAS.entries()) {
    const piezasMesa = barajar([...categorias, extras[indice]].map((id) => bolsas.get(id).pop()), azar);
    const giros = piezasMesa.map(() => azar() * 2 * Math.PI);
    let validas;
    // Comprobar una segunda cuadrícula con las filas invertidas antes de mover cuerpos.
    for (const [intento, filas] of [[zTrasero, zFrontal], [zFrontal, zTrasero]].entries()) {
      const [zTres, zDos] = filas;
      const rejilla = [[-pasoX, zTres], [0, zTres], [pasoX, zTres], [-pasoX / 2, zDos], [pasoX / 2, zDos]];
      const locales = piezasMesa.map((pieza, i) => ({ pieza, x: rejilla[i][0], z: rejilla[i][1] }));
      if (!distribucionValida(locales)) continue;
      const candidatas = locales.map(({ pieza, x, z }, i) => ({
        pieza,
        origen: {
          mesaId: mesa.id, ...puntoDeMesa(mesa, x, z), y: MESA.altura + pieza.base + 0.003,
          giro: mesa.giro + (intento === 0 ? giros[i] : 0),
        },
      }));
      if (!candidatas.every(({ pieza, origen: { x, y, z, giro } }) => {
        posicion.set(x, y, z);
        rotacion.setFromAxisAngle(arriba, giro);
        pieza.colisionador.calculateWorldAABB(posicion, rotacion, min, max);
        return min.y >= MESA.altura && cajas.every(({ lowerBound, upperBound }) =>
          max.x < lowerBound.x || min.x > upperBound.x || max.y < lowerBound.y
          || min.y > upperBound.y || max.z < lowerBound.z || min.z > upperBound.z)
          && posiciones.every(({ pieza: otra, origen }) =>
            Math.hypot(x - origen.x, z - origen.z) >= pieza.radio + otra.radio);
      })) continue;
      validas = candidatas;
      break;
    }
    if (!validas) throw new Error('No se encontró una distribución segura para ' + mesa.id);
    posiciones.push(...validas);
  }
  for (const { pieza, origen } of posiciones) {
    pieza.origen = origen;
    colocarCuerpo(pieza.cuerpo, origen.x, origen.y, origen.z, origen.giro);
  }
  sincronizarObjetos(piezas);
}
