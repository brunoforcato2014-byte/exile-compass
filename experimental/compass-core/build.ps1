param(
  [string]$Upstream = 'D:\Meu\pob-web-research',
  [string]$Work = 'D:\Meu\compass-core-build'
)
$ErrorActionPreference = 'Stop'
$emsdkDigests = docker image inspect emscripten/emsdk:6.0.6 --format '{{json .RepoDigests}}'
if ($emsdkDigests -notlike '*emscripten/emsdk@sha256:be96eff5810e42c632f3f8b795388a6b596e4fb21ec28b9e1fb1bc49bb3b1eef*') { throw 'Emscripten image digest mismatch' }
$pobImageId = (docker image inspect exile-compass-engine:linux --format '{{.Id}}').Trim()
if ($pobImageId -ne 'sha256:93d3e5046262a4bce3816ef1b7c87af5dbc930643a9b87aa4ffa3dbc87e9c4ec') { throw 'PoB image ID mismatch' }
if ((git -C $Upstream rev-parse HEAD).Trim() -ne '083e2027888ed061a5ae944255e9932c2bae4033') { throw 'pob-web commit mismatch' }
if ((git -C "$Upstream/vendor/lua" rev-parse HEAD).Trim() -ne 'afbf5f5b136e2a2d27db066dfac2fc3551618018') { throw 'Lua commit mismatch' }
if ((git -C "$Upstream/vendor/luautf8" rev-parse HEAD).Trim() -ne 'f36cc914ae9015cd3045987abadd83bbcfae98f0') { throw 'luautf8 commit mismatch' }
if (-not (Test-Path "$Work/pob/src/HeadlessWrapper.lua")) { throw 'PoB sources missing from work directory' }
$compareFile = "$Work/pob/src/Classes/CompareBuySimilar.lua"
$compareSource = [System.IO.File]::ReadAllText($compareFile)
if ($compareSource.Contains('or tradeName)?.:lower()')) {
  if ((Get-FileHash -Algorithm SHA256 $compareFile).Hash.ToLowerInvariant() -ne 'bf8851961835b1c6f81ceee0221b09d958b6794ce00ba359a57d255ce25d2ffb') { throw 'Unexpected PoB source; refusing syntax patch' }
  [System.IO.File]::WriteAllText($compareFile, $compareSource.Replace('or tradeName)?.:lower()', 'or tradeName):lower()'))
}
$core = (Resolve-Path $PSScriptRoot).Path.Replace('\','/')
$upstreamMount = (Resolve-Path $Upstream).Path.Replace('\','/')
$workMount = (Resolve-Path $Work).Path.Replace('\','/')
python "$PSScriptRoot/pack.py" $Work
if ($LASTEXITCODE -ne 0) { throw 'PoB packaging failed' }
docker run --rm --mount "type=bind,source=$upstreamMount,target=/upstream,readonly" --mount "type=bind,source=$workMount,target=/work" --mount "type=bind,source=$core,target=/core,readonly" emscripten/emsdk:6.0.6 sh /core/build.sh
if ($LASTEXITCODE -ne 0) { throw "Emscripten exited $LASTEXITCODE" }
python "$PSScriptRoot/pack.py" $Work finalize
if ($LASTEXITCODE -ne 0) { throw 'Manifest finalization failed' }
