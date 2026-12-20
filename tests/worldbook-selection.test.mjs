import assert from 'node:assert/strict';
import {
    WORLD_ENTRY_MODE_ALL,
    WORLD_ENTRY_MODE_CUSTOM,
    canonicalWorldInfoName,
    compactWorldEntrySelection,
    comparableWorldInfoName,
    createWorldEntryId,
    displayWorldInfoName,
    embeddedBookSourceKey,
    extractWorldBookEntries,
    groupWorldEntryPages,
    migrateWorldEntrySelectionKeys,
    normalizeWorldInfoIds,
    normalizeWorldBookPayload,
    normalizeWorldEntrySelections,
    preferredWorldInfoId,
    selectedWorldEntries,
    uniqueWorldInfoIds,
    worldBookSignature,
    worldBookSourceKey,
    worldInfoRecordAliases,
} from '../worldbook-selection.js';

assert.deepEqual(normalizeWorldEntrySelections(null), {});
assert.deepEqual(normalizeWorldEntrySelections({
    'world:学院': { mode: 'custom', ids: ['entry:1', 'entry:1', '', 2] },
    'world:城市': { mode: 'unknown', ids: 'bad' },
    empty: null,
}), {
    'world:学院': { mode: WORLD_ENTRY_MODE_CUSTOM, strategy: 'include', ids: ['entry:1', '2'] },
    'world:城市': { mode: WORLD_ENTRY_MODE_ALL, strategy: 'include', ids: [] },
});

assert.equal(worldBookSourceKey('学院'), 'world:学院');
assert.equal(worldBookSourceKey('✨谢怀璧2🐸 '), 'world:✨谢怀璧2🐸 ');
assert.equal(embeddedBookSourceKey('card.png'), 'embedded:card.png');
assert.equal(createWorldEntryId({ uid: 42 }, '5', 5), 'entry:42');
assert.equal(createWorldEntryId({}, '5', 5), 'entry:5');

const spacedWorldInfoId = '✨谢怀璧2🐸 ';
const spacedWorldInfoRecord = { file_id: spacedWorldInfoId, name: spacedWorldInfoId };
assert.deepEqual(normalizeWorldInfoIds(spacedWorldInfoId), [spacedWorldInfoId]);
assert.deepEqual(uniqueWorldInfoIds([spacedWorldInfoId, spacedWorldInfoId]), [spacedWorldInfoId]);
assert.equal(preferredWorldInfoId(spacedWorldInfoRecord), spacedWorldInfoId);
assert.deepEqual(worldInfoRecordAliases(spacedWorldInfoRecord), [spacedWorldInfoId]);
assert.equal(canonicalWorldInfoName('✨谢怀璧2🐸', [spacedWorldInfoRecord]), spacedWorldInfoId);
assert.equal(canonicalWorldInfoName(spacedWorldInfoId, [spacedWorldInfoRecord]), spacedWorldInfoId);
assert.equal(comparableWorldInfoName(spacedWorldInfoId), comparableWorldInfoName('✨谢怀璧2🐸'));
assert.equal(displayWorldInfoName(spacedWorldInfoId), '✨谢怀璧2🐸');
const whitespaceCollisionRecords = [
    { file_id: '同名', name: '同名' },
    { file_id: '同名 ', name: '同名' },
];
assert.equal(canonicalWorldInfoName('同名', whitespaceCollisionRecords), '同名');
assert.equal(canonicalWorldInfoName('同名 ', whitespaceCollisionRecords), '同名 ');
assert.deepEqual(normalizeWorldEntrySelections({
    [worldBookSourceKey(spacedWorldInfoId)]: { mode: 'custom', ids: ['entry:1'] },
}), {
    [worldBookSourceKey(spacedWorldInfoId)]: {
        mode: WORLD_ENTRY_MODE_CUSTOM,
        strategy: 'include',
        ids: ['entry:1'],
    },
});

const legacySelection = {
    'world:✨谢怀璧2🐸': { mode: 'custom', ids: ['entry:1'] },
};
const migratedSelection = migrateWorldEntrySelectionKeys(legacySelection, [spacedWorldInfoId]);
assert.equal(migratedSelection.changed, true);
assert.equal(migratedSelection.selections['world:✨谢怀璧2🐸'], undefined);
assert.deepEqual(migratedSelection.selections[worldBookSourceKey(spacedWorldInfoId)]?.ids, ['entry:1']);

const ambiguousSelection = migrateWorldEntrySelectionKeys(legacySelection, [
    '✨谢怀璧2🐸',
    spacedWorldInfoId,
]);
assert.equal(ambiguousSelection.changed, false);
assert.deepEqual(ambiguousSelection.selections, normalizeWorldEntrySelections(legacySelection));

const standardBook = {
    entries: {
        4: { uid: 4, key: ['学院'], comment: '学院', content: '学院正文', disable: false },
        5: { uid: 5, key: ['隐藏'], content: '禁用正文', disable: true },
    },
};
assert.equal(normalizeWorldBookPayload(standardBook), standardBook);
assert.deepEqual(extractWorldBookEntries(standardBook, '世界书'), [
    {
        source: '世界书',
        sourceKey: 'world:世界书',
        entryId: 'entry:4',
        index: 0,
        comment: '学院',
        keys: ['学院'],
        content: '学院正文',
        constant: false,
        order: 0,
        enabled: true,
    },
    {
        source: '世界书',
        sourceKey: 'world:世界书',
        entryId: 'entry:5',
        index: 1,
        comment: '',
        keys: ['隐藏'],
        content: '禁用正文',
        constant: false,
        order: 0,
        enabled: false,
    },
]);
assert.equal(
    extractWorldBookEntries({ data: { result: standardBook } }, '包装世界书').length,
    2,
);
assert.equal(
    extractWorldBookEntries(JSON.stringify({ data: standardBook }), 'JSON 世界书').length,
    2,
);
assert.equal(
    extractWorldBookEntries({ entries: {}, data: { result: standardBook } }, '空壳包装世界书').length,
    2,
);
assert.equal(
    extractWorldBookEntries({ entries: JSON.stringify(standardBook.entries) }, '字符串条目世界书').length,
    2,
);
assert.equal(
    extractWorldBookEntries({ entries: { 1: '纯文本条目' } }, '纯文本世界书')[0].content,
    '纯文本条目',
);
assert.deepEqual(extractWorldBookEntries({
    character_book: {
        entries: [{
            id: 9,
            keys: '人物',
            secondary_keys: ['关系'],
            title: '卡内条目',
            text: '卡内正文',
            enabled: true,
            always_active: true,
            insertion_order: 12,
        }],
    },
}, '卡内世界书', 'embedded:card'), [{
    source: '卡内世界书',
    sourceKey: 'embedded:card',
    entryId: 'entry:9',
    index: 0,
    comment: '卡内条目',
    keys: ['人物', '关系'],
    content: '卡内正文',
    constant: true,
    order: 12,
    enabled: true,
}]);

const entries = [
    { entryId: 'entry:1', content: '一' },
    { entryId: 'entry:2', content: '二' },
];
assert.deepEqual(selectedWorldEntries(entries, 'world:学院', {}), entries);
assert.deepEqual(selectedWorldEntries(entries, 'world:学院', {
    'world:学院': { mode: WORLD_ENTRY_MODE_CUSTOM, ids: ['entry:2'] },
}), [entries[1]]);
assert.deepEqual(selectedWorldEntries(entries, 'world:学院', {
    'world:学院': { mode: WORLD_ENTRY_MODE_CUSTOM, strategy: 'exclude', ids: ['entry:1'] },
}), [entries[1]]);
assert.deepEqual(compactWorldEntrySelection(entries, new Set(['entry:2'])), {
    mode: WORLD_ENTRY_MODE_CUSTOM,
    strategy: 'include',
    ids: ['entry:2'],
});
assert.deepEqual(compactWorldEntrySelection(entries, new Set(entries.map(entry => entry.entryId))), {
    mode: WORLD_ENTRY_MODE_ALL,
    strategy: 'include',
    ids: [],
});
const manyEntries = [1, 2, 3, 4].map(id => ({ entryId: `entry:${id}` }));
assert.deepEqual(compactWorldEntrySelection(manyEntries, new Set(['entry:1', 'entry:2', 'entry:3'])), {
    mode: WORLD_ENTRY_MODE_CUSTOM,
    strategy: 'exclude',
    ids: ['entry:4'],
});
const mixedEntries = [
    { entryId: 'entry:on', enabled: true },
    { entryId: 'entry:off', enabled: false },
];
assert.deepEqual(selectedWorldEntries(mixedEntries, 'world:混合', {}), [mixedEntries[0]]);
assert.deepEqual(compactWorldEntrySelection(mixedEntries, new Set(['entry:on'])), {
    mode: WORLD_ENTRY_MODE_ALL,
    strategy: 'include',
    ids: [],
});
const selectDisabled = compactWorldEntrySelection(mixedEntries, new Set(['entry:on', 'entry:off']));
assert.equal(selectDisabled.mode, WORLD_ENTRY_MODE_CUSTOM);
assert.deepEqual(selectedWorldEntries(mixedEntries, 'world:混合', {
    'world:混合': selectDisabled,
}), mixedEntries);

console.log('worldbook selection logic ok');

const embeddedCopy = { entries: [
    { id: 1, name: '街区', keys: ['东区', '市场'], content: '第一行\r\n第二行', enabled: true },
    { id: 2, name: '人物', content: '旧书店店主', enabled: false },
] };
const externalCopy = { entries: {
    14: { uid: 14, comment: '人物', content: '旧书店店主', disable: true },
    72: { uid: 72, comment: '街区', key: ['市场', '东区'], content: '第一行\n第二行' },
} };
const signatureOf = book => worldBookSignature(extractWorldBookEntries(book, '测试'));
assert.equal(signatureOf(embeddedCopy), signatureOf(externalCopy));
externalCopy.entries[14].disable = false;
assert.notEqual(signatureOf(embeddedCopy), signatureOf(externalCopy));
externalCopy.entries[14].disable = true;
externalCopy.entries[72].content += '更新';
assert.notEqual(signatureOf(embeddedCopy), signatureOf(externalCopy));
assert.equal(signatureOf({ entries: [] }), '');

// A long first book must not displace later books or limit the selection scope.
const bookRecords = (key, size) => {
    const source = { key, label: '同名世界书' };
    return Array.from({ length: size }, (_, index) => ({
        source, entry: { entryId: String(index) }, selected: true,
    }));
};
const records = [...bookRecords('world:A', 1000), ...bookRecords('embedded:B', 102)];
const pages = new Map([['world:A', 3], ['embedded:B', 2]]);
const folds = new Set(['world:A']);
const grouped = groupWorldEntryPages(records, folds, pages, 50);
assert.deepEqual(grouped.map(g => [g.source.key, g.folded, g.pageCount, g.entries.length]), [
    ['world:A', true, 20, 0], ['embedded:B', false, 3, 50],
]);
assert.equal(grouped[1].entries[0].entry.entryId, '50');
assert.equal(records.filter(r => r.selected).length, 1102);
const unfolded = groupWorldEntryPages(records, new Set(), pages, 50);
assert.equal(unfolded[0].entries[0].entry.entryId, '100');
assert.deepEqual(unfolded[1], grouped[1]);
const narrowed = groupWorldEntryPages(records.slice(0, 51), new Set(), pages, 50);
assert.equal(narrowed[0].page, 2);
assert.equal(narrowed[0].entries.length, 1);
assert.deepEqual(groupWorldEntryPages([], folds, pages, 50), []);
