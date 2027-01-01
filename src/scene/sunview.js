// Shows where direct sun falls: a flat picture just above bed height, yellower the longer the sun shines there.
import * as THREE from 'three';
import { SUN_HEIGHT, sunGrid } from '../sun.js';

export function createSunView(room) {
  const { nx, nz } = sunGrid(room);
  const canvas = Object.assign(document.createElement('canvas'), { width: nx, height: nz });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(room.w / 100, room.d / 100).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }),
  );
  mesh.position.set(room.w / 200, SUN_HEIGHT / 100, room.d / 200);
  mesh.renderOrder = 4;
  mesh.visible = false;
  return {
    mesh,
    /** @param {Float32Array} map hours for every cell, row by row from the top wall
     *  @param {number} full hours that get the strongest colour */
    paint(map, full) {
      const context = canvas.getContext('2d');
      const image = context.createImageData(nx, nz);
      map.forEach((hours, i) => image.data.set([255, 190, 40, 210 * Math.min(1, hours / full)], i * 4));
      context.putImageData(image, 0, 0);
      texture.needsUpdate = true;
    },
  };
}
