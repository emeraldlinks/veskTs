(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["PendingPage"] = async (props) => {
	return __vesk_component(props, async (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
document.title = "Pending Demo";
const $n509559093000000 = document.createElement("h1");
$n509559093000000.setAttribute("class", "text-3xl font-bold mb-4");
const $n509559093000001 = document.createTextNode("Pending Demo");
$n509559093000000.appendChild($n509559093000001);
	$root.appendChild($n509559093000000);
const $n509559093000002 = document.createElement("p");
$n509559093000002.setAttribute("id", "pending-shell");
const $n509559093000003 = document.createTextNode("shell");
$n509559093000002.appendChild($n509559093000003);
	$root.appendChild($n509559093000002);
const $n509559093000004 = document.createComment('');
const $n509559093000005 = document.createComment('');
const $n509559093000006 = document.createDocumentFragment();
$n509559093000006.appendChild($n509559093000004);
const $n509559093000007 = document.createElement("p");
$n509559093000007.setAttribute("id", "pending-fallback");
const $n509559093000008 = document.createTextNode("Loading pending...");
$n509559093000007.appendChild($n509559093000008);
$n509559093000006.appendChild($n509559093000007);
$n509559093000006.appendChild($n509559093000005);
Promise.resolve().then(async () => { const __f = document.createDocumentFragment();
await new Promise((r) => setTimeout(r, 150));
const $n509559093000009 = document.createElement("p");
$n509559093000009.setAttribute("id", "pending-done");
const $n509559093000010 = document.createTextNode("Pending resolved");
$n509559093000009.appendChild($n509559093000010);
__f.appendChild($n509559093000009);
const __p = $n509559093000004.parentNode; if (!__p) return; let __n = $n509559093000004.nextSibling; while (__n && __n !== $n509559093000005) { const __next = __n.nextSibling; __n.remove(); __n = __next; } __p.insertBefore(__f, $n509559093000005); }).catch((e) => console.error(e));
	$root.appendChild($n509559093000006);
	return __pendingChild || $root;
	});
};
__hydrators["PendingPage"] = async (props, __registry, __hydrate) => {
	return __vesk_component(props, async (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n509559093000011 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
document.title = "Pending Demo";
const $n509559093000014 = __hydrate.claimComment($n509559093000011 + 2) || document.createComment('');
const $n509559093000015 = __hydrate.claimComment() || document.createComment('');
$n509559093000011 = 0;
{ const __p = $n509559093000014.parentNode; let __n = $n509559093000014.nextSibling; while (__n && __n !== $n509559093000015) { const __next = __n.nextSibling; __n.remove(); __n = __next; } }
Promise.resolve().then(async () => { const __f = document.createDocumentFragment();
await new Promise((r) => setTimeout(r, 150));
const __p = $n509559093000014.parentNode; if (!__p) return; let __n = $n509559093000014.nextSibling; while (__n && __n !== $n509559093000015) { const __next = __n.nextSibling; __n.remove(); __n = __next; } __p.insertBefore(__f, $n509559093000015); }).catch((e) => console.error(e));
	if ($mount === null) $mount = $n509559093000014;
	if ($n509559093000014 !== $mount && $n509559093000014.parentNode == null) $mount.appendChild($n509559093000014);
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Pending", { get: () => __components["PendingPage"], configurable: true });

Object.defineProperty(__hydrators, "Page_Pending", { get: () => __hydrators["PendingPage"], configurable: true });
})();
