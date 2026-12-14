(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["SharedCounter"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const n = track(props.base || 1);
const $n2503348594000000 = document.createElement("div");
$n2503348594000000.setAttribute("class", "shared-counter-box");
const $n2503348594000001 = document.createElement("p");
$n2503348594000001.setAttribute("class", "shared-counter-label");
const $n2503348594000002 = document.createTextNode("Shared counter says ");
$n2503348594000001.appendChild($n2503348594000002);
const $n2503348594000003 = document.createTextNode('');
$n2503348594000001.appendChild($n2503348594000003);
$n2503348594000000.appendChild($n2503348594000001);
const $n2503348594000004 = document.createElement("button");
const $n2503348594000005 = document.createTextNode(" + ");
$n2503348594000004.appendChild($n2503348594000005);
$n2503348594000004.__evh_click = () => set(n, get(n) + 1);
$n2503348594000004.setAttribute('data-vsk-ev', '');
$n2503348594000000.appendChild($n2503348594000004);
const $n2503348594000006 = document.createElement("span");
$n2503348594000006.setAttribute("class", "sh");
const $n2503348594000007 = document.createElement("div");
$n2503348594000007.setAttribute("class", "sh");
$n2503348594000007.setAttribute("id", "eie");
const $n2503348594000008 = document.createElement("span");
$n2503348594000007.appendChild($n2503348594000008);
$n2503348594000006.appendChild($n2503348594000007);
$n2503348594000000.appendChild($n2503348594000006);
	$root.appendChild($n2503348594000000);
	effect(() => { const __v = get(n); $n2503348594000003.data = __v == null ? '' : String(__v); });
	__vesk_ensure_delegate("click");
	return __pendingChild || $root;
	});
};
__hydrators["SharedCounter"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
const n = track(props.base || 1);
let $n2503348594000009 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n2503348594000010 = __hydrate.nextElement("div", $n2503348594000009, {"class":"shared-counter-box"});
$n2503348594000009 = 0;
$n2503348594000010.setAttribute("class", "shared-counter-box");
const $n2503348594000011 = __hydrate.subWalker($n2503348594000010);
const $n2503348594000012 = $n2503348594000011.nextElement("p", 0);
$n2503348594000012.setAttribute("class", "shared-counter-label");
const $n2503348594000013 = document.createTextNode("Shared counter says ");
if ($n2503348594000013.parentNode !== $n2503348594000012) { const __ssr = $n2503348594000012.__vsk_ssrEls || []; if (0 < __ssr.length) $n2503348594000012.insertBefore($n2503348594000013, __ssr[0]); else $n2503348594000012.appendChild($n2503348594000013); }
const $n2503348594000014 = document.createTextNode('');
if ($n2503348594000014.parentNode !== $n2503348594000012) { const __ssr = $n2503348594000012.__vsk_ssrEls || []; if (0 < __ssr.length) $n2503348594000012.insertBefore($n2503348594000014, __ssr[0]); else $n2503348594000012.appendChild($n2503348594000014); }
if ($n2503348594000012.parentNode !== $n2503348594000010) { if (!$n2503348594000010 || $n2503348594000012.parentNode == null || !$n2503348594000010.contains($n2503348594000012)) $n2503348594000010.appendChild($n2503348594000012); }
const $n2503348594000015 = $n2503348594000011.nextElement("button", 0);
const $n2503348594000016 = document.createTextNode(" + ");
if ($n2503348594000016.parentNode !== $n2503348594000015) { const __ssr = $n2503348594000015.__vsk_ssrEls || []; if (0 < __ssr.length) $n2503348594000015.insertBefore($n2503348594000016, __ssr[0]); else $n2503348594000015.appendChild($n2503348594000016); }
$n2503348594000015.__evh_click = () => set(n, get(n) + 1);
$n2503348594000015.setAttribute('data-vsk-ev', '');
if ($n2503348594000015.parentNode !== $n2503348594000010) { if (!$n2503348594000010 || $n2503348594000015.parentNode == null || !$n2503348594000010.contains($n2503348594000015)) $n2503348594000010.appendChild($n2503348594000015); }
const $n2503348594000020 = $n2503348594000010.__vsk_ssrEls ? $n2503348594000010.__vsk_ssrEls[2] : (() => {
	const $n2503348594000017 = document.createElement("span");
	$n2503348594000017.setAttribute("class", "sh");
	const $n2503348594000018 = document.createElement("div");
	$n2503348594000018.setAttribute("class", "sh");
	$n2503348594000018.setAttribute("id", "eie");
	const $n2503348594000019 = document.createElement("span");
	$n2503348594000018.appendChild($n2503348594000019);
	$n2503348594000017.appendChild($n2503348594000018);
	return $n2503348594000017;
})();
if ($n2503348594000020.parentNode !== $n2503348594000010) { if (!$n2503348594000010 || $n2503348594000020.parentNode == null || !$n2503348594000010.contains($n2503348594000020)) $n2503348594000010.appendChild($n2503348594000020); }
	if ($mount === null) $mount = $n2503348594000010;
	if ($n2503348594000010 !== $mount && $n2503348594000010.parentNode == null) $mount.appendChild($n2503348594000010);
	effect(() => { const __v = get(n); $n2503348594000014.data = __v == null ? '' : String(__v); });
	__vesk_ensure_delegate("click");
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

{
__components["RootComponents"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n23291525000000 = document.createElement("h1");
const $n23291525000001 = document.createTextNode("Root components via @/ alias");
$n23291525000000.appendChild($n23291525000001);
	$root.appendChild($n23291525000000);
if (__components["SharedCounter"] == null) throw new Error("Component \"SharedCounter\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n23291525000002 = toDomNode(__components["SharedCounter"]({ "base": 5 }));
	$root.appendChild($n23291525000002);
	return __pendingChild || $root;
	});
};
__hydrators["RootComponents"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n23291525000003 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
if (__hydrators["SharedCounter"] == null) throw new Error("Component \"SharedCounter\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
__hydrate.injectSkipK($n23291525000003 + 1);
let $n23291525000005 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n23291525000005 = toDomNode(__hydrators["SharedCounter"]({ "base": 5 }, __registry, __hydrate)); } finally { if (__hydrate) __hydrate.childFrame--; }
$n23291525000003 = 0;
	if ($mount === null) $mount = $n23291525000005;
	if ($n23291525000005 !== $mount && $n23291525000005.parentNode == null) $mount.appendChild($n23291525000005);
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Root-components", { get: () => __components["RootComponents"], configurable: true });

Object.defineProperty(__hydrators, "Page_Root-components", { get: () => __hydrators["RootComponents"], configurable: true });
})();
