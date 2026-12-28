'use strict';
const assert = require('assert');
const { unisciSet } = require('../js/tice-materiali-merge.js');

let ok = 0;
function prova(nome, fn) {
    fn();
    console.log('  ✓ ' + nome);
    ok++;
}

prova('nuovi item aggiunti in parallelo da due persone: entrambi mantenuti', () => {
    const remoto = {
        id: 's1', name: 'Animali', category: 'Aula 1',
        items: [{ id: 'i1', label: 'Cane', url: 'u1' }, { id: 'i2', label: 'Gatto', url: 'u2' }]
    };
    const locale = {
        id: 's1', name: 'Animali', category: 'Aula 1',
        items: [{ id: 'i1', label: 'Cane', url: 'u1' }, { id: 'i3', label: 'Mucca', url: 'u3' }]
    };
    const f = unisciSet(remoto, locale);
    assert.deepStrictEqual(f.items.map(x => x.id), ['i1', 'i2', 'i3']);
});

prova('nuove varianti aggiunte in parallelo con nomi diversi: rimappate e mantenute entrambe', () => {
    const remoto = {
        id: 's1', name: 'Oggetti', variantNames: ['Cartoon'],
        items: [{ id: 'i1', label: 'Palla', url: 'base', variantUrls: { 1: 'rem-cartoon' }, variantMaskedUrls: { 1: 'rem-cartoon-m' } }]
    };
    const locale = {
        id: 's1', name: 'Oggetti', variantNames: ['Realistico'],
        items: [{ id: 'i1', label: 'Palla', url: 'base', variantUrls: { 1: 'loc-real' }, variantMaskedUrls: { 1: 'loc-real-m' } }]
    };
    const f = unisciSet(remoto, locale);
    assert.deepStrictEqual(f.variantNames, ['Cartoon', 'Realistico']);
    assert.strictEqual(f.items[0].variantUrls['1'], 'rem-cartoon');
    assert.strictEqual(f.items[0].variantUrls['2'], 'loc-real');
    assert.strictEqual(f.items[0].variantMaskedUrls['1'], 'rem-cartoon-m');
    assert.strictEqual(f.items[0].variantMaskedUrls['2'], 'loc-real-m');
});

prova('foto e scontorni aggiunti su item diversi in parallelo: entrambi preservati', () => {
    const remoto = {
        id: 's1', name: 'Frutta',
        items: [
            { id: 'i1', label: 'Mela', url: 'mela-rem', maskedUrl: 'mela-mask-rem' },
            { id: 'i2', label: 'Pera', url: '' }
        ]
    };
    const locale = {
        id: 's1', name: 'Frutta',
        items: [
            { id: 'i1', label: 'Mela', url: '' },
            { id: 'i2', label: 'Pera', url: 'pera-loc', maskedUrl: 'pera-mask-loc' }
        ]
    };
    const f = unisciSet(remoto, locale);
    assert.strictEqual(f.items[0].url, 'mela-rem');
    assert.strictEqual(f.items[0].maskedUrl, 'mela-mask-rem');
    assert.strictEqual(f.items[1].url, 'pera-loc');
    assert.strictEqual(f.items[1].maskedUrl, 'pera-mask-loc');
});

prova('unione deduplicata di tags e modes', () => {
    const remoto = { id: 's1', name: 'Mix', tags: ['Animali', 'Casa'], modes: ['tact', 'tombola'], items: [] };
    const locale = { id: 's1', name: 'Mix', tags: ['animali', 'Verbi'], modes: ['tombola', 'memory'], items: [] };
    const f = unisciSet(remoto, locale);
    assert.deepStrictEqual(f.tags, ['Animali', 'Casa', 'Verbi']);
    assert.deepStrictEqual(f.modes, ['tact', 'tombola', 'memory']);
});

prova('match legacy senza id distingue ruolo soggetto/complemento (Chi fa cosa)', () => {
    const remoto = {
        id: 's1', name: 'Chi fa cosa',
        items: [
            { label: 'Bere', ruolo: 'complemento', url: 'rem-comp' },
            { label: 'Nonno', ruolo: 'soggetto', url: 'rem-sogg' }
        ]
    };
    const locale = {
        id: 's1', name: 'Chi fa cosa',
        items: [
            { label: 'Bere', ruolo: 'soggetto', url: 'loc-sogg' },
            { label: 'nonno', ruolo: 'soggetto', maskedUrl: 'loc-sogg-mask' }
        ]
    };
    const f = unisciSet(remoto, locale);
    assert.strictEqual(f.items.length, 3);
    assert.strictEqual(f.items[1].url, 'rem-sogg');
    assert.strictEqual(f.items[1].maskedUrl, 'loc-sogg-mask');
    assert.strictEqual(f.items[2].ruolo, 'soggetto');
    assert.strictEqual(f.items[2].url, 'loc-sogg');
});

prova('folder e category restano separati durante la fusione', () => {
    const remoto = { id: 's1', name: 'Animali', category: 'Animali', folder: 'Aula 1', items: [{ id: 'i1', label: 'Cane', url: 'u1' }] };
    const locale = { id: 's1', name: 'Animali', category: 'Animali', folder: 'Aula 2', items: [{ id: 'i1', label: 'Cane', url: 'u1' }, { id: 'i2', label: 'Gatto', url: 'u2' }] };
    const f = unisciSet(remoto, locale);
    assert.strictEqual(f.category, 'Animali');
    assert.strictEqual(f.folder, 'Aula 2');
    assert.strictEqual(f.items.length, 2);

    const rimosso = unisciSet(remoto, { id: 's1', name: 'Animali', category: 'Animali', folder: '', items: [] });
    assert.strictEqual(rimosso.folder, undefined);
});

prova('caso nullo: ritorna copia dell altro set', () => {
    const a = { id: 's1', name: 'Solo', items: [{ id: '1', label: 'A', url: 'u' }] };
    assert.deepStrictEqual(unisciSet(null, a), a);
    assert.deepStrictEqual(unisciSet(a, null), a);
});

prova('set eliminati: non si riscaricano e si riconoscono quelli spariti dal centro', () => {
    const { daScaricare, rimossiDalCentro } = require('../js/tice-materiali-merge.js');
    const rem = { a: { versione: 2 }, b: { versione: 1 }, c: { versione: 1 } }, loc = [{ id: '1', centro: { id: 'a', versione: 1 } }, { id: '2', centro: { id: 'z', versione: 3 } }, { id: '3' }];
    assert.deepStrictEqual(daScaricare(rem, loc, new Set(['b'])), ['a', 'c']);
    assert.deepStrictEqual(daScaricare(rem, loc, new Set(), (s) => s.id === '1'), ['b', 'c']);
    assert.deepStrictEqual(rimossiDalCentro(rem, loc, new Set()).map((s) => s.id), ['2']);
    assert.deepStrictEqual(rimossiDalCentro(rem, loc, new Set(['z'])), []);
    assert.deepStrictEqual(rimossiDalCentro({}, loc, new Set()), [], 'indice vuoto: non si propone niente');
});

console.log(`\n${ok} prove superate, 0 fallite`);
