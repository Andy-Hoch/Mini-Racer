import * as THREE from "three";

/**
 * Cuts a soft, dithered hole into whatever stands between the chase camera and
 * the player's car. Works per pixel in the shader, so it needs no list of tall
 * objects and also covers instanced decoration. Switched off (top view) it
 * leaves every pixel as it was.
 */
export const cutaway = {
  /** Point to keep in view (world space). */
  focus: { value: new THREE.Vector3() },
  /** 1 = on, 0 = off. */
  on: { value: 0 },
};

const VERTEX = /* glsl */ `
#include <project_vertex>
{
  vec4 cutP = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    cutP = instanceMatrix * cutP;
  #endif
  vCutPos = (modelMatrix * cutP).xyz;
}`;

const FRAGMENT = /* glsl */ `
if (uCutOn > 0.5) {
  vec3 cutAxis = uCutFocus - cameraPosition;
  vec3 cutRel = vCutPos - cameraPosition;
  float cutT = dot(cutRel, cutAxis) / dot(cutAxis, cutAxis);
  // Widening cone from the camera to just before the car.
  float cutR = 1.6 + 2.6 * cutT;
  float cutD = length(cutRel - cutAxis * cutT);
  float hole = (1.0 - smoothstep(cutR * 0.65, cutR, cutD)) * step(0.0, cutT) * (1.0 - smoothstep(0.9, 1.0, cutT));
  // Low things next to the car (kerbs, marbles) stay.
  hole *= smoothstep(1.0, 2.2, vCutPos.y);
  // Anything right in front of the lens goes too.
  hole = max(hole, 1.0 - smoothstep(1.5, 4.0, length(cutRel)));
  // 4x4 Bayer pattern.
  ivec2 cutC = ivec2(gl_FragCoord.xy) & 3;
  int cutX = cutC.x ^ cutC.y;
  int cutI = ((cutX & 1) << 3) | ((cutC.y & 1) << 2) | (cutX & 2) | ((cutC.y & 2) >> 1);
  if (hole * 0.97 > (float(cutI) + 0.5) / 16.0) discard;
}`;

const patched = new WeakSet<THREE.Material>();

function patch(m: THREE.Material): void {
  if (patched.has(m)) return;
  patched.add(m);
  // Keep any shader changes the material already has.
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.uniforms.uCutFocus = cutaway.focus;
    shader.uniforms.uCutOn = cutaway.on;
    shader.vertexShader = `varying vec3 vCutPos;\n${shader.vertexShader.replace("#include <project_vertex>", VERTEX)}`;
    shader.fragmentShader = `uniform vec3 uCutFocus;\nuniform float uCutOn;\nvarying vec3 vCutPos;\n${shader.fragmentShader.replace(
      "#include <clipping_planes_fragment>",
      `#include <clipping_planes_fragment>\n${FRAGMENT}`,
    )}`;
  };
  m.customProgramCacheKey = () => `cutaway|${key}`;
}

/** Lets everything standing in `root` open up. Flat ground (casts no shadow) is left alone. */
export function makeCutaway(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.castShadow) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) patch(m);
  });
}
