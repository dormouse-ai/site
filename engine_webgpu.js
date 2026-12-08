// WebGPU inference for the packed ternary demo model.
// One workgroup per output row for ternary matvec; codes are 2-bit (code+1).

const MATVEC = /* wgsl */ `
struct P { rows: u32, cols: u32, stride: u32, scale: f32 };
@group(0) @binding(0) var<storage, read> packed: array<u32>;
@group(0) @binding(1) var<storage, read> x: array<f32>;
@group(0) @binding(2) var<storage, read_write> y: array<f32>;
@group(0) @binding(3) var<uniform> p: P;
var<workgroup> red: array<f32, 256>;

@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) lid: u32) {
  let lane = lid % 32u;
  let slot = lid / 32u;
  let row = wid.x * 8u + slot;
  let nwords = (p.cols + 15u) / 16u;
  var acc = 0.0;
  if (row < p.rows) {
    for (var i = lane; i < nwords; i = i + 32u) {
      let w = packed[row * p.stride + i];
      for (var j = 0u; j < 16u; j = j + 1u) {
        let idx = i * 16u + j;
        if (idx < p.cols) {
          acc += (f32((w >> (2u * j)) & 3u) - 1.0) * x[idx];
        }
      }
    }
  }
  red[lid] = acc;
  workgroupBarrier();
  var s = 16u;
  loop {
    if (s == 0u) { break; }
    if (lane < s) { red[lid] = red[lid] + red[lid + s]; }
    workgroupBarrier();
    s = s >> 1u;
  }
  if (lane == 0u && row < p.rows) { y[row] = red[lid] * p.scale; }
}`;

const DENSE = /* wgsl */ `
struct P { rows: u32, cols: u32, stride: u32, scale: f32 };
@group(0) @binding(0) var<storage, read> w: array<f32>;
@group(0) @binding(1) var<storage, read> x: array<f32>;
@group(0) @binding(2) var<storage, read_write> y: array<f32>;
@group(0) @binding(3) var<uniform> p: P;
var<workgroup> red: array<f32, 64>;

@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) lid: u32) {
  let row = wid.x;
  var acc = 0.0;
  for (var i = lid; i < p.cols; i = i + 64u) {
    acc += w[row * p.cols + i] * x[i];
  }
  red[lid] = acc;
  workgroupBarrier();
  var s = 32u;
  loop {
    if (s == 0u) { break; }
    if (lid < s) { red[lid] = red[lid] + red[lid + s]; }
    workgroupBarrier();
    s = s >> 1u;
  }
  if (lid == 0u) { y[row] = red[0]; }
}`;

const NORM = /* wgsl */ `
struct P { n: u32, eps: f32, pad0: u32, pad1: u32 };
@group(0) @binding(0) var<storage, read> x: array<f32>;
@group(0) @binding(1) var<storage, read> g: array<f32>;
@group(0) @binding(2) var<storage, read_write> y: array<f32>;
@group(0) @binding(3) var<uniform> p: P;
var<workgroup> red: array<f32, 256>;

@compute @workgroup_size(256)
fn main(@builtin(local_invocation_index) lid: u32) {
  var acc = 0.0;
  for (var i = lid; i < p.n; i = i + 256u) { acc += x[i] * x[i]; }
  red[lid] = acc;
  workgroupBarrier();
  var s = 128u;
  loop {
    if (s == 0u) { break; }
    if (lid < s) { red[lid] = red[lid] + red[lid + s]; }
    workgroupBarrier();
    s = s >> 1u;
  }
  let inv = 1.0 / sqrt(red[0] / f32(p.n) + p.eps);
  for (var i = lid; i < p.n; i = i + 256u) { y[i] = x[i] * inv * g[i]; }
}`;

const ADD = /* wgsl */ `
struct P { n: u32, pad0: u32, pad1: u32, pad2: u32 };
@group(0) @binding(0) var<storage, read_write> x: array<f32>;
@group(0) @binding(1) var<storage, read> y: array<f32>;
@group(0) @binding(2) var<uniform> p: P;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i < p.n) { x[i] = x[i] + y[i]; }
}`;

const SILU = /* wgsl */ `
struct P { n: u32, pad0: u32, pad1: u32, pad2: u32 };
@group(0) @binding(0) var<storage, read> gate: array<f32>;
@group(0) @binding(1) var<storage, read> up: array<f32>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@group(0) @binding(3) var<uniform> p: P;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i < p.n) {
    let g = gate[i];
    out[i] = (g / (1.0 + exp(-g))) * up[i];
  }
}`;

const ROPE = /* wgsl */ `
struct P { pos: u32, base: f32, nq: u32, nk: u32 };
@group(0) @binding(0) var<storage, read_write> q: array<f32>;
@group(0) @binding(1) var<storage, read_write> k: array<f32>;
@group(0) @binding(2) var<uniform> p: P;
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let id = gid.x;
  let hd = 64u;
  let pairs_q = p.nq * (hd / 2u);
  if (id < pairs_q) {
    let h = id / (hd / 2u);
    let i = id % (hd / 2u);
    let ang = f32(p.pos) * pow(p.base, -2.0 * f32(i) / f32(hd));
    let c = cos(ang); let s = sin(ang);
    let a = q[h * hd + 2u * i]; let b = q[h * hd + 2u * i + 1u];
    q[h * hd + 2u * i] = a * c - b * s;
    q[h * hd + 2u * i + 1u] = a * s + b * c;
  } else {
    let j = id - pairs_q;
    if (j < p.nk * (hd / 2u)) {
      let h = j / (hd / 2u);
      let i = j % (hd / 2u);
      let ang = f32(p.pos) * pow(p.base, -2.0 * f32(i) / f32(hd));
      let c = cos(ang); let s = sin(ang);
      let a = k[h * hd + 2u * i]; let b = k[h * hd + 2u * i + 1u];
      k[h * hd + 2u * i] = a * c - b * s;
      k[h * hd + 2u * i + 1u] = a * s + b * c;
    }
  }
}`;

const APPEND = /* wgsl */ `
struct P { pos: u32, kv: u32, hd: u32, pad: u32 };
@group(0) @binding(0) var<storage, read> k: array<f32>;
@group(0) @binding(1) var<storage, read> v: array<f32>;
@group(0) @binding(2) var<storage, read_write> kc: array<f32>;
@group(0) @binding(3) var<storage, read_write> vc: array<f32>;
@group(0) @binding(4) var<uniform> p: P;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  let n = p.kv * p.hd;
  if (i < n) {
    kc[p.pos * n + i] = k[i];
    vc[p.pos * n + i] = v[i];
  }
}`;

const ATTEND = /* wgsl */ `
struct P { pos: u32, kv: u32, groups: u32, hd: u32 };
@group(0) @binding(0) var<storage, read> q: array<f32>;
@group(0) @binding(1) var<storage, read> kc: array<f32>;
@group(0) @binding(2) var<storage, read> vc: array<f32>;
@group(0) @binding(3) var<storage, read_write> out: array<f32>;
@group(0) @binding(4) var<uniform> p: P;
var<workgroup> sc: array<f32, 320>;
var<workgroup> red: array<f32, 64>;

@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) lid: u32) {
  let h = wid.x;
  let kvh = h / p.groups;
  let qb = h * p.hd;
  let n = p.kv * p.hd;
  let t = lid;
  for (var s = t; s <= p.pos; s = s + 64u) {
    var d = 0.0;
    let kb = s * n + kvh * p.hd;
    for (var j = 0u; j < p.hd; j = j + 1u) { d += q[qb + j] * kc[kb + j]; }
    sc[s] = d * 0.125;
  }
  workgroupBarrier();
  if (lid == 0u) {
    var mx = -1e30;
    for (var s = 0u; s <= p.pos; s = s + 1u) { mx = max(mx, sc[s]); }
    var sum = 0.0;
    for (var s = 0u; s <= p.pos; s = s + 1u) {
      sc[s] = exp(sc[s] - mx);
      sum = sum + sc[s];
    }
    for (var s = 0u; s <= p.pos; s = s + 1u) { sc[s] = sc[s] / sum; }
  }
  workgroupBarrier();
  var acc = 0.0;
  for (var s = 0u; s <= p.pos; s = s + 1u) {
    acc += sc[s] * vc[s * n + kvh * p.hd + lid];
  }
  out[qb + lid] = acc;
}`;

const EMBED = /* wgsl */ `
struct P { token: u32, d: u32, pad0: u32, pad1: u32 };
@group(0) @binding(0) var<storage, read> table: array<f32>;
@group(0) @binding(1) var<storage, read_write> x: array<f32>;
@group(0) @binding(2) var<uniform> p: P;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i < p.d) { x[i] = table[p.token * p.d + i]; }
}`;

function ubuf(device, ...vals) {
  const words = new Uint32Array(4);
  const floats = new Float32Array(words.buffer);
  vals.forEach((v, i) => {
    if (typeof v === "number" && Number.isInteger(v)) words[i] = v;
    else floats[i] = v;
  });
  const b = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(b, 0, words);
  return b;
}

export class ModelGPU {
  static async create(parsed, device) {
    const m = new ModelGPU();
    await m.init(parsed, device);
    return m;
  }

  async init(parsed, device) {
    this.device = device;
    this.meta = parsed.meta;
    const c = this.meta.config;
    this.cfg = c;
    this.D = c.d_model; this.L = c.layers; this.H = c.n_heads;
    this.KV = c.n_kv_heads; this.HD = c.head_dim; this.F = c.d_ffn; this.V = c.vocab;
    this.maxT = 320;
    const tensors = this.meta.tensors;
    const buf = parsed.buffer, ds = parsed.dataStart;
    const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;

    const storage = (name, bytes) => {
      const b = device.createBuffer({ size: bytes, usage });
      device.queue.writeBuffer(b, 0, new Uint8Array(buf, ds + tensors[name].offset, bytes));
      return b;
    };
    // weights
    this.packed = {}; this.scaleUB = {};
    for (const [name, info] of Object.entries(tensors)) {
      if (info.kind !== "ternary") continue;
      const [rows, cols] = info.shape;
      const bytes = rows * info.row_stride * 4;
      this.packed[name] = storage(name, bytes);
      this.scaleUB[name] = ubuf(device, rows, cols, info.row_stride, info.scale);
    }
    this.embed = device.createBuffer({ size: this.V * this.D * 4, usage });
    device.queue.writeBuffer(this.embed, 0, new Float32Array(buf, ds + tensors.embed.offset, this.V * this.D));
    this.normG = {};
    for (const name of ["norm"]) this.normG[name] = storage(name, this.D * 4);
    for (let l = 0; l < this.L; l++) {
      for (const n of ["norm1", "norm2"]) this.normG[`${l}.${n}`] = storage(`blocks.${l}.${n}`, this.D * 4);
    }

    // activation buffers
    const ab = (n) => device.createBuffer({ size: n * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    this.x = ab(this.D); this.normed = ab(this.D); this.normed2 = ab(this.D); this.hn = ab(this.D);
    this.q = ab(this.D); this.k = ab(this.KV * this.HD); this.v = ab(this.KV * this.HD);
    this.att = ab(this.D); this.tmp = ab(this.D);
    this.gate = ab(this.F); this.up = ab(this.F); this.act = ab(this.F);
    this.logits = ab(this.V);
    this.staging = device.createBuffer({ size: this.V * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    this.kcache = []; this.vcache = [];
    for (let l = 0; l < this.L; l++) {
      this.kcache.push(ab(this.maxT * this.KV * this.HD));
      this.vcache.push(ab(this.maxT * this.KV * this.HD));
    }

    // uniforms
    this.posUB = ubuf(device, 0, c.rope_base, this.H, this.KV);
    this.tokenUB = ubuf(device, 0, this.D);
    this.normUB = ubuf(device, this.D, c.eps);
    this.lenUB = (n) => ubuf(device, n);
    this.kvUB = ubuf(device, 0, this.KV, this.HD);
    this.attUB = ubuf(device, 0, this.KV, this.H / this.KV, this.HD);

    // pipelines
    const pipe = (code) => device.createComputePipeline({ layout: "auto", compute: { module: device.createShaderModule({ code }), entryPoint: "main" } });
    this.pMatvec = pipe(MATVEC); this.pDense = pipe(DENSE); this.pNorm = pipe(NORM);
    this.pAdd = pipe(ADD); this.pSilu = pipe(SILU); this.pRope = pipe(ROPE);
    this.pAppend = pipe(APPEND); this.pAttend = pipe(ATTEND); this.pEmbed = pipe(EMBED);

    const bg = (p, entries) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries });
    const bb = (i, b) => ({ binding: i, resource: { buffer: b } });
    this.gMatrix = {};
    const bindMatrix = (name, src, dst) => {
      this.gMatrix[name] = bg(this.pMatvec, [bb(0,this.packed[name]), bb(1,src), bb(2,dst), bb(3,this.scaleUB[name])]);
    };
    for (let l = 0; l < this.L; l++) {
      const p = `blocks.${l}.`;
      bindMatrix(`${p}attn.q_proj`, this.normed, this.q);
      bindMatrix(`${p}attn.k_proj`, this.normed, this.k);
      bindMatrix(`${p}attn.v_proj`, this.normed, this.v);
      bindMatrix(`${p}attn.o_proj`, this.att, this.tmp);
      bindMatrix(`${p}mlp.gate`, this.normed2, this.gate);
      bindMatrix(`${p}mlp.up`, this.normed2, this.up);
      bindMatrix(`${p}mlp.down`, this.act, this.tmp);
    }
    this.gEmbed = bg(this.pEmbed, [bb(0,this.embed), bb(1,this.x), bb(2,this.tokenUB)]);
    this.gHead = bg(this.pDense, [bb(0,this.embed), bb(1,this.hn), bb(2,this.logits), bb(3, ubuf(device, this.V, this.D, this.D, 1))]);
    this.gNorm = [bg(this.pNorm, [bb(0,this.x), bb(1,this.normG.norm), bb(2,this.hn), bb(3,this.normUB)])];
    this.gNorm1 = []; this.gNorm2 = [];
    for (let l = 0; l < this.L; l++) {
      this.gNorm1.push(bg(this.pNorm, [bb(0,this.x), bb(1,this.normG[`${l}.norm1`]), bb(2,this.normed), bb(3,this.normUB)]));
      this.gNorm2.push(bg(this.pNorm, [bb(0,this.x), bb(1,this.normG[`${l}.norm2`]), bb(2,this.normed2), bb(3,this.normUB)]));
    }
    const lenUBd = ubuf(device, this.D);
    this.gAdd = bg(this.pAdd, [bb(0,this.x), bb(1,this.tmp), bb(2,lenUBd)]);
    this.gSilu = bg(this.pSilu, [bb(0,this.gate), bb(1,this.up), bb(2,this.act), bb(3, ubuf(device, this.F))]);
    this.gRope = bg(this.pRope, [bb(0,this.q), bb(1,this.k), bb(2,this.posUB)]);
    this.gAppend = []; this.gAttend = [];
    for (let l = 0; l < this.L; l++) {
      this.gAppend.push(bg(this.pAppend, [bb(0,this.k), bb(1,this.v), bb(2,this.kcache[l]), bb(3,this.vcache[l]), bb(4,this.kvUB)]));
      this.gAttend.push(bg(this.pAttend, [bb(0,this.q), bb(1,this.kcache[l]), bb(2,this.vcache[l]), bb(3,this.att), bb(4,this.attUB)]));
    }
    this.stepMs = [];
  }

  async step(token, pos, read = true) {
    const d = this.device;
    const pb = new Uint32Array(4); pb[0] = pos; new Float32Array(pb.buffer)[1] = this.cfg.rope_base; pb[2] = this.H; pb[3] = this.KV;
    d.queue.writeBuffer(this.posUB, 0, pb);
    const kb = new Uint32Array(4); kb[0] = pos; kb[1] = this.KV; kb[2] = this.HD; kb[3] = 0;
    d.queue.writeBuffer(this.kvUB, 0, kb);
    const ab = new Uint32Array(4); ab[0] = pos; ab[1] = this.KV; ab[2] = this.H / this.KV; ab[3] = this.HD;
    d.queue.writeBuffer(this.attUB, 0, ab);
    d.queue.writeBuffer(this.tokenUB, 0, new Uint32Array([token, this.D, 0, 0]));
    const t0 = performance.now();
    const enc = d.createCommandEncoder();
    const pass = enc.beginComputePass();
    const run = (pipe, group, count) => { pass.setPipeline(pipe); pass.setBindGroup(0, group); pass.dispatchWorkgroups(count); };
    run(this.pEmbed, this.gEmbed, Math.ceil(this.D / 256));
    for (let l = 0; l < this.L; l++) {
      const p = `blocks.${l}.`;
      run(this.pNorm, this.gNorm1[l], 1);
      run(this.pMatvec, this.gMatrix[`${p}attn.q_proj`], Math.ceil(this.D / 8));
      run(this.pMatvec, this.gMatrix[`${p}attn.k_proj`], Math.ceil(this.KV * this.HD / 8));
      run(this.pMatvec, this.gMatrix[`${p}attn.v_proj`], Math.ceil(this.KV * this.HD / 8));
      run(this.pRope, this.gRope, Math.ceil((this.H + this.KV) * (this.HD / 2) / 128));
      run(this.pAppend, this.gAppend[l], 1);
      run(this.pAttend, this.gAttend[l], this.H);
      run(this.pMatvec, this.gMatrix[`${p}attn.o_proj`], Math.ceil(this.D / 8));
      run(this.pAdd, this.gAdd, Math.ceil(this.D / 256));
      run(this.pNorm, this.gNorm2[l], 1);
      run(this.pMatvec, this.gMatrix[`${p}mlp.gate`], Math.ceil(this.F / 8));
      run(this.pMatvec, this.gMatrix[`${p}mlp.up`], Math.ceil(this.F / 8));
      run(this.pSilu, this.gSilu, Math.ceil(this.F / 256));
      run(this.pMatvec, this.gMatrix[`${p}mlp.down`], Math.ceil(this.D / 8));
      run(this.pAdd, this.gAdd, Math.ceil(this.D / 256));
    }
    run(this.pNorm, this.gNorm[0], 1);
    if (read) run(this.pDense, this.gHead, this.V);
    pass.end();
    if (read) enc.copyBufferToBuffer(this.logits, 0, this.staging, 0, this.V * 4);
    d.queue.submit([enc.finish()]);
    if (!read) return null;
    await this.staging.mapAsync(GPUMapMode.READ);
    const out = new Float32Array(this.staging.getMappedRange()).slice();
    this.staging.unmap();
    this.stepMs.push(performance.now() - t0);
    return out;
  }

  reset() {
    const z = new Float32Array(this.maxT * this.KV * this.HD);
    for (let l = 0; l < this.L; l++) {
      this.device.queue.writeBuffer(this.kcache[l], 0, z);
      this.device.queue.writeBuffer(this.vcache[l], 0, z);
    }
    this.stepMs = [];
  }
}
