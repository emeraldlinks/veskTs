import { parseHTML } from 'linkedom';
import { track, get, set, flush_sync } from '@vesk/runtime/src/ripple-runtime';
import { effect, root } from '@vesk/runtime/src/ripple-blocks';
import { reconcile } from '@vesk/runtime/src/reconcile';
import type { Block } from '@vesk/runtime/src/ripple-runtime';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void): void {
	try {
		fn();
		passed++;
		console.log(`  ✓ ${name}`);
	} catch (e) {
		failed++;
		console.log(`  ✗ ${name} — ${(e as Error).message}`);
	}
}

const { document } = parseHTML('<body><div id="host"></div></body>');
(globalThis as unknown as { document: unknown }).document = document;

type Row = { id: string; activeTab: string };

function mountList() {
	const host = document.getElementById('host')!;
	host.innerHTML = '';
	const anchor = document.createComment('map');
	const endAnchor = document.createComment('map-end');
	host.appendChild(anchor);
	host.appendChild(endAnchor);

	const items = track<Row[]>([]);
	let update: (next: Row[]) => void = () => {};
	const createdEffects: Block[] = [];
	const texts: Text[] = [];

	const createItem = (item: Row, _i: number, effs: Block[]) => {
		const cell = track(item);
		const proxy = new Proxy({} as Row, { get: (_t, p: string) => (get(cell) as Row)[p as keyof Row] });
		const text = document.createTextNode('') as unknown as Text;
		texts.push(text);
		const eff = effect(() => {
			(text as unknown as { textContent: string }).textContent = String(proxy.activeTab);
		});
		effs.push(eff);
		createdEffects.push(eff);
		host.appendChild(text as unknown as Node);
		return (next: Row) => {
			set(cell, next);
		};
	};

	const owner = root(() => {
		// Setup runs outside any effect, as the compiler emits it.
		update = reconcile(anchor, endAnchor, get(items), (it) => it.id, createItem);
		// Map update effect: reruns on every list change.
		effect(() => {
			update(get(items) as Row[]);
		});
	});
	return { items, texts, createdEffects, owner };
}

test('item effects created during a map update survive later list updates', () => {
	const { items, texts, createdEffects } = mountList();
	flush_sync();
	// First population happens inside the map update effect (widget boot path).
	set(items, [{ id: 'w1', activeTab: 'chat' }]);
	flush_sync();
	if (texts[0]!.textContent !== 'chat') throw new Error(`initial render expected "chat", got "${texts[0]!.textContent}"`);
	if (createdEffects.length !== 1) throw new Error(`expected 1 item effect, got ${createdEffects.length}`);
	const navBlock = createdEffects[0]!;

	// Second update: item effects must NOT be destroyed by the map effect rerun,
	// and the in-place update fn must retrigger them.
	set(items, [{ id: 'w1', activeTab: 'workflows' }]);
	flush_sync();
	if ((navBlock.f & (1 << 21)) !== 0) throw new Error('item effect was destroyed by the map effect rerun');
	if (texts[0]!.textContent !== 'workflows') throw new Error(`expected "workflows" after update, got "${texts[0]!.textContent}"`);

	// Third update keeps working too.
	set(items, [{ id: 'w1', activeTab: 'portal' }]);
	flush_sync();
	if (texts[0]!.textContent !== 'portal') throw new Error(`expected "portal", got "${texts[0]!.textContent}"`);
});

console.log(`\n====================\nResults: ${passed} passed, ${failed} failed, ${passed + failed} total`);
if (failed > 0) process.exit(1);
