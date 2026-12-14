(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["Home"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const count = track(0);
const $n3717626991000000 = document.createElement("h1");
$n3717626991000000.setAttribute("class", "text-4xl font-bold mb-2");
const $n3717626991000001 = document.createTextNode("Welcome to Vesk");
$n3717626991000000.appendChild($n3717626991000001);
	$root.appendChild($n3717626991000000);
const $n3717626991000002 = document.createElement("p");
$n3717626991000002.setAttribute("class", "mb-4");
const $n3717626991000003 = document.createTextNode("count: ");
$n3717626991000002.appendChild($n3717626991000003);
const $n3717626991000004 = document.createTextNode('');
$n3717626991000002.appendChild($n3717626991000004);
	$root.appendChild($n3717626991000002);
const $n3717626991000005 = document.createElement("button");
$n3717626991000005.setAttribute("class", "rounded-lg bg-blue-600 px-4 py-2 text-white");
const $n3717626991000006 = document.createTextNode("+");
$n3717626991000005.appendChild($n3717626991000006);
$n3717626991000005.__evh_click = () => set(count, get(count) + 1);
$n3717626991000005.setAttribute('data-vsk-ev', '');
	$root.appendChild($n3717626991000005);
	effect(() => { const __v = get(count); $n3717626991000004.data = __v == null ? '' : String(__v); });
	__vesk_ensure_delegate("click");
	return __pendingChild || $root;
	});
};
__hydrators["Home"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
const count = track(0);
let $n3717626991000007 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n3717626991000009 = __hydrate.nextElement("p", $n3717626991000007 + 1, {"class":"mb-4"});
$n3717626991000007 = 0;
$n3717626991000009.setAttribute("class", "mb-4");
const $n3717626991000010 = document.createTextNode("count: ");
if ($n3717626991000010.parentNode !== $n3717626991000009) { const __ssr = $n3717626991000009.__vsk_ssrEls || []; if (0 < __ssr.length) $n3717626991000009.insertBefore($n3717626991000010, __ssr[0]); else $n3717626991000009.appendChild($n3717626991000010); }
const $n3717626991000011 = document.createTextNode('');
if ($n3717626991000011.parentNode !== $n3717626991000009) { const __ssr = $n3717626991000009.__vsk_ssrEls || []; if (0 < __ssr.length) $n3717626991000009.insertBefore($n3717626991000011, __ssr[0]); else $n3717626991000009.appendChild($n3717626991000011); }
	if ($mount === null) $mount = $n3717626991000009;
	if ($n3717626991000009 !== $mount && $n3717626991000009.parentNode == null) $mount.appendChild($n3717626991000009);
const $n3717626991000012 = __hydrate.nextElement("button", 0);
$n3717626991000012.setAttribute("class", "rounded-lg bg-blue-600 px-4 py-2 text-white");
const $n3717626991000013 = document.createTextNode("+");
if ($n3717626991000013.parentNode !== $n3717626991000012) { const __ssr = $n3717626991000012.__vsk_ssrEls || []; if (0 < __ssr.length) $n3717626991000012.insertBefore($n3717626991000013, __ssr[0]); else $n3717626991000012.appendChild($n3717626991000013); }
$n3717626991000012.__evh_click = () => set(count, get(count) + 1);
$n3717626991000012.setAttribute('data-vsk-ev', '');
	if ($mount === null) $mount = $n3717626991000012;
	if ($n3717626991000012 !== $mount && $n3717626991000012.parentNode == null) $mount.appendChild($n3717626991000012);
	effect(() => { const __v = get(count); $n3717626991000011.data = __v == null ? '' : String(__v); });
	__vesk_ensure_delegate("click");
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Index", { get: () => __components["Home"], configurable: true });

Object.defineProperty(__hydrators, "Page_Index", { get: () => __hydrators["Home"], configurable: true });

{
__components["Layout"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n415348438000000 = document.createElement("nav");
$n415348438000000.setAttribute("class", "flex gap-6 px-8 py-4 border-b border-gray-200 bg-white");
const $n415348438000001 = document.createElement("a");
$n415348438000001.setAttribute("href", "/");
$n415348438000001.setAttribute("class", "text-gray-500 no-underline font-medium");
const $n415348438000002 = document.createTextNode("Home");
$n415348438000001.appendChild($n415348438000002);
$n415348438000000.appendChild($n415348438000001);
const $n415348438000003 = document.createElement("a");
$n415348438000003.setAttribute("href", "/about");
$n415348438000003.setAttribute("class", "text-gray-500 no-underline font-medium");
const $n415348438000004 = document.createTextNode("About");
$n415348438000003.appendChild($n415348438000004);
$n415348438000000.appendChild($n415348438000003);
	$root.appendChild($n415348438000000);
const $n415348438000005 = document.createElement("main");
$n415348438000005.setAttribute("class", "max-w-3xl mx-auto my-8 px-4");
if (props.children !== undefined && props.children !== null) $n415348438000005.appendChild(props.children);
	$root.appendChild($n415348438000005);
const $n415348438000006 = document.createElement("footer");
$n415348438000006.setAttribute("class", "text-center py-8 text-gray-400 text-sm");
const $n415348438000007 = document.createTextNode("Powered by Vesk");
$n415348438000006.appendChild($n415348438000007);
	$root.appendChild($n415348438000006);
	return __pendingChild || $root;
	});
};
__hydrators["Layout"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n415348438000008 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n415348438000010 = __hydrate.nextElement("main", $n415348438000008 + 1, {"class":"max-w-3xl mx-auto my-8 px-4"});
$n415348438000008 = 0;
$n415348438000010.setAttribute("class", "max-w-3xl mx-auto my-8 px-4");
const $n415348438000011 = __hydrate.subWalker($n415348438000010);
if (props.children !== undefined && props.children !== null) {
  if (typeof props.children === 'function') {
    const __slot = createLayoutSlot($n415348438000011, $n415348438000010);
    const __child = props.children(__slot.walker);
    if (__child && typeof __child.then === 'function') __pendingChild = __slot.track(__child);
    else if (__child && __child.nodeType === 11) { if (typeof __slot.place !== 'function' || !__slot.place(__child)) $n415348438000010.appendChild(__child); }
  } else {
    $n415348438000010.appendChild(props.children);
  }
}
	if ($mount === null) $mount = $n415348438000010;
	if ($n415348438000010 !== $mount && $n415348438000010.parentNode == null) $mount.appendChild($n415348438000010);
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Layout_Index", { get: () => __components["Layout"], configurable: true });

Object.defineProperty(__hydrators, "Layout_Index", { get: () => __hydrators["Layout"], configurable: true });
})();
