// Bildverarbeitung nach dem Zeichnen: Kontaktschatten, Spiegelung im Boden, Überstrahlen, Farbstimmung.
import * as THREE from './vendor/three.module.js';

const VERT = 'varying vec2 uv0; void main() { uv0 = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const pass = (uniforms, fragmentShader, extra) => new THREE.ShaderMaterial({
  uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
  vertexShader: VERT, fragmentShader: 'varying vec2 uv0;\n' + fragmentShader, depthTest: false, depthWrite: false, ...extra,
});

// Verdeckung (Alpha) und Spiegelung (Farbe) in halber Auflösung.
// Glänzende Böden schreiben ihren Glanz als 1 - Alpha ins Bild, siehe glossy() in decor.js.
const NEAR = `
  uniform highp sampler2D tDepth; uniform mat4 proj;
  // auf die Mitte des Bildpunkts gerundet, sonst zeichnen sich auf schrägen Flächen Streifen ab
  vec2 snap(vec2 uv) { vec2 size = vec2(textureSize(tDepth, 0)); return (floor(uv * size) + 0.5) / size; }
  float viewZ(vec2 uv) { return proj[3][2] / (1.0 - 2.0 * texture2D(tDepth, uv).r - proj[2][2]); }
  vec3 viewPos(vec2 at) { vec2 uv = snap(at); float z = viewZ(uv); return vec3((uv * 2.0 - 1.0 + vec2(proj[2][0], proj[2][1])) * -z / vec2(proj[0][0], proj[1][1]), z); }`;
const gather = pass({ tDepth: null, tColor: null, proj: null, up: new THREE.Vector3(), px: new THREE.Vector2() }, `
  uniform sampler2D tColor; uniform vec3 up; uniform vec2 px; ${NEAR}
  void main() {
    vec3 p = viewPos(uv0);
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    if (p.z < -90.0) return;
    vec3 r = viewPos(uv0 + vec2(px.x, 0.0)) - p, l = p - viewPos(uv0 - vec2(px.x, 0.0));
    vec3 t = viewPos(uv0 + vec2(0.0, px.y)) - p, b = p - viewPos(uv0 - vec2(0.0, px.y));
    vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));

    const float R = 0.85;
    float sum = 0.0, size = min(0.22, R * proj[1][1] * 0.5 / -p.z);
    for (int i = 0; i < 10; i++) {
      float a = float(i) * 2.399963 + noise * 6.2831853, d = (float(i) + 0.5) / 10.0 * size;
      vec3 v = viewPos(uv0 + vec2(cos(a) * px.x / px.y, sin(a)) * d) - p;
      float vv = dot(v, v), f = max(R * R - vv, 0.0);
      sum += f * f * f * max((dot(v, n) - 0.015 + p.z * 0.0015) / (vv + 0.02), 0.0);
    }
    gl_FragColor.a = mix(clamp(1.0 - sum * 0.59 / pow(R, 6.0), 0.0, 1.0), 1.0, smoothstep(35.0, 70.0, -p.z));

    float gloss = 1.0 - texture2D(tColor, uv0).a;
    if (gloss < 0.03 || dot(n, up) < 0.9) return;
    vec3 look = normalize(p), dir = reflect(look, up);
    float t0 = 0.0, t1 = 0.12 + noise * 0.12;
    for (int i = 0; i < 22; i++) {
      vec3 q = p + up * 0.02 + dir * t1;
      vec4 c = proj * vec4(q, 1.0);
      vec2 at = c.xy / c.w * 0.5 + 0.5;
      if (q.z > -0.1 || at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0) break;
      float behind = viewZ(at) - q.z;
      if (behind > 0.0 && behind < 0.35 + (t1 - t0) * 1.5) {
        for (int k = 0; k < 4; k++) {
          float m = (t0 + t1) * 0.5;
          q = p + up * 0.02 + dir * m;
          c = proj * vec4(q, 1.0);
          if (viewZ(c.xy / c.w * 0.5 + 0.5) > q.z) t1 = m; else t0 = m;
        }
        c = proj * vec4(p + up * 0.02 + dir * t1, 1.0);
        at = c.xy / c.w * 0.5 + 0.5;
        vec2 e = smoothstep(vec2(0.0), vec2(0.12), at) * smoothstep(vec2(0.0), vec2(0.12), 1.0 - at);
        float fresnel = 0.3 + 0.7 * pow(1.0 - max(dot(-look, up), 0.0), 3.0);
        gl_FragColor.rgb = min(texture2D(tColor, at).rgb, vec3(3.0)) * gloss * fresnel * e.x * e.y * exp(-t1 * 0.12);
        break;
      }
      t0 = t1;
      t1 *= 1.24; t1 += 0.04;
    }
  }`);
// Glättet das Rauschen, ohne über Kanten zu wischen
const smooth = pass({ tIn: null, tDepth: null, proj: null, dir: new THREE.Vector2() }, `
  uniform sampler2D tIn; uniform vec2 dir; ${NEAR}
  void main() {
    float z = viewZ(uv0), total = 0.0;
    vec4 sum = vec4(0.0);
    for (int i = -3; i <= 3; i++) {
      vec2 at = uv0 + dir * float(i);
      float w = exp(-float(i * i) * 0.12) * max(0.0, 1.0 - abs(viewZ(at) - z) * 2.5 / (1.0 - z * 0.08));
      sum += texture2D(tIn, at) * w; total += w;
    }
    gl_FragColor = sum / total;
  }`);

// Überstrahlen: stufenweise verkleinern, dann weich wieder zusammensetzen
const down = pass({ tIn: null, px: new THREE.Vector2(), first: 0 }, `
  uniform sampler2D tIn; uniform vec2 px; uniform float first;
  vec3 s(float x, float y) { return min(texture2D(tIn, uv0 + px * vec2(x, y)).rgb, vec3(6.0)); }
  void main() {
    vec3 c = s(0.0, 0.0) * 0.125 + (s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0)) * 0.125
      + (s(-2.0, 0.0) + s(2.0, 0.0) + s(0.0, -2.0) + s(0.0, 2.0)) * 0.0625 + (s(-2.0, -2.0) + s(2.0, -2.0) + s(-2.0, 2.0) + s(2.0, 2.0)) * 0.03125;
    if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.85, 1.7, l); }
    gl_FragColor = vec4(c, 1.0);
  }`);
const upsample = pass({ tIn: null, px: new THREE.Vector2() }, `
  uniform sampler2D tIn; uniform vec2 px;
  vec3 s(float x, float y) { return texture2D(tIn, uv0 + px * vec2(x, y)).rgb; }
  void main() {
    gl_FragColor = vec4((s(0.0, 0.0) * 4.0 + (s(-1.0, 0.0) + s(1.0, 0.0) + s(0.0, -1.0) + s(0.0, 1.0)) * 2.0
      + s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0)) / 16.0, 1.0);
  }`, { blending: THREE.AdditiveBlending, transparent: true });

const finish = pass({ tColor: null, tNear: null, tBloom: null, fine: 1, exposure: 1, hurt: 0, aspect: 1 }, `
  uniform sampler2D tColor, tNear, tBloom; uniform float fine, exposure, hurt, aspect;
  vec3 tone(vec3 c) {   // Khronos PBR Neutral: hält die Markenfarben, staucht nur die Lichter
    float x = min(c.r, min(c.g, c.b)), off = x < 0.08 ? x - 6.25 * x * x : 0.04;
    c -= off;
    float peak = max(c.r, max(c.g, c.b));
    if (peak < 0.72) return c;
    float d = 0.28, top = 1.0 - d * d / (peak + d - 0.72);
    c *= top / peak;
    return mix(c, vec3(top), 1.0 - 1.0 / (0.15 * (peak - top) + 1.0));
  }
  void main() {
    vec3 c = texture2D(tColor, uv0).rgb;
    if (fine > 0.5) {
      vec4 near = texture2D(tNear, uv0);
      float bright = smoothstep(0.9, 1.8, max(c.r, max(c.g, c.b)));
      c *= mix(mix(vec3(0.075, 0.065, 0.11), vec3(1.0), near.a), vec3(1.0), bright);   // Schatten kippen ins Violette
      c += near.rgb;
    }
    c = c * exposure + texture2D(tBloom, uv0).rgb * 0.16;
    vec2 v = (uv0 - 0.5) * vec2(mix(1.0, aspect, 0.35), 1.0);
    float edge = smoothstep(0.32, 0.95, length(v));
    c *= 1.0 - edge * 0.55;
    c = tone(c);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, 1.1);
    c += (vec3(0.006, 0.004, 0.016) * (1.0 - smoothstep(0.0, 0.35, l))) + vec3(0.02, 0.008, -0.015) * smoothstep(0.4, 1.0, l);
    c = mix(c, vec3(0.75, 0.05, 0.08), hurt * smoothstep(0.35, 0.95, length(v)) * 0.6);
    c = clamp(c, 0.0, 1.0);
    c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;   // gegen Streifen im Himmel
    gl_FragColor = vec4(c, 1.0);
  }`);

// fine: Kontaktschatten und Spiegelung, auf Handys aus
export function createPost(renderer, fine) {
  const target = (w, h, o) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  let main, near = [], mips = [];
  const run = (material, to) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(quad, cam); };
  const post = {
    fine, hurt: 0, exposure: 1,
    resize() {
      const { x: w, y: h } = renderer.getDrawingBufferSize(new THREE.Vector2());
      for (const t of [main, ...near, ...mips]) { t?.depthTexture?.dispose(); t?.dispose(); }
      main = target(w, h, { depthBuffer: true, samples: 4, depthTexture: new THREE.DepthTexture(w, h) });
      near = post.fine ? [0, 1].map(() => target(w >> 1, h >> 1)) : [];
      mips = [1, 2, 3, 4, 5, 6].map(i => target(w >> i, h >> i));
    },
    render(scene, camera) {
      renderer.setRenderTarget(main);
      renderer.render(scene, camera);
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      if (post.fine) {
        const [a, b] = near, g = gather.uniforms, s = smooth.uniforms;
        g.tDepth.value = s.tDepth.value = main.depthTexture;
        g.proj.value = s.proj.value = camera.projectionMatrix;
        g.tColor.value = main.texture;
        g.up.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
        g.px.value.set(1 / a.width, 1 / a.height);
        run(gather, a);
        s.tIn.value = a.texture; s.dir.value.set(1 / a.width, 0); run(smooth, b);
        s.tIn.value = b.texture; s.dir.value.set(0, 1 / a.height); run(smooth, a);
      }
      mips.forEach((m, i) => {
        const from = i ? mips[i - 1] : main, u = down.uniforms;
        u.tIn.value = from.texture; u.px.value.set(1 / from.width, 1 / from.height); u.first.value = i ? 0 : 1;
        run(down, m);
      });
      for (let i = mips.length - 1; i; i--) {
        const u = upsample.uniforms;
        u.tIn.value = mips[i].texture; u.px.value.set(1 / mips[i].width, 1 / mips[i].height);
        run(upsample, mips[i - 1]);
      }
      const f = finish.uniforms;
      f.tColor.value = main.texture; f.tNear.value = near[0]?.texture ?? null; f.tBloom.value = mips[0].texture;
      f.fine.value = post.fine ? 1 : 0; f.exposure.value = post.exposure; f.hurt.value = post.hurt; f.aspect.value = main.width / main.height;
      run(finish, null);
      renderer.autoClear = auto;
    },
  };
  return post;
}

// Umgebung, die sich in Lack und Metall spiegelt: dunkler Raum mit weichen Leuchtflächen
export function makeEnvironment(renderer) {
  const s = new THREE.Scene(), glow = (color, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide });
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 12), new THREE.MeshBasicMaterial({ color: '#5a586c', side: THREE.BackSide })));
  const panel = (w, h, x, y, z, color, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glow(color, k)); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  panel(9, 5, -5, 11, 3, '#fff1dc', 9);
  panel(4, 9, 13, 5, 5, '#ffc48a', 5);
  panel(4, 9, -13, 4, -5, '#b9c0ff', 5);
  panel(9, 3, 3, 6, -13, '#ffd9b8', 4);
  panel(26, 26, 0, -9, 0, '#6b5a66', 1);
  const gen = new THREE.PMREMGenerator(renderer), map = gen.fromScene(s, 0.035).texture;
  gen.dispose();
  return map;
}
