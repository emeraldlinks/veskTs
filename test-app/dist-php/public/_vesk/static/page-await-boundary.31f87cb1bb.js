(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["AwaitBoundaryPage"] = async (props) => {
	return __vesk_component(props, async (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
document.title = "Await Boundary Demo";
const $n3672612529000000 = document.createElement("h1");
$n3672612529000000.setAttribute("class", "text-3xl font-bold mb-4");
const $n3672612529000001 = document.createTextNode("Await Boundary Demo");
$n3672612529000000.appendChild($n3672612529000001);
	$root.appendChild($n3672612529000000);
const $n3672612529000002 = document.createElement("p");
$n3672612529000002.setAttribute("id", "await-shell");
const $n3672612529000003 = document.createTextNode("shell");
$n3672612529000002.appendChild($n3672612529000003);
	$root.appendChild($n3672612529000002);
const data = await new Promise((r) => setTimeout(() => r('await resolved'), 150));
const $n3672612529000004 = document.createElement("p");
$n3672612529000004.setAttribute("id", "await-done");
const $n3672612529000005 = document.createTextNode(String((data) ?? ''));
$n3672612529000004.appendChild($n3672612529000005);
	$root.appendChild($n3672612529000004);
	return __pendingChild || $root;
	});
};
__hydrators["AwaitBoundaryPage"] = async (props, __registry, __hydrate) => {
	return __vesk_component(props, async (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n3672612529000006 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
document.title = "Await Boundary Demo";
const data = await new Promise((r) => setTimeout(() => r('await resolved'), 150));
const $n3672612529000009 = __hydrate.nextElement("p", $n3672612529000006 + 2);
$n3672612529000006 = 0;
$n3672612529000009.setAttribute("id", "await-done");
const $n3672612529000010 = document.createTextNode(String((data) ?? ''));
if ($n3672612529000010.parentNode !== $n3672612529000009) { const __ssr = $n3672612529000009.__vsk_ssrEls || []; if (0 < __ssr.length) $n3672612529000009.insertBefore($n3672612529000010, __ssr[0]); else $n3672612529000009.appendChild($n3672612529000010); }
	if ($mount === null) $mount = $n3672612529000009;
	if ($n3672612529000009 !== $mount && $n3672612529000009.parentNode == null) $mount.appendChild($n3672612529000009);
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Await-boundary", { get: () => __components["AwaitBoundaryPage"], configurable: true });

Object.defineProperty(__hydrators, "Page_Await-boundary", { get: () => __hydrators["AwaitBoundaryPage"], configurable: true });
})();
