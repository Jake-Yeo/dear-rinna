import * as THREE from 'three';
import { streetNetwork, promenadeLamps } from './streets.js';
import MAP from './data/marina.json';
import landscape from './data/landscape.json';

// The baked map carries the distant city. Up close the same lamps illuminate curved
// surfaces and glass with inverse-square falloff. Four reusable lights bound GPU cost.
export function localLights(scene) {
  const grid = new Map(),
    cell = 10;
  function source(x, y, z, color, candela, reach) {
    const key = Math.floor(x / cell) + ',' + Math.floor(z / cell);
    if (!grid.has(key)) grid.set(key, []);
    grid
      .get(key)
      .push({ position: new THREE.Vector3(x, y, z), color: new THREE.Color(color), candela, reach });
  }
  for (const { x, z, angle, cls } of streetNetwork().lamps)
    source(
      x + 0.52 * Math.cos(angle),
      2.55,
      z - 0.52 * Math.sin(angle),
      cls === 0 ? '#ffd09a' : '#ffe2bd',
      3.8,
      5.7,
    );
  for (const [x,z] of promenadeLamps)
    source(x, 2.32, z, '#ffe4bd', 2.5, 4.2);
  const [mx,mz] = landscape.merlion;
  source(mx-1.15,1.05,mz-.70,'#ffe6ca',1.25,3.8);
  source(mx+.90,1.05,mz-.65,'#d5e3f4',.95,3.6);
  for (const [x, z] of MAP.marks.supertrees) {
    source(x + 0.75, 1.14, z + 0.2, '#d29ac6', 2.6, 4.9);
    source(x - 0.6, 1.02, z - 0.54, '#ab94cc', 1.8, 4.1);
  }
  for (const x of [-21, 0, 21])
    for (const dx of [-3, 0, 3]) source(x + dx, 41.85, -9.55, '#8ad9e7', 1.4, 3.4);
  const slots = Array.from({ length: 4 }, () => {
    const light = new THREE.PointLight('#fff', 0, 5, 2);
    scene.add(light);
    return { light, lamp: null };
  });
  const focus = new THREE.Vector3();
  let previousX = Infinity,
    previousY = Infinity,
    previousZ = Infinity,
    chosen = [];
  return (camera, dt) => {
    camera.getWorldDirection(focus).multiplyScalar(3.6).add(camera.position);
    if (
      Math.abs(focus.x - previousX) + Math.abs(focus.z - previousZ) + Math.abs(focus.y - previousY) >
      0.5
    ) {
      previousX = focus.x;
      previousY = focus.y;
      previousZ = focus.z;
      const cx = Math.floor(focus.x / cell),
        cz = Math.floor(focus.z / cell),
        candidates = [];
      for (let x = cx - 1; x <= cx + 1; x++)
        for (let z = cz - 1; z <= cz + 1; z++)
          for (const lamp of grid.get(x + ',' + z) || []) {
            const d = lamp.position.distanceToSquared(focus);
            if (d < 121) candidates.push({ lamp, d });
          }
      candidates.sort((a, b) => a.d - b.d);
      chosen = candidates.slice(0, slots.length).map((c) => c.lamp);
    }
    const blend = 1 - Math.exp(-9 * dt);
    for (const slot of slots) {
      if (slot.lamp && !chosen.includes(slot.lamp)) {
        slot.light.intensity *= 1 - blend;
        if (slot.light.intensity < 0.035) slot.lamp = null;
      }
      if (!slot.lamp) {
        const next = chosen.find((lamp) => !slots.some((s) => s.lamp === lamp));
        if (next) {
          slot.lamp = next;
          slot.light.position.copy(next.position);
          slot.light.color.copy(next.color);
          slot.light.distance = next.reach;
        }
      }
      if (slot.lamp && chosen.includes(slot.lamp)) {
        const proximity = 1 - THREE.MathUtils.smoothstep(focus.distanceTo(slot.lamp.position), 7, 11);
        slot.light.intensity += (slot.lamp.candela * proximity - slot.light.intensity) * blend;
      }
    }
  };
}
