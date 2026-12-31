import {cases,analyze} from './lab.mjs';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

export function card(id) {
    const c = cases[id];
    const a = analyze(id);
    const example = a.paths.find(p => p.witness && p.witness.length === a.witness.length);
    const mismatch = example.trace.find(step => step.bad);
    const control = a.paths.find(p => !p.witness);
    return [
        '# '+c.name+' · '+c.key,'',c.hint,'',
        'Replay the shortest failing prefix in this finite model. '+a.witness.join(' → ')+'.',
        'Observed '+mismatch.actual+'. Expected '+mismatch.expected+'.',
        control ? 'A clean order is '+control.order.join(' → ')+'.' : 'Every allowed order violates this invariant.',
        '',c.note,'',
        'Evidence scope','',
        'The injected fault violates '+a.failures+' of '+a.paths.length+' allowed orders. The guarded reducer violates '+a.guardedFailures+'.',
        a.verdict==='UNKNOWN' ? 'With only the declared order constraints, record UNKNOWN for an individual run. Collect a completion sequence before attributing a defect.' : 'The declared order fixes this outcome in the faulty model.',
        'Counts describe enumerated schedules. They carry no frequency estimate. This is a synthetic example.',
        '', 'Run '+String.fromCharCode(96)+'node src/demo.mjs '+id+String.fromCharCode(96)+' to compare every step against the history oracle.',
        '',
    ].join('\n');
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
    for (const id of Object.keys(cases)) {
        const file = resolve('knowledge',id,'SKILL.md');
        if (process.argv.includes('--check')) {
            if (readFileSync(file,'utf8')!==card(id)) throw Error('Stale card '+id);
        } else {
            mkdirSync(dirname(file),{recursive:true});
            writeFileSync(file,card(id));
        }
    }
}
