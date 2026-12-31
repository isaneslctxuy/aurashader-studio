import { SHADERS } from '../engine/shaders.js';
import { AuraWebGLEngine } from '../engine/webglEngine.js';
import { generateReactComponent, generateVanillaHtml, generateRawGlsl } from '../engine/codeGenerator.js';

const VERIFY_URL = 'https://citeready.crismon.studio/api/license/verify';
const STORAGE_KEY = 'aurashader_pro_key_v1';

const PALETTES = [
  { name: '墨韵宣纸', colors: ['#FBF9F4', '#4A504C', '#1A1C1A', '#823B2A'] },
  { name: '千里青绿', colors: ['#FBF9F4', '#4E8270', '#2F5D73', '#A57850'] },
  { name: '敦煌壁画', colors: ['#FBF9F4', '#C49A45', '#3F6E7D', '#9A4530'] },
  { name: '汝窑青瓷', colors: ['#FBF9F4', '#A9C0B9', '#3E6A64', '#B89A62'] },
  { name: 'Obsidian', colors: ['#090D16', '#163A4A', '#38BDF8', '#C2A066'] },
  { name: 'Pearl Silk', colors: ['#F8F7F4', '#D6D3CD', '#334155', '#B45309'] }
];

const el = (id) => document.getElementById(id);
let engine;
let isPro = Boolean(localStorage.getItem(STORAGE_KEY));

function init() {
  const canvas = el('glCanvas');
  engine = new AuraWebGLEngine(canvas);
  handleResize();
  window.addEventListener('resize', handleResize);

  renderShaderCards();
  renderPalettes();
  bindControls();
  updateProUi();
  selectShader('ink_wash');
  engine.start();
}

function handleResize() {
  const wrap = el('canvasWrap');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  engine.resize(wrap.clientWidth * dpr, wrap.clientHeight * dpr);
}

function renderShaderCards() {
  const host = el('shaderGrid');
  host.innerHTML = '';
  for (const s of Object.values(SHADERS)) {
    const b = document.createElement('button');
    b.className = 'sh-btn';
    b.dataset.id = s.id;
    b.innerHTML = `<strong>${s.shortName}</strong><span>${s.tag}</span>`;
    b.onclick = () => selectShader(s.id);
    host.appendChild(b);
  }
}

function renderPalettes() {
  const host = el('paletteRow');
  host.innerHTML = '';
  for (const p of PALETTES) {
    const b = document.createElement('button');
    b.className = 'pal-btn';
    const sws = p.colors.map((c) => `<span class="pal-sw" style="background:${c}"></span>`).join('');
    b.innerHTML = `<div class="pal-sws">${sws}</div><div>${p.name}</div>`;
    b.onclick = () => {
      engine.updateParams({ colors: [...p.colors] });
      syncColorInputs();
    };
    host.appendChild(b);
  }
}

function selectShader(id) {
  const def = SHADERS[id];
  if (!def) return;
  engine.loadShader(id);
  engine.updateParams({ ...def.defaults, colors: [...def.defaults.colors] });
  document.querySelectorAll('.sh-btn').forEach((b) => b.classList.toggle('active', b.dataset.id === id));
  syncSliders();
  syncColorInputs();
}

function syncSliders() {
  const p = engine.params;
  el('rngScale').value = p.scale; el('valScale').textContent = p.scale.toFixed(2);
  el('rngSpeed').value = p.speed; el('valSpeed').textContent = p.speed.toFixed(2);
  el('rngWarp').value = p.warp; el('valWarp').textContent = p.warp.toFixed(2);
  el('rngGrain').value = p.grain; el('valGrain').textContent = p.grain.toFixed(3);
  el('rngContrast').value = p.contrast; el('valContrast').textContent = p.contrast.toFixed(2);
}

function syncColorInputs() {
  for (let i = 0; i < 4; i++) el(`col${i}`).value = engine.params.colors[i];
}

function bindControls() {
  const bindRange = (id, valId, key, digits) => {
    el(id).addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      engine.updateParams({ [key]: v });
      el(valId).textContent = v.toFixed(digits);
    });
  };
  bindRange('rngScale', 'valScale', 'scale', 2);
  bindRange('rngSpeed', 'valSpeed', 'speed', 2);
  bindRange('rngWarp', 'valWarp', 'warp', 2);
  bindRange('rngGrain', 'valGrain', 'grain', 3);
  bindRange('rngContrast', 'valContrast', 'contrast', 2);

  for (let i = 0; i < 4; i++) {
    el(`col${i}`).addEventListener('input', (e) => {
      const next = [...engine.params.colors];
      next[i] = e.target.value;
      engine.updateParams({ colors: next });
    });
  }

  el('canvasWrap').addEventListener('pointermove', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    engine.setMouse((e.clientX - r.left) / Math.max(1, r.width), (e.clientY - r.top) / Math.max(1, r.height));
  });

  el('btnPlayPause').onclick = () => {
    engine.playing = !engine.playing;
    el('btnPlayPause').textContent = engine.playing ? 'Pause' : 'Play';
  };

  el('btnToggleOverlay').onclick = () => {
    const ov = el('heroOverlay');
    ov.hidden = !ov.hidden;
    el('btnToggleOverlay').textContent = ov.hidden ? 'Hero Preview: OFF' : 'Hero Preview: ON';
  };

  // Exports
  el('btnPng720').onclick = async () => {
    setStatus('Capturing 1280×720 PNG...');
    const blob = await engine.capturePng(1280, 720);
    downloadBlob(blob, `aurashader-${engine.params.shaderId}-720p.png`);
    setStatus('Exported 1280×720 PNG locally.');
  };

  el('btnPng4k').onclick = async () => {
    if (!requirePro()) return;
    setStatus('Rendering 3840×2160 4K GPU frame...');
    const blob = await engine.capturePng(3840, 2160);
    downloadBlob(blob, `aurashader-${engine.params.shaderId}-4k.png`);
    setStatus('Exported 4K Ultra-HD (3840×2160) PNG!');
  };

  el('btnRecordWebm').onclick = () => {
    if (!requirePro()) return;
    const canvas = el('glCanvas');
    if (!canvas.captureStream || typeof MediaRecorder === 'undefined') {
      setStatus('WebM recording not supported in this browser.');
      return;
    }
    const stream = canvas.captureStream(60);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12_000_000 });
    const chunks = [];
    rec.ondataavailable = (ev) => { if (ev.data.size > 0) chunks.push(ev.data); };
    rec.onstop = () => {
      downloadBlob(new Blob(chunks, { type: mime }), `aurashader-${engine.params.shaderId}-loop.webm`);
      setStatus('Exported 6-second 60fps WebM hero video!');
    };
    rec.start();
    setStatus('Recording 6s 60fps WebM loop...');
    setTimeout(() => rec.stop(), 6000);
  };

  el('btnCopyReact').onclick = async () => {
    if (!requirePro()) return;
    const code = generateReactComponent(engine.params);
    await navigator.clipboard.writeText(code);
    setStatus(`Copied zero-dep React .tsx component (${code.length} bytes).`);
  };

  el('btnDlHtml').onclick = () => {
    if (!requirePro()) return;
    const html = generateVanillaHtml(engine.params);
    downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), `aurashader-${engine.params.shaderId}.html`);
    setStatus('Exported standalone zero-dep HTML hero background.');
  };

  el('btnCopyGlsl').onclick = async () => {
    if (!requirePro()) return;
    await navigator.clipboard.writeText(generateRawGlsl(engine.params));
    setStatus('Copied raw GLSL fragment shader.');
  };

  // License Modal
  el('btnLicense').onclick = () => { el('licenseModal').hidden = false; };
  el('btnCloseModal').onclick = () => { el('licenseModal').hidden = true; };
  el('btnVerifyKey').onclick = () => verifyKey();
}

function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function setStatus(m) { el('statusTxt').textContent = m; }
function requirePro() { if (isPro) return true; el('licenseModal').hidden = false; return false; }

function updateProUi() {
  if (isPro) {
    el('btnLicense').textContent = '★ Pro Active';
    el('btnUpgrade').style.display = 'none';
    document.querySelectorAll('.pro').forEach((p) => { p.style.display = 'none'; });
  }
}

async function verifyKey() {
  const key = el('inpKey').value.trim();
  if (key.length < 8) { el('licenseMsg').textContent = 'Enter a valid Creem license key.'; return; }
  el('licenseMsg').textContent = 'Verifying license key...';
  try {
    const res = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, instanceName: 'aurashader-web', product: 'aurashader' })
    });
    const data = await res.json();
    if (data.valid || data.status === 'active') {
      localStorage.setItem(STORAGE_KEY, key);
      isPro = true;
      updateProUi();
      el('licenseMsg').textContent = 'Unlocked! 4K PNG, 60fps WebM & React/HTML exports active.';
      setTimeout(() => { el('licenseModal').hidden = true; }, 800);
    } else {
      el('licenseMsg').textContent = data.error || 'Invalid license key.';
    }
  } catch (err) {
    el('licenseMsg').textContent = 'Network error: ' + err.message;
  }
}

init();
