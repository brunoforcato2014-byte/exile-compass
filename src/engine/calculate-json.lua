local json = require("dkjson")
local input = json.decode(io.read("*a"))
assert(type(input) == "table" and type(input.xml) == "string", "input.xml is required")
-- The PoB startup writes progress messages to stdout. Keep the adapter stream JSON-only.
local originalPrint = print
print = function(...) end
dofile("HeadlessWrapper.lua")
io.stderr:write("EC_TIMING:wrapper\n")
loadBuildFromXML(input.xml, input.name or "Exile Compass")
io.stderr:write("EC_TIMING:build\n")
-- Apply combat configuration through the original PoB configuration model.
-- Unknown keys are ignored by PoB; known inputs are rebuilt before calculation.
if input.combat and build.configTab and build.configTab.input then
  for key, value in pairs(input.combat) do build.configTab.input[key] = value end
  if build.configTab.BuildModList then build.configTab:BuildModList() end
end
if input.customMods and input.customMods ~= "" then
  build.configTab.input.customMods = input.customMods
  build.configTab:BuildModList()
end
if wipeGlobalCache then wipeGlobalCache() end
build.calcsTab:BuildOutput()
io.stderr:write("EC_TIMING:calculation\n")
local output = {}
for key, value in pairs(build.calcsTab.mainOutput or {}) do
  if type(value) == "number" then output[key] = value end
end
local result = {
  name = input.name or "Exile Compass",
  metrics = output,
  requestedMods = input.customMods or "",
  engine = { source = "path-of-building", version = build.targetVersion }
}
io.write(json.encode(result))
print = originalPrint
