export const HISTORY_LIMIT = 50;

function validResult(result) {
    return result?.profile && Array.isArray(result.candidates);
}

function makeRecord(result, character, format, index = 0) {
    return {
        id: globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2),
        character,
        createdAt: result?.createdAt || '',
        result,
        index: Number.isInteger(index) && result?.candidates[index] ? index : 0,
        format: format === 'yaml' ? 'yaml' : 'natural',
    };
}

// Migrate once. An intentionally emptied history must stay empty after a reload.
export function initializeHistory(settings) {
    if (Array.isArray(settings.generationHistory)) return false;
    settings.generationHistory = [];
    const previous = settings.lastStructuredResult;
    const text = typeof settings.lastResult === 'string' ? settings.lastResult.trim() : '';
    if (validResult(previous) || text) {
        const result = validResult(previous) ? previous : null;
        const record = makeRecord(result, '', settings.lastOutputFormat, settings.lastSelectedCandidateIndex);
        if (!result) record.text = text;
        settings.generationHistory.push(record);
    }
    settings.activeHistoryId = settings.generationHistory[0]?.id ?? null;
    delete settings.lastStructuredResult;
    delete settings.lastSelectedCandidateIndex;
    delete settings.lastResult;
    return true;
}

export function addHistoryResult(settings, result, character) {
    if (!validResult(result)) return;
    const record = makeRecord(result, character, settings.lastOutputFormat);
    record.createdAt ||= new Date().toISOString();
    settings.generationHistory.unshift(record);
    settings.generationHistory.splice(HISTORY_LIMIT);
    settings.activeHistoryId = record.id;
}

export function currentHistoryRecord(settings) {
    return settings.generationHistory.find(item => item.id === settings.activeHistoryId)
        ?? settings.generationHistory[0];
}

export function selectHistoryRecord(settings, id) {
    const record = settings.generationHistory.find(item => item.id === id);
    if (record) {
        settings.activeHistoryId = id;
        settings.lastOutputFormat = record.format;
    }
    return record;
}

export function removeHistoryRecords(settings, id) {
    if (id === null) settings.generationHistory = [];
    else settings.generationHistory = settings.generationHistory.filter(item => item.id !== id);
    const current = currentHistoryRecord(settings);
    if (current) selectHistoryRecord(settings, current.id);
    else settings.activeHistoryId = null;
    return current;
}

export function historyName(record) {
    return record.result?.candidates[record.index]?.name || (record.text ? '旧版文本' : '未命名人设');
}

export function matchHistory(record, query) {
    const term = query.trim().toLocaleLowerCase();
    if (!term) return true;
    const names = record.result?.candidates.flatMap(candidate => [candidate.name, ...(candidate.aliases || [])]) || [];
    return [record.character, record.text, ...names].some(value => String(value || '').toLocaleLowerCase().includes(term));
}
