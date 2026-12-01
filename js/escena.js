import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { crearFisica } from './fisica.js';
import { crearMobiliario } from './mobiliario.js';
import { crearObjetos } from './objetos.js';
import { crearLaboratorio } from './laboratorio.js';
import { crearPanelVR } from './panel-vr.js';
import { crearInteraccion } from './interaccion.js';
import { crearXR } from './xr.js';
import { crearAudio } from './audio.js';
import { crearAgarres } from './agarre.js';
import { AULA, CLASIFICACION, ESTACION, MESA } from './config.js';
import { crearAmbiente } from './ambiente.js';
import { crearGestionIntento } from './api/gestion-intento.js';

const URL_AULA = new URL('../assets/models/salon_aula.glb', import.meta.url).href;

function colocarPanelEnAula(aula, panel, piso) {
  const ajuste = AULA.panel;
  const pizarron = aula.getObjectByName('pizarron_pizarron');
  const limites = pizarron && new THREE.Box3().setFromObject(pizarron);
  const medidas = limites?.getSize(new THREE.Vector3());
  if (medidas && !limites.isEmpty() && medidas.z <= 0.05 && medidas.x > 0 && medidas.y > 0) {
    const centro = limites.getCenter(new THREE.Vector3());
    // En este GLB el pizarrón es paralelo al plano XY de la escena.
    const haciaInterior = piso.getCenter(new THREE.Vector3()).z >= centro.z ? 1 : -1;
    const cara = haciaInterior > 0 ? limites.max.z : limites.min.z;
    const tamanoPanel = panel.limites.getSize(new THREE.Vector3());
    const escala = ajuste.ocupacionMaxima * Math.min(medidas.x / tamanoPanel.x, medidas.y / tamanoPanel.y);
    panel.grupo.scale.set(escala, escala, ajuste.escalaProfundidad);
    panel.grupo.rotation.y = haciaInterior > 0 ? 0 : Math.PI;
    panel.grupo.position.set(centro.x, centro.y,
      cara + haciaInterior * (ajuste.separacion - panel.limites.min.z * ajuste.escalaProfundidad));
  } else {
    console.warn('NEXUS XR · Pizarrón sin una cara XY identificable. Se usará la calibración de AULA.panel.');
    panel.grupo.position.fromArray(ajuste.posicion);
    panel.grupo.rotation.set(...ajuste.rotacion);
    panel.grupo.scale.fromArray(ajuste.escala);
  }
  return medidas;
}

function diagnosticarAula(aula, piso, pizarron, cuerposMesas) {
  const paredes = new THREE.Box3();
  const obstaculos = [];
  aula.traverse((objeto) => {
    if (objeto.name.startsWith('pared_')) paredes.expandByObject(objeto);
    if (/^(pared_|columna_|puerta_)/.test(objeto.name)) {
      obstaculos.push(new THREE.Box3().setFromObject(objeto).expandByScalar(ESTACION.margenArquitectura));
    }
  });
  const mesasDespejadas = cuerposMesas.every((cuerpo) => {
    cuerpo.updateAABB();
    const { lowerBound, upperBound } = cuerpo.aabb;
    const limites = new THREE.Box3(
      new THREE.Vector3().copy(lowerBound), new THREE.Vector3().copy(upperBound),
    );
    return !obstaculos.some((obstaculo) => obstaculo.intersectsBox(limites));
  });
  const planta = piso.getSize(new THREE.Vector3());
  const altura = paredes.getSize(new THREE.Vector3()).y;
  const medidas = [planta.x, planta.z, altura];
  const nivelPiso = piso.getCenter(new THREE.Vector3()).y;
  // local-floor sitúa los pies en el origen y conserva la altura que mide el visor.
  const { x, z } = ESTACION.aparicion;
  const origenSobrePiso = piso.min.x < x && piso.max.x > x && piso.min.z < z
    && piso.max.z > z && Math.abs(nivelPiso) <= AULA.tolerancia;
  const escalaCorrecta = !paredes.isEmpty() && planta.y <= AULA.tolerancia
    && medidas.every((valor, i) => Math.abs(valor - AULA.dimensiones[i]) <= AULA.tolerancia);
  console.info('NEXUS XR · Dimensiones del aula (m)', {
    ancho: planta.x, largo: planta.z, alturaParedes: altura, nivelPiso,
    escalaCorrecta, origenWebXR: [x, 0, z], origenSobrePiso, alturaMesa: MESA.altura, mesasDespejadas,
    pizarron: pizarron && { ancho: pizarron.x, alto: pizarron.y, espesor: pizarron.z },
  });
  if (!escalaCorrecta) console.warn('NEXUS XR · Revisa las dimensiones y la orientación del GLB.');
  if (!mesasDespejadas) console.warn('NEXUS XR · Alguna mesa invade el margen de la arquitectura.');
}

function liberarObjetos(raiz) {
  const geometrias = new Set();
  const materiales = new Set();
  const texturas = new Set();
  raiz.traverse((objeto) => {
    if (objeto.isInstancedMesh) objeto.dispose();
    if (objeto.geometry) geometrias.add(objeto.geometry);
    if (objeto.material) {
      for (const material of [].concat(objeto.material)) materiales.add(material);
    }
  });
  geometrias.forEach((geometria) => geometria.dispose());
  materiales.forEach((material) => {
    for (const valor of Object.values(material)) {
      if (valor?.isTexture) texturas.add(valor);
    }
    material.dispose();
  });
  texturas.forEach((textura) => textura.dispose());
}

export function crearVistaPrevia(contenedor, informarCarga, informarXR, diagnosticoXR, api, informarREST) {
  const escena = new THREE.Scene();
  const ambienteOriginal = crearAmbiente();
  escena.add(ambienteOriginal);

  const fisica = crearFisica();
  const agarres = crearAgarres(fisica.mundo);
  const mobiliario = crearMobiliario(escena, fisica);
  const laboratorio = crearLaboratorio(fisica, crearObjetos(escena, fisica), mobiliario);
  const { clasificacion } = laboratorio;
  const panel = crearPanelVR();
  escena.add(panel.grupo);
  const audio = crearAudio();

  const camara = new THREE.PerspectiveCamera(49, 1, 0.05, 30);
  camara.position.set(0, 3.45, 2.52);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  const lienzo = renderer.domElement;
  contenedor.append(lienzo);
  const controles = new OrbitControls(camara, lienzo);
  controles.target.set(0, 0.95, -1.42);
  controles.enablePan = false;
  controles.minDistance = 2.65;
  controles.maxDistance = 7;
  controles.minPolarAngle = 0.45;
  controles.maxPolarAngle = 1.41;
  controles.minAzimuthAngle = -1.02;
  controles.maxAzimuthAngle = 1.02;
  controles.update();

  let cuadroVisible = false;
  let estadoAula = 'pending';
  let liberada = false;
  let necesitaRender = true;
  let gestionandoXR = false;
  let interaccion;
  let destelloHasta = 0;
  let xrVisible = false;
  let accionEnCurso = false;
  let cierrePendiente = null;
  const gestion = crearGestionIntento(api, (estado) => {
    informarREST(estado);
    invalidar();
  });
  const tamanoVista = new THREE.Vector2();

  function invalidar() {
    necesitaRender = true;
  }

  async function cargarAula() {
    informarCarga('pending', 'Cargando el aula de SketchUp…');
    try {
      const { scene: aula } = await new GLTFLoader().loadAsync(URL_AULA);
      if (liberada) {
        liberarObjetos(aula);
        return;
      }

      // El GLB ya mide 7.50 × 8.60 m, con +Y arriba y las paredes a 3.20 m.
      // Centrar la planta en el soporte físico y alinear el piso con Y = 0.
      const nodoPiso = aula.getObjectByName('piso_piso');
      const piso = new THREE.Box3().setFromObject(nodoPiso);
      const centro = piso.getCenter(new THREE.Vector3());
      aula.position.set(-centro.x, -centro.y, -1 - centro.z);
      aula.updateMatrixWorld(true);
      piso.setFromObject(nodoPiso);
      const pizarron = colocarPanelEnAula(aula, panel, piso);
      diagnosticarAula(aula, piso, pizarron, mobiliario.cuerposMesas);

      const luzAmbiente = new THREE.HemisphereLight(0xffffff, 0xc9bca8, 1.8);
      const luzInterior = new THREE.DirectionalLight(0xfff4e5, 1.35);
      luzInterior.position.set(1.5, 3, 2);
      escena.add(aula, luzAmbiente, luzInterior);
      ambienteOriginal.visible = false;
      mobiliario.pisoVisual.visible = false;
      mobiliario.cuadricula.visible = false;

      // Mantener la cámara de escritorio dentro del salón al orbitar.
      camara.position.set(0, 2.6, 2.65);
      controles.target.set(0, 1.25, -0.52);
      controles.maxDistance = 3.5;
      controles.minPolarAngle = 1.02;
      controles.update();
      estadoAula = 'ready';
    } catch (error) {
      if (liberada) return;
      estadoAula = 'fallback';
      console.error('NEXUS XR · No se pudo cargar el aula', URL_AULA, error);
    }
    cuadroVisible = false;
    invalidar();
  }

  function reiniciar() {
    interaccion.cancelarTodo('Agarre cancelado al reiniciar');
    laboratorio.reiniciar();
    invalidar();
  }

  function actualizarVisibilidad(visible) {
    xrVisible = visible;
    const ahora = performance.now();
    if (visible && !cierrePendiente) clasificacion.reanudar(ahora);
    else clasificacion.pausar(ahora);
    fisica.interrumpir();
    invalidar();
  }

  function informarDeposito(aviso) {
    gestion.registrar(aviso);
    destelloHasta = performance.now() + CLASIFICACION.avisoMs;
    audio.reproducir(aviso.tipo);
    console.info('NEXUS XR · ' + aviso.texto, aviso.piezaId);
  }

  function actualizarIndicadores(tiempo) {
    const resumen = clasificacion.resumen(tiempo);
    panel.mostrarActividad(resumen, clasificacion.categorias, gestion.vista(), accionEnCurso, api.simulado);
    const aviso = resumen.aviso;
    for (const recipiente of mobiliario.recipientes) {
      const orientacion = laboratorio.piezas.some((pieza) => pieza.recipienteId === recipiente.id && agarres.estaSujeta(pieza));
      const confirmar = aviso?.recipienteId === recipiente.id && tiempo < destelloHasta;
      recipiente.material.emissive.setHex(confirmar ? (aviso.tipo === 'error' ? 0xff4444 : 0x54ed98) : recipiente.material.color.getHex());
      recipiente.material.emissiveIntensity = confirmar ? 0.24 : orientacion ? 0.14 : 0;
    }
  }

  async function ejecutarControl(id, salir = xr.salir) {
    if (accionEnCurso || liberada) return false;
    accionEnCurso = true;
    invalidar();
    try {
      if (diagnosticoXR) console.info('[UI] Botón identificado', id);
      if (id === 'comenzar' && !gestion.vista().recuperable && !cierrePendiente) {
        if (clasificacion.estado !== 'lista') return false;
        const desdeXR = gestionandoXR;
        if (!await gestion.iniciar() || liberada) return false;
        laboratorio.comenzar(performance.now());
        if (desdeXR && !xrVisible) clasificacion.pausar(performance.now());
      } else if (id === 'reiniciar' || id === 'salir-vr' || cierrePendiente) {
        const control = ['reiniciar', 'salir-vr'].includes(id) ? id : cierrePendiente;
        const activo = gestion.vista().oficial?.estado === 'EN_CURSO';
        cierrePendiente = control;
        clasificacion.pausar(performance.now());
        interaccion.cancelarTodo('Agarre cancelado al cerrar el intento');
        if (activo || gestion.vista().pendientes) {
          if (!await gestion.cancelar() || liberada) return false;
        }
        if (control === 'reiniciar' || gestion.vista().oficial?.estado === 'CANCELADO') reiniciar();
        cierrePendiente = null;
        if (control === 'salir-vr' && gestionandoXR) {
          actualizarVisibilidad(false);
          if (await salir() === false) return false;
        }
      } else if (id === 'sincronizar' || id === 'comenzar') {
        if (!await gestion.reconciliar()) return false;
      }
      if (diagnosticoXR) console.info('[UI] Acción ejecutada', id);
      return true;
    } catch (error) {
      console.error('[UI] Error al ejecutar ' + id, error);
      return false;
    } finally {
      accionEnCurso = false;
      invalidar();
    }
  }

  function alRecuperarRed() {
    if (gestion.vista().reintentoAutomatico) void ejecutarControl('sincronizar');
    else if (gestion.vista().id && gestion.vista().estado === 'sin-conexion') void gestion.reconciliar();
    else if (gestion.vista().id === null) void gestion.comprobar();
  }

  const xr = crearXR(renderer, escena, (salir) => {
    interaccion = crearInteraccion(laboratorio, agarres, mobiliario.superficies, panel.botones,
      (id) => ejecutarControl(id, salir), () => estadoAula === 'ready' ? AULA.panel.alcance : 4,
      diagnosticoXR ? panel.grupo : null);
    return {
      ...interaccion,
      manos: panel.mostrarManos,
      visibilidad: actualizarVisibilidad,
      anunciar: (mensaje) => console.info('NEXUS XR · ' + mensaje),
    };
  }, (estado, mensaje) => {
    const anterior = gestionandoXR;
    gestionandoXR = estado === 'opening' || estado === 'active';
    controles.enabled = !gestionandoXR;
    fisica.interrumpir();
    if (anterior && !gestionandoXR) {
      actualizarVisibilidad(false);
      controles.reset();
      redimensionar();
      invalidar();
    }
    informarXR(estado, mensaje);
  }, diagnosticoXR);

  function redimensionar() {
    const { clientWidth: ancho, clientHeight: alto } = contenedor;
    if (gestionandoXR || renderer.xr.isPresenting || !ancho || !alto) return;
    camara.aspect = ancho / alto;
    const fov = THREE.MathUtils.degToRad(49);
    camara.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(fov / 2) * Math.max(1, 1.22 / camara.aspect)));
    camara.updateProjectionMatrix();
    const escala = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt((3840 * 2160) / (ancho * alto)));
    renderer.getSize(tamanoVista);
    if (tamanoVista.x !== ancho || tamanoVista.y !== alto || renderer.getPixelRatio() !== escala) {
      renderer.setDrawingBufferSize(ancho, alto, escala);
    }
    invalidar();
  }

  function renderizar(tiempo, frame) {
    try {
      const suspendida = frame ? frame.session.visibilityState !== 'visible' : document.hidden || gestionandoXR;
      if (suspendida) {
        fisica.interrumpir();
        return;
      }
      if (frame) {
        escena.updateMatrixWorld();
        if (!xr.actualizar(frame)) return;
        if (clasificacion.estado === 'pausa' && !cierrePendiente) clasificacion.reanudar(tiempo);
      }
      const hayMovimiento = laboratorio.paso(tiempo, agarres, informarDeposito);
      if (!frame && !necesitaRender && !hayMovimiento) return;
      necesitaRender = false;
      actualizarIndicadores(tiempo);
      panel.dibujarSiCambio();
      renderer.render(escena, camara);
    } catch (error) {
      if (frame) {
        cuadroVisible = false;
        informarCarga('error', 'Error durante el render XR. Revisa Console.');
        void xr.salir();
      } else {
        queueMicrotask(() => renderer.setAnimationLoop(null));
        informarCarga('error', 'Se interrumpió la vista previa. Revisa Console y recarga la página.');
      }
      console.error('NEXUS XR · Error durante el cuadro', error);
      interaccion.cancelarTodo('Agarre cancelado por error de simulación');
      return;
    }

    if (!cuadroVisible && estadoAula !== 'pending' && !renderer.getContext().isContextLost()) {
      cuadroVisible = true;
      if (estadoAula === 'ready') {
        informarCarga('ready', 'Aula cargada · Simulación física activa');
      } else {
        informarCarga('fallback', 'No se pudo cargar salon_aula.glb. El laboratorio original sigue disponible.');
      }
    }
  }

  function perderContexto(evento) {
    evento.preventDefault();
    fisica.interrumpir();
    interaccion.cancelarTodo('Agarre cancelado por pérdida de WebGL');
    renderer.setAnimationLoop(null);
    void xr.salir();
    informarCarga('error', 'Se perdió el contexto WebGL. Si la vista no se recupera, recarga la página.');
  }

  function restaurarContexto() {
    cuadroVisible = false;
    informarCarga('pending', 'Restaurando la vista previa WebGL…');
    redimensionar();
    renderer.setAnimationLoop(renderizar);
  }

  const observador = new ResizeObserver(redimensionar);
  observador.observe(contenedor);
  window.addEventListener('resize', redimensionar);
  window.addEventListener('online', alRecuperarRed);
  window.addEventListener('offline', gestion.indicarSinRed);
  document.addEventListener('visibilitychange', fisica.interrumpir);
  controles.addEventListener('change', invalidar);
  lienzo.addEventListener('webglcontextlost', perderContexto);
  lienzo.addEventListener('webglcontextrestored', restaurarContexto);
  redimensionar();
  renderer.setAnimationLoop(renderizar);
  void cargarAula();
  void gestion.comprobar();

  return {
    ejecutarControl,
    reiniciar: () => ejecutarControl('reiniciar'),
    probarCaida() {
      const iniciada = laboratorio.probarCaida();
      if (iniciada) invalidar();
      return iniciada;
    },
    entrar() {
      controles.saveState();
      audio.activar();
      return xr.entrar();
    },
    async liberar() {
      liberada = true;
      gestion.liberar();
      observador.disconnect();
      window.removeEventListener('resize', redimensionar);
      window.removeEventListener('online', alRecuperarRed);
      window.removeEventListener('offline', gestion.indicarSinRed);
      document.removeEventListener('visibilitychange', fisica.interrumpir);
      controles.removeEventListener('change', invalidar);
      controles.dispose();
      renderer.setAnimationLoop(null);
      await xr.liberar();
      agarres.cancelarTodo();
      fisica.liberar();
      audio.liberar();
      lienzo.removeEventListener('webglcontextlost', perderContexto);
      lienzo.removeEventListener('webglcontextrestored', restaurarContexto);
      liberarObjetos(escena);
      renderer.dispose();
      lienzo.remove();
    },
  };
}
