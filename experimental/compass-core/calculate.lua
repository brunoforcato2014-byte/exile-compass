local json = require('dkjson')
local input = assert(json.decode(compass_request_json))
assert(type(input.xml) == 'string', 'input.xml is required')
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
return json.encode({
  name = input.name or 'Exile Compass', metrics = output,
  requestedMods = input.customMods or '',
  engine = { source = 'path-of-building', version = build.targetVersion }
})
