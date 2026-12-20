import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    addHistoryResult, currentHistoryRecord, historyName, initializeHistory, matchHistory,
    removeHistoryRecords, selectHistoryRecord, HISTORY_LIMIT,
} from '../generation-history.js';
import { renderStructuredResult } from '../persona-data.js';

function persona(name, mode = 'random') {
    return {
        createdAt: '2026-08-30T00:00:00Z',
        candidates: [{ name, aliases: ['昵称'] }, { name: '备选名', aliases: [] }],
        profile: { 基本身份: { 职业: '摄影师' } },
        options: { mode },
        ...(mode === 'refine' ? { comparison: { sourceText: '优化前', changeLog: [] } } : {}),
    };
}

test('migrates the previous persona once, including its selected name and format', () => {
    const settings = { lastStructuredResult: persona('旧名'), lastSelectedCandidateIndex: 1, lastOutputFormat: 'yaml' };
    assert.equal(initializeHistory(settings), true);
    assert.equal(initializeHistory(settings), false);
    assert.equal(settings.generationHistory.length, 1);
    const record = currentHistoryRecord(settings);
    assert.equal(historyName(record), '备选名');
    assert.equal(record.format, 'yaml');
    assert.equal(record.createdAt, '2026-08-30T00:00:00Z');
    assert.equal(settings.lastStructuredResult, undefined);
    removeHistoryRecords(settings, null);
    initializeHistory(settings);
    assert.equal(currentHistoryRecord(settings), undefined);
});

test('preserves plain text legacy results without fabricating a persona', () => {
    const settings = { lastResult: '上次正文' };
    initializeHistory(settings);
    assert.equal(currentHistoryRecord(settings).text, '上次正文');
    assert.equal(currentHistoryRecord(settings).result, null);
    assert.equal(matchHistory(currentHistoryRecord(settings), '正文'), true);
});

test('restores earlier versions with candidate selection, comparisons and format after reload', () => {
    const settings = { lastOutputFormat: 'yaml' };
    initializeHistory(settings);
    addHistoryResult(settings, persona('同名', 'refine'), 'Alice');
    const first = currentHistoryRecord(settings);
    first.index = 1;
    settings.lastOutputFormat = 'natural';
    addHistoryResult(settings, persona('同名', 'directed'), '另一角色');
    const restored = JSON.parse(JSON.stringify(settings));
    const newest = currentHistoryRecord(restored);
    assert.notEqual(newest.id, first.id);
    const record = selectHistoryRecord(restored, first.id);
    assert.equal(record.result.comparison.sourceText, '优化前');
    assert.equal(restored.lastOutputFormat, 'yaml');
    assert.match(renderStructuredResult(record.result, record.index, record.format), /备选名/);
    assert.equal(restored.generationHistory[0].id, newest.id);
    for (const term of ['同名', '备选名', '昵称', ' aLIce ']) assert.ok(matchHistory(record, term));
    assert.equal(matchHistory(record, '另一角色'), false);
    assert.equal(removeHistoryRecords(restored, record.id).id, newest.id);
    assert.equal(restored.lastOutputFormat, 'natural');
    assert.equal(removeHistoryRecords(restored, newest.id), undefined);
});

test('keeps the newest 50 valid results without retaining unrelated settings', () => {
    const settings = { independentApi: { key: 'sensitive' } };
    initializeHistory(settings);
    for (let i = 0; i < HISTORY_LIMIT + 3; i++) addHistoryResult(settings, persona(String(i)), '角色');
    addHistoryResult(settings, null);
    addHistoryResult(settings, { candidates: [] });
    assert.equal(settings.generationHistory.length, 50);
    assert.equal(historyName(settings.generationHistory.at(-1)), '3');
    assert.equal(historyName(currentHistoryRecord(settings)), '52');
    assert.ok(!JSON.stringify(settings.generationHistory).includes('sensitive'));
});
