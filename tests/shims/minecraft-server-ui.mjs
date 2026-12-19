// Minimal @minecraft/server-ui fake: an ActionFormData that records its entries in order; show() answers with
// globalThis.__mcFormResponses (shifted per call; default: closed by the player).
export class ActionFormData {
    constructor() { this.entries = []; }
    title(text) { this.titleText = text; return this; }
    header(text) { this.entries.push({ kind: "header", text }); return this; }
    label(text) { this.entries.push({ kind: "label", text }); return this; }
    divider() { this.entries.push({ kind: "divider" }); return this; }
    button(text, iconPath) { this.entries.push({ kind: "button", text, iconPath }); return this; }
    async show(player) {
        (globalThis.__mcFormsShown ??= []).push({ player, form: this });
        return globalThis.__mcFormResponses?.shift() ?? { canceled: true, cancelationReason: "UserClosed" };
    }
}
