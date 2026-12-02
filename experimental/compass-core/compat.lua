-- Lua 5.2 equivalents for the LuaJIT globals used by PoB. Based on pob-web boot.lua (MIT).
unpack = table.unpack
loadstring = load
bit = {
  band = bit32.band, bor = bit32.bor, bxor = bit32.bxor,
  bnot = bit32.bnot, lshift = bit32.lshift, rshift = bit32.rshift,
  arshift = bit32.arshift, rol = bit32.lrotate, ror = bit32.rrotate,
  tobit = function(x) x = x % 4294967296; return x >= 2147483648 and x - 4294967296 or x end,
}
local function env_index(f)
  local i = 1
  while true do
    local name = debug.getupvalue(f, i)
    if not name then return nil end
    if name == '_ENV' then return i end
    i = i + 1
  end
end
getfenv = function(f) local i = env_index(f); return i and select(2, debug.getupvalue(f, i)) or _G end
setfenv = function(f, t) local i = env_index(f); if i then debug.setupvalue(f, i, t) end; return f end
jit = { opt = { start = function() end, stop = function() end } }
arg = {}
package.path = package.path .. ';/pob/runtime/lua/?.lua;/pob/runtime/lua/?/init.lua'
-- Record filesystem/module reads for development measurements.
fileAccesses = {}
local function record(kind, path)
  fileAccesses[kind .. ':' .. tostring(path)] = true
end
local originalOpen, originalLoadfile, originalRequire = io.open, loadfile, require
io.open = function(path, mode)
  if not mode or mode:find('r', 1, true) then record('open', path) end
  return originalOpen(path, mode)
end
loadfile = function(path, ...)
  record('loadfile', path)
  return originalLoadfile(path, ...)
end
require = function(name)
  record('require', name)
  return originalRequire(name)
end
