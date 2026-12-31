import {cases, analyze} from './lab.mjs';
const [slug,...pairs] = process.argv.slice(2);
if (!slug && pairs.length) throw Error('Give a case before any ordering constraints.');
for (const key of slug ? [slug] : Object.keys(cases)) {
    const result = analyze(key,pairs.map(edge=>edge.split(':')));
    const line = result.witness?.join(' → ') ?? 'none';
    console.log(key, result.verdict, result.failures+'/'+result.paths.length, 'violating orders, guarded',result.guardedFailures,'· shortest witness',line);
    if (slug) for (const path of result.paths) {
        console.log(path.order.join(' → '));
        for (const step of path.trace) console.log(step.bad?'  !':'  ·', step.actual, '| expected', step.expected);
    }
}
