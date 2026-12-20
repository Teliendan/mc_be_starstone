import { faceNormal, supportOffset, negate, vecEquals } from "./surfaceFrame.js";
import { FACE_LIST, INNER_CORNER_ID, INNER_TRENCH_ID, KIND_INNER_CORNER, padContactAllowed } from "./constants.js";
import { worldDirOfPort } from "./portDirections.js";

const dot=(a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);
// Any set containing a perpendicular pair may share one joined conductor: 54
// face sets, in ascending FACE_LIST bit-mask order (build_inner_corner.py uses
// the same order).
export const INNER_PAIRS=[];
for (let mask=0;mask<(1<<FACE_LIST.length);mask++) {
    const faces=FACE_LIST.filter((_,index)=>mask&(1<<index));
    if (faces.some((a,i)=>faces.slice(i+1).some(b=>dot(faceNormal(a),faceNormal(b))===0)))
        INNER_PAIRS.push(faces.join("_"));
}
export function facesOfPair(pair) {
    return INNER_PAIRS.includes(pair) ? pair.split("_") : undefined;
}
export function stateOfFaces(faces) {
    const state=FACE_LIST.filter(face=>faces.includes(face)).join("_");
    return facesOfPair(state) ? state : undefined;
}
// A face is a surface conductor, with four tangent edges just like a cable.
// The neighboring block determines which of those potential edges is active;
// merely having a second supported face must not connect an empty edge.
export function innerRoutes(pair) {
    const faces=facesOfPair(pair);
    if (!faces) return [];
    return faces.flatMap(face=>FACE_LIST.filter(other=>dot(faceNormal(face),faceNormal(other))===0)
        .map(other=>({direction:faceNormal(other),neighborFace:face})));
}
// Full blocks without a mount face meet any face's arm that points at them.
const FULL_KINDS=new Set(["source","conduit","machine","pad","panel"]);
export function innerNeighborAllowed(corner,other,dir) {
    if (corner?.kind!=="inner-corner" || !other) return false;
    if (!padContactAllowed(corner.kind,other.kind,dir)) return false;
    const neighborFaces=other.kind==="inner-corner" ? facesOfPair(other.facePair) :
        other.mountFace ? [other.mountFace] : undefined;
    return innerRoutes(corner.facePair).some(route=>vecEquals(route.direction,dir) &&
        (neighborFaces ? neighborFaces.includes(route.neighborFace) : FULL_KINDS.has(other.kind)));
}
export function innerSupports(location,pair) {
    const faces=facesOfPair(pair);
    return faces?.map(face=>{
        const off=supportOffset(face);
        return {face,position:{x:location.x+off[0],y:location.y+off[1],z:location.z+off[2]}};
    });
}

// --- Visual arms -------------------------------------------------------------
//
// Face f draws an arm toward tangent direction t. When the face whose support
// lies at t is also active, that arm is the internal bend into it and is always
// drawn. Otherwise it is an external arm, drawn only when the block at t carries
// a reciprocal conductor on the same face f.
//
// Block permutations are a product of state sizes, so the face sets live on
// two blocks (docs/INNER-CORNER.md). tel_starstone:inner_corner holds the 39 sets
// with at most 6 external arms; tel_starstone:inner_corner_trench the 15 trench and
// tunnel sets (two opposite faces), which have 8. Each block gives every one of
// the 24 arms a fixed bit; the table is a colouring: for every set the block
// holds, the external arms own distinct bits, so geometry visibility never
// depends on the face set's bit layout.
export const ARM_BIT={
    up:{north:0,south:1,east:2,west:3},
    down:{north:1,south:0,east:3,west:2},
    north:{up:1,down:0,east:4,west:5},
    south:{up:0,down:1,east:5,west:4},
    east:{up:3,down:2,north:5,south:4},
    west:{up:2,down:3,north:4,south:5}
};
export const TRENCH_ARM_BIT={
    up:{north:0,south:1,east:2,west:3},
    down:{north:4,south:5,east:6,west:7},
    north:{up:6,down:3,east:1,west:5},
    south:{up:7,down:2,east:4,west:0},
    east:{up:5,down:0,north:7,south:3},
    west:{up:4,down:1,north:2,south:6}
};
export function oppositeFace(face) {
    return FACE_LIST.find(other=>vecEquals(faceNormal(other),negate(faceNormal(face))));
}
export function tangentFaces(face) {
    return FACE_LIST.filter(other=>dot(faceNormal(face),faceNormal(other))===0);
}
const externalOf=faces=>faces.flatMap(face=>tangentFaces(face)
    .filter(toward=>!faces.includes(oppositeFace(toward))).map(toward=>({face,toward})));
export const TRENCH_PAIRS=INNER_PAIRS.filter(pair=>externalOf(facesOfPair(pair)).length>6);
export const CORNER_PAIRS=INNER_PAIRS.filter(pair=>!TRENCH_PAIRS.includes(pair));
// Per block: its face sets, the states that store 1 + a set's index (mixed
// radix, first state lowest; one state takes at most 16 values), the arm bit
// table and the bits per arm state. Index 0, the default state, is "no faces
// chosen": onPlace then picks them, as after an unreadable pre-place.
export const CORNER_LAYOUTS={
    [INNER_CORNER_ID]:{pairs:CORNER_PAIRS,armBit:ARM_BIT,armShift:3,
        faceStates:[["tel_starstone:face_set_low",8],["tel_starstone:face_set_high",5]]},
    [INNER_TRENCH_ID]:{pairs:TRENCH_PAIRS,armBit:TRENCH_ARM_BIT,armShift:4,
        faceStates:[["tel_starstone:face_set",16]]}
};
export function cornerIdOf(pair) {
    return Object.keys(CORNER_LAYOUTS).find(id=>CORNER_LAYOUTS[id].pairs.includes(pair));
}
export function externalArms(faces) {
    const armBit=CORNER_LAYOUTS[cornerIdOf(stateOfFaces(faces))]?.armBit || ARM_BIT;
    return externalOf(faces).map(({face,toward})=>({face,toward,bit:armBit[face][toward]}));
}
export function pairFromPermutation(permutation) {
    const layout=CORNER_LAYOUTS[permutation?.type?.id];
    if (!layout) return undefined;
    let index=0, scale=1;
    for (const [name,size] of layout.faceStates) {
        const value=permutation.getState(name);
        if (!Number.isInteger(value)) return undefined;
        index+=value*scale; scale*=size;
    }
    return index ? layout.pairs[index-1] : undefined;
}
// The block and face-set state values that store `pair` (setblock, fixtures).
export function faceSetStates(pair) {
    const id=cornerIdOf(pair);
    if (!id) throw new Error(`Invalid inner corner faces: ${pair}`);
    let index=CORNER_LAYOUTS[id].pairs.indexOf(pair)+1;
    const states={};
    for (const [name,size] of CORNER_LAYOUTS[id].faceStates) { states[name]=index % size; index=Math.floor(index/size); }
    return {id,states};
}
// Same-block face change only; a change to the other block resolves a new
// permutation (cableComponent.js cornerPermutation).
export function withFacePair(permutation,pair) {
    const {id,states}=faceSetStates(pair);
    if (permutation.type.id!==id) throw new Error(`${pair} belongs to ${id}, not ${permutation.type.id}`);
    return Object.entries(states).reduce((next,[name,value])=>next.withState(name,value),permutation);
}
export function armsFromPermutation(permutation) {
    const shift=CORNER_LAYOUTS[permutation?.type?.id]?.armShift ?? 4;
    const low=permutation.getState("tel_starstone:arms_low");
    const high=permutation.getState("tel_starstone:arms_high");
    return (Number.isInteger(low) ? low : 0) | ((Number.isInteger(high) ? high : 0) << shift);
}
export function withArms(permutation,bits) {
    const shift=CORNER_LAYOUTS[permutation.type.id].armShift, mask=(1<<shift)-1;
    return permutation.withState("tel_starstone:arms_low",bits & mask)
        .withState("tel_starstone:arms_high",(bits >> shift) & mask);
}
// True when `neighbor`, found one block from the corner along `toward`, has a
// conductor on `face` exposing a port back at the corner. Cables must be passed
// with their potential (all four) arms, as for ordinary cable masks.
export function neighborContactsFace(neighbor,face,toward) {
    if (!neighbor?.lanes) return false;
    const back=negate(faceNormal(toward));
    if (neighbor.kind==="inner-corner")
        return innerNeighborAllowed(neighbor,{mountFace:face},back);
    if (neighbor.mountFace && neighbor.mountFace!==face) return false;
    if (!neighbor.mountFace && !FULL_KINDS.has(neighbor.kind)) return false;
    if (!padContactAllowed(KIND_INNER_CORNER,neighbor.kind,back)) return false;
    return neighbor.lanes.some(lane=>[...(lane?.ports||[])].some(port=>{
        const direction=worldDirOfPort(neighbor.mountFace,port);
        return direction && vecEquals(direction,back);
    }));
}
// neighborAt(face) returns the descriptor of the block one step along that
// face's normal, or undefined when absent or unreadable.
export function innerArmBits(pair,neighborAt) {
    const faces=facesOfPair(pair);
    if (!faces) return 0;
    let bits=0;
    for (const {face,toward,bit} of externalArms(faces))
        if (neighborContactsFace(neighborAt(toward),face,toward)) bits|=1<<bit;
    return bits;
}
// Supported faces that a neighbor conductor already reaches from outside.
export function contactedFaces(supported,neighborAt) {
    return supported.filter(face=>tangentFaces(face).some(toward=>
        !supported.includes(oppositeFace(toward)) &&
        neighborContactsFace(neighborAt(toward),face,toward)));
}
