#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include <unistd.h>
#include <emscripten/emscripten.h>
#include "lua.h"
#include "lauxlib.h"
#include "lualib.h"

static lua_State *state;
static char *result;
extern int luaopen_utf8(lua_State *L);

static const char *failure(lua_State *L, const char *stage) {
  const char *message = lua_tostring(L, -1);
  size_t n = strlen(stage) + (message ? strlen(message) : 0) + 80;
  free(result);
  result = malloc(n);
  snprintf(result, n, "{\"error\":\"%s: %s\"}", stage, message ? message : "unknown");
  fprintf(stderr, "Compass Core %s: %s\n", stage, message ? message : "unknown");
  return result;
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
  if (chdir("/pob/src") != 0) return 4;
  if (luaL_dofile(state, "/pob/compat.lua") != LUA_OK) { failure(state, "compat"); return 2; }
  if (luaL_dofile(state, "/pob/src/HeadlessWrapper.lua") != LUA_OK) { failure(state, "wrapper"); return 3; }
  lua_getglobal(state, "build");
  if (!lua_istable(state, -1)) { lua_pop(state, 1); fprintf(stderr, "Compass Core: PoB build not initialized\n"); return 5; }
  lua_pop(state, 1);
  return 0;
}

EMSCRIPTEN_KEEPALIVE const char *compass_calculate(const char *request) {
  if (!state && compass_initialize()) return result;
  lua_pushstring(state, request);
  lua_setglobal(state, "compass_request_json");
  if (luaL_dofile(state, "/pob/calculate.lua") != LUA_OK) return failure(state, "calculate");
  const char *json = lua_tostring(state, -1);
  if (!json) return failure(state, "result");
  free(result);
  result = strdup(json);
  lua_pop(state, 1);
  return result;
}

EMSCRIPTEN_KEEPALIVE void compass_dispose(void) {
  if (state) lua_close(state);
  state = NULL;
  free(result);
  result = NULL;
}
