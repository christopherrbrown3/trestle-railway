# Scanned surfaces and environment

The following downloadable maps by ambientCG are [CC0](https://docs.ambientcg.com/license/). We use the 1K JPG packs. The [packing script](../tools/materials.sh) extracts and compresses the runtime maps under `public/materials` using macOS sips. The suffix `-n` indicates an OpenGL normal map. Materials ship locally.

| File stem | Asset |
| --- | --- |
| rock, rock-n | [Rock028](https://ambientcg.com/a/Rock028) |
| grass | [Grass004](https://ambientcg.com/a/Grass004) |
| scrub | [Ground037](https://ambientcg.com/a/Ground037) |
| ballast, ballast-n | [Gravel024](https://ambientcg.com/a/Gravel024) |
| masonry, masonry-n | [Bricks108A](https://ambientcg.com/a/Bricks108A) |
| oak | [Wood042](https://ambientcg.com/a/Wood042) |

The environment source for `alps.jpg` is the tonemapped panorama [Alps Field, Poly Haven](https://polyhaven.com/a/alps_field), distributed under [CC0](https://polyhaven.com/license). The packaged size is 3072 × 1536. The distribution contains the asset only. The asset host is contacted exclusively when regenerating files.

Use `bash tools/materials.sh` from a clean checkout to reproduce the packaging. A new upstream revision or OS JPEG encoder may change the resulting bytes. Compare the images before changing the shipped files.

After regenerating, run [`tools/jpeg.py`](../tools/jpeg.py), whose header lists its two pinned Python packages. It recodes every JPEG in `public/` as progressive with the same coefficients and colour profile, and refuses a file whose decoded pixels would change. That took 777,621 bytes off the twelve shipped files; each decodes identically in Chromium and WebKit, though it takes about twice as long to decode, 35 ms more for the panorama.

The [download checksums](../tools/materials.sha256) record the original archives and panorama. After regeneration, run `shasum -a 256 -c tools/materials.sha256` to check for upstream changes.
