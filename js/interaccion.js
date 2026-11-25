import { Raycaster, Vector3 } from 'three';

export function crearInteraccion(laboratorio, agarres, superficies, botones, ejecutarControl, alcancePanel = () => 4, diagnosticoPanel = null) {
  const raycaster = new Raycaster();
  raycaster.far = 4;
  const candidatos = [...superficies, ...laboratorio.piezas.map(({ malla }) => malla)];
  const impactos = [];
  const focos = new Map();
  const capturas = new Map();
  const punto = new Vector3();
  const { clasificacion } = laboratorio;

  function seleccionable(pieza) {
    return clasificacion.estado === 'en-curso' && !clasificacion.clasificada(pieza) && !agarres.estaSujeta(pieza);
  }

  function diagnostico(mano, mensaje, detalle) {
    console.info('NEXUS XR · ' + mano.lado + ' · ' + mensaje, detalle);
  }

  function impactoPanel(rayo) {
    raycaster.ray.copy(rayo);
    impactos.length = 0;
    raycaster.far = alcancePanel();
    raycaster.intersectObjects(botones, false, impactos);
    raycaster.far = 4;
    return impactos[0];
  }

  function impacto(mano, rayo) {
    const control = impactoPanel(rayo);
    if (control || mano.esControl) return control;
    raycaster.intersectObjects(candidatos, false, impactos);
    return impactos[0];
  }

  function enfocar(mano, objeto) {
    if (focos.get(mano) === objeto) return;
    if (objeto) {
      focos.set(mano, objeto);
      if (objeto.userData.tipo === 'pieza') diagnostico(mano, 'Figura apuntada', objeto.name);
    } else {
      focos.delete(mano);
    }
  }

  function terminar(mano, rayo, motivo = 'Pinza cancelada') {
    const captura = capturas.get(mano);
    if (!captura) return;
    capturas.delete(mano);
    if (captura.pieza) {
      if (agarres.terminar(mano, Boolean(rayo))) {
        if (rayo) clasificacion.liberar(captura.pieza);
        diagnostico(mano, rayo ? 'Liberación' : motivo, captura.pieza.id + ' · dinámica y gravedad activas');
      }
    }
  }

  return {
    actualizar(mano, rayo) {
      const captura = capturas.get(mano);
      if (captura?.pieza) {
        agarres.apuntar(mano, rayo.at(captura.distancia, punto));
        return captura.distancia;
      }
      const choque = impacto(mano, rayo);
      const objeto = choque?.object;
      const pieza = laboratorio.piezasPorId.get(objeto?.userData.id);
      const controlDisponible = objeto?.userData.tipo === 'control' && !objeto.userData.inactivo;
      enfocar(mano, controlDisponible || (pieza && seleccionable(pieza)) ? objeto : null);
      return choque?.distance ?? 2.1;
    },
    actualizarAspecto() {
      const enfocados = [...focos.values()];
      for (const boton of botones) {
        const pulsado = [...capturas.values()].some(({ control }) => control === boton);
        boton.material.color.setHex(boton.userData.inactivo ? 0x254354
          : pulsado ? 0xa0f5ff : enfocados.includes(boton) ? 0x67ebfa : 0x3c7895);
        const etiqueta = boton.children[0];
        if (etiqueta) etiqueta.material.color.setHex(boton.userData.inactivo ? 0x8495a5
          : pulsado || enfocados.includes(boton) ? 0xa3f4ff : 0xffffff);
      }
      for (const pieza of laboratorio.piezas) {
        const { malla } = pieza;
        malla.material.emissive.copy(malla.material.color);
        malla.material.emissiveIntensity = agarres.estaSujeta(pieza) ? 0.55 : enfocados.includes(malla) ? 0.25 : 0;
      }
    },
    apuntaPanel(mano) {
      return focos.get(mano)?.userData.tipo === 'control';
    },
    iniciar(mano, rayo, soloPanel = false) {
      if (capturas.has(mano)) return;
      const choque = impacto(mano, rayo);
      if (diagnosticoPanel) {
        const boton = choque?.object.userData.tipo === 'control' ? choque.object : null;
        raycaster.far = alcancePanel();
        const marcador = boton ? choque : raycaster.intersectObject(diagnosticoPanel, true)
          .find(({ object }) => object.isMesh);
        raycaster.far = 4;
        if (marcador) {
          const puntoLocal = diagnosticoPanel.worldToLocal(marcador.point.clone());
          console.info('[UI] Rayo intersecta marcador', { mano: mano.lado, x: puntoLocal.x, y: puntoLocal.y,
            distancia: marcador.distance, boton: boton?.userData.id ?? null });
        } else console.info('[UI] Rayo sin intersección con el marcador', mano.lado);
      }
      if (!choque) return;
      const { object: objeto, distance: distancia } = choque;
      if (objeto.userData.tipo === 'control') {
        if (!objeto.userData.inactivo) {
          capturas.set(mano, { control: objeto });
          ejecutarControl(objeto.userData.id);
        }
        return true;
      }
      if (soloPanel) return;
      const pieza = laboratorio.piezasPorId.get(objeto.userData.id);
      if (!pieza) return;
      if (!seleccionable(pieza) || !agarres.iniciar(mano, pieza, choque.point)) {
        diagnostico(mano, 'Figura no disponible', pieza.id);
        return;
      }
      clasificacion.cancelar(pieza);
      capturas.set(mano, { pieza, distancia });
      diagnostico(mano, 'Inicio del agarre · restricción física activa', pieza.id);
    },
    terminar,
    retirar(mano, motivo) {
      terminar(mano, null, motivo);
      focos.delete(mano);
    },
    cancelarTodo(motivo) {
      for (const mano of capturas.keys()) terminar(mano, null, motivo);
      focos.clear();
    },
  };
}
