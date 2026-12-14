(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["DataError"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n975381522000000 = document.createComment('if');
$root.appendChild($n975381522000000);
let $n975381522000002 = [];
const $n975381522000001 = document.createComment('if-end');
const $n975381522000003 = () => {
	const __p = $n975381522000000.parentNode;
	const $n975381522000004 = document.createDocumentFragment();
throw new Error('Data layer unavailable during SSR');
	__p.insertBefore($n975381522000004, $n975381522000001);
};
$root.appendChild($n975381522000001);
const $n975381522000005 = typeof window === 'undefined';
if ($n975381522000005) { $n975381522000003(); }
const $n975381522000006 = document.createElement("h1");
$n975381522000006.setAttribute("class", "text-3xl font-bold mb-4");
const $n975381522000007 = document.createTextNode("Data Error Demo");
$n975381522000006.appendChild($n975381522000007);
	$root.appendChild($n975381522000006);
const $n975381522000008 = document.createElement("p");
$n975381522000008.setAttribute("class", "text-gray-600");
const $n975381522000009 = document.createTextNode("This page throws only during the server data phase (SSR).");
$n975381522000008.appendChild($n975381522000009);
	$root.appendChild($n975381522000008);
	return __pendingChild || $root;
	});
};
__hydrators["DataError"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n975381522000010 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n975381522000011 = document.createComment('if');
let $n975381522000013 = [];
const $n975381522000012 = document.createComment('if-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n975381522000011, $n975381522000010);
	__hydrate.insertBeforeNextClaim($n975381522000012, $n975381522000010);
}
const $n975381522000014 = () => {
	const __cl = [];
throw new Error('Data layer unavailable during SSR');
	__place($n975381522000011, $n975381522000012, __cl, $root);
};
const $n975381522000016 = typeof window === 'undefined';
if (__hydrate && typeof __hydrate.discardStructuralRegion === 'function' && __hydrate.discardStructuralRegion([{ tag: undefined, descriptor: null, count: 0 }, { tag: undefined, descriptor: null, count: 0 }], ($n975381522000016 ? 0 : -1), $n975381522000010)) { $n975381522000010 = 0;}
if ($n975381522000016) { $n975381522000014(); }
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Dataerror", { get: () => __components["DataError"], configurable: true });

Object.defineProperty(__hydrators, "Page_Dataerror", { get: () => __hydrators["DataError"], configurable: true });
})();
