#!/bin/sh
# Compile the airflow solver to WebAssembly. Needs clang with the wasm32 target (LLVM 14 or newer).
# Only needed after changing solver/lbm.c: the built file is committed.
set -e
cd "$(dirname "$0")/.."
clang --target=wasm32 -O3 -ffast-math -fno-math-errno -msimd128 -nostdlib \
  -Wl,--no-entry -Wl,-z,stack-size=262144 -o src/air/lbm.wasm solver/lbm.c
ls -l src/air/lbm.wasm
