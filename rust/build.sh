#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
command -v cargo >/dev/null || { echo 'Установите Rust: https://rustup.rs'; exit 1; }
command -v wasm-bindgen >/dev/null || { echo 'Выполните cargo install wasm-bindgen-cli --version 0.2.108 --locked'; exit 1; }
wasm-bindgen --version | grep -q '0.2.108' || { echo 'Нужен wasm-bindgen-cli 0.2.108'; exit 1; }
# Keep panic locations independent of runner home/checkout so Pages bytes match CI.
export RUSTFLAGS="--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=$(cd .. && pwd)=/arhiv ${RUSTFLAGS:-}"
cargo build --locked --release --target wasm32-unknown-unknown
wasm-bindgen --target web --no-typescript --out-dir ../corridor/pkg --out-name corridor target/wasm32-unknown-unknown/release/arhiv_corridor.wasm
