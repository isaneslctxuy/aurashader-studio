/**
 * AuraShader WebGL2/WebGL1 Real-Time Renderer (Zero Dependencies)
 * Compiles any GLSL fragment shader, renders at 60fps, and supports instant
 * full-resolution 4K (3840x2160) offscreen GPU frame capture.
 */
import { VERTEX_SHADER, SHADERS } from './shaders.js';

export function hexToVec3(hex) {
  const clean = String(hex || '#000000').replace('#', '').trim();
  const full = clean.length === 3
    ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
    : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export class AuraWebGLEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: true })
      || canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: true });
    if (!this.gl) throw new Error('WebGL is not supported in this browser.');

    this.program = null;
    this.uniforms = {};
    this.time = 0;
    this.lastFrameTs = 0;
    this.playing = true;
    this.rafId = null;
    this.mouse = [0.5, 0.5];
    this.params = {
      shaderId: 'ink_wash',
      scale: 2.2,
      speed: 0.35,
      warp: 1.45,
      grain: 0.055,
      contrast: 1.15,
      colors: ['#FBF9F4', '#4A504C', '#1A1C1A', '#823B2A']
    };

    this._initQuad();
    this.loadShader('ink_wash');
  }

  _initQuad() {
    const gl = this.gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.quadBuffer = buf;
  }

  _compile(type, source) {
    const gl = this.gl;
    const sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('GLSL compile error: ' + log);
    }
    return sh;
  }

  loadShader(shaderId) {
    const gl = this.gl;
    const def = SHADERS[shaderId] || SHADERS.ink_wash;
    const vs = this._compile(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = this._compile(gl.FRAGMENT_SHADER, def.fragment);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('GLSL link error: ' + gl.getProgramInfoLog(prog));
    }
    if (this.program) gl.deleteProgram(this.program);
    this.program = prog;
    gl.useProgram(prog);

    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const names = ['u_res', 'u_time', 'u_scale', 'u_warp', 'u_grain', 'u_contrast', 'u_mouse', 'u_c0', 'u_c1', 'u_c2', 'u_c3'];
    this.uniforms = {};
    for (const name of names) {
      this.uniforms[name] = gl.getUniformLocation(prog, name);
    }
    this.params.shaderId = def.id;
  }

  updateParams(next) {
    Object.assign(this.params, next);
  }

  setMouse(nx, ny) {
    this.mouse = [nx, 1.0 - ny];
  }

  resize(width, height) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  renderFrame(overrideTime = null) {
    const gl = this.gl;
    const p = this.params;
    const u = this.uniforms;
    const t = overrideTime !== null ? overrideTime : this.time;

    gl.useProgram(this.program);
    gl.uniform2f(u.u_res, this.canvas.width, this.canvas.height);
    gl.uniform1f(u.u_time, t);
    gl.uniform1f(u.u_scale, p.scale);
    gl.uniform1f(u.u_warp, p.warp);
    gl.uniform1f(u.u_grain, p.grain);
    gl.uniform1f(u.u_contrast, p.contrast);
    gl.uniform2f(u.u_mouse, this.mouse[0], this.mouse[1]);

    const c0 = hexToVec3(p.colors[0]);
    const c1 = hexToVec3(p.colors[1]);
    const c2 = hexToVec3(p.colors[2]);
    const c3 = hexToVec3(p.colors[3]);
    gl.uniform3f(u.u_c0, c0[0], c0[1], c0[2]);
    gl.uniform3f(u.u_c1, c1[0], c1[1], c1[2]);
    gl.uniform3f(u.u_c2, c2[0], c2[1], c2[2]);
    gl.uniform3f(u.u_c3, c3[0], c3[1], c3[2]);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  start() {
    if (this.rafId) return;
    this.lastFrameTs = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - this.lastFrameTs) / 1000);
      this.lastFrameTs = now;
      if (this.playing) this.time += dt * this.params.speed;
      this.renderFrame();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /**
   * Captures a crisp PNG blob at any target resolution (e.g. 3840x2160 4K) directly from GPU.
   */
  capturePng(targetW, targetH) {
    const prevW = this.canvas.width;
    const prevH = this.canvas.height;
    this.resize(targetW, targetH);
    this.renderFrame();
    return new Promise((resolve) => {
      this.canvas.toBlob((blob) => {
        this.resize(prevW, prevH);
        this.renderFrame();
        resolve(blob);
      }, 'image/png');
    });
  }
}
