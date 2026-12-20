import {
	BLOCK_HAS_RUN,
	BRANCH_BLOCK,
	DERIVED,
	CONTAINS_TEARDOWN,
	DESTROYED,
	EFFECT_BLOCK,
	MANAGED_CHILDREN,
	PAUSED,
	PRE_EFFECT_BLOCK,
	RENDER_BLOCK,
	REGION_EFFECT,
	ROOT_BLOCK,
	TRY_BLOCK,
	HEAD_BLOCK,
	DIRECT_CHILD_BLOCK,
	UNINITIALIZED,
} from '@vesk/runtime/src/ripple-constants';
import {
	active_block,
	active_component,
	active_reaction,
	create_component_ctx,
	get_orphan_root,
	is_block_dirty,
	run_block,
	run_teardown,
	schedule_update,
	unsubscribe_reaction,
	untrack,
} from '@vesk/runtime/src/ripple-runtime';
import type { Block, Component, Derived } from '@vesk/runtime/src/ripple-runtime';
import { is_ripple_object } from '@vesk/runtime/src/ripple-utils';

function effectSourceHint(fn: () => void): string {
	let source = '';
	try {
		source = Function.prototype.toString.call(fn);
	} catch {
		return '';
	}
	let out = '';
	let pendingSpace = false;
	for (let i = 0; i < source.length; i++) {
		const ch = source[i]!;
		if (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t') {
			pendingSpace = out.length > 0;
			continue;
		}
		if (pendingSpace) {
			out += ' ';
			pendingSpace = false;
		}
		out += ch;
		if (out.length >= 180) return out + '…';
	}
	return out;
}

export function user_effect(fn: () => void): Block | void {
	if (active_block === null) {
		const snippet = effectSourceHint(fn);
		const detail = snippet ? `\n  effect body: ${snippet}` : '';
		const err = new Error(
			'effect() must be called within an active reactive context (component setup, render, or another effect).' +
				' A timer, promise callback, event handler, or module-scope call runs after that context is gone — create the effect during render and let the callback update a track() cell instead.' +
				detail,
		);
		err.name = 'EffectContextError';
		(err as Error & { effectSource?: string }).effectSource = snippet || undefined;
		throw err;
	}

	const component = active_component;
	if (component !== null && !component.m) {
		const e = (component.e ??= []);
		e.push({
			b: active_block,
			fn,
			r: active_reaction,
		});

		return;
	}

	return block(EFFECT_BLOCK, fn);
}

export function effect(fn: () => void, managed = false): Block {
	return block(EFFECT_BLOCK | (managed ? MANAGED_CHILDREN : 0), fn);
}

/**
 * Region watcher effect (if/else branch owner). Managed like effect(fn, true)
 * plus REGION_EFFECT, which flush_updates honors by running region effects
 * before other effects — the branch-destroy must land before sibling effects
 * re-run, or a binding reading the condition's cell can crash on a stale
 * null (the drawer close TypeError).
 */
export function region_effect(fn: () => void, cleanup?: () => void): Block {
	const b = block(EFFECT_BLOCK | MANAGED_CHILDREN | REGION_EFFECT, fn);
	// cleanup runs ONLY on destroy (block.dt), never on a no-flip re-run — it
	// destroys the region's branch effects array so nested effects are not
	// orphaned when this watcher is destroyed by an ancestor's flip.
	if (cleanup !== undefined) b.dt = cleanup;
	return b;
}

export function pre_effect(fn: () => void): Block {
	return block(PRE_EFFECT_BLOCK, fn);
}

export function render(fn: (state: unknown) => unknown, state?: unknown, flags = 0): Block {
	return block(RENDER_BLOCK | flags, fn, state);
}

export function branch(fn: (state: unknown) => unknown, flags = 0, state: unknown = null): Block {
	return block(BRANCH_BLOCK | flags, fn, state);
}

export function root(fn: () => void | (() => void)): Block {
	return block(ROOT_BLOCK, fn, { start: null, end: null }, create_component_ctx());
}

export function create_try_block(fn: (state: unknown) => unknown, state?: unknown): Block {
	return block(TRY_BLOCK, fn, state);
}

export function boundary_fn_running_block(fn: (state: unknown) => unknown, flags = 0, state: unknown = null): Block {
	return branch(fn, DIRECT_CHILD_BLOCK | flags, state);
}

interface BlockWithStartEnd {
	start: Node | null;
	end: Node | null;
}

function push_block(block: Block, parent_block: Block): void {
	const parent_last = parent_block.last;
	if (parent_last === null) {
		parent_block.last = parent_block.first = block;
	} else {
		parent_last.next = block;
		block.prev = parent_last;
		parent_block.last = block;
	}
}

export function block(
	flags: number,
	fn: (state: unknown) => unknown,
	state: unknown = null,
	co?: Component,
): Block {
	const newBlock: Block = {
		co: co || active_component,
		d: null,
		first: null,
		f: flags,
		fn,
		last: null,
		next: null,
		p: active_block,
		prev: null,
		s: state,
		t: null,
		tc: null,
		dt: null,
	};

	if (active_reaction !== null && (active_reaction.f & DERIVED) !== 0) {
		((active_reaction as Derived).blocks ??= []).push(newBlock);
	}

	if (active_block !== null) {
		push_block(newBlock, active_block);
	} else {
		// Nothing was active — hang it off the orphan root instead of leaving
		// `p === null`, where scheduling it walks an empty chain and the update
		// is discarded. `push_block` does not set `p` (it is always the active
		// block on the normal path), so it is set here.
		newBlock.p = get_orphan_root();
		push_block(newBlock, newBlock.p);
	}

	if ((flags & EFFECT_BLOCK) !== 0) {
		schedule_update(newBlock);
	} else {
		run_block(newBlock);
		newBlock.f ^= BLOCK_HAS_RUN;
	}

	return newBlock;
}

export function destroy_block_children(parent: Block, remove_dom = false): void {
	let block = parent.first;
	parent.first = parent.last = null;

	if (remove_dom || (parent.f & CONTAINS_TEARDOWN) !== 0) {
		while (block !== null) {
			const next = block.next;
			destroy_block(block, remove_dom);
			block = next;
		}
	}
}

export function destroy_non_branch_children(parent: Block, remove_dom = false): void {
	let block = parent.first;

	while (block !== null) {
		const next = block.next;
		if ((block.f & BRANCH_BLOCK) === 0) {
			destroy_block(block, remove_dom);
		}
		block = next;
	}
}

export function unlink_block(block: Block): void {
	const parent = block.p;
	const prev = block.prev;
	const next = block.next;

	if (prev !== null) prev.next = next;
	if (next !== null) next.prev = prev;

	if (parent !== null) {
		if (parent.first === block) parent.first = next;
		if (parent.last === block) parent.last = prev;
	}
}

export function pause_block(block: Block): void {
	if ((block.f & PAUSED) !== 0) {
		return;
	}
	block.f ^= PAUSED;

	let child = block.first;

	while (child !== null) {
		const next = child.next;
		pause_block(child);
		child = next;
	}

	run_teardown(block);
}

export function resume_block(block: Block): void {
	if ((block.f & PAUSED) === 0) {
		return;
	}
	block.f ^= PAUSED;

	if (is_block_dirty(block)) {
		schedule_update(block);
	}

	let child = block.first;

	while (child !== null) {
		const next = child.next;
		resume_block(child);
		child = next;
	}
}

export function is_destroyed(target_block: Block): boolean {
	let block: Block | null = target_block;

	while (block !== null) {
		const flags = block.f;

		if ((flags & DESTROYED) !== 0) {
			return true;
		}
		if ((flags & ROOT_BLOCK) !== 0) {
			return false;
		}
		block = block.p;
	}
	return true;
}

export function destroy_block(block: Block, remove_dom = true): void {
	if ((block.f & DESTROYED) !== 0) return;
	block.f |= DESTROYED;

	// A destroyed reaction must stop being a reader of any ownerless cell
	// (module-scope store) — nothing will ever dirty-check it again.
	unsubscribe_reaction(block);

	let removed = false;
	const f = block.f;

	if (
		(remove_dom && (f & (BRANCH_BLOCK | ROOT_BLOCK)) !== 0 && (f & TRY_BLOCK) === 0) ||
		(f & HEAD_BLOCK) !== 0
	) {
		const s = block.s as BlockWithStartEnd | null;
		if (s !== null && s.start !== null) {
			removed = true;
		}
	}

	destroy_block_children(block, remove_dom && !removed);

	run_teardown(block);

	// Destroy-only teardown (region effects: clean up the branch effects array).
	// typeof guard: mock/partial Block objects may omit dt entirely.
	if (typeof block.dt === 'function') {
		const dt = block.dt;
		block.dt = null;
		dt();
	}

	const parent = block.p;

	if (parent !== null && parent.first !== null) {
		unlink_block(block);
	}

	block.fn = block.s = block.d = block.p = block.co = block.t = null;
}
