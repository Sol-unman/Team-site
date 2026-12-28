# School corridor — asset credits

## Original work

The corridor architecture, window frames and night panes, classroom and exit
doors, radiators, benches, fluorescent housings, conduit, noticeboard,
electrical panel, fire cabinet and paper props were modelled specifically for
this project in Blender by Viktor. No third-party mesh assets were used.

The paint, plaster, ceiling, terrazzo, wood, iron and night-window materials
were created specifically for this project with deterministic, authored
procedural image generation. The PBR albedo, tangent-space normal and packed
roughness images are embedded in `corridor.glb`. The tree silhouettes in the
windows are procedural drawings, not photographs. The static lightmap was
baked for this geometry in Blender Cycles. No stock texture library,
image-generation model or outside texture photographs were used.

The original authored geometry, procedural material images and lightmap in
this delivery may be used, modified and redistributed with the owner's game
and its source.

## Lettering

The small Cyrillic signs and classroom numbers were typeset using **DejaVu
Sans**, then converted to mesh geometry. No font file is embedded or
redistributed. DejaVu Fonts uses the Bitstream Vera/DejaVu font licence:
https://dejavu-fonts.github.io/License.html

## Mood references only — not included in the asset

These existing game images at commit `5a0c042` were viewed for atmosphere,
school proportions, paint colours and aged surfaces. Their pixels are **not**
used in any delivered material, sign, texture or model:

- https://github.com/Sol-unman/Team-site/blob/5a0c042/vhs_hall.jpg
- https://github.com/Sol-unman/Team-site/blob/5a0c042/vhs2_hall.png
- https://github.com/Sol-unman/Team-site/blob/5a0c042/vhs3_hall.png
- https://github.com/Sol-unman/Team-site/blob/5a0c042/vhs4_hall.png

No people, faces, friends' photographs, game photo cut-outs or third-party
posters are present.

## Reproduction

The included Python scripts target Blender 5.3. Run on the rendering worker:

1. `blender -b -t 4 --python /workspace/generate_scene.py`
2. `blender -b -t 4 --python /workspace/finalize_scene.py`
3. `blender -b -t 4 --python /workspace/inspect_baked.py`

The output path in these scripts is `/workspace/scene`. `finalize_scene.py`
repairs zero corner tangents produced by the exporter and verifies the
exported UV convention against the source. `inspect_baked.py` imports the
actual GLB and uses the external lightmap for its four standing-height views.
The flashlight and VHS post-processing are deliberately not baked.
