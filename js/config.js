export const MESA = Object.freeze({ ancho: 0.74, fondo: 0.92, altura: 0.78, grosor: 0.065 });
export const AULA = Object.freeze({
  dimensiones: Object.freeze([7.50, 8.60, 3.20]),
  tolerancia: 0.02,
  panel: Object.freeze({
    ocupacionMaxima: 0.90, separacion: 0.015, escalaProfundidad: 0.07, alcance: 6,
    posicion: Object.freeze([-0.18, 1.44, -5.053]),
    rotacion: Object.freeze([0, 0, 0]),
    escala: Object.freeze([1.44, 1.44, 0.07]),
  }),
});
export const RECIPIENTE = Object.freeze({ ancho: 0.48, fondo: 0.42, alto: 0.20, grosor: 0.02, z: -0.21 });

export const FISICA = Object.freeze({
  gravedad: -3.6, paso: 1 / 60, subpasos: 4, saltoMaximo: 0.25,
  amortiguacionLineal: 0.05, amortiguacionAngular: 0.08,
  velocidadReposo: 0.07, tiempoReposo: 0.7,
  contactos: Object.freeze({
    pieza: [0.38, 0.10], soporte: [0.62, 0.08], recipiente: [0.55, 0.10],
  }),
  agarre: Object.freeze({
    velocidadAncla: 1.65, velocidadSujeta: 1.85, velocidadLibre: 1.6,
    velocidadAngular: 4, velocidadAngularLibre: 2.5,
    inerciaLiberacion: 0.88, aceleracionPorEje: 90, suavizado: 20,
    alturaMinima: 0.10, alturaMaxima: 2.7,
  }),
  recuperacion: Object.freeze({
    alturaPiso: 0.21, velocidadPiso: 0.30, esperaPiso: 0.8,
    yMin: -0.25, xMax: 4.1, zMin: -5.1, zMax: 3.1,
  }),
});

export const CLASIFICACION = Object.freeze({
  tolerancia: 0.035, estabilidad: 0.18, velocidad: 0.30, velocidadAngular: 1.25, avisoMs: 2200,
  ocupacionMinima: 0.52, profundidadMinima: 0.035, inmersionMinima: 0.065,
  diagnostico: true,
});

export const ESTACION = Object.freeze({
  aparicion: Object.freeze({ x: 0, z: 0, giro: 0 }),
  margenArquitectura: 0.45,
});

// Coordenadas X de NEXUS XR 3.2 y profundidad media de sus cuatro mesas.
const zFila = -1.41;
export const MESAS = Object.freeze([
  { id: 'm1', x: -1.22, z: zFila, giro: 0, categoria: 'esfera' },
  { id: 'm2', x: -0.41, z: zFila, giro: 0, categoria: 'cubo' },
  { id: 'm3', x: 0.41, z: zFila, giro: 0, categoria: 'piramide' },
  { id: 'm4', x: 1.22, z: zFila, giro: 0, categoria: 'prisma' },
]);

export const CATALOGO = Object.freeze([
  { id: 'esfera', prefijoCodigo: 'ESF', idContenedor: 1, nombre: 'Esfera', simbolo: '●', color: 0x46dfee, ancho: 0.12, alto: 0.12, masa: 0.10 },
  { id: 'cubo', prefijoCodigo: 'CUB', idContenedor: 2, nombre: 'Cubo', simbolo: '■', color: 0xffb747, ancho: 0.12, alto: 0.12, masa: 0.14 },
  { id: 'piramide', prefijoCodigo: 'PIR', idContenedor: 3, nombre: 'Pirámide', simbolo: '▲', color: 0xf45cc7, ancho: 0.13, alto: 0.14, masa: 0.08 },
  { id: 'prisma', prefijoCodigo: 'HEX', idContenedor: 4, nombre: 'Prisma hexagonal', simbolo: '⬢', color: 0xb190ff, ancho: 0.13, alto: 0.12, masa: 0.12 },
]);
