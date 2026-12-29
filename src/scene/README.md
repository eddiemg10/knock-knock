Read art/DIRECTION.md for the look and for the node naming contract. Room files: public/assets/<kitchen|living>.{glb,json} and <room>.<group>.webp.
Lightmap decode: irradiance/PI = gain * texel^2 (texel read as raw, NoColorSpace), second UV set (uv1). Sum all groups, each times its live intensity.
