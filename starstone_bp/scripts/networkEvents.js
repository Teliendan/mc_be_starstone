// Pure callback boundary: importing controllers never accesses the world.
const discoveries = new Set();
let sourceHandler, powerResolver, powerResolverSteps, panelGroupsHandler;
export function subscribeNetworkDiscovery(listener) {
    discoveries.add(listener);
    return () => discoveries.delete(listener);
}
export function notifyNetworkDiscovered(network, dimension) {
    for (const listener of discoveries) listener(network, dimension);
}
let topologyHandler;
// Hardlight Panel groups: a feeder lane's power was queued (every desired node power goes through applyPowerSteps).
let panelFeederHandler;
export function configurePanelFeeds({ feederChanged }) {
    panelFeederHandler = feederChanged;
}
export const panelFeedsConfigured = () => panelFeederHandler !== undefined;
export function feederPowerChanged(ref, dimension) {
    panelFeederHandler?.(ref, dimension);
}
// Devices that react to their own power switch (Hologram Pedestal, Launch Pad), by block id: called after the powered state
// was written. `late`: the switch happened while the chunk was unloaded and is only caught up now.
const deviceSwitchHandlers = new Map();
export function configureDeviceSwitch({ typeId, switched }) {
    deviceSwitchHandlers.set(typeId, switched);
}
export const deviceSwitchConfigured = typeId => deviceSwitchHandlers.has(typeId);
export function deviceSwitched(block, powered, late = false) {
    deviceSwitchHandlers.get(block.typeId)?.(block, powered, late);
}
export function configureNetworkPersistence({ sourceChanged, resolvePower, resolvePowerSteps, topologyChanged, panelGroupsFedBy }) {
    panelGroupsHandler = panelGroupsFedBy;
    sourceHandler = sourceChanged;
    powerResolver = resolvePower;
    powerResolverSteps = resolvePowerSteps;
    topologyHandler = topologyChanged;
}
// Block state at an indexed position changed without an index change.
export function topologyChanged(dimension, location) {
    topologyHandler?.(dimension, location);
}
export function sourceChanged(dimension, location, on) {
    return sourceHandler ? sourceHandler(dimension, location, Boolean(on)) : false;
}
// Saved (logical) panel networks a feeder lane feeds, or undefined while there is no usable saved graph.
export function panelGroupsFedBy(ref) {
    return panelGroupsHandler?.(ref);
}
export function resolveNetworkPower(network, dimension) {
    return powerResolver?.(network, dimension);
}
// The same, as a generator (yields between slices of a big network); falls back to the synchronous resolver.
export function* resolveNetworkPowerSteps(network, dimension) {
    if (powerResolverSteps) return yield* powerResolverSteps(network, dimension);
    return powerResolver?.(network, dimension);
}
