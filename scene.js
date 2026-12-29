// машинка в попапе. чистый webgl, без библиотек
// x вперёд, y влево, z вверх

const VERT = `#version 300 es
in vec3 aPos; in vec3 aNrm;
uniform mat4 uProj; uniform mat4 uModel; uniform float uFlip;
out vec3 vObj; out vec3 vWorld; out vec3 vNrm; out vec3 vRaw;
void main() {
  vRaw = aPos;
  vec4 w = uModel * vec4(aPos, 1.);
  vObj = w.xyz;
  vNrm = mat3(uModel) * aNrm;
  w.z *= uFlip; vNrm.z *= uFlip;
  vWorld = w.xyz;
  gl_Position = uProj * w;
}`

const FRAG = `#version 300 es
precision highp float;
in vec3 vObj; in vec3 vWorld; in vec3 vNrm; in vec3 vRaw;
uniform int uMat; uniform vec3 uEye; uniform vec3 uColor;
uniform float uGlow, uOn, uWin, uXray, uTime, uLvl, uTravel, uOut, uFlip;
out vec4 o;

const vec3 PAINT = vec3(.78, .1, .008);
const vec3 AMBER = vec3(1., .36, .08);

float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float inside(float d) { float w = max(fwidth(d), .0015); return 1. - smoothstep(-w, w, d); }

// студия: длинный софтбокс сверху, два по бокам, тёплая полоска сзади
vec3 env(vec3 d, float rough) {
  float s = .04 + rough * .5;
  vec3 c = mix(vec3(.012, .015, .02), vec3(.07, .085, .11), smoothstep(-.2, 1., d.z));
  float top = smoothstep(.55 - s, .55 + s, d.z) * (1. - smoothstep(.32 - s, .32 + s, abs(d.y - .1)));
  c += vec3(2.6, 2.75, 3.) * top * mix(1., .45, rough);
  float side = smoothstep(.12 - s, .12 + s, d.z) * (1. - smoothstep(.36 - s, .36 + s, d.z)) * smoothstep(.45, .7, abs(d.y));
  c += (d.y > 0. ? vec3(1.6, .65, .25) : vec3(.75, 1.05, 1.5)) * side * mix(1., .5, rough);
  float front = smoothstep(.2 - s, .2 + s, d.z) * (1. - smoothstep(.42 - s, .42 + s, d.z)) * smoothstep(.6, .85, d.x);
  return c + vec3(1.2, 1.25, 1.4) * front;
}

vec3 lit(vec3 base, vec3 n, vec3 v, float rough, float spec) {
  float key = max(dot(n, normalize(vec3(.45, -.55, .9))), 0.);
  float rim = max(dot(n, normalize(vec3(-.6, .8, .35))), 0.);
  vec3 c = base * (vec3(.16, .18, .22) * (.6 + .4 * n.z) + vec3(1.15, 1.1, 1.05) * key + vec3(.55, .3, .16) * rim);
  float f = spec + (1. - spec) * pow(1. - max(dot(n, v), 0.), 5.);
  return c + env(reflect(-v, n), rough) * f * (1. - rough * .6);
}

vec4 done(vec3 c, float a) {
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
  return vec4(c * a, a);
}

void main() {
  vec3 p = vObj, n = normalize(vNrm), v = normalize(uEye - vWorld);
  float back = step(dot(n, v), -.06);
  if (dot(n, v) < 0.) n = -n;
  vec3 on = normalize(vNrm); on.z *= uFlip; // нормаль самой машины, без отражения
  float ay = abs(p.y);

  if (uMat == 0) { // кузов
    float arch = min(length(p.xz - vec2(1.32, .32)), length(p.xz - vec2(-1.27, .32)));
    if (arch < .385 && ay > .5) discard;
    if (box(p.xy - vec2(-.3, 0.), vec2(.93, .66), .14) < 0. && p.z > .74) discard;
    if (back > .5) { o = done(lit(vec3(.018, .02, .024), n, v, .9, .02), 1.); return; }

    vec3 base = PAINT; float rough = .06, spec = .06; vec3 glow = vec3(0.);
    float sideways = step(.6, abs(on.y));
    float dark = inside(arch - .415) * step(.5, ay);
    dark = max(dark, inside(p.z - .27));
    dark = max(dark, inside(box(vec2(abs(p.x) - 2.1, p.z - .36), vec2(.22, .075), .03)));
    dark = max(dark, inside(abs(p.z - .53) - .013) * sideways * step(.43, arch));
    float gaps = min(min(abs(p.x - .7), abs(p.x + .3)), abs(p.x + 1.03 + .25 * smoothstep(.75, .4, p.z)));
    float line = inside(gaps - .005) * sideways * step(.29, p.z);
    line = max(line, inside(abs(ay - .67) - .005) * step(.7, on.z) * step(.85, abs(p.x + .25)));
    line = max(line, inside(abs(p.x + 1.42) - .004) * step(.7, on.z) * step(ay, .67));
    float handle = min(box(p.xz - vec2(-.16, .74), vec2(.07, .014), .012), box(p.xz - vec2(-.9, .74), vec2(.07, .014), .012));
    dark = max(dark, inside(handle) * sideways);

    if (p.x > 1.9 && on.x > .3) {
      float nose = inside(box(vec2(p.y, p.z - .58), vec2(.78, .095), .03));
      dark = max(dark, nose);
      float bars = smoothstep(.35, .5, abs(fract(p.z * 34.) - .5)) * inside(box(vec2(ay - .2, p.z - .58), vec2(.17, .07), .02));
      base = mix(base, vec3(.25), bars * nose); 
      vec2 l1 = vec2(ay - .49, p.z - .58), l2 = vec2(ay - .665, p.z - .58);
      float r = min(length(l1), length(l2));
      float lamp = inside(r - .074);
      vec3 lens = mix(vec3(.5, .55, .6) * (.4 + .6 * smoothstep(.02, .07, r)), vec3(6., 5.2, 4.) * (1.25 - r * 7.), uOn);
      glow += lens * lamp; 
      glow += vec3(.55, .6, .65) * inside(abs(r - .078) - .006) * .6;
      dark *= 1. - bars * .8;
      dark = max(dark, lamp);
      float blink = inside(box(vec2(ay - .6, p.z - .36), vec2(.1, .025), .01));
      glow += vec3(.55, .16, .01) * blink;
    }
    if (p.x < -1.9 && on.x < -.3) {
      float tail = inside(box(vec2(ay - .57, p.z - .62), vec2(.2, .075), .025));
      float cells = smoothstep(.06, .12, abs(fract((ay - .37) * 7.5) - .5) );
      glow += mix(vec3(.16, .004, .004), vec3(2.6, .05, .03), uOn) * tail * (.45 + .55 * cells);
      dark = max(dark, tail);
      float plate = inside(box(vec2(p.y, p.z - .6), vec2(.25, .055), .01));
      base = mix(base, vec3(.6), plate); rough = mix(rough, .8, plate);
    }
    base = mix(base, vec3(.012), max(dark, line));
    rough = mix(rough, .45, max(dark, line));
    o = done(lit(base, n, v, rough, spec) + glow, 1.);
    return;
  }

  if (uMat == 1 || uMat == 2) { // крыша, стойки, стёкла
    float h = clamp((p.z - .84) / .54, 0., 1.);
    float front = mix(.75, .2, h), rear = mix(-1.35, -.9, h), wide = mix(.75, .57, h);
    bool side = abs(on.y) > abs(on.x);
    float g;
    if (side) {
      vec2 q = vec2(p.x, p.z);
      g = max(max(q.x - front + .13, rear + .2 - q.x), abs(p.z - 1.095) - .155);
      g = max(g, .032 - abs(p.x + .3));
    } else g = max(ay - wide + .1, abs(p.z - 1.095) - .165);
    float glass = inside(g);
    if (uMat == 1) {
      if (glass > .5) discard;
      vec3 c = lit(mix(PAINT, vec3(.012), inside(g - .018)), n, v, .06, .06);
      if (back > .5) c = lit(vec3(.03), n, v, .9, .02);
      float edge = pow(1. - abs(dot(n, v)), 2.);
      float solid = mix(1., .06 + .5 * edge, uXray);
      if (uXray > .02 && back > .5) solid *= 1. - uXray * .8;
      o = done(c, solid);
      return;
    }
    if (glass < .5) discard;
    if (side && p.z > mix(1.4, .95, uWin)) discard;
    float f = .05 + .95 * pow(1. - max(dot(n, v), 0.), 4.);
    vec3 r = env(reflect(-v, n), .02) * f;
    float a = mix(.42, .1, uXray) + f * .4;
    if (side && uWin > .02) r += AMBER * inside(abs(p.z - mix(1.4, .95, uWin)) - .008) * .8;
    o = done(vec3(.012, .018, .022) + r / max(a, .2), a);
    return;
  }

  if (uMat == 3) { // салон и мелочи
    vec3 c = lit(uColor, n, v, .75, .03);
    o = done(c + vec3(1., .2, .02) * uGlow * (.25 + .35 * pow(1. - max(dot(n, v), 0.), 2.)), 1.);
    return;
  }

  if (uMat == 4) { // колесо, vRaw в плоскости xz
    float r = length(vRaw.xz), a = atan(vRaw.z, vRaw.x);
    vec3 c = vec3(.014); float rough = .8, spec = .03;
    if (r < .225) {
      float spokes = smoothstep(.0, .12, cos(a * 7.) * .5 + .28 - r * .4);
      float m = max(max(spokes * step(r, .21), step(.2, r)), step(r, .055));
      c = mix(vec3(.008), vec3(.42, .44, .47), m); rough = mix(.9, .22, m); spec = mix(.02, .5, m);
      n = normalize(n + vec3(cos(a * 14.) * .12 * m, 0., 0.));
    }
    o = done(lit(c, n, v, rough, spec), 1.);
    return;
  }

  if (uMat == 5) { // волны от колонок
    float r = length(vRaw.xy);
    float ring = smoothstep(.09, .0, abs(r - .86)) + .12 * smoothstep(1., .2, r);
    if (r > 1.) discard;
    o = vec4(vec3(1., .47, .16) * ring * uGlow, 0.);
    return;
  }

  // пол
  float r = length(p.xy * vec2(.82, 1.));
  float fade = smoothstep(4.6, 1.2, r);
  float d = box(p.xy, vec2(2.05, .8), .3);
  float shade = exp(-max(d, 0.) * 3.2);
  vec3 c = vec3(.017, .02, .025) * (1. - .85 * shade);
  float dash = inside(abs(ay - 1.55) - .03) * smoothstep(.04, .0, abs(fract((p.x + uTravel) / 1.6) - .5) - .28);
  c += vec3(.11, .12, .13) * dash * (1. - shade * .5);
  float ahead = p.x - 2.1;
  for (float s = -1.; s < 2.; s += 2.) {
    float beam = exp(-pow((p.y - s * (.58 + ahead * .1)) / (.24 + max(ahead, 0.) * .3), 2.));
    c += vec3(1., .82, .58) * beam * smoothstep(-.02, .5, ahead) * exp(-max(ahead, 0.) * .75) * .62 * uOn;
  }
  c += vec3(.5, .012, .008) * exp(-pow(ay * 1.1, 2.) - max(-p.x - 2.1, 0.) * 2.2) * step(p.x, -2.0) * smoothstep(-2., -2.3, p.x) * .5 * uOn;
  float wave = fract(d * .55 - uTime * .55);
  c += AMBER * smoothstep(.12, .0, abs(wave - .5)) * step(0., d) * exp(-d * .8) * uOut * uOn * (.03 + uLvl * .75);
  c += AMBER * exp(-max(d, 0.) * 5.) * .1 * uOn * (.25 + uLvl);
  o = done(c, 1.) * fade * vec4(1., 1., 1., .84);
}`

const pw = (v, e) => Math.sign(v) * Math.abs(v) ** e
const mix = (a, b, t) => a + (b - a) * t

// поверхность по функции, нормали смотрят от центра
function surface(nu, nv, f, center = [0, 0, 0], loose = false) {
  const pos = [], nrm = [], idx = []
  const e = 1e-3
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = i / nu, v = j / nv
    const p = f(u, v)
    const cu = Math.min(Math.max(u, 2 * e), 1 - 2 * e)
    const cv = loose ? v : Math.min(Math.max(v, 2 * e), 1 - 2 * e)
    const a = f(cu + e, cv), b = f(cu - e, cv), c = f(cu, cv + e), d = f(cu, cv - e)
    const s = a.map((x, k) => x - b[k]), t = c.map((x, k) => x - d[k])
    let n = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]]
    const mid = typeof center === 'function' ? center(p) : center
    const l = Math.hypot(...n) || 1
    const way = n[0] * (p[0] - mid[0]) + n[1] * (p[1] - mid[1]) + n[2] * (p[2] - mid[2]) < 0 ? -1 : 1
    pos.push(...p)
    nrm.push(...n.map(x => x / l * way))
    if (i < nu && j < nv) {
      const k = i * (nv + 1) + j
      idx.push(k, k + 1, k + nv + 1, k + 1, k + nv + 2, k + nv + 1)
    }
  }
  return { pos, nrm, idx }
}

const TAU = Math.PI * 2

function bodyMesh() {
  return surface(110, 88, (u, v) => {
    const a = (u - 0.5) * Math.PI
    const x = 2.15 * pw(Math.sin(a), 0.22)
    const end = Math.abs(Math.cos(a)) ** 0.22
    const top = x > 0.6 ? mix(0.92, 0.78, ((x - 0.6) / 1.55) ** 1.3) : x < -1.3 ? mix(0.92, 0.88, (-1.3 - x) / 0.85) : 0.92
    const w = 0.845 - 0.05 * (x / 2.15) ** 4
    const b = v * TAU
    const zc = (0.19 + top) / 2
    const z = pw(Math.sin(b), 0.36)
    const lean = 1 - 0.05 * Math.max(z, 0) ** 2 - 0.05 * Math.max(-z, 0) ** 2
    return [x, w * mix(0.55, 1, end) * lean * pw(Math.cos(b), 0.3) * Math.min(1, end * 1.6), zc + (top - 0.19) / 2 * z * end]
  }, p => [p[0] * 0.9, 0, 0.55], true)
}

function roofMesh() {
  return surface(40, 96, (u, v) => {
    const a = u * Math.PI / 2
    const h = Math.sin(a) ** 0.4, r = Math.cos(a) ** 0.24
    const b = v * TAU
    return [mix(-0.3, -0.35, h) + mix(1.05, 0.55, h) * r * pw(Math.cos(b), 0.26), mix(0.75, 0.57, h) * r * pw(Math.sin(b), 0.26), 0.84 + 0.54 * h]
  }, [-0.3, 0, 0.8], true)
}

const puffMesh = () => surface(20, 32, (u, v) => {
  const a = (u - 0.5) * Math.PI, b = v * TAU, r = Math.cos(a) ** 0.42
  return [r * pw(Math.cos(b), 0.42), r * pw(Math.sin(b), 0.42), pw(Math.sin(a), 0.42)]
}, [0, 0, 0], true)

const wheelMesh = () => surface(28, 48, (u, v) => {
  const prof = [[0, 0.075], [0.05, 0.08], [0.2, 0.07], [0.215, 0.1], [0.25, 0.115], [0.3, 0.1], [0.325, 0.05], [0.325, -0.1], [0, -0.1]]
  const k = Math.min(Math.max(u, 0), 0.9999) * (prof.length - 1), i = Math.floor(k), t = k - i
  const r = mix(prof[i][0], prof[i + 1][0], t), y = mix(prof[i][1], prof[i + 1][1], t)
  return [r * Math.cos(v * TAU), y, r * Math.sin(v * TAU)]
}, [0, 0, 0], true)

const ringMesh = () => surface(36, 10, (u, v) => {
  const r = 0.17 + 0.016 * Math.cos(v * TAU)
  return [r * Math.cos(u * TAU), r * Math.sin(u * TAU), 0.016 * Math.sin(v * TAU)]
}, p => { const l = Math.hypot(p[0], p[1]); return [p[0] / l * 0.17, p[1] / l * 0.17, 0] }, true)

const quadMesh = () => ({ pos: [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], nrm: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], idx: [0, 1, 2, 0, 2, 3] })

// матрицы по столбцам
const mul = (a, b) => a.map((_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + i % 4] * b[(i >> 2) * 4 + k], 0))
const place = (x, y, z, sx = 1, sy = 1, sz = 1) => [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, x, y, z, 1]
const turnY = a => [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1]
const turnX = a => [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1]
const chain = (...m) => m.reduce(mul)

function look(eye, at) {
  const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l) }
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const f = norm(eye.map((v, i) => v - at[i])), r = norm(cr([0, 0, 1], f)), u = cr(f, r)
  const d = a => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2])
  return [r[0], u[0], f[0], 0, r[1], u[1], f[1], 0, r[2], u[2], f[2], 0, d(r), d(u), d(f), 1]
}

function lens(fov, aspect, near = 0.5, far = 40) {
  const f = 1 / Math.tan(fov / 2)
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]
}

const SEAT_SPOTS = { driver: [-0.14, 0.4, 0.8], passenger: [-0.14, -0.4, 0.8], back: [-1.12, 0, 0.8] }
const VIEWS = {
  in: { az: -1.38, el: 0.98, dist: 8.3, at: [-0.02, -0.08, 0.45] },
  out: { az: -0.8, el: 0.25, dist: 8.3, at: [0.08, 0, 0.44] }
}

function createScene(canvas, onSeats) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true })
  if (!gl) return null

  const prog = gl.createProgram()
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type)
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s))
    gl.attachShader(prog, s)
  }
  gl.bindAttribLocation(prog, 0, 'aPos')
  gl.bindAttribLocation(prog, 1, 'aNrm')
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null
  gl.useProgram(prog)
  const loc = new Proxy({}, { get: (t, k) => (t[k] ??= gl.getUniformLocation(prog, k)) })

  function upload(m) {
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    ;[m.pos, m.nrm].forEach((data, i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW)
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0)
    })
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(m.idx), gl.STATIC_DRAW)
    return { vao, n: m.idx.length }
  }
  const mesh = { body: bodyMesh(), roof: roofMesh(), puff: puffMesh(), wheel: wheelMesh(), ring: ringMesh(), quad: quadMesh() }
  for (const k in mesh) mesh[k] = upload(mesh[k])

  const ID = place(0, 0, 0)
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const goal = { on: 0, win: 0, out: 0, seat: 'driver', level: 0 }
  const now = { on: 0, win: 0, out: 0, level: 0, driver: 0, passenger: 0, back: 0 }
  const drag = { az: 0, el: 0 }
  let travel = 0, wave = 0, last = 0, fresh = true

  function draw(m, mat, model = ID, color = [0.03, 0.03, 0.035], glow = 0) {
    gl.uniform1i(loc.uMat, mat)
    gl.uniformMatrix4fv(loc.uModel, false, model)
    gl.uniform3fv(loc.uColor, color)
    gl.uniform1f(loc.uGlow, glow)
    gl.bindVertexArray(m.vao)
    gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0)
  }

  const puff = (x, y, z, a, b, c, color, glow, tilt = 0) => draw(mesh.puff, 3, chain(place(x, y, z), turnY(tilt), place(0, 0, 0, a, b, c)), color, glow)

  function car(flip) {
    gl.uniform1f(loc.uFlip, flip)
    gl.disable(gl.BLEND)
    draw(mesh.body, 0)
    for (const x of [1.32, -1.27]) for (const s of [1, -1]) {
      puff(x, s * 0.52, 0.38, 0.4, 0.14, 0.36, [0.004, 0.004, 0.005], 0)
      draw(mesh.wheel, 4, chain(place(x, s * 0.72, 0.325, 1, s, 1), turnY(travel / 0.325)))
    }
    puff(-0.3, 0, 0.3, 1.1, 0.74, 0.06, [0.02, 0.022, 0.026], 0)
    puff(0.6, 0, 0.76, 0.2, 0.68, 0.13, [0.025, 0.027, 0.03], 0)
    puff(0.47, 0, 0.76, 0.08, 0.13, 0.06, [0.02, 0.02, 0.02], now.on * (0.6 + now.level))
    draw(mesh.ring, 3, chain(place(0.3, 0.36, 0.88), turnY(-1.1)), [0.05, 0.05, 0.055])
    const cloth = [0.075, 0.08, 0.09]
    for (const [k, s] of [['driver', 1], ['passenger', -1]]) {
      const g = now[k] * 1.6
      puff(-0.12, s * 0.36, 0.5, 0.28, 0.25, 0.1, cloth, g)
      puff(-0.42, s * 0.36, 0.78, 0.09, 0.24, 0.3, cloth, g, -0.2)
      puff(-0.5, s * 0.36, 1.14, 0.06, 0.13, 0.08, cloth, g, -0.2)
    }
    puff(-0.93, 0, 0.5, 0.25, 0.62, 0.1, cloth, now.back * 1.6)
    puff(-1.16, 0, 0.76, 0.08, 0.62, 0.26, cloth, now.back * 1.6, -0.2)
    for (const s of [1, -1]) puff(0.62, s * 0.86, 0.95, 0.06, 0.1, 0.065, [0.012, 0.012, 0.014], 0)

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    const thin = 1 - now.out
    if (thin > 0.02) gl.depthMask(false)
    else gl.depthMask(true)
    draw(mesh.roof, 1)
    gl.depthMask(false)
    draw(mesh.roof, 2)

    if (flip > 0 && now.on > 0.01 && thin > 0.02) {
      gl.disable(gl.DEPTH_TEST)
      for (const x of [0.42, -0.78]) for (const s of [1, -1]) for (let i = 0; i < 3; i++) {
        const t = (wave * 0.9 + i / 3) % 1
        const size = 0.09 + t * 0.26
        const power = (1 - t) * Math.min(1, t * 6) * (0.18 + now.level * 1.5) * now.on * thin
        draw(mesh.quad, 5, chain(place(x, s * (0.68 - t * 0.22), 0.58), turnX(Math.PI / 2), place(0, 0, 0, size, size, 1)), undefined, power)
      }
      gl.enable(gl.DEPTH_TEST)
    }
    gl.depthMask(true)
  }

  function render(dt) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    const dpr = Math.min(3, Math.max(2, devicePixelRatio * 1.5)) // с запасом, чтобы края были гладкие
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
    const step = (k, to, speed) => (now[k] = fresh || calm ? to : now[k] + (to - now[k]) * (1 - Math.exp(-dt * speed)))
    step('on', goal.on, 5)
    step('win', goal.win, 5)
    step('out', goal.out, 4.5)
    step('level', goal.level * goal.on, 16)
    for (const k in SEAT_SPOTS) step(k, goal.seat === k ? 1 : 0, 9)
    fresh = false
    if (!calm) {
      travel = (travel + dt * now.on * 3.2) % (TAU * 0.325 * 1.6 * 100)
      wave += dt
    }

    const a = VIEWS.in, b = VIEWS.out, t = now.out
    const az = mix(a.az, b.az, t) + drag.az + (calm ? 0 : Math.sin(wave * 0.35) * 0.05)
    const el = Math.min(1.35, Math.max(0.1, mix(a.el, b.el, t) + drag.el))
    const dist = mix(a.dist, b.dist, t)
    const at = a.at.map((v, i) => mix(v, b.at[i], t))
    const eye = [at[0] + dist * Math.cos(el) * Math.cos(az), at[1] + dist * Math.cos(el) * Math.sin(az), at[2] + dist * Math.sin(el)]
    const cam = mul(lens(0.42, w / h), look(eye, at))

    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)
    gl.uniformMatrix4fv(loc.uProj, false, cam)
    gl.uniform3fv(loc.uEye, eye)
    for (const [k, v] of Object.entries({ uOn: now.on, uWin: now.win, uXray: 1 - now.out, uOut: now.out, uLvl: now.level, uTime: wave, uTravel: travel })) gl.uniform1f(loc[k], v)

    car(-1) // отражение под полом
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.uniform1f(loc.uFlip, 1)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    draw(mesh.quad, 6, place(0, 0, 0, 6, 6, 1))
    car(1)

    const spots = {}
    for (const k in SEAT_SPOTS) {
      const p = [...SEAT_SPOTS[k], 1]
      const c = [0, 1, 3].map(i => cam[i] * p[0] + cam[4 + i] * p[1] + cam[8 + i] * p[2] + cam[12 + i])
      spots[k] = [(c[0] / c[2] * 0.5 + 0.5) * w, (0.5 - c[1] / c[2] * 0.5) * h]
    }
    onSeats(spots)
  }

  function tick(ms) {
    render(Math.min(0.05, (ms - last) / 1000))
    last = ms
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(ms => { last = ms; tick(ms) })

  canvas.onpointerdown = e => canvas.setPointerCapture(e.pointerId)
  canvas.onpointermove = e => {
    if (!canvas.hasPointerCapture(e.pointerId)) return
    drag.az -= e.movementX * 0.011
    drag.el = Math.max(-0.7, Math.min(0.9, drag.el + e.movementY * 0.008))
  }
  canvas.ondblclick = () => { drag.az = drag.el = 0 }

  return { set: patch => Object.assign(goal, patch), turn: (az, el = 0) => { drag.az = az; drag.el = el } }
}
