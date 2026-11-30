ARG BASE_IMAGE=exile-compass-base:local
FROM ${BASE_IMAGE}
COPY pob/src/ /pob/src/
COPY pob/runtime/lua/ /pob/runtime/lua/
COPY adapter/calculate-json.lua /adapter/calculate-json.lua
WORKDIR /pob/src
