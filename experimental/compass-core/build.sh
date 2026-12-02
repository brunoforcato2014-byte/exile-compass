#!/bin/sh
set -eu
mkdir -p /work/dist
set --
for source in /upstream/vendor/lua/*.c; do
  case "$source" in */lua.c|*/luac.c) ;; *) set -- "$@" "$source" ;; esac
done
emcc "$@" /upstream/vendor/luautf8/lutf8lib.c /core/headless.c \
  -I/upstream/vendor/lua -O2 -sUSE_ZLIB=1 -sFORCE_FILESYSTEM=1 \
  -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=4MB -sMODULARIZE=1 -sEXPORT_ES6=1 \
  -sENVIRONMENT=web,worker,node \
  '-sEXPORTED_FUNCTIONS=["_compass_initialize","_compass_calculate","_compass_dispose","_compass_last_error","_compass_stack_depth","_compass_memory_bytes","_compass_lua_memory_bytes"]' \
  '-sEXPORTED_RUNTIME_METHODS=["cwrap","FS"]' \
  --preload-file /work/stage/src@/pob/src \
  --preload-file /work/stage/runtime/lua@/pob/runtime/lua \
  --preload-file /core/compat.lua@/pob/compat.lua \
  --preload-file /core/calculate.lua@/pob/calculate.lua \
  -o /work/dist/compass.mjs
