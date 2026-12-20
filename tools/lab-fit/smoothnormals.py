# Shading normals for the garment's edge zone from the surface around each
# vertex (area-weighted face normals within R metres, in 3D) instead of from its
# own triangles: Meshy's rolled hems are mm-scale folds whose triangle normals
# swing wildly and draw a line no smoothing of positions removes. Writes normals.bin.
import numpy as np, sys
from scipy.spatial import cKDTree

# Get parameters - R and D can be passed as command line args
R = float(sys.argv[1]) if len(sys.argv) > 1 else 0.008
D = float(sys.argv[2]) if len(sys.argv) > 2 else 0.04

print(f'[smoothnormals] R={R:.6f}m, D={D:.6f}m')

# Load positions and weights - P is positions, W is weights (as per current convention)
I = np.fromfile('idx.bin', np.uint32).reshape(-1, 3)
P = np.fromfile('pos.bin', np.float32).reshape(-1, 3).astype(float)  # positions
W = np.load('newW.npy')  # weights
m = np.load('mask_w.npy')

print(f'[smoothnormals] Loaded: P={P.shape}, W={W.shape}, I={I.shape}, m={m.shape}')

# Compute face normals
a, b, c = P[I[:, 0]], P[I[:, 1]], P[I[:, 2]]
fn = np.cross(b - a, c - a)  # area-weighted
cen = (a + b + c) / 3

# Compute initial vertex normals
N = np.zeros_like(P)
for k in range(3):
    np.add.at(N, I[:, k], fn)

# Orient normals: outward from the body's vertical axis on average
ax = np.median(P[:, [0, 2]], 0)

# Zone: within D of any garment vertex (both sides of the edge)
tree_g = cKDTree(P[m])
dz, _ = tree_g.query(P, distance_upper_bound=D)
zone = np.isfinite(dz)
print(f'[smoothnormals] Zone verts: {zone.sum()}')

# Build center tree for neighbor queries
tc = cKDTree(cen)

# Get indices of zone vertices
zi = np.where(zone)[0]
print(f'[smoothnormals] Processing {len(zi)} zone vertices in batches...')

# Process zone vertices in batches to manage memory
batch_size = 5000
for batch_start in range(0, len(zi), batch_size):
    batch_end = min(batch_start + batch_size, len(zi))
    batch_idx = zi[batch_start:batch_end]
    
    # Query neighbors for this batch
    nb = tc.query_ball_point(P[batch_idx], R)
    
    # Process each vertex in the batch
    for i, (j, lst) in enumerate(zip(batch_idx, nb)):
        v = fn[lst].sum(0)
        
        # Weight down toward the vertex's own normal near the zone's outer edge
        t = min(1.0, max(0.0, (D - dz[j]) / (0.25 * D)))
        N[j] = N[j] / max(np.linalg.norm(N[j]), 1e-15) * (1 - t) + \
               v / max(np.linalg.norm(v), 1e-15) * t
    
    # Progress output every batch
    if batch_start % (batch_size * 10) == 0:
        avg_neighbors = np.mean([len(lst) for lst in nb])
        print(f'[smoothnormals] Batch {batch_start // batch_size}: {batch_end}/{len(zi)} verts, avg neighbors={avg_neighbors:.1f}')

print(f'[smoothnormals] Finished neighbor smoothing')

# Make UV-seam duplicates share one normal
key = np.round(P * 1e7).astype(np.int64)
_, inv = np.unique(key, axis=0, return_inverse=True)
inv = inv.ravel()

acc = np.zeros((inv.max() + 1, 3))
np.add.at(acc, inv, N)
acc /= np.maximum(np.linalg.norm(acc, axis=1, keepdims=True), 1e-12)
N = acc[inv]

# Fix cancelled normals (normals with magnitude < 0.5)
bad = np.linalg.norm(N, axis=1) < 0.5
if bad.any():
    print(f'[smoothnormals] Fixing {bad.sum()} cancelled normals...')
    for j, lst in zip(np.where(bad)[0], tc.query_ball_point(P[bad], R * 2)):
        v = fn[lst].sum(0)
        if np.linalg.norm(v) < 1e-15:
            v = P[j] - np.array([ax[0], P[j, 1], ax[1]])
        N[j] = v / np.linalg.norm(v)
    print(f'[smoothnormals] Fixed {bad.sum()} cancelled normals')

# Write output
N.astype(np.float32).tofile('normals.bin')
print(f'[smoothnormals] Wrote normals.bin ({N.nbytes} bytes)')
print(f'[smoothnormals] Done! Total verts: {len(P)}, zone verts: {zone.sum()}')
