# Chunk segments (tasks 7.1–7.3)

`chunkIndex.js` builds and saves chunk-local components; `segmentGraph.js` joins
their metadata. Blocks remain authoritative. These modules do not load chunks,
force simulation, poll blocks, or apply permutations. Integration and the real
unloaded-middle game test are separate tasks.

## Public interface

- `buildChunkSegments(dimensionId, cx, cz, entries)` is pure. Each entry contains
  `{location:{x,y,z}, descriptor}` using the existing electrical descriptor.
  All entries must belong to that chunk. The result is the snapshot below.
- `buildIndexedChunkSegments(dimension, cx, cz, placementIndex)` is a synchronous
  generator suitable for `yield*` inside `system.runJob`. It reads indexed
  positions only, yields after each position, and returns a snapshot. If any
  indexed position is unavailable it returns `undefined`; callers must retain
  existing metadata. Loaded stale/non-electrical positions are excluded and
  reported through the optional `{ onStale }` callback. Position reads check
  `isChunkLoaded` first; the descriptor gets a dimension whose `getBlock` returns
  nothing, because a snapshot never depends on the support (`directions()` always
  adds the potential back contact of a surface kind). Callers must
  retry if topology changes during the scan; this module does not own event
  subscriptions or revision counters.
- A chunk rebuild is queued by an index change (a new or removed position) or by
  `topologyChanged(dimension, location)` in `networkEvents.js`, which callers
  invoke when block state at an already indexed position changed: `schedulePlaced`,
  `mutationController.reconcile` and `repair.js`. A discovery no longer queues a
  rebuild of every chunk it touched; it only records positions that are not in a
  committed snapshot yet. The rebuild drops stale hints itself after the commit
  (`placementIndex.remove(..., { notify: false })`); `validateChunk` stays for
  `repair.js`.
- `createChunkIndex(storage, {warn})` accepts world-style dynamic-property
  get/set/list methods. `chunkIndex` is a world-backed singleton with no world
  reads at import. `readChunk(dimensionId,cx,cz)` returns a deep-frozen snapshot or
  `undefined` from a RAM cache (one property read per chunk, then none; the first
  `chunks()` scans property ids once). Only a successful head write updates the cache. `writeChunk(snapshot)` validates and durably commits a snapshot.
  `chunks()` lazily yields valid committed snapshots and isolates corrupt ones.
  `updateSource(nodeRef,on)` patches a known source summary without any block
  reads (it writes the source overlay below, not the snapshot); returns `false` for an unknown source and `true` for durable success,
  including no-op. Storage exceptions propagate from all methods.
- `buildSegmentGraph(chunks)` consumes snapshots only. Returns
  `{networks,nodeToNetwork,segmentToNetwork}`; both Maps point to network objects.
  Each network has stable `id`, `powered`, and Sets `segments`, `nodes`, `sources`,
  `activeSources`, `consumers`, `unresolvedBoundaries`. Power is the OR of saved
  active-source summaries. Invalid input and duplicate chunk snapshots throw.
  `networks` is a snapshot array of the live `networkMap`; the graph object also keeps the
  segment, contact, adjacency and per-chunk maps that `updateSegmentGraph` needs.
- `updateSegmentGraph(graph, snapshot)` replaces one chunk's snapshot in place. It
  deletes the networks that held an old segment of that chunk, drops the old
  segments and contacts, inserts the new ones, relinks them and the segments of the
  8 surrounding chunks whose ports lead into the chunk, merges any untouched network
  a new segment now touches, and rebuilds only those components (ids are the smallest
  segment key, as in a full build). It returns the new networks; `chunkController`
  applies and announces only those (`refreshLogicalChunk`). A failure falls back to
  `buildSegmentGraph` over all snapshots (cold start, an unknown source and the
  fallback are the only full builds). `segmentGraph.test.mjs` asserts that 220 random
  chunk writes leave the graph equal to a full build. The graph stores segment objects, so a
  source toggle (`commitSourceState`) also stores the toggled segment's overlay view in
  `graph.segments`; otherwise the next commit of another chunk of that network rebuilt it from
  the pre-toggle source state (owner M49, fixed 2026-11-17, `logicalSourceState.test.mjs`).
- `validateChunkSegments(snapshot)` and `parseSegmentNodeRef(ref)` expose the
  validators. `reciprocalSegmentContact(a,b,direction)` shares the mounting
  compatibility rule between the local builder and metadata graph.

## Snapshot schema

Schema version `1` records `{v,dimensionId,cx,cz,segments}`. A segment contains
`{key,members,sources,activeSources,consumers,boundaries}`. NodeRefs retain the
`#main`, `#ns`, or `#ew` lane; a bridge's lanes never acquire an implicit edge.
The stable key is the lexicographically smallest member NodeRef. It stays the
same for unchanged membership regardless of input order, power, or visible
cable mask. Splits/merges may change keys, so keys are not block-state IDs.

Each boundary has `{ref,direction:[dx,dy,dz],destination:[cx,cz],kind,mountFace}`.
`ref` identifies the exact source lane, not merely a chunk edge. Destination is
the chunk containing the adjacent block. The opposite chunk must expose a port
from exactly that adjacent position pointing back, with compatible mounting
faces and conduit support direction. Mere chunk adjacency never connects.
Unpaired ports stay unresolved, including potential ports facing empty space.

Cable ports represent all potential tangent contacts even when a stored visual
mask lost its border arm. Surface devices also preserve potential back contacts
against unloaded supports; reciprocity permits only a full generator or matching
conduit there. Bridges do not gain a back contact. A corrupt bridge boundary
that assigns east/west contact to its north/south lane is rejected.

### Panel segments (Hardlight Panel, M2, 2026-12-02, Bedrock 1.26.65; verified offline only)

A Hardlight Panel joins the snapshot as its own segment. Panels conduct only to panels, so a panel segment never
contains an ordinary lane. A panel segment carries two extra fields at the end of its fixed key order,
`"panel":true` and `"feeds":[...]`: the sorted, unique refs of non-panel lanes **in this chunk** that feed it (a lane
with a non-back port pointing into a panel cell; `feedSegmentContact` in `chunkIndex.js`, the twin of
`feedLaneToward`). Ordinary segments gain no field, so a snapshot without panels is byte-identical to before.
Panel boundary ports have `kind:"panel"`, `mountFace:null`, `facePair:null` and a straight direction; they exist only on
panel segments. A feed is a contact, never an edge: `reciprocalSegmentContact` is false when exactly one side is a panel.

```json
{"key":"minecraft:overworld|3|64|5#main","members":["minecraft:overworld|3|64|5#main"],"sources":[],"activeSources":[],"consumers":["minecraft:overworld|3|64|5#main"],"boundaries":[],"panel":true,"feeds":["minecraft:overworld|2|64|5#main"]}
```

The graph (`segmentGraph.js`) links panel ports to panel ports as adjacency. A feeder port whose counterpart across a
chunk border is a panel port is a **feed link**: it is stored in `graph.panelLinks` (panel segment -> feeder refs), counts
as connected on both sides, and never adds adjacency. A logical panel network has `panel:true` and
`feeds = segment.feeds + panelLinks`; `graph.feederToPanels` maps a feeder ref to the logical panel networks it feeds. Its
power is not stored: it is computed on demand (`panelPoweredSteps(feeds)`, the same "live complete wins, saved may only
add" rule as ordinary networks). An update of a chunk rebuilds the panel networks of surrounding chunks whose ports lead
into it, and any surrounding network whose own contacts changed.

Compatibility: an older mod version reading a chunk that holds panel boundary ports finds an unknown `kind` and treats
that chunk as corrupt (it is ignored and rebuilt from blocks). Downgrade only on a world without panels.

Illustrative complete JSON for a short straight route leaving a chunk:

```json
{"v":1,"dimensionId":"minecraft:overworld","cx":0,"cz":0,"segments":[{"key":"minecraft:overworld|14|0|8#main","members":["minecraft:overworld|14|0|8#main","minecraft:overworld|15|0|8#main"],"sources":[],"activeSources":[],"consumers":[],"boundaries":[{"ref":"minecraft:overworld|15|0|8#main","direction":[1,0,0],"destination":[1,0],"kind":"cable","mountFace":"up"}]}]}
```

Two independent routes leaving the same chunk keep separate records:

```json
{"v":1,"dimensionId":"minecraft:overworld","cx":0,"cz":0,"segments":[{"key":"minecraft:overworld|14|0|4#main","members":["minecraft:overworld|14|0|4#main","minecraft:overworld|15|0|4#main"],"sources":[],"activeSources":[],"consumers":[],"boundaries":[{"ref":"minecraft:overworld|15|0|4#main","direction":[1,0,0],"destination":[1,0],"kind":"cable","mountFace":"up"}]},{"key":"minecraft:overworld|14|0|10#main","members":["minecraft:overworld|14|0|10#main","minecraft:overworld|15|0|10#main"],"sources":[],"activeSources":[],"consumers":[],"boundaries":[{"ref":"minecraft:overworld|15|0|10#main","direction":[1,0,0],"destination":[1,0],"kind":"cable","mountFace":"up"}]}]}
```

A T-junction inside the chunk produces one component:

```json
{"v":1,"dimensionId":"minecraft:overworld","cx":0,"cz":0,"segments":[{"key":"minecraft:overworld|7|0|8#main","members":["minecraft:overworld|7|0|8#main","minecraft:overworld|8|0|7#main","minecraft:overworld|8|0|8#main","minecraft:overworld|9|0|8#main"],"sources":[],"activeSources":[],"consumers":[],"boundaries":[]}]}
```

## Recoverable storage

Exported constants: `CHUNK_SCHEMA_VERSION=1`,
`CHUNK_PROPERTY_PREFIX="starstone:segments:"`, `CHUNK_PAGE_BYTES=24000`,
`CHUNK_MAX_PAGES=4096`.

Property base is
`starstone:segments:<encodeURIComponent(dimensionId)>|<cx>|<cz>`.
`<base>:head` stores `{v:1,bank:0|1,pages,length,checksum}`. Properties
`<base>:<bank>:<pageIndex>` hold consecutive raw ASCII slices of JSON. Non-ASCII
characters are escaped before slicing; every page is at most 24,000 UTF-8 bytes,
below the 32,767-byte API string limit. The head is small. The checksum is FNV-1a
over serialized characters and detects accidental corruption; it is not a
security/authenticity mechanism.

A writer fills every page of the inactive bank before replacing the head. The
head write is the sole commit point. A failed page or head write preserves the
previous complete bank. Readers use only the bank/count named by the head, verify
length/checksum and validate the complete schema and shard membership, and never
admit a partial chunk. Read/write API failures propagate rather than being
treated as empty data. Identical snapshots do not write: the index keeps the committed
text beside each cached snapshot, so an unchanged `writeChunk` compares one string and reads
no property (SS-06, 2026-11-12). `writeChunk(snapshot, { trusted: true })` skips schema
validation; only `updateSource` uses it (its input is a validated cached snapshot with one
sorted array replaced). Corrupt chunks warn once
per index instance and do not hide other chunks. A complete new authoritative
snapshot can repair corrupt segment storage.

Trailing unused pages remain ignored. Alternating two banks bounds retained
pages by each bank's largest historical snapshot and avoids post-commit cleanup
errors being mistaken for a failed commit. A missing/corrupt head is not guessed
from orphan pages. Rebuild that loaded chunk from its placement index to repair
it. A snapshot over 4,096 pages fails explicitly rather than truncating data.

The persisted source summaries are sufficient to recompute logical power
without reading unloaded blocks. They describe the last observed source state;
external edits in unloaded chunks become authoritative when subsequently
observed. Graph evaluation itself has no world reads or writes.

## Source overlay (SS-06, owner choice C, 2026-11-12)

A source toggle used to rewrite the whole chunk snapshot (about 26 KB for a full floor chunk). It
now writes `starstone:sources:<encodeURIComponent(dimensionId)>|<cx>|<cz>` =
`{"v":1,"base":"<head checksum>","on":["<sorted active source refs>"]}` (about 30-100 bytes;
`CHUNK_SOURCES_PREFIX`, at most `CHUNK_MAX_OVERLAY_SOURCES`=256 active refs; a chunk with more
active sources falls back to the full write). The snapshot schema stays v1 and is not migrated.

- `readChunk` and `chunks()` return the snapshot with each segment's `activeSources` taken from the
  overlay (filtered to that segment's `sources`); RAM keeps the committed snapshot and the view.
- A rebuild commit writes the full snapshot (its `activeSources` come from block state), then
  deletes the overlay. A rebuild whose topology text is unchanged still clears a differing overlay
  (block state wins) and reports `changed:true`. The `base` checksum makes a leftover overlay of an
  older snapshot inert (a crash or failed delete between head commit and cleanup is harmless).
- Toggling back to the committed state deletes the overlay. A failed overlay write leaves RAM at the
  previous view. A corrupt overlay warns once and is ignored (the snapshot's value wins). The lazy
  id scan also lists overlay keys, so a load reads an overlay property only where one exists.
- Older mod versions ignore the property and see the last rebuilt source state (the persisted
  topology and head/pages are byte-for-byte what they read before). A v1 fixture test
  (`chunkOverlay.test.mjs`) guards existing worlds.

## Live result versus saved metadata

Snapshots are rebuilt a chunk at a time after every edit, so they briefly
describe the previous topology. `isCompleteNetwork(network, dimension)` in
`networkRuntime.js` decides which answer wins: a live network whose walk found
no unresolved boundary, and whose chunks are all still loaded, is exact and its
own sources decide its power. Saved metadata is consulted only when some part
is out of reach, and then it can add a hidden source but never turn off a
network the live walk saw powered. Rediscovery, logical refresh, generator
toggles and redstone inputs all apply this rule (`staleMetadata.test.mjs`).
New source kinds must do the same.

## Recovery and observer

Moved here from the README.

On initial player spawn, a bounded scan covers the player's complete 16x16x16 section.
Successful sections are deduplicated by dimension, horizontal chunk and height for that
session; normal respawns do not rescan. Concurrent automatic requests queue. Manual nearby
rebuilding (`/scriptevent starstone:rebuild_nearby`) scans at most 17x9x17 seed positions;
connected loaded components may extend farther. Unknown command-created circuits therefore
need nearby rebuilding.

Placement hints are versioned, separated by dimension/chunk/vertical section, and contain at
most 4,096 compact local positions per property. They are checked against actual blocks;
unavailable positions are retained. Corrupt hints warn once and are ignored without
preventing world-based reconstruction. Snapshots use 24,000-byte pages in two banks; the
head pointer switches only after staging a complete replacement, failed commits preserve the
previous snapshot, and revision checks reject scans made stale by intervening edits.

A slow observer checks at most 32 cached chunk candidates every 100 ticks, deduplicates
players and retries newly available boundaries. Standing still in a loaded chunk does not
repeatedly rebuild it. No ticking areas or forced chunk loading are used. Saved topology can
be stale until a changed chunk is observed and reconciled; the world remains authoritative.

## Verification and remaining gate

`chunkSegments.test.mjs` exercises deterministic membership, bridge isolation,
negative chunks, absent visual border arms, support-independent snapshots, restart,
dense paged storage, page/head failure recovery, corruption isolation, source
patches, and malformed/cross-chunk rejection. Separate segment-graph acceptance
tests cover A–B–C connectivity from saved metadata and exact reciprocal ports.
These are offline checks. TEST-WORLD.md gate 7.6 still requires a real session with middle
chunk B confirmed unloaded while A and C remain observable.
