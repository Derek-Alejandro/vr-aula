import {
  CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, Quaternion,
  Ray, SphereGeometry, Vector3,
} from 'three';
import { ESTACION } from './config.js';

const LADOS = { left: 'Izquierda', right: 'Derecha' };
const ETIQUETAS = { ausente: 'sin seguimiento', lista: 'detectada', pinza: 'pinza activa' };

function crearPuntero(lado, color, articulacion, rayoGeometria, cursorGeometria, esControl = false) {
  const grupo = new Group();
  grupo.visible = false;
  const material = new MeshBasicMaterial({ color });
  const puntos = esControl ? null : new InstancedMesh(articulacion, material, 25);
  if (puntos) {
    puntos.instanceMatrix.setUsage(DynamicDrawUsage);
    puntos.frustumCulled = false;
    grupo.add(puntos);
  }
  const linea = new Mesh(rayoGeometria, material);
  const cursor = new Mesh(cursorGeometria, material);
  grupo.add(linea, cursor);
  return {
    lado, grupo, puntos, linea, cursor, color, esControl, fuente: null, estado: 'ausente', pinza: false,
    pinzaThree: false, probarPinza: false, uiActivada: false,
    seleccionAdelantada: false, confirmarAlSoltar: false,
    rayo: new Ray(),
  };
}

export function crearXR(renderer, escena, conectarEntrada, informar, diagnostico = false) {
  const gestor = renderer.xr;
  gestor.enabled = true;
  gestor.setReferenceSpaceType('local-floor');
  const articulacion = new SphereGeometry(1, 8, 6);
  const rayoGeometria = new CylinderGeometry(0.0018, 0.0018, 1, 6);
  rayoGeometria.rotateX(-Math.PI / 2);
  const cursorGeometria = new SphereGeometry(0.008, 10, 8);
  const manos = {
    left: crearPuntero(LADOS.left, 0x66e7ff, articulacion, rayoGeometria, cursorGeometria),
    right: crearPuntero(LADOS.right, 0xb79aff, articulacion, rayoGeometria, cursorGeometria),
  };
  const controles = {
    left: crearPuntero('Control izquierdo', 0x66e7ff, articulacion, rayoGeometria, cursorGeometria, true),
    right: crearPuntero('Control derecho', 0xb79aff, articulacion, rayoGeometria, cursorGeometria, true),
  };
  const pares = [...Object.entries(manos), ...Object.entries(controles)];
  pares.forEach(([, mano]) => escena.add(mano.grupo));
  const datosInstancia = new Object3D();
  const rotacion = new Quaternion();
  const frente = new Vector3();
  let sesion = null;
  let escuchas = null;
  let referencia = null;
  let solicitando = false;
  let cierre = null;
  let destruido = false;
  const entrada = conectarEntrada(salir);
  const registrar = (mensaje, detalle) => {
    if (diagnostico) console.info('[XR] ' + mensaje, detalle);
  };

  for (const indice of [0, 1]) {
    const control = gestor.getController(indice);
    const manoXR = gestor.getHand(indice);
    for (const tipo of ['connected', 'selectstart', 'selectend']) {
      control.addEventListener(tipo, ({ data }) => registrar('Three.js ' + tipo, {
        indice, lado: data?.handedness, mano: Boolean(data?.hand),
      }));
    }
    manoXR.addEventListener('pinchstart', ({ handedness }) => {
      const mano = manos[handedness];
      if (!mano?.fuente || mano.pinzaThree || !referencia || cierre) return;
      mano.pinzaThree = true;
      mano.probarPinza = true;
      registrar('Three.js pinchstart', mano.lado);
    });
    manoXR.addEventListener('pinchend', ({ handedness }) => {
      const mano = manos[handedness];
      if (!mano?.pinzaThree) return;
      mano.pinzaThree = mano.probarPinza = false;
      if (!mano.pinza) {
        mano.uiActivada = false;
        entrada.terminar(mano, null);
      }
      registrar('Three.js pinchend', mano.lado);
    });
  }

  function publicarManos() {
    entrada.manos(
      Object.entries(manos).map(([lado, mano]) => `${LADOS[lado]}: ${ETIQUETAS[mano.estado]}`),
    );
  }

  function estadoMano(lado, mano, estado) {
    if (mano.estado === estado) return;
    const anterior = mano.estado;
    mano.estado = estado;
    if (mano.esControl) return;
    if (estado === 'ausente' || (estado === 'lista' && anterior === 'ausente')) {
      console.info(`NEXUS XR · Mano ${LADOS[lado].toLowerCase()}: ${ETIQUETAS[estado]}`);
    }
    publicarManos();
  }

  function retirar(lado, mano, motivo = 'Seguimiento perdido') {
    entrada.retirar(mano, motivo);
    mano.grupo.visible = false;
    mano.pinza = false;
    mano.pinzaThree = mano.probarPinza = mano.uiActivada = false;
    mano.seleccionAdelantada = mano.confirmarAlSoltar = false;
    estadoMano(lado, mano, 'ausente');
  }

  function leerRayo(mano, frame) {
    const pose = frame.getPose(mano.fuente.targetRaySpace, referencia);
    if (!pose) return false;
    mano.rayo.origin.copy(pose.transform.position);
    mano.rayo.direction.set(0, 0, -1).applyQuaternion(pose.transform.orientation);
    return true;
  }

  function dibujarArticulaciones(mano, frame, muneca, poseMuneca) {
    let indice = 0;
    for (const articulacionXR of mano.fuente.hand.values()) {
      const pose = articulacionXR === muneca ? poseMuneca : frame.getJointPose(articulacionXR, referencia);
      if (!pose || indice >= 25) continue;
      datosInstancia.position.copy(pose.transform.position);
      datosInstancia.scale.setScalar(pose.radius || 0.007);
      datosInstancia.updateMatrix();
      mano.puntos.setMatrixAt(indice++, datosInstancia.matrix);
    }
    mano.puntos.count = indice;
    mano.puntos.instanceMatrix.needsUpdate = true;
  }

  function dibujarRayo(mano, distancia) {
    mano.rayo.at(distancia / 2, mano.linea.position);
    mano.linea.quaternion.setFromUnitVectors(frente.set(0, 0, -1), mano.rayo.direction);
    mano.linea.scale.z = distancia;
    mano.rayo.at(distancia, mano.cursor.position);
    const sobreBoton = entrada.apuntaPanel(mano);
    mano.linea.material.color.setHex(sobreBoton ? 0x8dffc0 : mano.color);
    mano.cursor.scale.setScalar(mano.pinza || mano.pinzaThree || sobreBoton ? 1.65 : 1);
    mano.grupo.visible = true;
  }

  function actualizar(frame) {
    if (!sesion || cierre) return false;
    if (!referencia) {
      const base = gestor.getReferenceSpace();
      const pose = base && frame.getViewerPose(base);
      if (!pose) return false;
      frente.set(0, 0, -1).applyQuaternion(pose.transform.orientation);
      const rumbo = Math.atan2(-frente.x, -frente.z);
      const aparicion = ESTACION.aparicion;
      rotacion.setFromAxisAngle(frente.set(0, 1, 0), rumbo - aparicion.giro);
      frente.set(aparicion.x, 0, aparicion.z).applyQuaternion(rotacion);
      const { x, z } = pose.transform.position;
      referencia = base.getOffsetReferenceSpace(new XRRigidTransform({
        x: x - frente.x, y: 0, z: z - frente.z,
      }, rotacion));
      gestor.setReferenceSpace(referencia);
      return false;
    }

    for (const [lado, mano] of pares) {
      mano.seleccionAdelantada = false;
      const muneca = mano.fuente?.hand?.get('wrist');
      const poseMuneca = muneca && frame.getJointPose(muneca, referencia);
      if (!mano.fuente || sesion.visibilityState !== 'visible'
        || (!mano.esControl && !poseMuneca) || !leerRayo(mano, frame)) {
        if (mano.estado !== 'ausente') retirar(lado, mano);
        continue;
      }
      estadoMano(lado, mano, mano.pinza ? 'pinza' : 'lista');
      if (poseMuneca) dibujarArticulaciones(mano, frame, muneca, poseMuneca);
      dibujarRayo(mano, entrada.actualizar(mano, mano.rayo));
      if (mano.probarPinza) {
        mano.probarPinza = false;
        if (!mano.pinza && !mano.uiActivada) mano.uiActivada = entrada.iniciar(mano, mano.rayo, true) === true;
        if (cierre) return false;
      }
    }
    entrada.actualizarAspecto();
    return true;
  }

  function sincronizarFuentes() {
    const fuentes = Array.from(sesion.inputSources);
    for (const [lado, mano] of pares) {
      const fuente = fuentes.find((item) => item.handedness === lado && item.targetRayMode === 'tracked-pointer'
        && Boolean(item.hand) !== mano.esControl) ?? null;
      if (mano.fuente !== fuente) {
        retirar(lado, mano);
        mano.fuente = fuente;
        if (fuente) registrar('Fuente de entrada conectada', { lado, mano: !mano.esControl });
        if (fuente && mano.esControl) console.info('NEXUS XR · Control registrado', mano.lado);
      }
    }
  }

  function seleccionar(evento) {
    registrar('Sesión ' + evento.type, { lado: evento.inputSource.handedness, mano: Boolean(evento.inputSource.hand) });
    if (!referencia || cierre || sesion?.visibilityState !== 'visible') return;
    const lado = evento.inputSource.handedness;
    const mano = (evento.inputSource.hand ? manos : controles)[lado];
    if (mano?.fuente !== evento.inputSource) return;
    if (evento.type === 'selectend') {
      if (!mano.pinza) return;
      mano.pinza = false;
      entrada.terminar(mano, mano.confirmarAlSoltar && mano.grupo.visible ? mano.rayo : null);
      mano.confirmarAlSoltar = false;
      if (!mano.pinzaThree) mano.uiActivada = false;
      if (mano.estado === 'pinza') estadoMano(lado, mano, 'lista');
      return;
    }
    // El cuadro de un evento de entrada puede diferir del último cuadro animado.
    if (evento.type === 'select' && mano.uiActivada) return;
    if (evento.type === 'select' && !mano.pinza) {
      // IWER puede enviar select justo antes de selectstart en el mismo cuadro.
      mano.seleccionAdelantada = true;
      return;
    }
    let poseEvento = false;
    try {
      poseEvento = leerRayo(mano, evento.frame);
    } catch (error) {
      registrar('El cuadro del evento no proporcionó una pose', error);
    }
    if (!poseEvento && !mano.grupo.visible) {
      registrar('Selección sin rayo válido', mano.lado);
      retirar(lado, mano);
      return;
    }
    switch (evento.type) {
      case 'selectstart':
        if (mano.pinza) return;
        mano.pinza = true;
        mano.confirmarAlSoltar = mano.seleccionAdelantada;
        mano.seleccionAdelantada = false;
        estadoMano(lado, mano, 'pinza');
        if (!mano.uiActivada) mano.uiActivada = entrada.iniciar(mano, mano.rayo, !poseEvento) === true;
        break;
      case 'select':
        // WebXR emite select antes de selectend al completar una acción.
        if (!mano.pinza) return;
        mano.pinza = false;
        mano.confirmarAlSoltar = false;
        estadoMano(lado, mano, 'lista');
        entrada.terminar(mano, mano.rayo);
        break;
    }
  }

  function limpiar() {
    escuchas?.abort();
    escuchas = null;
    for (const [lado, mano] of pares) {
      retirar(lado, mano, 'Agarre cancelado al cerrar VR');
      mano.fuente = null;
    }
    entrada.manos([]);
    referencia = null;
    sesion = null;
    cierre = null;
  }

  function salir() {
    if (!sesion || cierre) return cierre;
    const activa = sesion;
    for (const [lado, mano] of pares) retirar(lado, mano, 'Agarre cancelado al salir de VR');
    cierre = Promise.resolve().then(() => activa.end()).then(() => true).catch((error) => {
      if (sesion === activa) {
        cierre = null;
        entrada.anunciar('No se pudo cerrar la sesión. Usa la salida del visor.');
      }
      console.error('NEXUS XR · Error al cerrar VR', error);
      return false;
    });
    return cierre;
  }

  return {
    actualizar,
    async entrar() {
      if (sesion || solicitando || destruido) return;
      solicitando = true;
      informar('opening', 'Solicitando VR con manos y controles…');
      console.info('NEXUS XR · Solicitud immersive-vr', { piso: 'local-floor', opcional: 'hand-tracking' });
      try {
        const nueva = await navigator.xr.requestSession('immersive-vr', {
          requiredFeatures: ['local-floor'],
          optionalFeatures: ['hand-tracking'],
        });
        if (destruido) {
          await nueva.end();
          return;
        }
        sesion = nueva;
        const inicio = gestor.setSession(nueva);
        escuchas = new AbortController();
        const opciones = { signal: escuchas.signal };
        nueva.addEventListener('end', () => {
          const solicitada = Boolean(cierre);
          limpiar();
          if (destruido) return;
          const mensaje = solicitada
            ? 'Sesión VR finalizada.'
            : 'La sesión VR terminó desde el visor o el navegador. Puedes volver a entrar.';
          informar('idle', mensaje);
          entrada.anunciar(mensaje);
        }, opciones);
        nueva.addEventListener('inputsourceschange', sincronizarFuentes, opciones);
        nueva.addEventListener('visibilitychange', () => {
          const visible = nueva.visibilityState === 'visible';
          entrada.visibilidad?.(visible);
          if (visible) return;
          for (const [lado, mano] of pares) retirar(lado, mano);
        }, opciones);
        for (const tipo of ['selectstart', 'select', 'selectend']) {
          nueva.addEventListener(tipo, seleccionar, opciones);
        }
        await inicio;
        if (sesion !== nueva) return;
        registrar('Sesión iniciada', { fuentes: nueva.inputSources.length });
        sincronizarFuentes();
        publicarManos();
        entrada.visibilidad?.(nueva.visibilityState === 'visible');
        entrada.anunciar('Sesión VR iniciada. Apunta al marcador con la mano o el control.');
        informar('active', 'Sesión VR iniciada. Usa manos o controles para el marcador.');
      } catch (error) {
        await salir();
        const mensaje = error.name === 'NotAllowedError' || error.name === 'SecurityError'
          ? 'Permiso de VR denegado o bloqueado por el navegador.'
          : error.name === 'NotSupportedError'
            ? 'El entorno no concedió VR con referencia de piso.'
            : 'No se pudo iniciar VR. Revisa Console e inténtalo de nuevo.';
        informar('error', mensaje);
        console.error('NEXUS XR · Error al iniciar VR', error);
      } finally {
        solicitando = false;
      }
    },
    salir,
    async liberar() {
      destruido = true;
      await salir();
      limpiar();
    },
  };
}
