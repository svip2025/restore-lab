// The scheduler operates on event IDs. Distinct orders have no probability weights.
export function schedules(ids, edges) {
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 8 ||
        new Set(ids).size !== ids.length || ids.some(id => typeof id !== 'string' || !id)) {
        throw Error('Expected 1–8 unique event names');
    }
    const before = new Map(ids.map(id => [id, new Set()]));
    for (const edge of edges) {
        if (!Array.isArray(edge) || edge.length !== 2 || !edge.every(x => before.has(x))) {
            throw Error('Unknown precedence edge');
        }
        before.get(edge[1]).add(edge[0]);
    }
    const orders = [];
    function visit(path) {
        if (path.length === ids.length) orders.push(path);
        for (const id of ids) {
            if (!path.includes(id) && [...before.get(id)].every(parent => path.includes(parent))) {
                visit([...path, id]);
            }
        }
    }
    visit([]);
    if (!orders.length) throw Error('Contradictory observations form a cycle');
    return orders;
}

const snap = (rev, value, epoch = 0) => ({kind:'read', rev, value, epoch, scope:'A'});
const switchTo = scope => ({kind:'switch', scope});
const miss = {kind:'miss', epoch:0, scope:'A'};

export const cases = {
    rollback: {
        name: 'Revision rollback', key: 'REVISION-FLOOR',
        hint: 'A late local snapshot can replace a fresher remote result.',
        events: {cloud:snap(7, 'cedar'), cache:snap(2, 'pine')}, edges: [],
        faulty: 'arrival',
        note: 'Record the revision with the payload in one commit. Compare revisions only within the same scope and generation. A newer arrival can carry an older revision.',
    },
    absent: {
        name: 'Absent cache', key: 'EMPTY-MISS',
        hint: 'A cache miss can erase a result that is already visible.',
        events: {cloud:snap(7, 'cedar'), miss}, edges: [],
        faulty: 'erase',
        note: 'A missing local record carries no deletion authority. Distinguish a miss from a versioned empty snapshot. Record which source emitted the empty view.',
    },
    revisit: {
        name: 'Revisit epoch', key: 'ABA-FENCE',
        hint: 'A previous visit to A still has a completion in flight.',
        events: {away:switchTo('B'), back:switchTo('A'), old:snap(90, 'pine'), fresh:snap(1,'fir',2)},
        edges: [['away','back'],['back','fresh']], faulty: 'nameOnly',
        note: 'Issue a distinct generation token on each mount. A name-only check lets a previous visit to A overwrite a fresh view after A → B → A. Revisions can restart across generations. Capture the token before awaiting the read.',
    },
    draft: {
        name: 'Pending overlay', key: 'DRAFT-GUARD',
        hint: 'An acknowledgement can hide a transient lost edit.',
        events: {edit:{kind:'edit'}, refresh:snap(2, 'cedar'), ack:{...snap(3,'cedar+ink'),kind:'ack'}},
        edges: [['edit','ack']], faulty:'dropDraft',
        note: 'Keep the unacknowledged edit separate from the server base. Remove it when the matching acknowledgement arrives. Compare every visible prefix because the final acknowledged value can hide an earlier flicker.',
    },
    clear: {
        name: 'Authoritative empty list', key: 'EMPTY-SNAPSHOT',
        hint: 'A valid newer snapshot intentionally removes all rows.',
        events: {cache:snap(1,'pine'), clear:snap(2,'')},
        edges: [['cache','clear']], faulty:'skipEmpty',
        note: 'A successful empty list at a higher revision is a real observation. Dropping every empty value as a cache miss resurrects deleted rows. Test this alongside the absent cache case.',
    },
};

const initial = () => ({scope:'A', epoch:0, rev:0, value:'', draft:false});

export function apply(state, event, mode = 'guarded') {
    if (event.kind === 'switch') return {...initial(), scope:event.scope, epoch:state.epoch+1};
    if (event.kind === 'edit') return {...state,draft:true};
    if (event.scope !== state.scope) return state;
    if (mode !== 'nameOnly' && event.epoch !== state.epoch) return state;
    if (event.kind === 'miss') return mode === 'erase' ? {...state,value:''} : state;
    if (mode === 'skipEmpty' && event.value === '') return state;
    if (mode !== 'arrival' && event.rev < state.rev) return state;
    return {...state, rev:event.rev, value:event.value,
        draft:state.draft && event.kind !== 'ack' && mode !== 'dropDraft'};
}

// Independent history oracle. Recompute the selected snapshot from all evidence
// in the active visit, without calling the reducer or reusing its state.
export function oracle(prefix) {
    const visits = prefix.filter(e => e.kind === 'switch');
    const scope = visits.at(-1)?.scope ?? 'A';
    const relevant = prefix.filter(e => e.epoch === visits.length && e.scope === scope &&
        (e.kind === 'read' || e.kind === 'ack'));
    const best = relevant.sort((a,b) => b.rev - a.rev)[0];
    const local = prefix.slice(prefix.findLastIndex(e => e.kind === 'switch') + 1);
    return {scope,epoch:visits.length,rev:best?.rev ?? 0,value:best?.value ?? '',
        draft:local.some(e => e.kind === 'edit') && !local.some(e => e.kind === 'ack')};
}

export function display(state) {
    return state.scope+'@'+state.epoch+' · r'+state.rev+' · '+(state.value||'∅')+(state.draft ? ' +ink*' : '');
}

export function replay(spec, order, mode) {
    let state = initial();
    const history = [];
    return order.map(id => {
        const event = spec.events[id];
        history.push(event);
        state = apply(state,event,mode);
        const expected = oracle(history);
        const bad = Object.keys(expected).some(field => expected[field] !== state[field]);
        return {id,actual:display(state),expected:display(expected),bad};
    });
}

export function analyze(slug, extra = []) {
    if (!Object.hasOwn(cases,slug)) throw Error('Unknown case');
    const spec = cases[slug];
    const paths = schedules(Object.keys(spec.events),[...spec.edges,...extra]).map(order => {
        const trace = replay(spec,order,spec.faulty);
        const first = trace.findIndex(x => x.bad);
        const guarded = replay(spec,order,'guarded');
        return {order,trace,guarded,witness:first<0 ? null : order.slice(0,first+1)};
    });
    const failures = paths.filter(p => p.witness);
    const witness = failures.map(p=>p.witness).sort((a,b)=>a.length-b.length)[0] ?? null;
    const verdict = !failures.length ? 'CLEAR' : failures.length===paths.length ? 'FAIL' : 'UNKNOWN';
    return {slug,paths,witness,verdict,failures:failures.length,
        guardedFailures:paths.filter(p=>p.guarded.some(step=>step.bad)).length};
}
