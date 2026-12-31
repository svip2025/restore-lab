import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {schedules,analyze,cases,apply,oracle} from '../src/lab.mjs';
import {card} from '../src/cards.mjs';

const totals = {
    rollback:[2,1,['cloud','cache']], absent:[2,1,['cloud','miss']],
    revisit:[4,2,['away','back','old']], draft:[3,1,['edit','refresh']],
    clear:[1,1,['cache','clear']],
};

for (const [name,[n,bad,witness]] of Object.entries(totals)) {
    test(name+' / exhaustive prefix counts and minimal witness',()=>{
        const s=analyze(name);
        assert.equal(s.paths.length,n);
        assert.equal(s.failures,bad);
        assert.equal(s.guardedFailures,0);
        assert.equal(s.verdict,n===bad?'FAIL':'UNKNOWN');
        assert.deepEqual(s.witness,witness);
        assert.equal(new Set(s.paths.map(p=>p.order.join(','))).size,n);
        for (const path of s.paths) {
            for (const [x,y] of cases[name].edges) assert.ok(path.order.indexOf(x)<path.order.indexOf(y));
            assert.ok(!path.trace.slice(0,witness.length-1).some(s=>s.bad));
            assert.ok(path.guarded.every(s=>s.actual===s.expected));
        }
    });
    test(name+' / shipped evidence agrees with execution',()=>{
        const source=readFileSync(new URL('../knowledge/'+name+'/SKILL.md',import.meta.url),'utf8');
        assert.equal(source,card(name));
    });
}

test('ordered evidence resolves an otherwise ambiguous observation both ways',()=>{
    assert.equal(analyze('rollback',[['cloud','cache']]).verdict,'FAIL');
    assert.equal(analyze('rollback',[['cache','cloud']]).verdict,'CLEAR');
    assert.equal(analyze('revisit',[['old','back']]).verdict,'CLEAR');
    assert.equal(analyze('revisit',[['fresh','old']]).verdict,'FAIL');
});
test('a cache miss is distinct from a versioned deletion',()=>{
    const start={scope:'A',epoch:0,rev:1,value:'pine',draft:false};
    assert.equal(apply(start,cases.absent.events.miss),start);
    assert.deepEqual(apply(start,cases.clear.events.clear),{...start,rev:2,value:''});
});
test('late previous-visit revision cannot outrank a new visit',()=>{
    const {away,back,old,fresh}=cases.revisit.events;
    assert.deepEqual(oracle([away,back,fresh,old]),{scope:'A',epoch:2,rev:1,value:'fir',draft:false});
});
test('a passing final assertion alone misses transient loss',()=>{
    const p=analyze('draft').paths.find(p=>p.witness);
    assert.deepEqual(p.trace.map(step=>step.bad),[false,true,false]);
    assert.equal(p.trace[1].actual,'A@0 · r2 · cedar');
    assert.equal(p.trace[1].expected,'A@0 · r2 · cedar +ink*');
});
test('no accidental clean verdict for bad evidence',()=>{
    assert.throws(()=>analyze('bogus'),/Unknown/);
    assert.throws(()=>analyze('revisit',[['fresh','back']]),/cycle/);
    assert.throws(()=>analyze('absent',[['typo','miss']]),/Unknown/);
    assert.throws(()=>schedules(['x','x'],[]),/unique/);
    assert.throws(()=>schedules(Array.from('abcdefghi'),[]),/1–8/);
    assert.throws(()=>schedules([],[]),/1–8/);
});
test('incomparable, transitively constrained and repeated edges',()=>{
    assert.equal(schedules(['a','b','c','d'],[]).length,24);
    assert.deepEqual(schedules(['z','x','y'],[['x','y'],['x','y'],['y','z']]),[['x','y','z']]);
});
