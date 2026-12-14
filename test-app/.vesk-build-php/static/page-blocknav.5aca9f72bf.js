(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
const blocks = [
	{ kind: 'h2', value: 'Alpha section' },
	{ kind: 'p', value: 'Alpha body' },
	{ kind: 'h2', value: 'Beta section' },
	{ kind: 'p', value: 'Beta body' }
];


__components["BlockNav"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
document.title = "BlockNav — statement-mode for over blocks";
const $n3065510074000000 = document.createElement("h1");
$n3065510074000000.setAttribute("class", "text-3xl font-bold mb-4");
const $n3065510074000001 = document.createTextNode("Block Nav Demo");
$n3065510074000000.appendChild($n3065510074000001);
	$root.appendChild($n3065510074000000);
const $n3065510074000002 = document.createElement("article");
$n3065510074000002.setAttribute("class", "blocknav-article border rounded p-4");
const $n3065510074000003 = document.createComment('map');
$n3065510074000002.appendChild($n3065510074000003);
let $n3065510074000005 = [];
const $n3065510074000004 = document.createComment('map-end');
const $n3065510074000006 = (block, __e, __r) => {
	__r = __r || $n3065510074000004;
	const __p = $n3065510074000003.parentNode;
	const __it = document.createDocumentFragment();
const $n3065510074000007 = document.createComment('if');
__it.appendChild($n3065510074000007);
let $n3065510074000009 = [];
const $n3065510074000008 = document.createComment('if-end');
const $n3065510074000010 = () => {
	const __p = $n3065510074000007.parentNode;
	const $n3065510074000011 = document.createDocumentFragment();
const $n3065510074000012 = document.createElement("h2");
$n3065510074000012.setAttribute("class", "blocknav-h2 text-xl font-semibold mt-4 mb-1");
const $n3065510074000013 = document.createTextNode(String((block.value) ?? ''));
$n3065510074000012.appendChild($n3065510074000013);
	$n3065510074000011.appendChild($n3065510074000012);
	__p.insertBefore($n3065510074000011, $n3065510074000008);
};
const $n3065510074000014 = () => {
	const __p = $n3065510074000007.parentNode;
	const $n3065510074000015 = document.createDocumentFragment();
const $n3065510074000016 = document.createElement("p");
$n3065510074000016.setAttribute("class", "blocknav-p text-sm text-gray-600");
const $n3065510074000017 = document.createTextNode(String((block.value) ?? ''));
$n3065510074000016.appendChild($n3065510074000017);
	$n3065510074000015.appendChild($n3065510074000016);
	__p.insertBefore($n3065510074000015, $n3065510074000008);
};
__it.appendChild($n3065510074000008);
const $n3065510074000018 = block.kind === 'h2';
if ($n3065510074000018) { $n3065510074000010(); } else { $n3065510074000014(); }
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
$n3065510074000002.appendChild($n3065510074000004);
const $n3065510074000019 = () => { const __l = blocks; return __l != null && __l.length > 0; };
for (const block of blocks) {
	$n3065510074000006(block, $n3065510074000005);
}
	$root.appendChild($n3065510074000002);
	return __pendingChild || $root;
	});
};
__hydrators["BlockNav"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n3065510074000020 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
document.title = "BlockNav — statement-mode for over blocks";
const $n3065510074000022 = __hydrate.nextElement("article", $n3065510074000020 + 1, {"class":"blocknav-article border rounded p-4"});
$n3065510074000020 = 0;
$n3065510074000022.setAttribute("class", "blocknav-article border rounded p-4");
const $n3065510074000023 = __hydrate.subWalker($n3065510074000022);
const $n3065510074000024 = document.createComment('map');
let $n3065510074000026 = [];
const $n3065510074000025 = document.createComment('map-end');
const $n3065510074000027 = (block, __e, __r, __cl) => {
	__r = __r || $n3065510074000025;
	const __p = $n3065510074000024.parentNode;
const $n3065510074000028 = document.createComment('if');
let $n3065510074000030 = [];
const $n3065510074000029 = document.createComment('if-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if ($n3065510074000023 && $n3065510074000023.insertBeforeNextClaim) {
	$n3065510074000023.insertBeforeNextClaim($n3065510074000028);
	$n3065510074000023.insertBeforeNextClaim($n3065510074000029);
}
const $n3065510074000031 = () => {
	const __cl = [];
const $n3065510074000033 = $n3065510074000023.nextElement("h2", 0, {"class":"blocknav-h2 text-xl font-semibold mt-4 mb-1"});
$n3065510074000033.setAttribute("class", "blocknav-h2 text-xl font-semibold mt-4 mb-1");
const $n3065510074000034 = document.createTextNode(String((block.value) ?? ''));
if ($n3065510074000034.parentNode !== $n3065510074000033) { const __ssr = $n3065510074000033.__vsk_ssrEls || []; if (0 < __ssr.length) $n3065510074000033.insertBefore($n3065510074000034, __ssr[0]); else $n3065510074000033.appendChild($n3065510074000034); }
	__cl.push($n3065510074000033);
	__place($n3065510074000028, $n3065510074000029, __cl, $root);
};
const $n3065510074000035 = () => {
	const __cl = [];
const $n3065510074000037 = $n3065510074000023.nextElement("p", 0, {"class":"blocknav-p text-sm text-gray-600"});
$n3065510074000037.setAttribute("class", "blocknav-p text-sm text-gray-600");
const $n3065510074000038 = document.createTextNode(String((block.value) ?? ''));
if ($n3065510074000038.parentNode !== $n3065510074000037) { const __ssr = $n3065510074000037.__vsk_ssrEls || []; if (0 < __ssr.length) $n3065510074000037.insertBefore($n3065510074000038, __ssr[0]); else $n3065510074000037.appendChild($n3065510074000038); }
	__cl.push($n3065510074000037);
	__place($n3065510074000028, $n3065510074000029, __cl, $root);
};
const $n3065510074000039 = block.kind === 'h2';
if ($n3065510074000023 && typeof $n3065510074000023.discardStructuralRegion === 'function' && $n3065510074000023.discardStructuralRegion([{ tag: "h2", descriptor: {"class":"blocknav-h2 text-xl font-semibold mt-4 mb-1"}, count: 1 }, { tag: "p", descriptor: {"class":"blocknav-p text-sm text-gray-600"}, count: 1 }], ($n3065510074000039 ? 0 : 1))) {}
if ($n3065510074000039) { $n3065510074000031(); } else { $n3065510074000035(); }
};
const $n3065510074000040 = () => { const __l = blocks; return __l != null && __l.length > 0; };
const $n3065510074000041 = [];
for (const block of blocks) {
	$n3065510074000027(block, $n3065510074000026, null, $n3065510074000041);
}
__place($n3065510074000024, $n3065510074000025, $n3065510074000041, $n3065510074000022);
	if ($mount === null) $mount = $n3065510074000022;
	if ($n3065510074000022 !== $mount && $n3065510074000022.parentNode == null) $mount.appendChild($n3065510074000022);
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Blocknav", { get: () => __components["BlockNav"], configurable: true });

Object.defineProperty(__hydrators, "Page_Blocknav", { get: () => __hydrators["BlockNav"], configurable: true });
})();
