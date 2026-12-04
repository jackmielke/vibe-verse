/**
 * Real grass on tagged lawns (src/city/lawns.ts): it grows where it is told,
 * not through what stands on it, only near the camera, and the tiers shrink it.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createLawns, markLawn } from "@/city/lawns";

function world() {
  const scene = new THREE.Scene();
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(64, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#4f8f57" }));
  markLawn(lawn);
  scene.add(lawn);
  // A path lying on the lawn: a 4 m strip along z = 0, 3 cm proud.
  const path = new THREE.Mesh(new THREE.PlaneGeometry(64, 4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#ccbb99" }));
  path.position.y = 0.03;
  scene.add(path);
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 2, 0);
  camera.updateMatrixWorld();
  return { scene, camera };
}

function roots(scene: THREE.Scene) {
  const out: THREE.Vector3[] = [];
  const m = new THREE.Matrix4();
  scene.getObjectByName("lawns")!.children.forEach((c) => {
    const im = c as THREE.InstancedMesh;
    if (!im.visible) return;
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m);
      out.push(new THREE.Vector3().setFromMatrixPosition(m));
    }
  });
  return out;
}

/** Run frames until the build queue has drained. */
function settle(lawns: ReturnType<typeof createLawns>, camera: THREE.Camera) {
  let t = 1000;
  for (let i = 0; i < 400; i++) lawns.update(camera, (t += 300));
}

describe("lawns", () => {
  it("plants grass on a tagged lawn, and none on the path across it", () => {
    const { scene, camera } = world();
    const lawns = createLawns({ scene, quality: "high" });
    settle(lawns, camera);
    const r = roots(scene);
    expect(r.length).toBeGreaterThan(5000);
    // Tufts spread up to half a metre from their centre, so allow that.
    expect(r.filter((p) => Math.abs(p.z) < 1.4).length).toBe(0);
  });

  it("thins with the tier and stops on Lowest", () => {
    const { scene, camera } = world();
    const lawns = createLawns({ scene, quality: "high" });
    settle(lawns, camera);
    const high = roots(scene).length;
    lawns.setQuality("low");
    settle(lawns, camera);
    const low = roots(scene).length;
    expect(low).toBeLessThan(high * 0.5);
    lawns.setQuality("lowest");
    settle(lawns, camera);
    expect(lawns.group.visible).toBe(false);
  });

  it("only keeps grass near the camera", () => {
    const { scene, camera } = world();
    const lawns = createLawns({ scene, quality: "high" });
    camera.position.set(2000, 2, 0);
    camera.updateMatrixWorld();
    settle(lawns, camera);
    expect(lawns.debug().blades).toBe(0);
  });
});
