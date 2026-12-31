import { readFileSync, writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { cases, analyze } from './lab.mjs';

const data = ['draft', 'rollback', 'absent', 'revisit', 'clear'].map(slug => ({
    ...cases[slug], ...analyze(slug)
}));
const file = 'Restore-Lab.html';
const view = readFileSync(new URL('./view.html',import.meta.url), 'utf8');
const html = view.replace('/*MODEL*/null', () => JSON.stringify(data).replaceAll('<','\\u003c'));
if (process.argv[2] === '--check') {
    assert.equal(readFileSync(file,'utf8'), html, 'Refresh the demo with node src/render.mjs');
    console.log('Interactive demo matches model');
} else {
    writeFileSync(file, html);
}
