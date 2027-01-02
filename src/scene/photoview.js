// Looking at the 3D room with the camera of a photo, so that the two line up.
import { MathUtils } from 'three';
import { fieldOfView } from '../photo/camera.js';

/**
 * Gives a three.js camera the place, the direction and the lens of a photo.
 * @param {import('three').PerspectiveCamera} camera
 * @param {object} shot the width and height of the photo, together with its camera from findCameras()
 */
export function matchPhoto(camera, shot) {
  const { width, height, position, yaw, pitch, roll, focal } = shot;
  camera.position.set(...position).divideScalar(100);
  camera.rotation.set(...[pitch, yaw, roll].map(MathUtils.degToRad), 'YXZ');
  camera.fov = fieldOfView(shot, focal);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
