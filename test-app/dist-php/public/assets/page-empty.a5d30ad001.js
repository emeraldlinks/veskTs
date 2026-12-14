(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
const initialTodos = [{ id: 1, text: 'Buy milk' }, { id: 2, text: 'Write docs' }];


__components["EmptyDemo"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const todos = track(initialTodos);
const lateTodos = track([]);
document.title = "Empty — keyed for-of with empty fallback";
function clear() {
	set(todos, []);
}
function restore() {
	set(todos, [...initialTodos]);
}
function fetchLate() {
	set(lateTodos, [...initialTodos]);
}
function clearLate() {
	set(lateTodos, []);
}
const $n1802141559000000 = document.createElement("h1");
$n1802141559000000.setAttribute("class", "text-3xl font-bold mb-4");
const $n1802141559000001 = document.createTextNode("Empty-state Demo");
$n1802141559000000.appendChild($n1802141559000001);
	$root.appendChild($n1802141559000000);
const $n1802141559000002 = document.createElement("div");
$n1802141559000002.setAttribute("class", "flex gap-2 mb-6");
const $n1802141559000003 = document.createElement("button");
$n1802141559000003.setAttribute("class", "bg-red-600 text-white text-sm px-3 py-1 rounded");
const $n1802141559000004 = document.createTextNode("Clear");
$n1802141559000003.appendChild($n1802141559000004);
$n1802141559000003.__evh_click = clear;
$n1802141559000003.setAttribute('data-vsk-ev', '');
$n1802141559000002.appendChild($n1802141559000003);
const $n1802141559000005 = document.createElement("button");
$n1802141559000005.setAttribute("class", "bg-blue-600 text-white text-sm px-3 py-1 rounded");
const $n1802141559000006 = document.createTextNode("Restore");
$n1802141559000005.appendChild($n1802141559000006);
$n1802141559000005.__evh_click = restore;
$n1802141559000005.setAttribute('data-vsk-ev', '');
$n1802141559000002.appendChild($n1802141559000005);
	$root.appendChild($n1802141559000002);
const $n1802141559000007 = document.createElement("h2");
$n1802141559000007.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n1802141559000008 = document.createTextNode("Keyed for-of with empty block");
$n1802141559000007.appendChild($n1802141559000008);
	$root.appendChild($n1802141559000007);
const $n1802141559000009 = document.createElement("ul");
$n1802141559000009.setAttribute("class", "space-y-2");
const $n1802141559000010 = document.createComment('map');
$n1802141559000009.appendChild($n1802141559000010);
let $n1802141559000012 = [];
const $n1802141559000011 = document.createComment('map-end');
const $n1802141559000013 = (todo, __e, __r) => {
	__r = __r || $n1802141559000011;
	const __p = $n1802141559000010.parentNode;
	const __it = document.createDocumentFragment();
const $n1802141559000014 = document.createElement("li");
$n1802141559000014.setAttribute("class", "bg-gray-50 rounded px-3 py-2");
const $n1802141559000015 = document.createElement("b");
const $n1802141559000016 = document.createTextNode(String((todo.text) ?? ''));
$n1802141559000015.appendChild($n1802141559000016);
$n1802141559000014.appendChild($n1802141559000015);
const $n1802141559000017 = document.createElement("span");
$n1802141559000017.setAttribute("class", "text-gray-400 text-sm");
const $n1802141559000018 = document.createTextNode("#");
$n1802141559000017.appendChild($n1802141559000018);
const $n1802141559000019 = document.createTextNode(String((todo.id) ?? ''));
$n1802141559000017.appendChild($n1802141559000019);
$n1802141559000014.appendChild($n1802141559000017);
	__it.appendChild($n1802141559000014);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
const $n1802141559000020 = () => {
	const __p = $n1802141559000010.parentNode;
	const $n1802141559000021 = document.createDocumentFragment();
const $n1802141559000022 = document.createElement("li");
$n1802141559000022.setAttribute("class", "bg-gray-100 rounded px-3 py-2 text-gray-500");
const $n1802141559000023 = document.createTextNode("No todos yet — click Restore to add some.");
$n1802141559000022.appendChild($n1802141559000023);
	$n1802141559000021.appendChild($n1802141559000022);
	if ($n1802141559000021.childNodes.length > 0) __p.insertBefore($n1802141559000021, $n1802141559000011);
};
$n1802141559000009.appendChild($n1802141559000011);
const $n1802141559000024 = () => { const __l = get(todos); return __l != null && __l.length > 0; };
let $n1802141559000025 = () => {};
const $n1802141559000026 = () => { $n1802141559000025 = reconcile($n1802141559000010, $n1802141559000011, get(todos), (todo) => todo.id, (todo, __i, __e) => $n1802141559000013(todo, __e)); };
let $n1802141559000027 = !$n1802141559000024();
if (!$n1802141559000027) { $n1802141559000026(); } else { $n1802141559000020(); }
	$root.appendChild($n1802141559000009);
const $n1802141559000028 = document.createElement("h2");
$n1802141559000028.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n1802141559000029 = document.createTextNode("Statement-mode empty block");
$n1802141559000028.appendChild($n1802141559000029);
	$root.appendChild($n1802141559000028);
const $n1802141559000030 = document.createComment('map');
$root.appendChild($n1802141559000030);
let $n1802141559000032 = [];
const $n1802141559000031 = document.createComment('map-end');
const $n1802141559000033 = (todo, __e, __r) => {
	__r = __r || $n1802141559000031;
	const __p = $n1802141559000030.parentNode;
	const __it = document.createDocumentFragment();
const $n1802141559000034 = document.createElement("div");
$n1802141559000034.setAttribute("class", "bg-gray-50 rounded px-3 py-2 mb-2");
const $n1802141559000035 = document.createElement("b");
const $n1802141559000036 = document.createTextNode(String((todo.text) ?? ''));
$n1802141559000035.appendChild($n1802141559000036);
$n1802141559000034.appendChild($n1802141559000035);
const $n1802141559000037 = document.createElement("span");
$n1802141559000037.setAttribute("class", "text-gray-400 text-sm");
const $n1802141559000038 = document.createTextNode("#");
$n1802141559000037.appendChild($n1802141559000038);
const $n1802141559000039 = document.createTextNode(String((todo.id) ?? ''));
$n1802141559000037.appendChild($n1802141559000039);
$n1802141559000034.appendChild($n1802141559000037);
	__it.appendChild($n1802141559000034);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
const $n1802141559000040 = () => {
	const __p = $n1802141559000030.parentNode;
	const $n1802141559000041 = document.createDocumentFragment();
const $n1802141559000042 = document.createElement("div");
$n1802141559000042.setAttribute("class", "bg-gray-100 rounded px-3 py-2 mb-2 text-gray-500");
const $n1802141559000043 = document.createTextNode("Statement-mode: list is empty.");
$n1802141559000042.appendChild($n1802141559000043);
	$n1802141559000041.appendChild($n1802141559000042);
	if ($n1802141559000041.childNodes.length > 0) __p.insertBefore($n1802141559000041, $n1802141559000031);
};
$root.appendChild($n1802141559000031);
const $n1802141559000044 = () => { const __l = get(todos); return __l != null && __l.length > 0; };
let $n1802141559000045 = () => {};
const $n1802141559000046 = () => { $n1802141559000045 = reconcile($n1802141559000030, $n1802141559000031, get(todos), (todo) => todo.id, (todo, __i, __e) => $n1802141559000033(todo, __e)); };
let $n1802141559000047 = !$n1802141559000044();
if (!$n1802141559000047) { $n1802141559000046(); } else { $n1802141559000040(); }
const $n1802141559000048 = document.createElement("h2");
$n1802141559000048.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n1802141559000049 = document.createTextNode("Keyed list that starts empty at SSR (hydration)");
$n1802141559000048.appendChild($n1802141559000049);
	$root.appendChild($n1802141559000048);
const $n1802141559000050 = document.createElement("ul");
$n1802141559000050.setAttribute("class", "space-y-2");
$n1802141559000050.setAttribute("data-testid", "late-list");
const $n1802141559000051 = document.createComment('map');
$n1802141559000050.appendChild($n1802141559000051);
let $n1802141559000053 = [];
const $n1802141559000052 = document.createComment('map-end');
const $n1802141559000054 = (todo, __e, __r) => {
	__r = __r || $n1802141559000052;
	const __p = $n1802141559000051.parentNode;
	const __it = document.createDocumentFragment();
const $n1802141559000055 = document.createElement("li");
$n1802141559000055.setAttribute("class", "bg-gray-50 rounded px-3 py-2");
$n1802141559000055.setAttribute("data-testid", "late-row");
const $n1802141559000056 = document.createElement("b");
const $n1802141559000057 = document.createTextNode(String((todo.text) ?? ''));
$n1802141559000056.appendChild($n1802141559000057);
$n1802141559000055.appendChild($n1802141559000056);
const $n1802141559000058 = document.createElement("span");
$n1802141559000058.setAttribute("class", "text-gray-400 text-sm");
const $n1802141559000059 = document.createTextNode("#");
$n1802141559000058.appendChild($n1802141559000059);
const $n1802141559000060 = document.createTextNode(String((todo.id) ?? ''));
$n1802141559000058.appendChild($n1802141559000060);
$n1802141559000055.appendChild($n1802141559000058);
	__it.appendChild($n1802141559000055);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
const $n1802141559000061 = () => {
	const __p = $n1802141559000051.parentNode;
	const $n1802141559000062 = document.createDocumentFragment();
const $n1802141559000063 = document.createElement("li");
$n1802141559000063.setAttribute("class", "bg-gray-100 rounded px-3 py-2 text-gray-500");
$n1802141559000063.setAttribute("data-testid", "late-empty");
const $n1802141559000064 = document.createTextNode("Nothing loaded yet — click Fetch late items.");
$n1802141559000063.appendChild($n1802141559000064);
	$n1802141559000062.appendChild($n1802141559000063);
	if ($n1802141559000062.childNodes.length > 0) __p.insertBefore($n1802141559000062, $n1802141559000052);
};
$n1802141559000050.appendChild($n1802141559000052);
const $n1802141559000065 = () => { const __l = get(lateTodos); return __l != null && __l.length > 0; };
let $n1802141559000066 = () => {};
const $n1802141559000067 = () => { $n1802141559000066 = reconcile($n1802141559000051, $n1802141559000052, get(lateTodos), (todo) => todo.id, (todo, __i, __e) => $n1802141559000054(todo, __e)); };
let $n1802141559000068 = !$n1802141559000065();
if (!$n1802141559000068) { $n1802141559000067(); } else { $n1802141559000061(); }
	$root.appendChild($n1802141559000050);
const $n1802141559000069 = document.createElement("div");
$n1802141559000069.setAttribute("class", "flex gap-2 mb-6");
const $n1802141559000070 = document.createElement("button");
$n1802141559000070.setAttribute("class", "bg-emerald-600 text-white text-sm px-3 py-1 rounded");
$n1802141559000070.setAttribute("data-testid", "late-load");
const $n1802141559000071 = document.createTextNode("Fetch late items");
$n1802141559000070.appendChild($n1802141559000071);
$n1802141559000070.__evh_click = fetchLate;
$n1802141559000070.setAttribute('data-vsk-ev', '');
$n1802141559000069.appendChild($n1802141559000070);
const $n1802141559000072 = document.createElement("button");
$n1802141559000072.setAttribute("class", "bg-red-600 text-white text-sm px-3 py-1 rounded");
$n1802141559000072.setAttribute("data-testid", "late-clear");
const $n1802141559000073 = document.createTextNode("Clear late items");
$n1802141559000072.appendChild($n1802141559000073);
$n1802141559000072.__evh_click = clearLate;
$n1802141559000072.setAttribute('data-vsk-ev', '');
$n1802141559000069.appendChild($n1802141559000072);
	$root.appendChild($n1802141559000069);
const $n1802141559000074 = document.createElement("p");
$n1802141559000074.setAttribute("class", "text-gray-500 text-sm mt-6");
const $n1802141559000075 = document.createTextNode(" The ");
$n1802141559000074.appendChild($n1802141559000075);
const $n1802141559000076 = document.createElement("code");
const $n1802141559000077 = document.createTextNode("empty");
$n1802141559000076.appendChild($n1802141559000077);
$n1802141559000074.appendChild($n1802141559000076);
const $n1802141559000078 = document.createTextNode(" block renders when the list is empty. The list uses ");
$n1802141559000074.appendChild($n1802141559000078);
const $n1802141559000079 = document.createElement("code");
const $n1802141559000080 = document.createTextNode("; key todo.id");
$n1802141559000079.appendChild($n1802141559000080);
$n1802141559000074.appendChild($n1802141559000079);
const $n1802141559000081 = document.createTextNode(" for keyed reconciliation. ");
$n1802141559000074.appendChild($n1802141559000081);
	$root.appendChild($n1802141559000074);
	{
	  let __first = true;
	  effect(() => {
	    const __new = $n1802141559000024();
	    if (__first) { __first = false; __new; return; }
	    if (__new !== $n1802141559000027) {
	      if (__new) { $n1802141559000025(get(todos)); }
	      return;
	    }
	    $n1802141559000027 = !__new;
	    for (const e of $n1802141559000012) destroy_block(e);
	    $n1802141559000012.length = 0;
	    __cleanup($n1802141559000010, $n1802141559000011);
	    if (__new) { $n1802141559000026(); } else { $n1802141559000020(); }
	  });
	}
	{
	  let __first = true;
	  effect(() => {
	    const __new = $n1802141559000044();
	    if (__first) { __first = false; __new; return; }
	    if (__new !== $n1802141559000047) {
	      if (__new) { $n1802141559000045(get(todos)); }
	      return;
	    }
	    $n1802141559000047 = !__new;
	    for (const e of $n1802141559000032) destroy_block(e);
	    $n1802141559000032.length = 0;
	    __cleanup($n1802141559000030, $n1802141559000031);
	    if (__new) { $n1802141559000046(); } else { $n1802141559000040(); }
	  });
	}
	{
	  let __first = true;
	  effect(() => {
	    const __new = $n1802141559000065();
	    if (__first) { __first = false; __new; return; }
	    if (__new !== $n1802141559000068) {
	      if (__new) { $n1802141559000066(get(lateTodos)); }
	      return;
	    }
	    $n1802141559000068 = !__new;
	    for (const e of $n1802141559000053) destroy_block(e);
	    $n1802141559000053.length = 0;
	    __cleanup($n1802141559000051, $n1802141559000052);
	    if (__new) { $n1802141559000067(); } else { $n1802141559000061(); }
	  });
	}
	__vesk_ensure_delegate("click");
	return __pendingChild || $root;
	});
};
__hydrators["EmptyDemo"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
const todos = track(initialTodos);
const lateTodos = track([]);
let $n1802141559000082 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
document.title = "Empty — keyed for-of with empty fallback";
function clear() {
	set(todos, []);
}
function restore() {
	set(todos, [...initialTodos]);
}
function fetchLate() {
	set(lateTodos, [...initialTodos]);
}
function clearLate() {
	set(lateTodos, []);
}
const $n1802141559000084 = __hydrate.nextElement("div", $n1802141559000082 + 1, {"class":"flex gap-2 mb-6"});
$n1802141559000082 = 0;
$n1802141559000084.setAttribute("class", "flex gap-2 mb-6");
const $n1802141559000085 = __hydrate.subWalker($n1802141559000084);
const $n1802141559000086 = $n1802141559000085.nextElement("button", 0);
$n1802141559000086.setAttribute("class", "bg-red-600 text-white text-sm px-3 py-1 rounded");
const $n1802141559000087 = document.createTextNode("Clear");
if ($n1802141559000087.parentNode !== $n1802141559000086) { const __ssr = $n1802141559000086.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000086.insertBefore($n1802141559000087, __ssr[0]); else $n1802141559000086.appendChild($n1802141559000087); }
$n1802141559000086.__evh_click = clear;
$n1802141559000086.setAttribute('data-vsk-ev', '');
if ($n1802141559000086.parentNode !== $n1802141559000084) { if (!$n1802141559000084 || $n1802141559000086.parentNode == null || !$n1802141559000084.contains($n1802141559000086)) $n1802141559000084.appendChild($n1802141559000086); }
const $n1802141559000088 = $n1802141559000085.nextElement("button", 0);
$n1802141559000088.setAttribute("class", "bg-blue-600 text-white text-sm px-3 py-1 rounded");
const $n1802141559000089 = document.createTextNode("Restore");
if ($n1802141559000089.parentNode !== $n1802141559000088) { const __ssr = $n1802141559000088.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000088.insertBefore($n1802141559000089, __ssr[0]); else $n1802141559000088.appendChild($n1802141559000089); }
$n1802141559000088.__evh_click = restore;
$n1802141559000088.setAttribute('data-vsk-ev', '');
if ($n1802141559000088.parentNode !== $n1802141559000084) { if (!$n1802141559000084 || $n1802141559000088.parentNode == null || !$n1802141559000084.contains($n1802141559000088)) $n1802141559000084.appendChild($n1802141559000088); }
	if ($mount === null) $mount = $n1802141559000084;
	if ($n1802141559000084 !== $mount && $n1802141559000084.parentNode == null) $mount.appendChild($n1802141559000084);
const $n1802141559000091 = __hydrate.nextElement("ul", 1);
$n1802141559000091.setAttribute("class", "space-y-2");
const $n1802141559000092 = __hydrate.subWalker($n1802141559000091);
const $n1802141559000093 = document.createComment('map');
let $n1802141559000095 = [];
const $n1802141559000094 = document.createComment('map-end');
const $n1802141559000096 = (todo, __e, __r, __root) => {
	__r = __r || $n1802141559000094;
	const __p = $n1802141559000093.parentNode;
	const __it = document.createDocumentFragment();
const $n1802141559000097 = __root || document.createElement("li");
$n1802141559000097.setAttribute("class", "bg-gray-50 rounded px-3 py-2");
const $n1802141559000098 = $n1802141559000092.subWalker($n1802141559000097);
const $n1802141559000099 = $n1802141559000098.nextElement("b", 0);
const $n1802141559000100 = document.createTextNode(String((todo.text) ?? ''));
if ($n1802141559000100.parentNode !== $n1802141559000099) { const __ssr = $n1802141559000099.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000099.insertBefore($n1802141559000100, __ssr[0]); else $n1802141559000099.appendChild($n1802141559000100); }
if ($n1802141559000099.parentNode !== $n1802141559000097) { if (!$n1802141559000097 || $n1802141559000099.parentNode == null || !$n1802141559000097.contains($n1802141559000099)) $n1802141559000097.appendChild($n1802141559000099); }
const $n1802141559000101 = $n1802141559000098.nextElement("span", 0);
$n1802141559000101.setAttribute("class", "text-gray-400 text-sm");
const $n1802141559000102 = document.createTextNode("#");
if ($n1802141559000102.parentNode !== $n1802141559000101) { const __ssr = $n1802141559000101.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000101.insertBefore($n1802141559000102, __ssr[0]); else $n1802141559000101.appendChild($n1802141559000102); }
const $n1802141559000103 = document.createTextNode(String((todo.id) ?? ''));
if ($n1802141559000103.parentNode !== $n1802141559000101) { const __ssr = $n1802141559000101.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000101.insertBefore($n1802141559000103, __ssr[0]); else $n1802141559000101.appendChild($n1802141559000103); }
if ($n1802141559000101.parentNode !== $n1802141559000097) { if (!$n1802141559000097 || $n1802141559000101.parentNode == null || !$n1802141559000097.contains($n1802141559000101)) $n1802141559000097.appendChild($n1802141559000101); }
	if (__root != null) { if ($n1802141559000097.parentNode == null) __p.insertBefore($n1802141559000097, __root.nextSibling); } else __it.appendChild($n1802141559000097);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
const $n1802141559000104 = (__cl) => {
	const __p = $n1802141559000093.parentNode;
const $n1802141559000106 = $n1802141559000092.nextElement("li", 0);
$n1802141559000106.setAttribute("class", "bg-gray-100 rounded px-3 py-2 text-gray-500");
const $n1802141559000107 = document.createTextNode("No todos yet — click Restore to add some.");
if ($n1802141559000107.parentNode !== $n1802141559000106) { const __ssr = $n1802141559000106.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000106.insertBefore($n1802141559000107, __ssr[0]); else $n1802141559000106.appendChild($n1802141559000107); }
	if (__cl) __cl.push($n1802141559000106); else __p.insertBefore($n1802141559000106, $n1802141559000094);
};
const $n1802141559000108 = () => { const __l = get(todos); return __l != null && __l.length > 0; };
let $n1802141559000109 = () => {};
const $n1802141559000110 = () => { $n1802141559000109 = reconcileHydrated($n1802141559000093, $n1802141559000094, get(todos), (todo) => todo.id, (todo, __i, __e, __root) => $n1802141559000096(todo, __e, null, __root), __hydrate, $n1802141559000091, 0); };
let $n1802141559000111 = !$n1802141559000108();
const $n1802141559000112 = [];
if (!$n1802141559000111) { $n1802141559000110(); } else { $n1802141559000104($n1802141559000112); }
__place($n1802141559000093, $n1802141559000094, $n1802141559000112, $n1802141559000091);
	if ($mount === null) $mount = $n1802141559000091;
	if ($n1802141559000091 !== $mount && $n1802141559000091.parentNode == null) $mount.appendChild($n1802141559000091);
const $n1802141559000114 = document.createComment('map');
let $n1802141559000116 = [];
const $n1802141559000115 = document.createComment('map-end');
const $n1802141559000117 = (todo, __e, __r, __root) => {
	__r = __r || $n1802141559000115;
	const __p = $n1802141559000114.parentNode;
	const __it = document.createDocumentFragment();
const $n1802141559000118 = __root || document.createElement("div");
$n1802141559000118.setAttribute("class", "bg-gray-50 rounded px-3 py-2 mb-2");
const $n1802141559000119 = __hydrate.subWalker($n1802141559000118);
const $n1802141559000120 = $n1802141559000119.nextElement("b", 0);
const $n1802141559000121 = document.createTextNode(String((todo.text) ?? ''));
if ($n1802141559000121.parentNode !== $n1802141559000120) { const __ssr = $n1802141559000120.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000120.insertBefore($n1802141559000121, __ssr[0]); else $n1802141559000120.appendChild($n1802141559000121); }
if ($n1802141559000120.parentNode !== $n1802141559000118) { if (!$n1802141559000118 || $n1802141559000120.parentNode == null || !$n1802141559000118.contains($n1802141559000120)) $n1802141559000118.appendChild($n1802141559000120); }
const $n1802141559000122 = $n1802141559000119.nextElement("span", 0);
$n1802141559000122.setAttribute("class", "text-gray-400 text-sm");
const $n1802141559000123 = document.createTextNode("#");
if ($n1802141559000123.parentNode !== $n1802141559000122) { const __ssr = $n1802141559000122.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000122.insertBefore($n1802141559000123, __ssr[0]); else $n1802141559000122.appendChild($n1802141559000123); }
const $n1802141559000124 = document.createTextNode(String((todo.id) ?? ''));
if ($n1802141559000124.parentNode !== $n1802141559000122) { const __ssr = $n1802141559000122.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000122.insertBefore($n1802141559000124, __ssr[0]); else $n1802141559000122.appendChild($n1802141559000124); }
if ($n1802141559000122.parentNode !== $n1802141559000118) { if (!$n1802141559000118 || $n1802141559000122.parentNode == null || !$n1802141559000118.contains($n1802141559000122)) $n1802141559000118.appendChild($n1802141559000122); }
	if (__root != null) { if ($n1802141559000118.parentNode == null) __p.insertBefore($n1802141559000118, __root.nextSibling); } else __it.appendChild($n1802141559000118);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
const $n1802141559000125 = (__cl) => {
	const __p = $n1802141559000114.parentNode;
const $n1802141559000127 = __hydrate.nextElement("div", 0);
$n1802141559000127.setAttribute("class", "bg-gray-100 rounded px-3 py-2 mb-2 text-gray-500");
const $n1802141559000128 = document.createTextNode("Statement-mode: list is empty.");
if ($n1802141559000128.parentNode !== $n1802141559000127) { const __ssr = $n1802141559000127.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000127.insertBefore($n1802141559000128, __ssr[0]); else $n1802141559000127.appendChild($n1802141559000128); }
	if (__cl) __cl.push($n1802141559000127); else __p.insertBefore($n1802141559000127, $n1802141559000115);
};
const $n1802141559000129 = () => { const __l = get(todos); return __l != null && __l.length > 0; };
let $n1802141559000130 = () => {};
const $n1802141559000131 = () => { $n1802141559000130 = reconcileHydrated($n1802141559000114, $n1802141559000115, get(todos), (todo) => todo.id, (todo, __i, __e, __root) => $n1802141559000117(todo, __e, null, __root), __hydrate, $root, 1); };
let $n1802141559000132 = !$n1802141559000129();
const $n1802141559000133 = [];
if (!$n1802141559000132) { $n1802141559000131(); } else { $n1802141559000125($n1802141559000133); }
__place($n1802141559000114, $n1802141559000115, $n1802141559000133, $root);
const $n1802141559000135 = __hydrate.nextElement("ul", 1);
$n1802141559000135.setAttribute("class", "space-y-2");
$n1802141559000135.setAttribute("data-testid", "late-list");
const $n1802141559000136 = __hydrate.subWalker($n1802141559000135);
const $n1802141559000137 = document.createComment('map');
let $n1802141559000139 = [];
const $n1802141559000138 = document.createComment('map-end');
const $n1802141559000140 = (todo, __e, __r, __root) => {
	__r = __r || $n1802141559000138;
	const __p = $n1802141559000137.parentNode;
	const __it = document.createDocumentFragment();
const $n1802141559000141 = __root || document.createElement("li");
$n1802141559000141.setAttribute("class", "bg-gray-50 rounded px-3 py-2");
$n1802141559000141.setAttribute("data-testid", "late-row");
const $n1802141559000142 = $n1802141559000136.subWalker($n1802141559000141);
const $n1802141559000143 = $n1802141559000142.nextElement("b", 0);
const $n1802141559000144 = document.createTextNode(String((todo.text) ?? ''));
if ($n1802141559000144.parentNode !== $n1802141559000143) { const __ssr = $n1802141559000143.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000143.insertBefore($n1802141559000144, __ssr[0]); else $n1802141559000143.appendChild($n1802141559000144); }
if ($n1802141559000143.parentNode !== $n1802141559000141) { if (!$n1802141559000141 || $n1802141559000143.parentNode == null || !$n1802141559000141.contains($n1802141559000143)) $n1802141559000141.appendChild($n1802141559000143); }
const $n1802141559000145 = $n1802141559000142.nextElement("span", 0);
$n1802141559000145.setAttribute("class", "text-gray-400 text-sm");
const $n1802141559000146 = document.createTextNode("#");
if ($n1802141559000146.parentNode !== $n1802141559000145) { const __ssr = $n1802141559000145.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000145.insertBefore($n1802141559000146, __ssr[0]); else $n1802141559000145.appendChild($n1802141559000146); }
const $n1802141559000147 = document.createTextNode(String((todo.id) ?? ''));
if ($n1802141559000147.parentNode !== $n1802141559000145) { const __ssr = $n1802141559000145.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000145.insertBefore($n1802141559000147, __ssr[0]); else $n1802141559000145.appendChild($n1802141559000147); }
if ($n1802141559000145.parentNode !== $n1802141559000141) { if (!$n1802141559000141 || $n1802141559000145.parentNode == null || !$n1802141559000141.contains($n1802141559000145)) $n1802141559000141.appendChild($n1802141559000145); }
	if (__root != null) { if ($n1802141559000141.parentNode == null) __p.insertBefore($n1802141559000141, __root.nextSibling); } else __it.appendChild($n1802141559000141);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
const $n1802141559000148 = (__cl) => {
	const __p = $n1802141559000137.parentNode;
const $n1802141559000150 = $n1802141559000136.nextElement("li", 0);
$n1802141559000150.setAttribute("class", "bg-gray-100 rounded px-3 py-2 text-gray-500");
$n1802141559000150.setAttribute("data-testid", "late-empty");
const $n1802141559000151 = document.createTextNode("Nothing loaded yet — click Fetch late items.");
if ($n1802141559000151.parentNode !== $n1802141559000150) { const __ssr = $n1802141559000150.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000150.insertBefore($n1802141559000151, __ssr[0]); else $n1802141559000150.appendChild($n1802141559000151); }
	if (__cl) __cl.push($n1802141559000150); else __p.insertBefore($n1802141559000150, $n1802141559000138);
};
const $n1802141559000152 = () => { const __l = get(lateTodos); return __l != null && __l.length > 0; };
let $n1802141559000153 = () => {};
const $n1802141559000154 = () => { $n1802141559000153 = reconcileHydrated($n1802141559000137, $n1802141559000138, get(lateTodos), (todo) => todo.id, (todo, __i, __e, __root) => $n1802141559000140(todo, __e, null, __root), __hydrate, $n1802141559000135, 0); };
let $n1802141559000155 = !$n1802141559000152();
const $n1802141559000156 = [];
if (!$n1802141559000155) { $n1802141559000154(); } else { $n1802141559000148($n1802141559000156); }
__place($n1802141559000137, $n1802141559000138, $n1802141559000156, $n1802141559000135);
	if ($mount === null) $mount = $n1802141559000135;
	if ($n1802141559000135 !== $mount && $n1802141559000135.parentNode == null) $mount.appendChild($n1802141559000135);
const $n1802141559000157 = __hydrate.nextElement("div", 0);
$n1802141559000157.setAttribute("class", "flex gap-2 mb-6");
const $n1802141559000158 = __hydrate.subWalker($n1802141559000157);
const $n1802141559000159 = $n1802141559000158.nextElement("button", 0);
$n1802141559000159.setAttribute("class", "bg-emerald-600 text-white text-sm px-3 py-1 rounded");
$n1802141559000159.setAttribute("data-testid", "late-load");
const $n1802141559000160 = document.createTextNode("Fetch late items");
if ($n1802141559000160.parentNode !== $n1802141559000159) { const __ssr = $n1802141559000159.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000159.insertBefore($n1802141559000160, __ssr[0]); else $n1802141559000159.appendChild($n1802141559000160); }
$n1802141559000159.__evh_click = fetchLate;
$n1802141559000159.setAttribute('data-vsk-ev', '');
if ($n1802141559000159.parentNode !== $n1802141559000157) { if (!$n1802141559000157 || $n1802141559000159.parentNode == null || !$n1802141559000157.contains($n1802141559000159)) $n1802141559000157.appendChild($n1802141559000159); }
const $n1802141559000161 = $n1802141559000158.nextElement("button", 0);
$n1802141559000161.setAttribute("class", "bg-red-600 text-white text-sm px-3 py-1 rounded");
$n1802141559000161.setAttribute("data-testid", "late-clear");
const $n1802141559000162 = document.createTextNode("Clear late items");
if ($n1802141559000162.parentNode !== $n1802141559000161) { const __ssr = $n1802141559000161.__vsk_ssrEls || []; if (0 < __ssr.length) $n1802141559000161.insertBefore($n1802141559000162, __ssr[0]); else $n1802141559000161.appendChild($n1802141559000162); }
$n1802141559000161.__evh_click = clearLate;
$n1802141559000161.setAttribute('data-vsk-ev', '');
if ($n1802141559000161.parentNode !== $n1802141559000157) { if (!$n1802141559000157 || $n1802141559000161.parentNode == null || !$n1802141559000157.contains($n1802141559000161)) $n1802141559000157.appendChild($n1802141559000161); }
	if ($mount === null) $mount = $n1802141559000157;
	if ($n1802141559000157 !== $mount && $n1802141559000157.parentNode == null) $mount.appendChild($n1802141559000157);
	{
	  let __first = true;
	  effect(() => {
	    const __new = $n1802141559000108();
	    if (__first) { __first = false; __new; return; }
	    if (__new !== $n1802141559000111) {
	      if (__new) { $n1802141559000109(get(todos)); }
	      return;
	    }
	    $n1802141559000111 = !__new;
	    for (const e of $n1802141559000095) destroy_block(e);
	    $n1802141559000095.length = 0;
	    __cleanup($n1802141559000093, $n1802141559000094);
	    if (__new) { $n1802141559000110(); } else { $n1802141559000104(); }
	  });
	}
	{
	  let __first = true;
	  effect(() => {
	    const __new = $n1802141559000129();
	    if (__first) { __first = false; __new; return; }
	    if (__new !== $n1802141559000132) {
	      if (__new) { $n1802141559000130(get(todos)); }
	      return;
	    }
	    $n1802141559000132 = !__new;
	    for (const e of $n1802141559000116) destroy_block(e);
	    $n1802141559000116.length = 0;
	    __cleanup($n1802141559000114, $n1802141559000115);
	    if (__new) { $n1802141559000131(); } else { $n1802141559000125(); }
	  });
	}
	{
	  let __first = true;
	  effect(() => {
	    const __new = $n1802141559000152();
	    if (__first) { __first = false; __new; return; }
	    if (__new !== $n1802141559000155) {
	      if (__new) { $n1802141559000153(get(lateTodos)); }
	      return;
	    }
	    $n1802141559000155 = !__new;
	    for (const e of $n1802141559000139) destroy_block(e);
	    $n1802141559000139.length = 0;
	    __cleanup($n1802141559000137, $n1802141559000138);
	    if (__new) { $n1802141559000154(); } else { $n1802141559000148(); }
	  });
	}
	__vesk_ensure_delegate("click");
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Empty", { get: () => __components["EmptyDemo"], configurable: true });

Object.defineProperty(__hydrators, "Page_Empty", { get: () => __hydrators["EmptyDemo"], configurable: true });
})();
