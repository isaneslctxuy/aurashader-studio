/**
 * AuraShader Studio — Procedural GLSL Fragment Shaders (WebGL1/2 Compatible)
 * 4 mathematically distinct shaders using domain-warped FBM noise, Voronoi celadon crackle,
 * and Fresnel-inspired optical caustics + procedural Xuan-paper micro-grain.
 */

export const VERTEX_SHADER = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const GLSL_NOISE_LIB = `
precision highp float;
varying vec2 v_uv;

uniform vec2 u_res;
uniform float u_time;
uniform float u_scale;
uniform float u_warp;
uniform float u_grain;
uniform float u_contrast;
uniform vec2 u_mouse;
uniform vec3 u_c0;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += amp * noise(p);
    p = rot * p * 2.02 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return v;
}

float voronoiEdge(vec2 x) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  float md1 = 8.0;
  float md2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = vec2(hash21(n + g), hash21(n + g + vec2(17.3, 31.7)));
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md1) { md2 = md1; md1 = d; }
      else if (d < md2) { md2 = d; }
    }
  }
  return sqrt(md2) - sqrt(md1);
}

vec3 applyGrain(vec3 col, vec2 uv, float amount) {
  float g = (hash21(uv * u_res * 0.65) - 0.5) * amount;
  return clamp(col + g, 0.0, 1.0);
}
`;

export const SHADERS = {
  ink_wash: {
    id: 'ink_wash',
    name: '墨韵宣纸 · Ink Diffusion',
    shortName: '墨韵晕染',
    tag: 'GUOFENG FBM',
    defaults: {
      scale: 2.2, speed: 0.35, warp: 1.45, grain: 0.055, contrast: 1.15,
      colors: ['#FBF9F4', '#4A504C', '#1A1C1A', '#823B2A']
    },
    fragment: `${GLSL_NOISE_LIB}
void main() {
  vec2 uv = v_uv;
  vec2 aspect = vec2(u_res.x / max(u_res.y, 1.0), 1.0);
  vec2 p = (uv - 0.5) * aspect * u_scale;
  vec2 m = (u_mouse - 0.5) * aspect * 0.45;
  float t = u_time;

  vec2 q = vec2(
    fbm(p + vec2(0.0, 0.0) + t * 0.14),
    fbm(p + vec2(5.2, 1.3) - t * 0.11)
  );
  vec2 r = vec2(
    fbm(p + u_warp * 1.9 * q + vec2(1.7, 9.2) + t * 0.08 + m),
    fbm(p + u_warp * 1.9 * q + vec2(8.3, 2.8) - t * 0.07)
  );
  float f = fbm(p + u_warp * 1.4 * r);
  float inkMask = smoothstep(0.28, 0.86, pow(f, 1.0 / max(u_contrast, 0.4)));
  float ridge = smoothstep(0.62, 0.92, length(q) * f);

  vec3 col = mix(u_c0, u_c1, smoothstep(0.18, 0.62, inkMask));
  col = mix(col, u_c2, smoothstep(0.55, 0.92, inkMask));
  col = mix(col, u_c3, ridge * 0.24);

  // Subtle Xuan paper fiber cross-weave
  float fiber = (noise(uv * u_res * 0.18) - 0.5) * u_grain * 0.9;
  col = applyGrain(col + fiber, uv, u_grain);
  gl_FragColor = vec4(col, 1.0);
}`
  },

  qinglv_mineral: {
    id: 'qinglv_mineral',
    name: '千里青绿 · Mineral Ridges',
    shortName: '千里青绿',
    tag: 'TOPOGRAPHIC',
    defaults: {
      scale: 2.6, speed: 0.25, warp: 1.15, grain: 0.05, contrast: 1.1,
      colors: ['#FBF9F4', '#4E8270', '#2F5D73', '#A57850']
    },
    fragment: `${GLSL_NOISE_LIB}
void main() {
  vec2 uv = v_uv;
  vec2 aspect = vec2(u_res.x / max(u_res.y, 1.0), 1.0);
  vec2 p = vec2(uv.x * aspect.x, uv.y) * u_scale;
  float t = u_time * 0.18;

  // Layered misty mountain-ridge mineral silhouettes
  float mist = fbm(p * 0.9 + vec2(t, -t * 0.4));
  float h1 = 0.28 + 0.18 * fbm(vec2(p.x * 0.85 + t * 0.4, 1.2)) + (u_mouse.y - 0.5) * 0.06;
  float h2 = 0.44 + 0.22 * fbm(vec2(p.x * 1.15 - t * 0.3, 4.7));
  float h3 = 0.62 + 0.20 * fbm(vec2(p.x * 0.70 + t * 0.2, 9.1));

  vec3 col = mix(u_c0, u_c3, smoothstep(0.55, 1.0, uv.y) * 0.18);
  // Distant ridge (ochre / mineral green wash)
  float m3 = smoothstep(h3 + 0.015, h3 - 0.015, uv.y);
  col = mix(col, mix(u_c1, u_c0, 0.35 + mist * 0.35), m3 * 0.85);
  // Mid ridge (stone green + azurite contour)
  float m2 = smoothstep(h2 + 0.012, h2 - 0.012, uv.y);
  float contour2 = smoothstep(0.025, 0.0, abs(uv.y - h2));
  col = mix(col, mix(u_c1, u_c2, smoothstep(0.15, 0.75, mist * u_warp)), m2 * 0.92);
  col = mix(col, u_c3, contour2 * 0.45);
  // Foreground ridge (deep azurite mineral)
  float m1 = smoothstep(h1 + 0.01, h1 - 0.01, uv.y);
  col = mix(col, mix(u_c2, u_c3, smoothstep(0.0, 0.35, uv.y) * 0.28), m1 * 0.95);

  // Drifting silk mist band
  float cloud = smoothstep(0.45, 0.85, fbm(p * 1.3 + vec2(t * 1.4, mist * u_warp)));
  col = mix(col, u_c0, cloud * 0.26);

  col = applyGrain(col, uv, u_grain);
  gl_FragColor = vec4(col, 1.0);
}`
  },

  optical_glass: {
    id: 'optical_glass',
    name: 'Optical Caustics · Precision Glass',
    shortName: '光学折射',
    tag: 'STUDIO GLASS',
    defaults: {
      scale: 2.8, speed: 0.45, warp: 1.3, grain: 0.035, contrast: 1.25,
      colors: ['#090D16', '#163A4A', '#38BDF8', '#C2A066']
    },
    fragment: `${GLSL_NOISE_LIB}
void main() {
  vec2 uv = v_uv;
  vec2 aspect = vec2(u_res.x / max(u_res.y, 1.0), 1.0);
  vec2 p = (uv - 0.5) * aspect * u_scale;
  float t = u_time * 0.4;

  // Anisotropic refractive glass ribs + chromatic caustics
  vec2 q = vec2(fbm(p + t * 0.25), fbm(p + vec2(3.1, 7.4) - t * 0.2));
  float rib = sin((p.x * 3.2 + q.x * u_warp * 2.2) + sin(p.y * 1.8 - t));
  float caustic = pow(abs(rib), 2.4 * u_contrast);
  float glow = smoothstep(0.25, 0.95, fbm(p * 1.2 + q * u_warp + (u_mouse - 0.5) * 0.4));

  vec3 col = mix(u_c0, u_c1, smoothstep(0.1, 0.85, glow));
  col += u_c2 * caustic * 0.42 * smoothstep(0.2, 0.9, glow);
  col += u_c3 * pow(max(0.0, 1.0 - abs(rib)), 6.0) * 0.32;

  // Subtle vignette for studio depth
  float vig = 1.0 - dot((uv - 0.5) * 0.9, (uv - 0.5) * 0.9);
  col *= clamp(vig, 0.65, 1.05);
  col = applyGrain(col, uv, u_grain);
  gl_FragColor = vec4(col, 1.0);
}`
  },

  celadon_silk: {
    id: 'celadon_silk',
    name: '汝窑天青 · Celadon Ice-Crackle',
    shortName: '汝窑青瓷',
    tag: 'CELADON GLAZE',
    defaults: {
      scale: 3.1, speed: 0.28, warp: 1.2, grain: 0.045, contrast: 1.12,
      colors: ['#FBF9F4', '#A9C0B9', '#3E6A64', '#B89A62']
    },
    fragment: `${GLSL_NOISE_LIB}
void main() {
  vec2 uv = v_uv;
  vec2 aspect = vec2(u_res.x / max(u_res.y, 1.0), 1.0);
  vec2 p = (uv - 0.5) * aspect * u_scale;
  float t = u_time * 0.22;

  vec2 w = vec2(fbm(p + t * 0.2), fbm(p + vec2(4.1, 2.7) - t * 0.16));
  float glaze = fbm(p + w * u_warp * 1.5);
  float crack = 1.0 - smoothstep(0.015, 0.055, voronoiEdge(p * 1.7 + w * 0.45));

  vec3 col = mix(u_c0, u_c1, smoothstep(0.18, 0.72, glaze));
  col = mix(col, u_c2, smoothstep(0.58, 0.95, glaze * u_contrast));
  // Delicate gold-thread Ru-ware crackle (金丝铁线)
  col = mix(col, u_c3, crack * 0.28);

  col = applyGrain(col, uv, u_grain);
  gl_FragColor = vec4(col, 1.0);
}`
  }
};
