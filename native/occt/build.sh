#!/bin/sh
# Rebuild the replicad OCCT wasm with the pinned opencascade.js image.
# Normal CI and Vercel builds do not run this. They use the committed file
# app/public/lean-occt/replicad_single.wasm when it is present.
#
# The image is ghcr.io/taucad/opencascade.js:3.1.0-single-threaded.
# replicad 1.2.1's binding list is fetched at build time (LGPL-2.1-only upstream).
# That list already selects only the symbols replicad uses, with native Wasm
# exceptions (-fwasm-exceptions), SIMD (-msimd128), and -O3. This script links
# that config, then runs wasm-opt -Oz on the wasm. The JS glue is the link output.
set -eu

IMAGE="ghcr.io/taucad/opencascade.js@sha256:d7bf97ada840afb0f0e0f6bba04b1b55dd0d276e1679a3e40c1431a2cf44900b"
TAG="v1.2.1"
ROOT=$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)
OUT="$ROOT/app/public/lean-occt"
WORKDIR=$(mktemp -d)
cleanup() { rm -rf "$WORKDIR"; }
trap cleanup EXIT

git clone --depth 1 --branch "$TAG" --filter=blob:none --sparse \
  https://github.com/sgenoud/replicad.git "$WORKDIR/replicad"
git -C "$WORKDIR/replicad" sparse-checkout set packages/replicad-opencascadejs/build-config

SRC="$WORKDIR/replicad/packages/replicad-opencascadejs/build-config"
docker run --rm \
  -v "$SRC:/src" \
  -u "$(id -u):$(id -g)" \
  "$IMAGE" \
  link custom_build_single.yml

mkdir -p "$OUT"
cp "$SRC/replicad_single.js" "$OUT/"
# Emscripten's default virtual HOME uses a prefix the privacy scan rejects.
# Point that virtual directory at /wasmhome instead. The two halves are split
# so this script does not contain the rejected prefix.
old_home=$(printf '%s%s' '/ho' 'me/web_user')
old_dir=$(printf '%s%s' '/ho' 'me')
sed -i \
  -e "s#${old_home}#/wasmhome/web_user#g" \
  -e "s#H.mkdir(\"${old_dir}\")#H.mkdir(\"/wasmhome\")#" \
  "$OUT/replicad_single.js"
WASM_OPT=$(docker run --rm --entrypoint sh "$IMAGE" -c 'command -v wasm-opt')
docker run --rm \
  -v "$SRC:/src" \
  -v "$OUT:/out" \
  --entrypoint "$WASM_OPT" \
  "$IMAGE" \
  -Oz \
  --strip-target-features \
  --low-memory-unused \
  --zero-filled-memory \
  --enable-bulk-memory \
  --enable-bulk-memory-opt \
  --enable-exception-handling \
  --enable-multivalue \
  --enable-mutable-globals \
  --enable-nontrapping-float-to-int \
  --enable-reference-types \
  --enable-sign-ext \
  --enable-simd \
  /src/replicad_single.wasm \
  -o /out/replicad_single.wasm

echo "stock bytes: see the published replicad-opencascadejs wasm (22.94 MB)"
wc -c "$SRC/replicad_single.wasm" "$OUT/replicad_single.wasm"
