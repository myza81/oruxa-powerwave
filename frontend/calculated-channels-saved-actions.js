// Saved Channels: the two management actions for the selected channel that only the retired legacy list offered - Delete, and Plot All for a
// Line-to-Line creation set. Presentation over the existing owners (wwCcDeleteChannel, wwCcPlotCalculatedChannels); it owns no channel data,
// makes no request of its own and decides nothing. Visibility stays with the Waveform sidebar and Per-Unit Details with its shared channel menu.
(() => {
    'use strict';
    if (window.wwCcSavedActions) return;
    const list = document.getElementById('wwCcNavigatorList');
    const remove = document.getElementById('wwCcSavedDelete');
    const plotAll = document.getElementById('wwCcSavedPlotAll');
    const notice = document.getElementById('wwCcFoundationNotice');
    const selected = () => (wwCcNavigator.selectedId ? ww.calculatedChannels.get(wwCcNavigator.selectedId) || null : null);
    let busy = false;
    function say(message) { notice.textContent = message; notice.hidden = !message; }
    function sync() {
        const calc = selected();
        remove.disabled = busy || !calc;
        remove.setAttribute('aria-label', calc ? 'Delete ' + wwCalculatedChannelDisplayText(calc) : 'Delete the selected calculated channel');
        const batch = calc && calc.creation_batch_id ? wwCcBatchMembers(calc.creation_batch_id) : [];
        plotAll.hidden = batch.length < 2;
        if (!plotAll.hidden) {
            const display = wwCalculatedChannelPhaseDisplay(calc), pairs = WW_LL_NOTATION_PAIRS;
            plotAll.innerHTML = wwRichLabelHtml('Plot All (' + pairs.map(pair => wwLineToLinePairHtml(pair, display)).join(', ') + ')');
            plotAll.setAttribute('aria-label', 'Plot All (' + pairs.map(pair => wwLineToLinePairText(pair, display)).join(', ') + ')');
        }
    }
    remove.addEventListener('click', async () => {
        const calc = selected(); if (!calc || busy) return;
        busy = true; sync(); say('');
        const failure = await wwCcDeleteChannel(calc.id);
        busy = false; sync();
        if (failure) say(failure);
    });
    plotAll.addEventListener('click', async () => {
        const calc = selected(); if (!calc) return;
        say('');
        await wwCcPlotCalculatedChannels(wwCcBatchMembers(calc.creation_batch_id));
    });
    // The navigator announces its own selection and count changes; a removal or an addition re-publishes through the signal catalogue.
    for (const type of ['ww-cc-selection-change', 'ww-cc-navigator-count']) list.addEventListener(type, sync);
    wwSignalCatalogueSubscribe(() => sync());
    window.wwCcSavedActions = Object.freeze({ sync });
    sync();
})();
