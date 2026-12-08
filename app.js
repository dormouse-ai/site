import { parseModel, ModelCPU, sample } from "./engine.js";

const $ = (id) => document.getElementById(id);
const out = $("output");
const backendEl = $("backend");
const noteEl = $("note");
const toksEl = $("toks");
const bppEl = $("bpp");
const sizeEl = $("size");
const cmpEl = $("cmp");
const go = $("go");
const promptEl = $("prompt");

const MAX_NEW = 64;
let PARAMS = 26155029;
const GPT4 = 1.8e12;
let model = null;
let backend = "";
let meta = null;
let busy = false;

const fmt = (n) => n >= 1000 ? Math.round(n).toLocaleString("en-US") : n.toFixed(1);
const mb = (b) => (b / 1e6).toFixed(2) + " MB";

function setBackend(text, cls) {
  backendEl.textContent = text;
  backendEl.className = "backend " + (cls || "");
}

async function fetchModel() {
  const res = await fetch("model.bin");
  if (!res.ok) throw new Error("model.bin: HTTP " + res.status);
  const total = Number(res.headers.get("content-length")) || 0;
  if (!res.body || !total) return { buffer: await res.arrayBuffer(), bytes: 0 };
  const reader = res.body.getReader();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    setBackend("loading model " + Math.round((100 * got) / total) + "%");
  }
  const all = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return { buffer: all.buffer, bytes: got };
}

async function chooseModel(parsed) {
  meta = parsed.meta;
  PARAMS = meta.parameters;
  const canGpu = typeof navigator !== "undefined" && !!navigator.gpu;
  if (canGpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
      if (adapter) {
        const device = await adapter.requestDevice();
        const { ModelGPU } = await import("./engine_webgpu.js");
        const gpu = await ModelGPU.create(parsed, device);
        const forced = new URLSearchParams(location.search).get("gpu") === "1";
        await gpu.step(32, 0, false);
        gpu.reset();
        const t0 = performance.now();
        await gpu.step(32, 0, true);
        await gpu.step(101, 1, true);
        const first = (performance.now() - t0) / 2;
        gpu.reset();
        if (forced || first < 250) {
          backend = "webgpu";
          setBackend("WebGPU · " + first.toFixed(0) + " ms first token", "ready");
          return gpu;
        }
        noteEl.textContent += " WebGPU adapter measured " + first.toFixed(0) + " ms/token; using the CPU path instead.";
      }
    } catch (e) {
      console.warn("WebGPU unavailable:", e.message);
    }
  }
  backend = "cpu";
  setBackend(canGpu ? "CPU fallback · WebGPU too slow" : "CPU fallback · no WebGPU", "fallback");
  await new Promise((r) => setTimeout(r, 20));
  return new ModelCPU(parsed);
}

function render(promptBytes, genBytes, cursor) {
  const dec = new TextDecoder();
  const promptText = dec.decode(Uint8Array.from(promptBytes));
  const genText = dec.decode(Uint8Array.from(genBytes));
  out.textContent = "";
  const span = document.createElement("span");
  span.className = "prompt";
  span.textContent = promptText;
  const rest = document.createTextNode(genText);
  out.append(span, rest);
  if (cursor) {
    const c = document.createElement("span");
    c.className = "cursor";
    out.append(c);
  }
}

async function run() {
  if (busy || !model) return;
  busy = true;
  go.disabled = true;
  const promptBytes = [...new TextEncoder().encode(promptEl.value || "The history of Rome is")];
  model.reset();
  render(promptBytes, [], true);
  toksEl.textContent = "—";

  let pos = 0;
  let logits = null;
  for (let i = 0; i < promptBytes.length; i++) {
    const read = i === promptBytes.length - 1;
    logits = await model.step(promptBytes[i], pos++, read);
    if (i % 8 === 0) setBackend((backend === "webgpu" ? "WebGPU" : "CPU") + " · prefilling " + (i + 1) + "/" + promptBytes.length);
  }
  const gen = [];
  const t0 = performance.now();
  for (let i = 0; i < MAX_NEW; i++) {
    const next = sample(logits, [...promptBytes, ...gen]);
    if (next === 0) break;
    gen.push(next);
    if (i > 0) {
      const rate = i / ((performance.now() - t0) / 1000);
      toksEl.textContent = fmt(rate);
      window.__demoStats = { backend, tokensPerSec: rate, generated: gen.length, bytes: window.__demoStats?.bytes };
    }
    render(promptBytes, gen, true);
    if (i === MAX_NEW - 1) break;
    logits = await model.step(next, pos++);
  }
  const dt = (performance.now() - t0) / 1000;
  toksEl.textContent = fmt(gen.length > 1 ? (gen.length - 1) / dt : 0);
  window.__demoStats = { backend, tokensPerSec: (gen.length - 1) / dt, generated: gen.length, bytes: window.__demoStats?.bytes };
  render(promptBytes, gen, true);
  setBackend(backend === "webgpu" ? "WebGPU · local" : "CPU · local", backend === "webgpu" ? "ready" : "fallback");
  busy = false;
  go.disabled = false;
}

async function boot() {
  try {
    const { buffer, bytes } = await fetchModel();
    const total = bytes || buffer.byteLength;
    const parsed = parseModel(buffer);
    PARAMS = parsed.meta.parameters || PARAMS;
    sizeEl.textContent = mb(total);
    bppEl.textContent = (total / PARAMS).toFixed(3);
    cmpEl.textContent = Math.round(GPT4 / total).toLocaleString("en-US") + "×";
    window.__demoStats = { bytes: total, params: PARAMS };
    model = await chooseModel(parsed);
    setBackend(backend === "webgpu" ? "WebGPU · local" : "CPU · local", backend === "webgpu" ? "ready" : "fallback");
    run();
  } catch (e) {
    console.error(e);
    setBackend("demo error", "fallback");
    out.textContent = "Could not load the demo model: " + e.message;
  }
}

$("controls").addEventListener("submit", (e) => { e.preventDefault(); run(); });
boot();
