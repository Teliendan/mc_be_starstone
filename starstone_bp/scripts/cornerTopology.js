// Two surface conductors can wrap an outside edge when mounted on perpendicular
// faces of the same full support cube. Their occupied cells are diagonal; the
// surfaces meet at the cube edge. Every one-face device (cable, bridge, lamp,
// adapters) and each face of an inner corner wraps the same way, so a run can go
// floor -> inner corner -> wall -> over the top edge to a lamp.
import { faceNormal, worldOffset, vecEquals } from "./surfaceFrame.js";
import { FACE_LIST, ARM_NAMES } from "./constants.js";
import { facesOfPair, oppositeFace, externalArms, tangentFaces } from "./innerCorner.js";

const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);

export function outerCornerOffset(fromFace, toFace) {
    const a = faceNormal(fromFace), b = faceNormal(toFace);
    if (dot(a, b) !== 0) return undefined;
    return b.map((value, i) => value - a[i]);
}

export function outerCornerContact(from, to, delta, fromPort, toPort) {
    if (from?.kind !== "cable" || to?.kind !== "cable" ||
        !from.mountFace || !to.mountFace) return false;
    const expected = outerCornerOffset(from.mountFace, to.mountFace);
    if (!expected || !vecEquals(expected, delta)) return false;
    const a = faceNormal(from.mountFace), b = faceNormal(to.mountFace);
    // Each arm must actually point toward the shared outside edge.
    return vecEquals(fromPort, b) && vecEquals(toPort, a);
}

// A full cube that wraps every edge: the generator (a source with no mount face) and the
// Spike Trap (a machine). The trap wraps at its working face's edges too: a cable along the wall
// it is set in joins it there.
const isGenerator = descriptor => (descriptor?.kind === "source" || descriptor?.kind === "machine") && !descriptor.mountFace;

// The surfaces a conductor can carry around an outside edge. A generator meets
// a one-face device at every edge of its cube, as a lamp in its cell would
// (owner report 2026-11-24). A conduit conducts only at its ends and never wraps.
export function wrapFaces(descriptor) {
    if (descriptor?.kind === "inner-corner") return facesOfPair(descriptor.facePair) || [];
    if (isGenerator(descriptor)) return FACE_LIST;
    return descriptor?.mountFace ? [descriptor.mountFace] : [];
}

// The faces joined when `from` and `to` (at `delta` from it) wrap one outside
// edge, or undefined. An inner corner's arm toward that edge must be external:
// an arm ending in another of its own supports cannot reach the edge. Two
// diagonal generators only share an edge with no surface between them.
export function outerWrap(from, to, delta) {
    if (isGenerator(from) && isGenerator(to)) return undefined;
    const fromFaces = wrapFaces(from), toFaces = wrapFaces(to);
    for (const fromFace of fromFaces) for (const toFace of toFaces) {
        const expected = outerCornerOffset(fromFace, toFace);
        if (!expected || !vecEquals(expected, delta)) continue;
        if (from.kind === "inner-corner" && fromFaces.includes(oppositeFace(toFace))) continue;
        if (to.kind === "inner-corner" && toFaces.includes(oppositeFace(fromFace))) continue;
        return { fromFace, toFace };
    }
    return undefined;
}

// Diagonal offsets a conductor may reach through its arm toward `armDir`.
export function outerOffsets(descriptor, armDir) {
    const edgeFace = FACE_LIST.find(face => vecEquals(faceNormal(face), armDir));
    if (!edgeFace) return [];
    const faces = wrapFaces(descriptor);
    return faces.filter(face => dot(faceNormal(face), armDir) === 0 &&
        !(descriptor.kind === "inner-corner" && faces.includes(oppositeFace(edgeFace))))
        .map(face => outerCornerOffset(face, edgeFace));
}

// Connection bits (1 n, 2 e, 4 s, 8 w) of a one-face device on `face` whose arm
// wraps an outside edge. diagonalAt(offset) returns the descriptor there, with a
// cable's potential (all four) arms.
export function outerArmMask(face, diagonalAt) {
    let mask = 0;
    ARM_NAMES.forEach((arm, bit) => {
        const toward = worldOffset(face, arm);
        const edgeFace = FACE_LIST.find(candidate => vecEquals(faceNormal(candidate), toward));
        const offset = outerCornerOffset(face, edgeFace);
        const wrap = offset && outerWrap({ kind: "cable", mountFace: face }, diagonalAt(offset), offset);
        if (wrap?.toFace === edgeFace) mask |= 1 << bit;
    });
    return mask;
}

// External inner-corner arms that wrap an outside edge. diagonalAt(offset)
// returns the descriptor at that diagonal offset.
export function innerOuterArmBits(pair, diagonalAt) {
    const faces = facesOfPair(pair);
    if (!faces) return 0;
    const self = { kind: "inner-corner", facePair: pair };
    let bits = 0;
    for (const { face, toward, bit } of externalArms(faces)) {
        const offset = outerCornerOffset(face, toward);
        const wrap = offset && outerWrap(self, diagonalAt(offset), offset);
        if (wrap && wrap.fromFace === face) bits |= 1 << bit;
    }
    return bits;
}

// Supported faces whose edge already wraps to a conductor on a neighbor face.
export function outerContactedFaces(supported, diagonalAt) {
    return supported.filter(face => tangentFaces(face).some(toward => {
        if (supported.includes(oppositeFace(toward))) return false;
        const offset = outerCornerOffset(face, toward);
        return Boolean(outerWrap({ kind: "cable", mountFace: face }, diagonalAt(offset), offset));
    }));
}
