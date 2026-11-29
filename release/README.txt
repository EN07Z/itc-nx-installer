itc-nx: Import Tuner Challenge (Xbox 360, title 555307EE) on the Nintendo Switch
=================================================================================

A ReXGlue static recompilation, built from renut_nx_ultimate_base: its SDK fork, its
post-codegen CPU passes and reNut's Direct3D-level renderer on plume's deko3d back end (no NVK, no PM4 ring, no EDRAM
model). Your own game files are needed; nothing of the game is in this package except the recompiled code.

Credits: reNut's renderer by masterspike52 (its author permits its reuse in these ports), banjo-nx / katamari-nx / renut-nx, sa2-nx (input,
CPU items), NetherSX2_nx by NaGaa95 (the four-core layout, MIT), battd_nx (the GPU arena), bejeweled3-nx and the zuma
ports (the hot-function method). GPL-3.0 where the sources are.

SD card layout
--------------
sdmc:/switch/itc-nx/itc-nx.nro                the program
sdmc:/switch/itc-nx/renut.toml                settings, the only toml the NRO reads (see "The tomls")
sdmc:/switch/itc-nx/deko3d_glsl.bin           translated game shaders (release build: beside the NRO)
sdmc:/switch/itc-nx/deko3d_shaders_f77247.bin prebuilt DKSH shader cache for uam pressure passes (avoids in-play compiles)
sdmc:/switch/itc-nx/game_root/        the disc's files: default.xex, DATA/BUILD/TXR/BUILD.DAT, ...
                                      (extract your ISO; the ISO itself is not read)

The tomls
---------
The settings are compiled into the NRO (app/itc_switch_defaults.toml), and it reads one file over them:
renut.toml. A toml under any other name does nothing and gives no log, so to use one of these, copy it over
renut.toml.

In configs/:
renut.toml        the built-in settings with logs and diagnostics on: Renut on deko3d, 720p handheld and
                  dynamic 972-1080p docked, SMAA (banjo_renut_smaa_after_ps = "60025B9099AE93EA"), every exact
                  enhancement on, the items measured SLOWER ON THE CONSOLE off.
renut_play.toml   the same with the render-thread diagnostics off (for playing).
renut_ab.toml     the same with an in-run A/B list, 30 s halves, target 1 (banjo_renut_precise_barriers) as a
                  do-nothing control. Stand still in one place for 10+ minutes; the log's "[renut A/B]" lines give each target.

Profiling
---------
The ELF (itc-nx.elf) and the source snapshot (source_<commit>.tgz) are the ones this NRO was built from: a console profile
(rex_profile.log, switch_profile_stacks) maps to source lines with them.

The CPU enhancements of this port (each with its key; all exact, all on)
------------------------------------------------------------------------
banjo_hand_memset / memcpy / constants / audio  hand-written native helpers from the base
banjo_cpu_native_sub_*                          the localized machine copies of hot functions (`localized_bulk.txt`)
A guard build (`tools/build_switch_guard.bat`, SASRT_HOT_GUARD_FORMS=ON, SASRT_HOT_IN_PLACE=OFF) compares every machine
copy with its generated original (`banjo_cpu_verify` / `banjo_hot_guard_calls`); any difference logs "[hot] DIFFERENCE".
