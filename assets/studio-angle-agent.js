// Model choices and effort levels for the 6/20-view prompt writer.
const AV_AGENT_MODELS = [
    ['gpt-6-luna', 'GPT-6 Luna', .1, .5],
    ['gpt-6.1-terra', 'GPT-6.1 Terra', 1, 5],
    ['gpt-6.2-sol', 'GPT-6.2 Sol', 2, 10],
    ['gpt-6.2-astra', 'GPT-6.2 Astra', 8, 40],
    ['gpt-6.1-sol', 'GPT-6.1 Sol', 2, 10],
    ['gpt-6-astra', 'GPT-6 Astra', 10, 50],
];
function avAgentControlsHtml() {
    return '<div class="av-agent-settings">' +
        '<label for="avAgentModel">Agent model<select id="avAgentModel" class="av-bulk-input" onchange="avAgentSettingsChanged()">' +
        AV_AGENT_MODELS.map(m => '<option value="' + m[0] + '">' + m[1] + '</option>').join('') + '</select></label>' +
        '<label for="avAgentEffort">Reasoning effort<select id="avAgentEffort" class="av-bulk-input" onchange="avAgentSettingsChanged()">' +
        [['auto','Auto'],['none','None'],['low','Low'],['medium','Medium'],['high','High'],['xhigh','Extra high'],['max','Max']]
            .map(e => '<option value="' + e[0] + '">' + e[1] + '</option>').join('') + '</select></label></div>' +
        '<div class="angle-views-note" id="avAgentCostHint" aria-live="polite"></div>';
}
function avAgentReadSettings() {
    return { model: $('avAgentModel')?.value || 'gpt-6-luna', reasoning_effort: $('avAgentEffort')?.value || 'low' };
}
function avAgentRestoreSettings() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(_angleViewsKey('agent')) || '{}') || {}; } catch {}
    const model = $('avAgentModel'), effort = $('avAgentEffort');
    if (!model || !effort) return;
    model.value = AV_AGENT_MODELS.some(m => m[0] === saved.model) ? saved.model : 'gpt-6-luna';
    effort.value = ['auto','none','low','medium','high','xhigh','max'].includes(saved.reasoning_effort) ? saved.reasoning_effort : 'low';
    avAgentSettingsChanged();
}
function avAgentSettingsChanged() {
    const model = $('avAgentModel'), effort = $('avAgentEffort');
    if (!model || !effort) return;
    const noReasoning = ['gpt-6-luna','gpt-6.1-terra'].includes(model.value);
    for (const option of effort.options) if (option.value === 'none') option.disabled = !noReasoning;
    if (effort.value === 'none' && !noReasoning) effort.value = 'low';
    try { localStorage.setItem(_angleViewsKey('agent'), JSON.stringify(avAgentReadSettings())); } catch {}
    avAgentUpdateCostHint();
}
function avAgentUpdateCostHint() {
    const hint = $('avAgentCostHint'), body = $('angleViewsBody');
    if (!hint || !body) return;
    const rate = AV_AGENT_MODELS.find(m => m[0] === avAgentReadSettings().model) || AV_AGENT_MODELS[0];
    const views = _avReadForm(body).map(v => ({...v, label:_shotFromParts(v.az,v.el,v.dist).label, extra:v.extra.trim()}));
    const instructions = ($('avAgentInstructions')?.value || '').trim().slice(0,3000);
    const input = new TextEncoder().encode(JSON.stringify(views) + instructions).length + 6000 + (imageId ? 1500 : 0);
    const reserve = Math.max(5, Math.ceil((input * rate[2] + 16384 * rate[3]) / 1e6 * 1.15 / .0005 / 5) * 5);
    hint.textContent = 'Up to ' + reserve.toLocaleString() + ' tokens reserved; charged for actual usage, unused tokens refunded. Higher effort can take longer. Choices are remembered on this device.';
}
