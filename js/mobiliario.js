import * as THREE from 'three';
import { CATALOGO, MESA, MESAS, RECIPIENTE } from './config.js';
import { puntoDeMesa } from './coordenadas-mesa.js';
import { agregarCaja } from './fisica.js';
import { crearSuperficieTexto } from './panel-vr.js';

export function crearMobiliario(escena, fisica) {
  const caja = new THREE.BoxGeometry(1, 1, 1);
  const grafito = new THREE.MeshStandardMaterial({ color: 0x283d53, roughness: 0.75 });
  const azul = new THREE.MeshStandardMaterial({ color: 0x142436, roughness: 0.85 });
  const cian = new THREE.MeshBasicMaterial({ color: 0x45cfe3 });
  const superficies = [];
  const cuerposMesas = [];
  const recipientes = [];

  function bloque(material, ancho, alto, fondo, x, y, z, bloqueaRayo = false, grupo = escena) {
    const malla = new THREE.Mesh(caja, material);
    malla.scale.set(ancho, alto, fondo);
    malla.position.set(x, y, z);
    grupo.add(malla);
    if (bloqueaRayo) superficies.push(malla);
    return malla;
  }

  const pisoVisual = bloque(azul, 8, 0.16, 8, 0, -0.08, -1);
  const piso = fisica.agregarEstatico(0, -0.08, -1);
  agregarCaja(piso, 8, 0.16, 8);

  const cuadricula = new THREE.GridHelper(7, 28, 0x30516a, 0x23394e);
  cuadricula.position.set(0, 0.001, -0.28);
  escena.add(cuadricula);

  for (const mesa of MESAS) {
    const { x, z, giro } = mesa;
    const grupo = new THREE.Group();
    grupo.name = 'Mesa ' + mesa.id;
    grupo.position.set(x, 0, z);
    grupo.rotation.y = giro;
    escena.add(grupo);
    const yCubierta = MESA.altura - MESA.grosor / 2;
    bloque(grafito, MESA.ancho, MESA.grosor, MESA.fondo, 0, yCubierta, 0, true, grupo);
    const soporte = fisica.agregarEstatico(x, yCubierta, z);
    soporte.quaternion.copy(grupo.quaternion);
    cuerposMesas.push(soporte);
    agregarCaja(soporte, MESA.ancho, MESA.grosor, MESA.fondo);

    for (const lado of [-1, 1]) {
      const xPata = lado * 0.26;
      const altoPata = MESA.altura - MESA.grosor;
      bloque(azul, 0.095, altoPata, 0.68, xPata, altoPata / 2, 0, true, grupo);
      agregarCaja(soporte, 0.095, altoPata, 0.68, xPata, altoPata / 2 - yCubierta);
    }
    bloque(cian, 0.68, 0.008, 0.008, 0, MESA.altura - 0.025, MESA.fondo / 2 + 0.002, false, grupo);

    const categoria = CATALOGO.find(({ id }) => id === mesa.categoria);
    const { ancho, fondo, alto, grosor } = RECIPIENTE;
    const y = MESA.altura;
    const centro = puntoDeMesa(mesa, 0, RECIPIENTE.z);
    const cuerpo = fisica.agregarEstatico(centro.x, y, centro.z, fisica.materiales.recipiente);
    cuerpo.quaternion.copy(grupo.quaternion);
    const material = new THREE.MeshStandardMaterial({ color: categoria.color, roughness: 0.62, metalness: 0.18 });
    const colorEtiqueta = '#' + categoria.color.toString(16).padStart(6, '0');

    function lado(materialLado, anchoLado, altoLado, fondoLado, dx, dy, dz) {
      bloque(materialLado, anchoLado, altoLado, fondoLado, dx, y + dy, RECIPIENTE.z + dz, true, grupo);
      agregarCaja(cuerpo, anchoLado, altoLado, fondoLado, dx, dy, dz);
    }

    lado(azul, ancho + 2 * grosor, grosor, fondo + 2 * grosor, 0, grosor / 2, 0);
    for (const signo of [-1, 1]) {
      lado(material, grosor, alto, fondo, signo * (ancho + grosor) / 2, grosor + alto / 2, 0);
      lado(material, ancho + 2 * grosor, alto, grosor, 0, grosor + alto / 2, signo * (fondo + grosor) / 2);
    }

    const { malla } = crearSuperficieTexto(0.46, 0.085, 480, (ctx, w, h) => {
      ctx.fillStyle = '#101c2d';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = colorEtiqueta;
      ctx.font = 'bold 33px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(categoria.simbolo + '  ' + categoria.nombre, w / 2, h / 2, w - 24);
    });
    malla.position.set(0, y + grosor + alto * 0.60, RECIPIENTE.z + fondo / 2 + grosor + 0.001);
    grupo.add(malla);

    const interior = {
      min: { x: -ancho / 2, y: grosor, z: -fondo / 2 },
      max: { x: ancho / 2, y: grosor + alto, z: fondo / 2 },
    };
    const matrizRecipiente = new THREE.Matrix4().compose(
      new THREE.Vector3(centro.x, y, centro.z), grupo.quaternion, new THREE.Vector3(1, 1, 1),
    );
    const volumen = new THREE.Box3(
      new THREE.Vector3().copy(interior.min), new THREE.Vector3().copy(interior.max),
    ).applyMatrix4(matrizRecipiente);
    recipientes.push({
      id: 'recipiente-' + categoria.id, idContenedor: categoria.idContenedor,
      categoria: categoria.id, mesaId: mesa.id, cuerpo, material, interior, volumen,
    });
  }
  return { piso, pisoVisual, cuadricula, cuerposMesas, recipientes, superficies };
}
