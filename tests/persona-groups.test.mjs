import test from 'node:test';
import assert from 'node:assert/strict';
import { filterPersonas, updateMembership, recordRecent, forgetPersona } from '../persona-groups.js';

function fixture() {
    return {
        groups: [
            { id: 'a', name: '古风', members: ['01.png', '03.png'] },
            { id: 'b', name: '现代', members: ['01.png'] },
        ],
        favorites: ['02.png', '01.png'],
        recent: [],
    };
}

test('group filters intersect native search results and keep avatar IDs distinct', () => {
    const library = fixture();
    const results = ['03.png', '02.png', '04.png'];
    assert.deepEqual(filterPersonas(results, library, 'all'), results);
    assert.deepEqual(filterPersonas(results, library, 'favorites'), ['02.png']);
    assert.deepEqual(filterPersonas(results, library, 'ungrouped'), ['02.png', '04.png']);
    library.groups[0].name = '改名后';
    assert.deepEqual(filterPersonas(results, library, 'a'), ['03.png']);
    assert.deepEqual(filterPersonas(results, library, 'b'), []);
});

test('batch edits keep mixed groups intact, avoid duplicates and allow removal', () => {
    const { groups } = fixture();
    const ids = ['01.png', '02.png'];
    updateMembership(groups, ids, new Map([['b', true]]));
    assert.deepEqual(groups[0].members, ['01.png', '03.png']);
    assert.deepEqual(groups[1].members, ids);
    updateMembership(groups, ids, new Map([['a', false], ['b', true]]));
    assert.deepEqual(groups[0].members, ['03.png']);
    assert.deepEqual(groups[1].members, ids);
});

test('new U can join multiple groups and membership survives settings serialization', () => {
    const library = fixture();
    updateMembership(library.groups, ['new.png'], new Map([['a', true], ['b', true]]));
    const restored = JSON.parse(JSON.stringify(library));
    restored.groups.splice(0, 1);
    assert.deepEqual(filterPersonas(['new.png'], restored, 'b'), ['new.png']);
    assert.deepEqual(filterPersonas(['03.png'], restored, 'ungrouped'), ['03.png']);
});

test('recent usage is bounded and deletion removes all references to an avatar', () => {
    const library = fixture();
    for (let n = 0; n < 25; n++) recordRecent(library, n + '.png');
    recordRecent(library, '01.png');
    assert.equal(recordRecent(library, '01.png'), false);
    assert.equal(library.recent.length, 20);
    assert.equal(library.recent[0], '01.png');
    assert.equal(library.recent.includes('0.png'), false);
    forgetPersona(library, '01.png');
    assert.deepEqual(library.favorites, ['02.png']);
    assert.equal(library.recent.includes('01.png'), false);
    assert.deepEqual(library.groups.map(g => g.members), [['03.png'], []]);
});
