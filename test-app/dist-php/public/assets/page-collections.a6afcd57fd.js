(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["CollectionsIsland"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const tick = track(0);
const notesText = track('Notes: alpha, beta');
const prefsText = track('Theme: dark / visits: 0');
const countsText = track('A: 1');
const badgesText = track('Badges: new');
const sizesText = track('Sizes: 2/0/1/1');
const notes = new TrackedArray('alpha', 'beta');
const prefs = new TrackedObject({ theme: 'dark', visits: 0 });
const counts = new TrackedMap([['a', 1]]);
const badges = new TrackedSet(['new']);
const initial = JSON.stringify(snapshot(notes));
effect(() => {
	set(notesText, `Notes: ${notes.join(', ')}`);
	set(prefsText, `Theme: ${prefs.theme} / visits: ${prefs.visits}`);
	set(countsText, `A: ${counts.get('a')}`);
	set(badgesText, `Badges: ${[...badges].join(', ')}`);
	set(sizesText, `Sizes: ${notes.length}/${prefs.visits}/${counts.size}/${badges.size}`);
});
const bump = () => {
	notes.push(`note-${notes.length + 1}`);
	prefs.visits = prefs.visits + 1;
	counts.set('a', (counts.get('a') || 0) + 1);
	badges.add(`v${badges.size + 1}`);
	set(tick, get(tick) + 1);
};
const $n2787635715000000 = document.createElement("div");
$n2787635715000000.setAttribute("class", "collections-box");
const $n2787635715000001 = document.createElement("p");
$n2787635715000001.setAttribute("class", "collections-notes");
const $n2787635715000002 = document.createTextNode('');
$n2787635715000001.appendChild($n2787635715000002);
$n2787635715000000.appendChild($n2787635715000001);
const $n2787635715000003 = document.createElement("p");
$n2787635715000003.setAttribute("class", "collections-prefs");
const $n2787635715000004 = document.createTextNode('');
$n2787635715000003.appendChild($n2787635715000004);
$n2787635715000000.appendChild($n2787635715000003);
const $n2787635715000005 = document.createElement("p");
$n2787635715000005.setAttribute("class", "collections-counts");
const $n2787635715000006 = document.createTextNode('');
$n2787635715000005.appendChild($n2787635715000006);
$n2787635715000000.appendChild($n2787635715000005);
const $n2787635715000007 = document.createElement("p");
$n2787635715000007.setAttribute("class", "collections-badges");
const $n2787635715000008 = document.createTextNode('');
$n2787635715000007.appendChild($n2787635715000008);
$n2787635715000000.appendChild($n2787635715000007);
const $n2787635715000009 = document.createElement("p");
$n2787635715000009.setAttribute("class", "collections-sizes");
const $n2787635715000010 = document.createTextNode('');
$n2787635715000009.appendChild($n2787635715000010);
$n2787635715000000.appendChild($n2787635715000009);
const $n2787635715000011 = document.createElement("p");
$n2787635715000011.setAttribute("class", "collections-snapshot");
const $n2787635715000012 = document.createTextNode("Snapshot: ");
$n2787635715000011.appendChild($n2787635715000012);
const $n2787635715000013 = document.createTextNode(String((initial) ?? ''));
$n2787635715000011.appendChild($n2787635715000013);
$n2787635715000000.appendChild($n2787635715000011);
const $n2787635715000014 = document.createElement("p");
$n2787635715000014.setAttribute("class", "collections-tick");
const $n2787635715000015 = document.createTextNode("Tick: ");
$n2787635715000014.appendChild($n2787635715000015);
const $n2787635715000016 = document.createTextNode('');
$n2787635715000014.appendChild($n2787635715000016);
$n2787635715000000.appendChild($n2787635715000014);
const $n2787635715000017 = document.createElement("button");
$n2787635715000017.setAttribute("class", "collections-bump");
const $n2787635715000018 = document.createTextNode("bump");
$n2787635715000017.appendChild($n2787635715000018);
$n2787635715000017.__evh_click = bump;
$n2787635715000017.setAttribute('data-vsk-ev', '');
$n2787635715000000.appendChild($n2787635715000017);
	$root.appendChild($n2787635715000000);
	effect(() => { const __v = get(notesText); $n2787635715000002.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = get(prefsText); $n2787635715000004.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = get(countsText); $n2787635715000006.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = get(badgesText); $n2787635715000008.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = get(sizesText); $n2787635715000010.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = get(tick); $n2787635715000016.data = __v == null ? '' : String(__v); });
	__vesk_ensure_delegate("click");
	return __pendingChild || $root;
	});
};

__components["CollectionsPage"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
document.title = "Reactive Collections";
const $n2787635715000019 = document.createElement("h1");
$n2787635715000019.setAttribute("class", "text-3xl font-bold mb-4");
const $n2787635715000020 = document.createTextNode("Reactive Collections");
$n2787635715000019.appendChild($n2787635715000020);
	$root.appendChild($n2787635715000019);
const $n2787635715000021 = document.createElement("p");
$n2787635715000021.setAttribute("class", "collections-ssr");
const $n2787635715000022 = document.createTextNode("SSR notes: ");
$n2787635715000021.appendChild($n2787635715000022);
const $n2787635715000023 = document.createTextNode('');
$n2787635715000021.appendChild($n2787635715000023);
	$root.appendChild($n2787635715000021);
if (__components["CollectionsIsland"] == null) throw new Error("Component \"CollectionsIsland\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n2787635715000024 = toDomNode(__components["CollectionsIsland"]({  }));
	$root.appendChild($n2787635715000024);
	effect(() => { const __v = ['alpha', 'beta'].join(', '); $n2787635715000023.data = __v == null ? '' : String(__v); });
	return __pendingChild || $root;
	});
};
__hydrators["CollectionsIsland"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
const tick = track(0);
const notesText = track('Notes: alpha, beta');
const prefsText = track('Theme: dark / visits: 0');
const countsText = track('A: 1');
const badgesText = track('Badges: new');
const sizesText = track('Sizes: 2/0/1/1');
let $n2787635715000025 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const notes = new TrackedArray('alpha', 'beta');
const prefs = new TrackedObject({ theme: 'dark', visits: 0 });
const counts = new TrackedMap([['a', 1]]);
const badges = new TrackedSet(['new']);
const initial = JSON.stringify(snapshot(notes));
effect(() => {
	set(notesText, `Notes: ${notes.join(', ')}`);
	set(prefsText, `Theme: ${prefs.theme} / visits: ${prefs.visits}`);
	set(countsText, `A: ${counts.get('a')}`);
	set(badgesText, `Badges: ${[...badges].join(', ')}`);
	set(sizesText, `Sizes: ${notes.length}/${prefs.visits}/${counts.size}/${badges.size}`);
});
const bump = () => {
	notes.push(`note-${notes.length + 1}`);
	prefs.visits = prefs.visits + 1;
	counts.set('a', (counts.get('a') || 0) + 1);
	badges.add(`v${badges.size + 1}`);
	set(tick, get(tick) + 1);
};
const $n2787635715000026 = __hydrate.nextElement("div", $n2787635715000025, {"class":"collections-box"});
$n2787635715000025 = 0;
$n2787635715000026.setAttribute("class", "collections-box");
const $n2787635715000027 = __hydrate.subWalker($n2787635715000026);
const $n2787635715000028 = $n2787635715000027.nextElement("p", 0);
$n2787635715000028.setAttribute("class", "collections-notes");
const $n2787635715000029 = document.createTextNode(String($n2787635715000028.__vsk_ssrText ?? ''));
if ($n2787635715000029.parentNode !== $n2787635715000028) { const __ssr = $n2787635715000028.__vsk_ssrEls || []; if (0 < __ssr.length) $n2787635715000028.insertBefore($n2787635715000029, __ssr[0]); else $n2787635715000028.appendChild($n2787635715000029); }
if ($n2787635715000028.parentNode !== $n2787635715000026) { if (!$n2787635715000026 || $n2787635715000028.parentNode == null || !$n2787635715000026.contains($n2787635715000028)) $n2787635715000026.appendChild($n2787635715000028); }
const $n2787635715000030 = $n2787635715000027.nextElement("p", 0);
$n2787635715000030.setAttribute("class", "collections-prefs");
const $n2787635715000031 = document.createTextNode(String($n2787635715000030.__vsk_ssrText ?? ''));
if ($n2787635715000031.parentNode !== $n2787635715000030) { const __ssr = $n2787635715000030.__vsk_ssrEls || []; if (0 < __ssr.length) $n2787635715000030.insertBefore($n2787635715000031, __ssr[0]); else $n2787635715000030.appendChild($n2787635715000031); }
if ($n2787635715000030.parentNode !== $n2787635715000026) { if (!$n2787635715000026 || $n2787635715000030.parentNode == null || !$n2787635715000026.contains($n2787635715000030)) $n2787635715000026.appendChild($n2787635715000030); }
const $n2787635715000032 = $n2787635715000027.nextElement("p", 0);
$n2787635715000032.setAttribute("class", "collections-counts");
const $n2787635715000033 = document.createTextNode(String($n2787635715000032.__vsk_ssrText ?? ''));
if ($n2787635715000033.parentNode !== $n2787635715000032) { const __ssr = $n2787635715000032.__vsk_ssrEls || []; if (0 < __ssr.length) $n2787635715000032.insertBefore($n2787635715000033, __ssr[0]); else $n2787635715000032.appendChild($n2787635715000033); }
if ($n2787635715000032.parentNode !== $n2787635715000026) { if (!$n2787635715000026 || $n2787635715000032.parentNode == null || !$n2787635715000026.contains($n2787635715000032)) $n2787635715000026.appendChild($n2787635715000032); }
const $n2787635715000034 = $n2787635715000027.nextElement("p", 0);
$n2787635715000034.setAttribute("class", "collections-badges");
const $n2787635715000035 = document.createTextNode(String($n2787635715000034.__vsk_ssrText ?? ''));
if ($n2787635715000035.parentNode !== $n2787635715000034) { const __ssr = $n2787635715000034.__vsk_ssrEls || []; if (0 < __ssr.length) $n2787635715000034.insertBefore($n2787635715000035, __ssr[0]); else $n2787635715000034.appendChild($n2787635715000035); }
if ($n2787635715000034.parentNode !== $n2787635715000026) { if (!$n2787635715000026 || $n2787635715000034.parentNode == null || !$n2787635715000026.contains($n2787635715000034)) $n2787635715000026.appendChild($n2787635715000034); }
const $n2787635715000036 = $n2787635715000027.nextElement("p", 0);
$n2787635715000036.setAttribute("class", "collections-sizes");
const $n2787635715000037 = document.createTextNode(String($n2787635715000036.__vsk_ssrText ?? ''));
if ($n2787635715000037.parentNode !== $n2787635715000036) { const __ssr = $n2787635715000036.__vsk_ssrEls || []; if (0 < __ssr.length) $n2787635715000036.insertBefore($n2787635715000037, __ssr[0]); else $n2787635715000036.appendChild($n2787635715000037); }
if ($n2787635715000036.parentNode !== $n2787635715000026) { if (!$n2787635715000026 || $n2787635715000036.parentNode == null || !$n2787635715000026.contains($n2787635715000036)) $n2787635715000026.appendChild($n2787635715000036); }
const $n2787635715000038 = $n2787635715000027.nextElement("p", 0);
$n2787635715000038.setAttribute("class", "collections-snapshot");
const $n2787635715000039 = document.createTextNode("Snapshot: ");
if ($n2787635715000039.parentNode !== $n2787635715000038) { const __ssr = $n2787635715000038.__vsk_ssrEls || []; if (0 < __ssr.length) $n2787635715000038.insertBefore($n2787635715000039, __ssr[0]); else $n2787635715000038.appendChild($n2787635715000039); }
const $n2787635715000040 = document.createTextNode(String((initial) ?? ''));
if ($n2787635715000040.parentNode !== $n2787635715000038) { const __ssr = $n2787635715000038.__vsk_ssrEls || []; if (0 < __ssr.length) $n2787635715000038.insertBefore($n2787635715000040, __ssr[0]); else $n2787635715000038.appendChild($n2787635715000040); }
if ($n2787635715000038.parentNode !== $n2787635715000026) { if (!$n2787635715000026 || $n2787635715000038.parentNode == null || !$n2787635715000026.contains($n2787635715000038)) $n2787635715000026.appendChild($n2787635715000038); }
const $n2787635715000041 = $n2787635715000027.nextElement("p", 0);
$n2787635715000041.setAttribute("class", "collections-tick");
const $n2787635715000042 = document.createTextNode("Tick: ");
if ($n2787635715000042.parentNode !== $n2787635715000041) { const __ssr = $n2787635715000041.__vsk_ssrEls || []; if (0 < __ssr.length) $n2787635715000041.insertBefore($n2787635715000042, __ssr[0]); else $n2787635715000041.appendChild($n2787635715000042); }
const $n2787635715000043 = document.createTextNode('');
if ($n2787635715000043.parentNode !== $n2787635715000041) { const __ssr = $n2787635715000041.__vsk_ssrEls || []; if (0 < __ssr.length) $n2787635715000041.insertBefore($n2787635715000043, __ssr[0]); else $n2787635715000041.appendChild($n2787635715000043); }
if ($n2787635715000041.parentNode !== $n2787635715000026) { if (!$n2787635715000026 || $n2787635715000041.parentNode == null || !$n2787635715000026.contains($n2787635715000041)) $n2787635715000026.appendChild($n2787635715000041); }
const $n2787635715000044 = $n2787635715000027.nextElement("button", 0);
$n2787635715000044.setAttribute("class", "collections-bump");
const $n2787635715000045 = document.createTextNode("bump");
if ($n2787635715000045.parentNode !== $n2787635715000044) { const __ssr = $n2787635715000044.__vsk_ssrEls || []; if (0 < __ssr.length) $n2787635715000044.insertBefore($n2787635715000045, __ssr[0]); else $n2787635715000044.appendChild($n2787635715000045); }
$n2787635715000044.__evh_click = bump;
$n2787635715000044.setAttribute('data-vsk-ev', '');
if ($n2787635715000044.parentNode !== $n2787635715000026) { if (!$n2787635715000026 || $n2787635715000044.parentNode == null || !$n2787635715000026.contains($n2787635715000044)) $n2787635715000026.appendChild($n2787635715000044); }
	if ($mount === null) $mount = $n2787635715000026;
	if ($n2787635715000026 !== $mount && $n2787635715000026.parentNode == null) $mount.appendChild($n2787635715000026);
	effect(() => { const __v = get(notesText); $n2787635715000029.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = get(prefsText); $n2787635715000031.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = get(countsText); $n2787635715000033.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = get(badgesText); $n2787635715000035.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = get(sizesText); $n2787635715000037.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = get(tick); $n2787635715000043.data = __v == null ? '' : String(__v); });
	__vesk_ensure_delegate("click");
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};

__hydrators["CollectionsPage"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n2787635715000046 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
document.title = "Reactive Collections";
const $n2787635715000048 = __hydrate.nextElement("p", $n2787635715000046 + 1, {"class":"collections-ssr"});
$n2787635715000046 = 0;
$n2787635715000048.setAttribute("class", "collections-ssr");
const $n2787635715000049 = document.createTextNode("SSR notes: ");
if ($n2787635715000049.parentNode !== $n2787635715000048) { const __ssr = $n2787635715000048.__vsk_ssrEls || []; if (0 < __ssr.length) $n2787635715000048.insertBefore($n2787635715000049, __ssr[0]); else $n2787635715000048.appendChild($n2787635715000049); }
const $n2787635715000050 = document.createTextNode('');
if ($n2787635715000050.parentNode !== $n2787635715000048) { const __ssr = $n2787635715000048.__vsk_ssrEls || []; if (0 < __ssr.length) $n2787635715000048.insertBefore($n2787635715000050, __ssr[0]); else $n2787635715000048.appendChild($n2787635715000050); }
	if ($mount === null) $mount = $n2787635715000048;
	if ($n2787635715000048 !== $mount && $n2787635715000048.parentNode == null) $mount.appendChild($n2787635715000048);
if (__hydrators["CollectionsIsland"] == null) throw new Error("Component \"CollectionsIsland\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
let $n2787635715000051 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n2787635715000051 = toDomNode(__hydrators["CollectionsIsland"]({  }, __registry, __hydrate)); } finally { if (__hydrate) __hydrate.childFrame--; }
	if ($mount === null) $mount = $n2787635715000051;
	if ($n2787635715000051 !== $mount && $n2787635715000051.parentNode == null) $mount.appendChild($n2787635715000051);
	effect(() => { const __v = ['alpha', 'beta'].join(', '); $n2787635715000050.data = __v == null ? '' : String(__v); });
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Collections", { get: () => __components["CollectionsPage"], configurable: true });

Object.defineProperty(__hydrators, "Page_Collections", { get: () => __hydrators["CollectionsPage"], configurable: true });
})();
