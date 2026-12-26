#!/bin/sh
# Step 1: download the map data into the current folder (road line from OpenStreetMap, terrain from USGS 3DEP)
for i in 0 1 2 3 4 5 6 7; do s=$(python3 -c "print(37.885+$i*0.02)"); n=$(python3 -c "print(37.885+($i+1)*0.02)")
  curl -sS -m 120 --retry 2 -o osm_$i.json "https://api.openstreetmap.org/api/0.6/map.json?bbox=-107.735,$s,-107.645,$n"; done
U='https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=-107.735,37.885,-107.645,38.035&bboxSR=4326&imageSR=4326&size=1600,3340&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=json'
curl -sS -m 200 -o dem.tif "$(curl -sS -m 120 "$U" | python3 -c 'import json,sys;print(json.load(sys.stdin)["href"])')"
