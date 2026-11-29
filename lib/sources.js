// renut_nx_ultimate_installer: where the page finds the game's shader containers (the 0x102A11xx blobs
// D3DDevice_Create*Shader receives, which Renut's translator turns into the NRO's shaders), as the build's manifest
// entry lists them ("shaders": tools/make_release.py writes it from the port's out/renut_shader_dump):
//   image_sha256  the containers stored in default.xex: found by scanning its decrypted, decompressed image (lib/xex.js,
//                 the LZX step in wasm/lzx), kept when their SHA-256 is listed;
//   records       the containers inside the game's own files: per record, the file, where it is (offset, stored size),
//                 how it is coded (CODECS) and where each container sits in the decoded bytes, with its SHA-256. A port
//                 whose game keeps shaders in its files writes these with a tool of its own (katamari-nx's
//                 tools/katamari_shader_files.py) and adds its coding here if it is a new one.
// From katamari-nx-installer's lib/installer.js and lib/shaders.js (gameContainers, imageContainers), GPL-3.0.
import { decompressCpdb } from './cpdb.js';
import { readXexImage } from './xex.js';
import { applyXexPatch } from './xexp.js';

function be32(data, offset) {
  return ((data[offset] << 24) | (data[offset + 1] << 16) | (data[offset + 2] << 8) | data[offset + 3]) >>> 0;
}

export async function sha256(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

// The containers of an executable image: aligned to 4 bytes, signature 0x102A110x or 0x102A0E0x (XDK 2.0.3215), then
// the sizes of the header and of the microcode. Candidates only: the manifest lists the real ones by SHA-256.
export function imageContainers(image) {
  const found = [];
  for (let off = 0; off < image.length - 12; off += 4) {
    const magic = be32(image, off);
    const top = magic & 0xffffff00;
    if (top !== 0x102a1100 && top !== 0x102a0e00) continue;
    const header = be32(image, off + 4);
    const ucode = be32(image, off + 8);
    if (header < 12 || header > 1 << 16 || ucode === 0 || ucode > 1 << 20 || ucode % 4) continue;
    if (off + header + ucode > image.length) continue;
    found.push(image.slice(off, off + header + ucode));
  }
  return found;
}

// The LZX step of readXexImage, by libmspack in WebAssembly (wasm/lzx.mjs).
export function lzxStep(lzx) {
  return async (compressed, bits, size) => {
    lzx.FS.writeFile('/image.lzx', compressed);
    const rc = lzx.callMain(['/image.lzx', '/image.bin', String(bits), String(size)]);
    if (rc) throw new Error(`LZX decompression failed (${rc})`);
    const out = lzx.FS.readFile('/image.bin');
    lzx.FS.unlink('/image.lzx');
    lzx.FS.unlink('/image.bin');
    return out;
  };
}

function nrv2bDecompressLe32(src, dstLen) {
  let bb = 0, bc = 0, ilen = 0, lastMOff = 1;
  const out = new Uint8Array(dstLen);
  let olen = 0;
  const getbit = () => {
    if (bc === 0) {
      bb = (src[ilen] | (src[ilen + 1] << 8) | (src[ilen + 2] << 16) | (src[ilen + 3] << 24)) >>> 0;
      ilen += 4;
      bc = 32;
    }
    bc -= 1;
    return (bb >>> bc) & 1;
  };
  while (true) {
    while (getbit()) {
      if (ilen >= src.length || olen >= dstLen) return out.subarray(0, olen);
      out[olen++] = src[ilen++];
    }
    let mOff = 1;
    do { mOff = mOff * 2 + getbit(); } while (!getbit());
    if (mOff === 2) {
      mOff = lastMOff;
    } else {
      mOff = (mOff - 3) * 256 + src[ilen++];
      if (mOff === 0xffffffff) break;
      mOff += 1;
      lastMOff = mOff;
    }
    let mLen = getbit() * 2 + getbit();
    if (mLen === 0) {
      mLen = 1;
      do { mLen = mLen * 2 + getbit(); } while (!getbit());
      mLen += 2;
    }
    mLen += 1 + (mOff > 0xd00 ? 1 : 0);
    let pos = olen - mOff;
    for (let k = 0; k < mLen; ++k) out[olen++] = out[pos++];
  }
  return out.subarray(0, olen);
}

function unpackUcl(stored, r) {
  if (stored.length < 18 || stored[0] !== 0 || stored[1] !== 0xe9 || stored[2] !== 0x55 ||
      stored[3] !== 0x43 || stored[4] !== 0x4c || stored[5] !== 0xff || stored[6] !== 0x01 ||
      stored[7] !== 0x1a || stored[12] !== 0x2b) {
    throw new Error(`unexpected UCL header in ${r.file}`);
  }
  const out = new Uint8Array(r.size);
  let pos = 18, filled = 0;
  while (pos + 4 <= stored.length) {
    const ulen = be32(stored, pos); pos += 4;
    if (ulen === 0) break;
    const clen = be32(stored, pos); pos += 4;
    if (clen < ulen) {
      out.set(nrv2bDecompressLe32(stored.subarray(pos, pos + clen), ulen), filled);
    } else {
      out.set(stored.subarray(pos, pos + ulen), filled);
    }
    filled += ulen;
    pos += clen;
  }
  return out.subarray(0, filled);
}

// How a record's stored bytes become the bytes its containers sit in. (stored, record) -> Promise<Uint8Array>.
export const CODECS = {
  raw: async (stored, r) => stored.subarray(0, r.size),
  // Beautiful Katamari's CPDB blocks (katamari-nx's tools/cpdb.py; lib/cpdb.js)
  cpdb: async (stored) => decompressCpdb(stored),
  // Genki Import Tuner Challenge UCL NRV2B-8 (le32) blocks
  ucl: async (stored, r) => unpackUcl(stored, r),
  // a zlib stream (Kameo's CAFF sections and many others)
  zlib: async (stored) => new Uint8Array(await new Response(new Blob([stored]).stream()
    .pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()),
};

// A record's container: its bytes at 'at', or, for a game that registers its shaders with XGRegister*Shader (Blur's
// .fxb effects keep the two apart; blur-nx-installer, 2026-11-18), the header and its data at 'at' followed by the
// microcode at 'phys_at'.
function containerOf(data, c) {
  if (c.phys_at === undefined) return data.slice(c.at, c.at + c.length);
  const out = new Uint8Array(c.length + c.phys_length);
  out.set(data.subarray(c.at, c.at + c.length), 0);
  out.set(data.subarray(c.phys_at, c.phys_at + c.phys_length), c.length);
  return out;
}

// files: [{ path, size, read(offset, length) }] (the game folder); xex: default.xex's bytes; shaders: the build's
// "shaders" entry; lzx: the LZX module. Returns [Uint8Array] (each container once), or throws when one is missing.
// patch (blur-nx-installer, 2026-11-18): { xexp, mod } when the port runs a title update's code: the image is
// default.xex's with default.xexp applied (lib/xexp.js, mod wasm/xexp), as the runtime loads it.
export async function gameContainers(files, xex, shaders, lzx, log = () => {}, patch = null) {
  const containers = [];
  const seen = new Set();
  const wanted = new Set(shaders.image_sha256 || []);
  if (wanted.size) {
    let { image } = await readXexImage(xex, lzxStep(lzx));
    if (patch) image = await applyXexPatch(xex, image, patch.xexp, patch.mod);
    for (const c of imageContainers(image)) {
      const hash = await sha256(c);
      if (wanted.has(hash) && !seen.has(hash)) {
        seen.add(hash);
        containers.push(c);
      }
    }
    log(`default.xex: ${seen.size} of its ${wanted.size} shaders`);
  }
  let inFiles = 0;
  const byPath = new Map(files.map((f) => [f.path.toLowerCase(), f]));
  for (const r of shaders.records || []) {
    const file = byPath.get(r.file.toLowerCase());
    if (!file) continue;
    const codec = CODECS[r.codec || 'raw'];
    if (!codec) throw new Error(`release/manifest.json names a coding this page does not know: ${r.codec}`);
    const data = await codec(await file.read(r.offset, r.stored), r);
    for (const c of r.containers) {
      const bytes = containerOf(data, c);
      const hash = await sha256(bytes);
      if (hash === c.sha256 && !seen.has(hash)) {
        seen.add(hash);
        containers.push(bytes);
        inFiles++;
      } else if (hash === c.sha256) {
        inFiles++;  // listed twice (two records hold it): found
      }
    }
  }
  if ((shaders.records || []).length) log(`the game's files: ${inFiles} shaders`);
  const found = seen.size;
  const distinct = new Set([...(shaders.image_sha256 || []),
                            ...(shaders.records || []).flatMap((r) => r.containers.map((c) => c.sha256))]).size;
  if (found !== distinct) {
    throw new Error(`${distinct - found} of the game's ${distinct} shaders were not found in its files: is this the ` +
                    'whole game, as the disc has it?');
  }
  return containers;
}
