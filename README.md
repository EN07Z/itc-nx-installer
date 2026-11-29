# shutokou-nx-installer

Browser-based Nintendo Switch SD package builder for **Import Tuner Challenge** ([EN07Z/shutokou-nx](https://github.com/EN07Z/shutokou-nx)), based on [renut_nx_ultimate_installer](https://github.com/ChanseyIsTheBest/renut_nx_ultimate_installer).

- **Web Installer:** **https://en07z.github.io/shutokou-nx-installer/**
- **Release:** `v0.5.0` (author `EN07Z`, `itc-nx.nro` built with `-DBANJO_RENUT_RELEASE_SHADERS=ON`, `BANJO_PGO=use`, `BANJO_SWITCH_LTO=ON`)

Everything runs locally in your browser — nothing from your game disc is uploaded.

## What It Builds From Your Game Files

From your own *Import Tuner Challenge* Xbox 360 `.iso` (`lib/xiso.js`) or extracted game folder (`default.xex` + `DATA/`), the installer generates `itc-nx.zip` (`switch/itc-nx/`):

- **Game Verification (`lib/game_check.js`):** Verifies `default.xex` (`555307EE`) and all `220` required disc files (`DATA/BUILD/TXR/BUILD.DAT`, `BUILD_CRS.DAT`, etc.) before packaging.
- **Shader Extraction & Translation (`528` total shaders):**
  - Reads `3` shader containers from decrypted/LZX-decompressed `default.xex` (`wasm/lzx`), `75` standalone containers from `DATA/SHADERS/*`, and `437` containers across `319` Genki `UCL` NRV2B-8 (`ucl` codec in `lib/sources.js`) chunks in `BUILD.DAT` / `BUILD_CRS.DAT` (`+ 13` runtime-only shaders embedded inside `itc-nx.nro`).
  - Translates all `515` external shaders with `wasm/renut_hlsl` (rebuilt with `shutokou-nx`'s `SpliceOutlinedBranches` fix in `XenosRecomp`), runs `renut_early_alpha.py`, `dxc_web`, `spirv_cross`, `deko3d_glsl.py`, and `deko3d_glsl_opt.py` in Pyodide (`vendor/pyodide`), and writes `deko3d_glsl.bin`.
- **Switch `f77247` DKSH Shader Cache (`uam_flags: 77247`):** Compiles `1,104` stage variants from `release/variants.txt` + base shaders via WebAssembly `uam` (`wasm/uam`) with register-pressure passes enabled (`banjo_deko3d_uam_pressure = true`) into `deko3d_shaders_f77247.bin` plus `deko3d_shaders_f77247.bin.idx` (`BDKI`), and ships `pipeline_list.bin` (`1,244` records) so the Switch boots without in-play shader compile stutters.
- **Compression & VFS Index (`lib/lz4b.js`, `lib/vfs_index.js`):**
  - Packs `DATA/TXR/MOVIE/*.wmv` with ZXC (`512 KB` blocks) and remaining game files `>= 4,096 B` with LZ4 HC (`256 KB` blocks), reducing `3,199 MB -> 2,706 MB` on the SD card while leaving `default.xex` uncompressed and skipping `$SystemUpdate/`.
  - Generates `cache/vfs_index_game_root.bin` (`~15 KB`) so first boot skips scanning `game_root/`.
- **Streamed Download (`sw.js`, `lib/zip.js`):** Streams `itc-nx.zip` directly to disk without holding the archive in browser memory.

## How to Use

1. Open **https://en07z.github.io/shutokou-nx-installer/** in **Chrome** or **Edge** (do not use embedded in-app webviews).
2. Choose your Xbox 360 `.iso` or extracted *Import Tuner Challenge* folder.
3. Keep **"Compile the shaders for the Switch here"** checked and click **Create itc-nx.zip**.
4. Extract `itc-nx.zip` to the root of your Switch SD card (`sdmc:/switch/itc-nx/`). Delete any older `sdmc:/switch/itc-nx/game_root/` folder before extracting.
5. In **Sphaira**, select *Import Tuner Challenge*, press **X -> Install Forwarder**, set **Address Space** to **39-bit**, and create/launch the forwarder.

## Project Structure

| Path | Purpose |
| --- | --- |
| `game.json` | Game manifest rules (`itc-nx`, `uam_flags: 77247`, ZXC/LZ4 patterns, required files, UI text) |
| `index.html`, `app.js`, `icon.png` | Installer UI, disc/folder selection, `game_files` check, streaming download trigger |
| `worker.js`, `glsl_worker.js`, `uam_worker.js`, `pack_worker.js`, `sw.js` | Web Worker pools and Service Worker download stream |
| `lib/` | XISO reader, XEX/LZX extractor, Genki `ucl` codec, GLSL/UAM builders, `deko3d_glsl.bin` (`BDKG`) & DKSH (`BDKC`/`BDKI`) writers, LZ4/ZXC packer, VFS index, Zip writer |
| `py/` | Shader optimization Python pipeline (`tools/sync_from_base.py`) |
| `wasm/` | Prebuilt WebAssembly modules (`renut_hlsl`, `dxc_web`, `spirv_cross`, `uam`, `lzx`, `lz4`, `zxc`) and sources under `wasm/src/` |
| `release/` | Shipped `itc-nx.nro`, `manifest.json`, `variants.txt`, `pipeline_list.bin`, `shader_common.h`, `renut*.toml`, `README.txt` |
| `test/` | End-to-end Node, browser, zip/block, and release integrity verification scripts |

## Testing & Updating Locally

Serve the installer locally (Chrome/Edge):

```bash
python serve.py 8193 .
```

To regenerate `release/` from a new `shutokou-nx` build and verify the output zip against an extracted game folder:

```bash
python tools/sync_from_base.py --base <path-to-shutokou-nx>
python tools/make_release.py --port <path-to-shutokou-nx> --nro <itc-nx.nro> --game <game-folder> \
  --records <itc_shader_files.json> --pipeline-list <pipeline_list.bin> --version 0.5.0 \
  --file <renut.toml> --file <renut_play.toml> --file <renut_ab.toml> --file <README.txt>
node test/game_check_node.mjs <game-folder>
node test/full_node.mjs <game-folder> test/out_zip/itc-nx.zip --reference
python test/check_zip.py test/out_zip/itc-nx.zip <game-folder>
python test/check_release.py
```

Outputs in `test/out_*` and `*.zip` contain game-derived files and must never be committed or distributed.

## Credits & License

- Based on [renut_nx_ultimate_installer](https://github.com/ChanseyIsTheBest/renut_nx_ultimate_installer) (GPL-3.0), built from `kameo-nx-installer`, `rr6-nx-installer`, `katamari-nx-installer`, `vivapinata-nx-installer`, `blur-nx-installer`, and `nfsmw-nx-installer`.
- Third-party components (`reNut`, `XenosRecomp`, `uam`, `DXC`, `SPIRV-Cross`, `Pyodide`, `LZ4`, `ZXC`, `libmspack`, etc.) are credited in [NOTICES.md](NOTICES.md).
- Licensed under **GPL-3.0** (see [LICENSE](LICENSE)).
