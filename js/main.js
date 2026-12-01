import {
  comprobarRecursosPortada, comprobarWebXR, mostrarCarga, mostrarREST, mostrarXR, prepararPantallaCompleta,
} from './portada.js';
import { crearClienteApi } from './api/cliente-api.js';

const boton = document.querySelector('#entrar-vr');
const probarCaida = document.querySelector('#prueba-caida');
const reiniciarFisica = document.querySelector('#reiniciar-fisica');
const estadoFisica = document.querySelector('#estado-fisica');
const habilitarPantallaCompleta = prepararPantallaCompleta();
let vista;
let compatible = false;
let lista = false;
let estadoXR = 'idle';
let revisionCompatibilidad = 0;
let diagnosticoAnterior = '';
const diagnosticoXR = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  && new URLSearchParams(location.search).get('diagnosticoXR') === '1';
const simularApi = diagnosticoXR && new URLSearchParams(location.search).get('apiSimulada') === '1';

function agregarControlesDiagnostico() {
  const panel = document.createElement('fieldset');
  panel.className = 'd-flex gap-2 flex-wrap';
  const titulo = document.createElement('legend');
  titulo.textContent = 'Diagnóstico WebXR';
  panel.append(titulo);
  for (const [id, texto] of [['comenzar', 'Comenzar'], ['reiniciar', 'Reiniciar'], ['salir-vr', 'Salir de VR']]) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = texto;
    control.addEventListener('click', () => vista.ejecutarControl(id));
    panel.append(control);
  }
  estadoFisica.closest('.preview-footer').after(panel);
}

function actualizarBoton() {
  const escritorio = estadoXR !== 'opening' && estadoXR !== 'active';
  boton.disabled = !vista || !lista || !escritorio || !compatible;
  probarCaida.disabled = reiniciarFisica.disabled = !vista || !lista || !escritorio;
  habilitarPantallaCompleta(Boolean(vista && lista && escritorio));
}

function informarCarga(estado, mensaje) {
  lista = estado === 'ready' || estado === 'fallback';
  mostrarCarga(estado, mensaje);
  actualizarBoton();
}

function informarXR(estado, mensaje) {
  estadoXR = estado;
  mostrarXR(mensaje);
  actualizarBoton();
  if (estado === 'idle' || estado === 'error') {
    if (!boton.disabled) boton.focus({ preventScroll: true });
    void actualizarCompatibilidad(false);
  }
}

async function diagnosticarModulos() {
  if (typeof import.meta.resolve !== 'function' || location.protocol === 'file:') return;
  const modulos = [
    './escena.js', './config.js', './coordenadas-mesa.js', 'three', 'cannon-es', 'three/addons/loaders/GLTFLoader.js',
    'three/addons/controls/OrbitControls.js', 'three/addons/utils/BufferGeometryUtils.js',
    'three/addons/utils/SkeletonUtils.js',
  ];
  const archivos = modulos.map((modulo) => import.meta.resolve(modulo));
  archivos.push(new URL('./three.core.js', import.meta.resolve('three')).href);
  const respuestas = await Promise.all(archivos.map(async (url) => {
    try {
      const respuesta = await fetch(url, { cache: 'no-store' });
      const mime = respuesta.headers.get('content-type');
      void respuesta.body?.cancel().catch(() => {});
      return { url, estado: respuesta.status, mime };
    } catch (error) {
      return { url, error: error.message };
    }
  }));
  console.table(respuestas);
}

async function iniciarVistaPrevia() {
  let crearVistaPrevia;

  try {
    ({ crearVistaPrevia } = await import('./escena.js'));
  } catch (error) {
    const mensaje = location.protocol === 'file:'
      ? 'Abre la aplicación desde localhost o HTTPS para cargar los módulos.'
      : 'No se pudieron cargar los módulos locales. Revisa las rutas, los estados HTTP y el tipo MIME en la consola.';
    mostrarCarga('error', mensaje);
    console.error('NEXUS XR · Error al importar la escena', {
      url: import.meta.resolve?.('./escena.js') ?? new URL('./escena.js', import.meta.url).href,
      importMap: HTMLScriptElement.supports?.('importmap'),
      error,
    });
    void diagnosticarModulos().catch((fallo) => console.warn('NEXUS XR · No se pudieron resolver los módulos', fallo));
    return;
  }

  mostrarCarga('pending', 'Three.js y cannon-es cargados. Iniciando WebGL…');

  try {
    const api = simularApi ? (await import('./pruebas-api/simulador.js')).crearApiSimulada() : crearClienteApi();
    vista = crearVistaPrevia(document.querySelector('#vista-previa'), informarCarga, informarXR,
      diagnosticoXR, api, (estado) => mostrarREST(estado, simularApi));
    if (diagnosticoXR) agregarControlesDiagnostico();
    window.addEventListener('pagehide', (evento) => {
      if (!evento.persisted) void vista.liberar();
    });
  } catch (error) {
    mostrarCarga('error', 'No se pudo iniciar la vista previa WebGL. Revisa la aceleración gráfica y los detalles en Console.');
    console.error('NEXUS XR · Error al iniciar la vista previa', error);
  }
}

async function actualizarCompatibilidad(mostrar = true) {
  const revision = ++revisionCompatibilidad;
  const resultado = await comprobarWebXR();
  if (revision !== revisionCompatibilidad) return;
  compatible = resultado.compatible;
  if (diagnosticoAnterior !== resultado.mensaje) {
    console.info('NEXUS XR · Compatibilidad · ' + resultado.mensaje);
    diagnosticoAnterior = resultado.mensaje;
  }
  if ((mostrar || !compatible) && estadoXR !== 'opening' && estadoXR !== 'active') {
    mostrarXR(resultado.mensaje);
  }
  actualizarBoton();
}

boton.addEventListener('click', () => {
  if (!boton.disabled) void vista.entrar();
});
probarCaida.addEventListener('click', () => {
  estadoFisica.textContent = vista.probarCaida()
    ? 'Prueba iniciada con cuatro figuras.'
    : 'Redistribuye las figuras antes de repetir la prueba.';
});
reiniciarFisica.addEventListener('click', async () => {
  if (await vista.reiniciar()) estadoFisica.textContent = 'Nueva distribución lista.';
});
document.querySelector('#sincronizar-rest').addEventListener('click', () => void vista.ejecutarControl('sincronizar'));
navigator.xr?.addEventListener('devicechange', () => void actualizarCompatibilidad());
if (document.readyState === 'complete') comprobarRecursosPortada();
else window.addEventListener('load', comprobarRecursosPortada, { once: true });
void actualizarCompatibilidad();
void iniciarVistaPrevia();
