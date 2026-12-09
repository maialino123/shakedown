import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { VideoTexture, SRGBColorSpace, Vector3 } from 'three';
import { display } from './variant.mjs';

const h = React.createElement;
const runtime = { generation: 0, rendered: 0, state: 'rest', snapshot: null, lost: false };
window.__shakedown = { scene: () => runtime.snapshot && structuredClone(runtime.snapshot) };
const vec = v => v.toArray();
const worldScale = new Vector3();
function observed(mesh, id, withDimensions = false) {
  const m = mesh.material;
  const result = { id, visible: mesh.visible, position: vec(mesh.position), quaternion: vec(mesh.quaternion), scale: vec(mesh.scale), material: { color: vec(m.color), emissive: vec(m.emissive), emissive_intensity: m.emissiveIntensity, opacity: m.opacity, texture_id: m.map ? 'media-a' : null } };
  if (withDimensions) {
    const p = mesh.geometry.parameters;
    mesh.getWorldScale(worldScale);
    result.dimensions = [Math.abs(p.width * worldScale.x), Math.abs(p.height * worldScale.y), Math.abs(p.depth * worldScale.z)];
  }
  return result;
}
function Scene({ active, video }) {
  const indicator = useRef();
  const screen = useRef();
  const markMeshes = useRef([]);
  const texture = useRef(null);
  const progress = useRef({ last: null, progressed: false });
  const initialSeek = useRef({ configured: false, settled: false });
  const [sample] = useState(() => { const canvas = document.createElement('canvas'); canvas.width = 16; canvas.height = 12; return canvas.getContext('2d', { willReadFrequently: true }); });
  const { invalidate, gl } = useThree();
  useEffect(() => {
    const lost = e => { e.preventDefault(); runtime.lost = true; if (runtime.snapshot) runtime.snapshot.assets_ready = false; };
    const restored = () => { runtime.lost = false; if (texture.current && video.readyState >= 2) texture.current.needsUpdate = true; runtime.generation++; invalidate(); };
    gl.domElement.addEventListener('webglcontextlost', lost);
    gl.domElement.addEventListener('webglcontextrestored', restored);
    return () => { gl.domElement.removeEventListener('webglcontextlost', lost); gl.domElement.removeEventListener('webglcontextrestored', restored); runtime.snapshot = null; };
  }, [gl, invalidate]);
  useLayoutEffect(() => { runtime.state = active ? 'active' : 'rest'; runtime.generation++; if (runtime.snapshot) runtime.snapshot.assets_ready = false; invalidate(); }, [active, invalidate]);
  useEffect(() => {
    const t = new VideoTexture(video); t.colorSpace = SRGBColorSpace; texture.current = t;
    screen.current.material.map = t; screen.current.material.emissiveMap = t; screen.current.material.needsUpdate = true;
    let stopped = false, handle;
    const frame = (_time, metadata) => { if (stopped) return; if (!video.paused && progress.current.last !== null && metadata.mediaTime > progress.current.last + 0.001) progress.current.progressed = true; progress.current.last = metadata.mediaTime; runtime.generation++; invalidate(); handle = video.requestVideoFrameCallback(frame); };
    if (video.requestVideoFrameCallback) handle = video.requestVideoFrameCallback(frame);
    const ready = () => { if (initialSeek.current.settled && !video.seeking && video.readyState >= 2) t.needsUpdate = true; runtime.generation++; invalidate(); };
    const seeking = () => { initialSeek.current.settled = false; if (runtime.snapshot) runtime.snapshot.assets_ready = false; };
    const seeked = () => { initialSeek.current.settled = true; ready(); };
    const metadata = () => {
      if (initialSeek.current.configured) return;
      initialSeek.current.configured = true;
      if (Math.abs(video.currentTime - display.startTime) < 0.000001) { initialSeek.current.settled = true; ready(); }
      else { seeking(); video.currentTime = display.startTime; }
    };
    video.addEventListener('loadedmetadata', metadata); video.addEventListener('seeking', seeking); video.addEventListener('seeked', seeked); video.addEventListener('loadeddata', ready); video.addEventListener('pause', ready);
    if (video.readyState >= 1) metadata();
    ready();
    return () => { stopped = true; if (handle !== undefined) video.cancelVideoFrameCallback(handle); video.removeEventListener('loadedmetadata', metadata); video.removeEventListener('seeking', seeking); video.removeEventListener('seeked', seeked); video.removeEventListener('loadeddata', ready); video.removeEventListener('pause', ready); t.dispose(); };
  }, [video, invalidate]);
  useFrame(({ gl: renderer, scene, camera, clock }) => {
    renderer.render(scene, camera);
    const p = camera;
    let nonblack = false;
    if (video.readyState >= 2) { sample.drawImage(video, 0, 0, 16, 12); const pixels = sample.getImageData(0, 0, 16, 12).data; for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 8 || pixels[i+1] > 8 || pixels[i+2] > 8) { nonblack = true; break; } }
    runtime.rendered = runtime.generation;
    runtime.snapshot = { schema_version: 1, state_id: runtime.state, render_generation: runtime.generation, rendered_generation: runtime.rendered, assets_ready: !runtime.lost && initialSeek.current.settled && !video.seeking && video.readyState >= 2 && !!texture.current && !!renderer.properties.get(texture.current).__webglTexture, frozen: !clock.running, seed: 17, clock_ms: clock.elapsedTime * 1000, camera: { position: vec(p.position), quaternion: vec(p.quaternion), projection: { type: 'perspective', near: p.near, far: p.far, zoom: p.zoom, fov: p.fov, aspect: p.aspect } }, objects: [observed(indicator.current, 'item-a'), observed(screen.current, 'item-d'), ...markMeshes.current.map((mesh, index) => observed(mesh, `mark-${index + 1}`, true))], media: [{ id: 'media-a', ready_state: video.readyState, paused: video.paused, current_time: video.currentTime, error: video.error ? String(video.error.code) : null, progressed: progress.current.progressed, content_nonblack: nonblack }] };
  }, 1);
  const marks = [-1,0,1].map(i => h('mesh', { key: i, position: [-1.5 + i * display.markGap, 0, 0.2], ref: mesh => { markMeshes.current[i + 1] = mesh; } }, h('boxGeometry', { args: [display.markWidth, display.markHeight, 0.1] }), h('meshStandardMaterial', { color: '#d8e7ea' })));
  return h(React.Fragment, null,
    h('ambientLight', { intensity: 1.4 }), h('directionalLight', { position: [1, 3, 5], intensity: 1.5 }),
    ...[-4.5,-1.5,1.5,4.5].map(x => h('mesh', { key: x, position: [x, 0, -0.3] }, h('boxGeometry', { args: [2.7, 3.8, 0.3] }), h('meshStandardMaterial', { color: '#203340' }))),
    h('mesh', { ref: indicator, visible: display.indicatorVisible, position: [display.indicatorX, 0, 0.2] }, h('sphereGeometry', { args: [0.65, 32, 24] }), h('meshStandardMaterial', { color: '#398cbd', emissive: '#174467', emissiveIntensity: active ? 1 : display.indicatorIntensity })),
    ...marks,
    h('group', { position: [1.5, display.arrowY, 0.2], rotation: [0, 0, display.arrowAngle], scale: display.arrowScale }, h('mesh', { position: [0, -0.25, 0] }, h('boxGeometry', { args: [0.2, 1, 0.1] }), h('meshStandardMaterial', { color: '#e3bb64' })), h('mesh', { position: [0, 0.5, 0] }, h('coneGeometry', { args: [0.5, 0.7, 3] }), h('meshStandardMaterial', { color: '#e3bb64' }))),
    h('mesh', { ref: screen, position: [4.5, 0, 0.2] }, h('planeGeometry', { args: [2.3, 1.725] }), h('meshStandardMaterial', { color: display.videoTint, emissive: display.videoTint, emissiveIntensity: 0.3 })));
}
function App() {
  const [active, setActive] = useState(false);
  const [video] = useState(() => { const v = document.createElement('video'); v.id = 'media-a'; v.poster = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240"><rect width="320" height="240" fill="#152c38"/><circle cx="160" cy="120" r="48" fill="#50b7b5"/><path d="M145 90v60l48-30z" fill="#152c38"/></svg>')}`; v.src = '/clip.webm'; v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto'; v.playbackRate = display.playbackRate; return v; });
  const [playing, setPlaying] = useState(false);
  const mediaContainer = useRef();
  useEffect(() => { mediaContainer.current.appendChild(video); return () => video.remove(); }, [video]);
  useEffect(() => () => { video.pause(); video.removeAttribute('src'); video.load(); }, [video]);
  const toggle = async () => { if (video.paused) { try { await video.play(); setPlaying(true); } catch (error) { console.error('Media playback failed', error); } } else { video.pause(); setPlaying(false); } };
  return h('main', null, h('header', null, h('h1', null, 'Signal desk'), h('p', null, 'Instrument view')), h('div', { className: 'viewport' }, h(Canvas, { dpr: 1, frameloop: 'demand', onCreated: ({ gl, clock }) => { gl.domElement.id = 'scene-a'; clock.stop(); clock.autoStart = false; clock.elapsedTime = 0; }, camera: { position: [0, 0, 16], fov: 50, near: 0.1, far: 100 }, gl: { preserveDrawingBuffer: true } }, h(Scene, { active, video })), h('div', { className: 'media-preview', ref: mediaContainer })), h('nav', null, h('button', { onClick: () => { if (runtime.snapshot) runtime.snapshot.assets_ready = false; setActive(!active); } }, active ? 'Rest' : 'Activate'), h('button', { onClick: toggle }, playing ? 'Pause' : 'Play')));
}
createRoot(document.getElementById('root')).render(h(App));
