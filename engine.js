// Dormouse ternary transformer: parser, CPU reference, and WebGPU runner.
// Model format: "DMTR" header + JSON meta + tensor blobs. Ternary weights are
// 2-bit codes (code+1), 16 per little-endian u32, row-major, rows padded to 16.

const MAGIC = 0x444d5452;

export function parseModel(buffer) {
  const dv = new DataView(buffer);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error("not a DMTR model");
  const version = dv.getUint32(4, true);
  const metaLen = dv.getUint32(8, true);
  const dataStart = 16 + metaLen;
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 16, metaLen)));
  return { version, meta, dataStart, buffer };
}

const f32 = (buf, off) => new Float32Array(buf, off, 1)[0];

function codesOf(buf, dataStart, t) {
  const [rows, cols] = t.shape;
  const stride = t.row_stride;
  const words = new Uint32Array(buf, dataStart + t.offset, rows * stride);
  const out = new Int8Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    const base = r * stride, ob = r * cols;
    for (let w = 0; w < stride; w++) {
      const word = words[base + w];
      const c0 = w * 16;
      for (let j = 0; j < 16 && c0 + j < cols; j++) {
        out[ob + c0 + j] = ((word >>> (2 * j)) & 3) - 1;
      }
    }
  }
  return out;
}

function norm(x, g, eps) {
  const n = x.length;
  let s = 0;
  for (let i = 0; i < n; i++) s += x[i] * x[i];
  const inv = 1 / Math.sqrt(s / n + eps);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = x[i] * inv * g[i];
  return y;
}

function matvec(codes, rows, cols, x, scale, out) {
  for (let r = 0; r < rows; r++) {
    let s = 0;
    const b = r * cols;
    for (let c = 0; c < cols; c++) s += codes[b + c] * x[c];
    out[r] = s * scale;
  }
  return out;
}

function denseMatvec(w, rows, cols, x, out) {
  for (let r = 0; r < rows; r++) {
    let s = 0;
    const b = r * cols;
    for (let c = 0; c < cols; c++) s += w[b + c] * x[c];
    out[r] = s;
  }
  return out;
}

function rope(vec, heads, headDim, pos, base) {
  const half = headDim / 2;
  for (let h = 0; h < heads; h++) {
    const off = h * headDim;
    for (let i = 0; i < half; i++) {
      const ang = pos * Math.pow(base, (-2 * i) / headDim);
      const c = Math.cos(ang), s = Math.sin(ang);
      const a = vec[off + 2 * i], b = vec[off + 2 * i + 1];
      vec[off + 2 * i] = a * c - b * s;
      vec[off + 2 * i + 1] = a * s + b * c;
    }
  }
}

export class ModelCPU {
  constructor(parsed) {
    this.meta = parsed.meta;
    this.cfg = parsed.meta.config;
    const { layers, d_model, n_heads, n_kv_heads, head_dim, d_ffn, vocab } = this.cfg;
    this.L = layers; this.D = d_model; this.H = n_heads; this.KV = n_kv_heads;
    this.HD = head_dim; this.F = d_ffn; this.V = vocab;
    this.eps = this.cfg.eps;
    this.base = this.cfg.rope_base;
    this.maxT = 320;
    const tensors = parsed.meta.tensors;
    const t = (name) => tensors[name];
    const buf = parsed.buffer, ds = parsed.dataStart;
    this.g = {};
    for (const [name, info] of Object.entries(tensors)) {
      if (info.kind === "f32") {
        this.g[name] = new Float32Array(buf, ds + info.offset, info.shape.reduce((a, b) => a * b, 1));
      }
    }
    this.w = {};
    for (const name of ["attn.q_proj", "attn.k_proj", "attn.v_proj", "attn.o_proj", "mlp.gate", "mlp.up", "mlp.down"]) {
      this.w[name] = [];
      for (let i = 0; i < layers; i++) {
        const info = t(`blocks.${i}.${name}`);
        this.w[name].push({ codes: codesOf(buf, ds, info), scale: info.scale, shape: info.shape });
      }
    }
    this.kcache = Array.from({ length: layers }, () => new Float32Array(this.maxT * n_kv_heads * head_dim));
    this.vcache = Array.from({ length: layers }, () => new Float32Array(this.maxT * n_kv_heads * head_dim));
    this.reset();
  }

  reset() {
    for (const c of this.kcache) c.fill(0);
    for (const c of this.vcache) c.fill(0);
    this.pos = 0;
  }

  // One token forward; returns logits.
  step(token) {
    const D = this.D, H = this.H, KV = this.KV, HD = this.HD, F = this.F;
    let x = new Float32Array(D);
    const er = this.g.embed;
    for (let i = 0; i < D; i++) x[i] = er[token * D + i];
    const pos = this.pos++;
    for (let l = 0; l < this.L; l++) {
      const p = `blocks.${l}.`;
      const n1 = norm(x, this.g[p + "norm1"], this.eps);
      const q = new Float32Array(D), k = new Float32Array(KV * HD), v = new Float32Array(KV * HD);
      const wq = this.w["attn.q_proj"][l];
      matvec(wq.codes, D, D, n1, wq.scale, q);
      const wk = this.w["attn.k_proj"][l];
      matvec(wk.codes, KV * HD, D, n1, wk.scale, k);
      const wv = this.w["attn.v_proj"][l];
      matvec(wv.codes, KV * HD, D, n1, wv.scale, v);
      rope(q, H, HD, pos, this.base);
      rope(k, KV, HD, pos, this.base);
      const kc = this.kcache[l], vc = this.vcache[l];
      kc.set(k, pos * KV * HD);
      vc.set(v, pos * KV * HD);
      const att = new Float32Array(D);
      const group = H / KV;
      for (let h = 0; h < H; h++) {
        const kv = Math.floor(h / group);
        const sc = new Float32Array(pos + 1);
        let mx = -Infinity;
        for (let s = 0; s <= pos; s++) {
          let d = 0;
          const kb = (s * KV + kv) * HD, qb = h * HD;
          for (let j = 0; j < HD; j++) d += q[qb + j] * kc[kb + j];
          d *= 1 / Math.sqrt(HD);
          sc[s] = d;
          if (d > mx) mx = d;
        }
        let sum = 0;
        for (let s = 0; s <= pos; s++) { sc[s] = Math.exp(sc[s] - mx); sum += sc[s]; }
        const ob = h * HD;
        for (let s = 0; s <= pos; s++) {
          const w = sc[s] / sum, vb = (s * KV + kv) * HD;
          for (let j = 0; j < HD; j++) att[ob + j] += w * vc[vb + j];
        }
      }
      const wo = this.w["attn.o_proj"][l];
      const o = new Float32Array(D);
      matvec(wo.codes, D, D, att, wo.scale, o);
      for (let i = 0; i < D; i++) x[i] += o[i];
      const n2 = norm(x, this.g[p + "norm2"], this.eps);
      const gate = new Float32Array(F), up = new Float32Array(F);
      const wg = this.w["mlp.gate"][l], wu = this.w["mlp.up"][l];
      matvec(wg.codes, F, D, n2, wg.scale, gate);
      matvec(wu.codes, F, D, n2, wu.scale, up);
      for (let i = 0; i < F; i++) gate[i] = (gate[i] / (1 + Math.exp(-gate[i]))) * up[i];
      const wd = this.w["mlp.down"][l];
      const down = new Float32Array(D);
      matvec(wd.codes, D, F, gate, wd.scale, down);
      for (let i = 0; i < D; i++) x[i] += down[i];
    }
    const h = norm(x, this.g["norm"], this.eps);
    const logits = new Float32Array(this.V);
    denseMatvec(this.g.embed, this.V, D, h, logits);
    return logits;
  }
}

export function sample(logits, history, { temperature = 0.85, topK = 40, penalty = 1.12 } = {}) {
  const n = logits.length;
  const s = Float32Array.from(logits);
  if (penalty > 1) {
    const seen = new Set(history.slice(-64));
    for (const t of seen) {
      if (s[t] > 0) s[t] /= penalty; else s[t] *= penalty;
    }
  }
  let idx = Array.from({ length: n }, (_, i) => i);
  idx.sort((a, b) => s[b] - s[a]);
  idx = idx.slice(0, topK);
  const mx = s[idx[0]];
  let sum = 0;
  const p = idx.map((i) => { const v = Math.exp((s[i] - mx) / temperature); sum += v; return v; });
  let r = Math.random() * sum;
  for (let i = 0; i < idx.length; i++) { r -= p[i]; if (r <= 0) return idx[i]; }
  return idx[idx.length - 1];
}
