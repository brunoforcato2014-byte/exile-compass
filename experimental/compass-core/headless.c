#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include <unistd.h>
#include <emscripten/emscripten.h>
#include <emscripten/heap.h>
#include <zlib.h>
#include "lua.h"
#include "lauxlib.h"
#include "lualib.h"

static lua_State *state;
static char *result;
extern int luaopen_utf8(lua_State *L);

static int native_inflate(lua_State *L) {
  size_t length;
  const char *input = luaL_checklstring(L, 1, &length);
  z_stream stream = {0};
  if (inflateInit2(&stream, 47) != Z_OK) return luaL_error(L, "zlib initialization failed");
  stream.next_in = (Bytef *)input;
  stream.avail_in = (uInt)length;
  size_t capacity = length * 8 + 1024;
  char *output = malloc(capacity);
  if (!output) { inflateEnd(&stream); return luaL_error(L, "zlib allocation failed"); }
  int status;
  do {
    if (stream.total_out == capacity) {
      if (capacity > 256 * 1024 * 1024) { free(output); inflateEnd(&stream); return luaL_error(L, "zlib output exceeds limit"); }
      capacity *= 2;
      char *resized = realloc(output, capacity);
      if (!resized) { free(output); inflateEnd(&stream); return luaL_error(L, "zlib allocation failed"); }
      output = resized;
    }
    stream.next_out = (Bytef *)output + stream.total_out;
    stream.avail_out = (uInt)(capacity - stream.total_out);
    status = inflate(&stream, Z_NO_FLUSH);
  } while (status == Z_OK);
  if (status != Z_STREAM_END) { free(output); inflateEnd(&stream); return luaL_error(L, "zlib inflate status %d", status); }
  lua_pushlstring(L, output, stream.total_out);
  free(output);
  inflateEnd(&stream);
  return 1;
}

static void close_state(void) {
  if (state) lua_close(state);
  state = NULL;
}

static const char *failure(lua_State *L, const char *stage) {
  const char *message = lua_tostring(L, -1);
  if (!message) message = "unknown";
  size_t n = strlen(stage) + strlen(message) * 6 + 32;
  free(result);
  result = malloc(n);
  char *p = result;
  p += sprintf(p, "{\"error\":\"%s: ", stage);
  for (const unsigned char *s = (const unsigned char *)message; *s; s++) {
    if (*s == '"' || *s == '\\') { *p++ = '\\'; *p++ = *s; }
    else if (*s < 32) { p += sprintf(p, "\\u%04x", *s); }
    else *p++ = *s;
  }
  *p++ = '"'; *p++ = '}'; *p = 0;
  fprintf(stderr, "Compass Core %s: %s\n", stage, message);
  return result;
}

EMSCRIPTEN_KEEPALIVE const char *compass_last_error(void) { return result ? result : ""; }
EMSCRIPTEN_KEEPALIVE int compass_stack_depth(void) { return state ? lua_gettop(state) : 0; }
EMSCRIPTEN_KEEPALIVE size_t compass_memory_bytes(void) { return emscripten_get_heap_size(); }
EMSCRIPTEN_KEEPALIVE size_t compass_lua_memory_bytes(void) {
  return state ? (size_t)lua_gc(state, LUA_GCCOUNT, 0) * 1024 + lua_gc(state, LUA_GCCOUNTB, 0) : 0;
}

EMSCRIPTEN_KEEPALIVE int compass_initialize(void) {
  if (state) return 0;
  state = luaL_newstate();
  if (!state) return 1;
  luaL_openlibs(state);
  lua_getglobal(state, "package");
  lua_getfield(state, -1, "preload");
  lua_pushcfunction(state, luaopen_utf8);
  lua_setfield(state, -2, "lua-utf8");
  lua_pop(state, 2);
  if (chdir("/pob/src") != 0) {
    lua_pushliteral(state, "PoB source directory unavailable");
    failure(state, "filesystem");
    close_state();
    return 4;
  }
  if (luaL_dofile(state, "/pob/compat.lua") != LUA_OK) { failure(state, "compat"); close_state(); return 2; }
  if (luaL_dofile(state, "/pob/src/HeadlessWrapper.lua") != LUA_OK) { failure(state, "wrapper"); close_state(); return 3; }
  lua_getglobal(state, "build");
  if (!lua_istable(state, -1)) {
    lua_pop(state, 1);
    lua_pushliteral(state, "PoB build not initialized");
    failure(state, "wrapper");
    close_state();
    return 5;
  }
  lua_pop(state, 1);
  lua_getglobal(state, "Inflate");
  lua_setglobal(state, "LegacyInflate");
  lua_pushcfunction(state, native_inflate);
  lua_setglobal(state, "NativeInflate");
  return 0;
}

EMSCRIPTEN_KEEPALIVE const char *compass_calculate(const char *request) {
  if (!state && compass_initialize()) return result;
  int top = lua_gettop(state);
  lua_pushstring(state, request);
  lua_setglobal(state, "compass_request_json");
  if (luaL_dofile(state, "/pob/calculate.lua") != LUA_OK) {
    failure(state, "calculate");
    lua_settop(state, top);
    close_state();
    return result;
  }
  const char *json = lua_tostring(state, -1);
  if (!json) {
    lua_pushliteral(state, "calculator returned no JSON");
    failure(state, "result");
    lua_settop(state, top);
    close_state();
    return result;
  }
  free(result);
  result = strdup(json);
  lua_settop(state, top);
  return result;
}

EMSCRIPTEN_KEEPALIVE void compass_dispose(void) {
  close_state();
  free(result);
  result = NULL;
}
