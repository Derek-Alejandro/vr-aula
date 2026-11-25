export function puntoDeMesa(mesa, x, z) {
  const cos = Math.cos(mesa.giro);
  const sin = Math.sin(mesa.giro);
  return { x: mesa.x + cos * x + sin * z, z: mesa.z - sin * x + cos * z };
}

export function puntoEnMesa(mesa, x, z) {
  const dx = x - mesa.x;
  const dz = z - mesa.z;
  const cos = Math.cos(mesa.giro);
  const sin = Math.sin(mesa.giro);
  return { x: cos * dx - sin * dz, z: sin * dx + cos * dz };
}
