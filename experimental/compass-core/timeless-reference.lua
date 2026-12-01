-- Development-only LuaJIT reference with real zlib decompression for Timeless Jewel data.
local json = require('dkjson')
local input = assert(json.decode(io.read('*a')))
local originalPrint = print
print = function() end
dofile('HeadlessWrapper.lua')
local ffi = require('ffi')
ffi.cdef('int uncompress(unsigned char *dest, unsigned long *destLen, const unsigned char *source, unsigned long sourceLen);')
local zlib = ffi.load('libz.so.1')
function Inflate(data)
  local capacity = #data * 8
  for _ = 1, 8 do
    local output = ffi.new('unsigned char[?]', capacity)
    local size = ffi.new('unsigned long[1]', capacity)
    local status = zlib.uncompress(output, size, data, #data)
    if status == 0 then return ffi.string(output, tonumber(size[0])) end
    if status ~= -5 then error('zlib uncompress status ' .. status) end
    capacity = capacity * 2
  end
  error('zlib uncompress exceeded limit')
end
loadBuildFromXML(input.xml, input.name or 'Exile Compass')
if input.combat and build.configTab and build.configTab.input then
  for key, value in pairs(input.combat) do build.configTab.input[key] = value end
  if build.configTab.BuildModList then build.configTab:BuildModList() end
end
if input.customMods and input.customMods ~= '' then
  build.configTab.input.customMods = input.customMods
  build.configTab:BuildModList()
end
if wipeGlobalCache then wipeGlobalCache() end
build.calcsTab:BuildOutput()
local output = {}
for key, value in pairs(build.calcsTab.mainOutput or {}) do
  if type(value) == 'number' then output[key] = value end
end
io.write(json.encode({ name = input.name or 'Exile Compass', metrics = output,
  requestedMods = input.customMods or '', engine = { source = 'path-of-building', version = build.targetVersion,
    accuracy = 'corrected', cacheIdentity = 'pob:' .. tostring(build.targetVersion) .. ':corrected' } }))
print = originalPrint
