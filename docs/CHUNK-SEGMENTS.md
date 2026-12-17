# Chunk segments: saved topology, recovery, observer

`chunkIndex.js` builds and saves chunk-local components; `segmentGraph.js` joins their metadata. **Blocks remain
authoritative.** These modules never load chunks, force simulation, poll blocks or apply permutations. Offline tests only;
the real unloaded-middle test is an open check ([TODO.md](TODO.md)).

## Interface

- `buildChunkSegments(dimensionId, cx, cz, entries)` is pure: entries `{location, descriptor}` of one chunk give the snapshot.
- `buildIndexedChunkSegments(dimension, cx, cz, placementIndex)` is a synchronous generator for `system.runJob` (`yield*`).
  It reads indexed positions only, yields after each, and returns a snapshot, or `undefined` if any indexed position is
  unavailable (callers keep the old metadata). Loaded stale or non-electrical positions are excluded and reported through
  `{ onStale }`. Reads check `isChunkLoaded` first. The descriptor gets a dimension whose `getBlock` returns nothing: a snapshot
  never depends on the support (`directions()` always adds a surface kind's potential back contact). Callers retry if
  topology changed during the scan; the module owns no event subscriptions or revision counters.
- **When a chunk rebuild is queued**: an index change (a new or removed position) or `topologyChanged(dimension, location)` in
  `networkEvents.js`, called when block state at an indexed position changed (`schedulePlaced`,
  `mutationController.reconcile`, `repair.js`). A discovery only records positions not yet in a committed snapshot. The rebuild
  drops stale hints itself after the commit (`placementIndex.remove(..., { notify: false })`); `validateChunk` stays for `repair.js`.
- `createChunkIndex(storage, {warn})` takes world-style dynamic-property get/set/list. `chunkIndex` is a world-backed
  singleton with no world reads at import.
  - `readChunk(dim, cx, cz)`: deep-frozen snapshot or `undefined` from a RAM cache (one property read per chunk, then none;
    the first `chunks()` scans property ids once). Only a successful head write updates the cache.
  - `writeChunk(snapshot)` validates and commits durably. `chunks()` lazily yields valid snapshots and isolates corrupt ones.
  - `updateSource(nodeRef, on)` patches a known source summary without block reads (it writes the source overlay, not the
    snapshot); `false` for an unknown source, `true` on durable success including no-op. Storage exceptions propagate.
- `buildSegmentGraph(chunks)` consumes snapshots only and returns `{networks, nodeToNetwork, segmentToNetwork}`. A network has a
  stable `id`, `powered` and Sets `segments`, `nodes`, `sources`, `activeSources`, `consumers`, `unresolvedBoundaries`. Power =
  OR of saved active-source summaries. Invalid input and duplicate snapshots throw.
- `updateSegmentGraph(graph, snapshot)` replaces one chunk in place: deletes the networks that held an old segment of that
  chunk, inserts the new segments, relinks them and the segments of the 8 surrounding chunks whose ports lead in, merges any
  untouched network a new segment touches, and rebuilds only those components (id = smallest segment key, as in a full build).
  It returns the new networks; `chunkController` applies only those (`refreshLogicalChunk`). A failure falls back to
  `buildSegmentGraph` over all snapshots (cold start, an unknown source and the fallback are the only full builds).
  `segmentGraph.test.mjs`: 220 random chunk writes leave the graph equal to a full build.
- A source toggle (`commitSourceState`) also stores the toggled segment's overlay view in `graph.segments`; otherwise the next
  commit of another chunk of that network rebuilt it from the pre-toggle source state (`logicalSourceState.test.mjs`).
- `validateChunkSegments(snapshot)`, `parseSegmentNodeRef(ref)`; `reciprocalSegmentContact(a, b, direction)` shares the
  mounting compatibility rule between the local builder and the graph.

## Snapshot schema (v1)

Record `{v, dimensionId, cx, cz, segments}`; segment `{key, members, sources, activeSources, consumers, boundaries}`.

- NodeRefs keep the `#main`, `#ns` or `#ew` lane; a bridge's lanes never acquire an implicit edge. The key is the
  lexicographically smallest member NodeRef: stable for unchanged membership regardless of input order, power or visible mask;
  splits and merges may change keys, so keys are not block-state IDs.
- Boundary `{ref, direction:[dx,dy,dz], destination:[cx,cz], kind, mountFace}`: `ref` is the exact source lane. The opposite
  chunk must expose a port from exactly that adjacent position pointing back, with compatible mounting faces and conduit
  support direction. Mere chunk adjacency never connects. Unpaired ports stay unresolved, including potential ports facing
  empty space.
- Cable ports represent all potential tangent contacts even when a stored mask lost its border arm. Surface devices keep
  potential back contacts against unloaded supports; reciprocity allows only a full generator or matching conduit there.
  Bridges gain no back contact; a corrupt bridge boundary giving east/west contact to the north/south lane is rejected.

### Panel segments (Force Field)

- A panel joins the snapshot as its own segment (panels conduct only to panels, so it holds no ordinary lane). It ends its
  fixed key order with `"panel":true` and `"feeds":[...]`: the sorted, unique refs of non-panel lanes **in this chunk** that
  feed it (a lane with a non-back port pointing into a panel cell; `feedSegmentContact` in `chunkIndex.js`, twin of
  `feedLaneToward`). Ordinary segments gain no field, so a snapshot without panels is byte-identical to before.
- Panel boundary ports have `kind:"panel"`, `mountFace:null`, `facePair:null` and a straight direction, only on panel
  segments. A feed is a contact, never an edge: `reciprocalSegmentContact` is false when exactly one side is a panel.
- The graph links panel ports to panel ports as adjacency. A feeder port whose counterpart across a chunk border is a panel
  port is a **feed link** in `graph.panelLinks` (panel segment -> feeder refs): connected on both sides, never adjacency. A
  logical panel network has `panel:true` and `feeds = segment.feeds + panelLinks`; `graph.feederToPanels` maps a feeder ref to
  the panel networks it feeds. Its power is computed on demand (`panelPoweredSteps(feeds)`, the "live complete wins, saved may
  only add" rule), never stored. A chunk update rebuilds the panel networks of surrounding chunks whose ports lead in, and any
  surrounding network whose own contacts changed.
- **Compatibility**: an older mod version reading a chunk with panel boundary ports finds an unknown `kind` and treats the
  chunk as corrupt (ignored, rebuilt from blocks). Downgrade only on a world without panels.

## Recoverable storage

Constants: `CHUNK_SCHEMA_VERSION=1`, `CHUNK_PROPERTY_PREFIX="tel_starstone:segments:"`, `CHUNK_PAGE_BYTES=24000`,
`CHUNK_MAX_PAGES=4096`.

- Base `tel_starstone:segments:<encodeURIComponent(dimensionId)>|<cx>|<cz>`. `<base>:head` = `{v:1, bank:0|1, pages, length,
  checksum}`; `<base>:<bank>:<pageIndex>` hold consecutive raw ASCII slices of the JSON (non-ASCII escaped before slicing;
  each page at most 24,000 UTF-8 bytes, below the 32,767-byte string limit). The checksum is FNV-1a: it detects accidents,
  it is no authenticity check.
- **The head write is the sole commit point.** A writer fills every page of the inactive bank first; a failed page or head
  write keeps the previous complete bank. Readers use only the bank and count the head names, verify length and checksum,
  validate schema and shard membership, and never admit a partial chunk. API failures propagate, never read as empty.
- Identical snapshots do not write: the index keeps the committed text beside each cached snapshot, so an unchanged
  `writeChunk` compares one string. `writeChunk(snapshot, { trusted: true })` skips schema validation (only `updateSource`
  uses it).
- Corrupt chunks warn once per index instance and hide no other chunk; a complete new authoritative snapshot repairs them.
  Trailing unused pages are ignored; two alternating banks bound retained pages and keep a post-commit cleanup error from
  looking like a failed commit. A missing or corrupt head is not guessed from orphan pages: rebuild that loaded chunk. A
  snapshot over 4,096 pages fails explicitly instead of truncating.
- Persisted source summaries suffice to recompute logical power without reading unloaded blocks. They describe the last observed
  source state; external edits in unloaded chunks win when next observed. Graph evaluation has no world reads or writes.

## Source overlay

A source toggle used to rewrite the whole snapshot (about 26 KB for a full floor chunk). It writes
`tel_starstone:sources:<encodeURIComponent(dimensionId)>|<cx>|<cz>` = `{"v":1,"base":"<head checksum>","on":["<sorted active source
refs>"]}` (about 30-100 bytes; `CHUNK_SOURCES_PREFIX`; at most `CHUNK_MAX_OVERLAY_SOURCES` = 256 refs, else the full write).
The snapshot schema stays v1, no migration.

- `readChunk` and `chunks()` return the snapshot with each segment's `activeSources` taken from the overlay (filtered to that
  segment's `sources`).
- A rebuild commit writes the full snapshot (its `activeSources` from block state), then deletes the overlay; a rebuild with
  unchanged topology text still clears a differing overlay (block state wins) and reports `changed:true`. The `base` checksum
  makes a leftover overlay of an older snapshot inert.
- Toggling back to the committed state deletes the overlay. A failed overlay write leaves RAM at the previous view. A corrupt
  overlay warns once and is ignored.
- **Compatibility**: older mod versions ignore the property and see the last rebuilt source state; topology and head/pages
  are byte-for-byte what they read before. `chunkOverlay.test.mjs` is a v1 fixture guarding existing worlds.

## Live result versus saved metadata

Snapshots are rebuilt a chunk at a time after every edit, so they briefly describe the previous topology.
`isCompleteNetwork(network, dimension)` in `networkRuntime.js` decides which answer wins: a live network whose walk found no
unresolved boundary and whose chunks are all loaded is exact, and its own sources decide its power. Saved metadata is
consulted only when part of the network is out of reach, and may then add a hidden source but never turn off a network the
live walk saw powered. Rediscovery, logical refresh, generator toggles and redstone inputs all apply this rule
(`staleMetadata.test.mjs`); **new source kinds must too.**

## Recovery and observer

- On initial player spawn a bounded scan covers the player's 16x16x16 section; successful sections are deduplicated by
  dimension, chunk and height for the session; normal respawns do not rescan; concurrent automatic requests queue.
  `/scriptevent tel_starstone:rebuild_nearby` scans at most 17x9x17 seed positions (connected loaded components may extend farther):
  command-created circuits need it.
- Placement hints are versioned, split by dimension/chunk/vertical section, at most 4,096 compact local positions per property,
  checked against actual blocks (unavailable positions are kept). Corrupt hints warn once and are ignored.
- A slow observer checks at most 32 cached chunk candidates every 100 ticks, deduplicates players and retries newly available
  boundaries. Standing still in a loaded chunk does not rebuild it. No ticking areas, no forced loading.
- Revision checks reject scans made stale by intervening edits. Saved topology can be stale until a changed chunk is
  observed; the world stays authoritative.

## Tests

`chunkSegments.test.mjs` (membership, bridge isolation, negative chunks, missing border arms, support-independent snapshots,
restart, dense paged storage, page/head failure recovery, corruption isolation, source patches, malformed input), the
segment-graph tests (A-B-C connectivity from saved metadata, exact reciprocal ports), `chunkOverlay`, `logicalSourceState`,
`staleMetadata`.
