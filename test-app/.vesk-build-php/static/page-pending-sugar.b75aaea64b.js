(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["PendingSugarPage"] = async (props) => {
	return __vesk_component(props, async (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
document.title = "Pending Sugar Demo";
const $n1033289632000000 = document.createElement("h1");
$n1033289632000000.setAttribute("class", "text-3xl font-bold mb-4");
const $n1033289632000001 = document.createTextNode("Pending Sugar Demo");
$n1033289632000000.appendChild($n1033289632000001);
	$root.appendChild($n1033289632000000);
const $n1033289632000002 = document.createElement("p");
$n1033289632000002.setAttribute("id", "sugar-shell");
const $n1033289632000003 = document.createTextNode("shell");
$n1033289632000002.appendChild($n1033289632000003);
	$root.appendChild($n1033289632000002);
const $n1033289632000004 = document.createComment('');
const $n1033289632000005 = document.createComment('');
const $n1033289632000006 = document.createDocumentFragment();
$n1033289632000006.appendChild($n1033289632000004);
const $n1033289632000007 = document.createElement("p");
$n1033289632000007.setAttribute("id", "sugar-fallback");
const $n1033289632000008 = document.createTextNode("Loading sugar...");
$n1033289632000007.appendChild($n1033289632000008);
$n1033289632000006.appendChild($n1033289632000007);
$n1033289632000006.appendChild($n1033289632000005);
(async () => { const __f = document.createDocumentFragment();
await new Promise(r => setTimeout(r, 150));
const $n1033289632000009 = document.createElement("p");
$n1033289632000009.setAttribute("id", "sugar-done");
const $n1033289632000010 = document.createTextNode("Sugar resolved");
$n1033289632000009.appendChild($n1033289632000010);
__f.appendChild($n1033289632000009);
const __p = $n1033289632000004.parentNode; if (!__p) return; let __n = $n1033289632000004.nextSibling; while (__n && __n !== $n1033289632000005) { const __next = __n.nextSibling; __n.remove(); __n = __next; } __p.insertBefore(__f, $n1033289632000005); })().catch((e) => console.error(e));
	$root.appendChild($n1033289632000006);
	return __pendingChild || $root;
	});
};
__hydrators["PendingSugarPage"] = async (props, __registry, __hydrate) => {
	return __vesk_component(props, async (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n1033289632000011 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
document.title = "Pending Sugar Demo";
const $n1033289632000014 = __hydrate.claimComment() || document.createComment('');
const $n1033289632000015 = __hydrate.claimComment() || document.createComment('');
{ const __p = $n1033289632000014.parentNode; let __n = $n1033289632000014.nextSibling; while (__n && __n !== $n1033289632000015) { const __next = __n.nextSibling; __n.remove(); __n = __next; } }
(async () => { const __f = document.createDocumentFragment();
await new Promise(r => setTimeout(r, 150));
const $n1033289632000017 = document.createElement("p");
$n1033289632000017.setAttribute("id", "sugar-done");
const $n1033289632000018 = document.createTextNode("Sugar resolved");
$n1033289632000017.appendChild($n1033289632000018);
__f.appendChild($n1033289632000017);
const __p = $n1033289632000014.parentNode; if (!__p) return; let __n = $n1033289632000014.nextSibling; while (__n && __n !== $n1033289632000015) { const __next = __n.nextSibling; __n.remove(); __n = __next; } __p.insertBefore(__f, $n1033289632000015); })().catch((e) => console.error(e));
	if ($mount === null) $mount = $n1033289632000014;
	if ($n1033289632000014 !== $mount && $n1033289632000014.parentNode == null) $mount.appendChild($n1033289632000014);
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Pending-sugar", { get: () => __components["PendingSugarPage"], configurable: true });

Object.defineProperty(__hydrators, "Page_Pending-sugar", { get: () => __hydrators["PendingSugarPage"], configurable: true });
})();
