local json = require('dkjson')
local input = assert(json.decode(compass_request_json))
assert(type(input.xml) == 'string', 'input.xml is required')
if not startupAccesses then startupAccesses = fileAccesses end
fileAccesses = {}
Inflate = input.accurateTimeless and NativeInflate or LegacyInflate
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
local result = {
  name = input.name or 'Exile Compass', metrics = output,
  requestedMods = input.customMods or '',
  engine = { source = 'path-of-building', version = build.targetVersion,
    accuracy = input.accurateTimeless and 'corrected' or 'legacy',
    cacheIdentity = 'pob:' .. tostring(build.targetVersion) .. ':' .. (input.accurateTimeless and 'corrected' or 'legacy') }
}
if input.traceFiles then
  local function keys(tableValue)
    local out = {}
    for key in pairs(tableValue) do out[#out + 1] = key end
    table.sort(out)
    return out
  end
  result.fileAccesses = { startup = keys(startupAccesses), calculation = keys(fileAccesses) }
end
return json.encode(result)
