// Resolve through Node so junction aliases share the same module instance.
export async function resolve(specifier, context, nextResolve) {
    const shims = { "@minecraft/server": "./minecraft-server.mjs", "@minecraft/server-ui": "./minecraft-server-ui.mjs" };
    return nextResolve(shims[specifier] ? new URL(shims[specifier], import.meta.url).href : specifier, context);
}
