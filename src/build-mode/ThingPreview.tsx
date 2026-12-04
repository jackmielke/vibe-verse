/**
 * A design on a turntable: the thing Vibey drew, turning slowly on a little
 * plinth, drawn by the same renderer the world uses so the preview is exactly
 * what lands. Drag to turn it yourself.
 *
 * Its own small WebGL context, created when a design arrives and released
 * (forceContextLoss) when the panel lets go of it, because browsers cap live
 * contexts and the world behind already holds one.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";

import type { Thing } from "../../supabase/functions/vibe-wizard/spec.ts";
import { createWizardLayer, thingBounds } from "@/wizard/render";

export default function ThingPreview({ thing, height = 210 }: { thing: Thing; height?: number }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      // preserveDrawingBuffer so a capture script can read the frame back.
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch {
      el.textContent = "Preview needs WebGL.";
      return;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.touchAction = "none";
    renderer.domElement.dataset.thingPreview = "";
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdfeaff, 0x3a3046, 1.5));
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
    sun.position.set(6, 10, 8);
    scene.add(sun);
    const rim = new THREE.DirectionalLight(0x9fb8ff, 0.8);
    rim.position.set(-8, 5, -6);
    scene.add(rim);

    const t: Thing = { ...thing, at: [0, 0, 0], yaw: 0 };
    const box = thingBounds(t);
    const s = t.scale ?? 1;
    const size = box.getSize(new THREE.Vector3()).multiplyScalar(s);
    const centre = box.getCenter(new THREE.Vector3()).multiplyScalar(s);
    const reach = Math.max(size.x, size.z) * 0.5;

    // A plinth to stand on, a touch wider than the footprint.
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x2a2d42, roughness: 0.9 });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(reach * 1.35 + 0.4, reach * 1.45 + 0.5, 0.25, 48), plinthMat);
    plinth.position.y = -0.125;
    scene.add(plinth);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x7cf0c8, transparent: true, opacity: 0.55 });
    const glow = new THREE.Mesh(new THREE.TorusGeometry(reach * 1.4 + 0.45, 0.04, 8, 64).rotateX(Math.PI / 2), glowMat);
    glow.position.y = 0.01;
    scene.add(glow);

    const layer = createWizardLayer({ cullDistance: 1e6 });
    layer.setState({ things: new Map([[t.id, t]]) });
    scene.add(layer.group);

    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 2000);
    const radius = Math.max(Math.max(size.x, size.z) * 0.42, size.y * 0.5, 1);
    const dist = radius / Math.sin((32 * Math.PI) / 360) * 1.05;
    const look = new THREE.Vector3(0, centre.y * 0.9, 0);

    let angle = 0.55;
    let dragging = false;
    let lastX = 0;
    let idle = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      renderer.domElement.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      angle -= (e.clientX - lastX) * 0.012;
      lastX = e.clientX;
      idle = 0;
    };
    const onUp = () => (dragging = false);
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("pointerup", onUp);
    renderer.domElement.addEventListener("pointercancel", onUp);

    const resize = () => {
      const w = el.clientWidth || 300;
      const h = el.clientHeight || height;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(el);

    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      idle += dt;
      if (!dragging && idle > 1.2) angle += dt * 0.35;
      camera.position.set(Math.sin(angle) * dist, look.y + dist * 0.38, Math.cos(angle) * dist);
      camera.lookAt(look);
      glowMat.opacity = 0.4 + Math.sin(now / 500) * 0.15;
      layer.update(dt, now);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      layer.dispose();
      plinth.geometry.dispose();
      plinthMat.dispose();
      glow.geometry.dispose();
      glowMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [thing, height]);

  return (
    <div
      ref={host}
      className="relative w-full cursor-grab overflow-hidden rounded-lg bg-[radial-gradient(ellipse_at_50%_35%,#2b2f55_0%,#121427_70%)] active:cursor-grabbing"
      style={{ height }}
      title="Drag to turn it"
    />
  );
}
