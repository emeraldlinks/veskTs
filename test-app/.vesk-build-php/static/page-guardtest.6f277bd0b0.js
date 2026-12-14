(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["GuardTest"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const open = track(false);
document.title = "GuardTest — bare return guard clause";
const $n422304331000000 = document.createElement("h1");
$n422304331000000.setAttribute("class", "text-3xl font-bold mb-4");
const $n422304331000001 = document.createTextNode("GuardTest");
$n422304331000000.appendChild($n422304331000001);
	$root.appendChild($n422304331000000);
const $n422304331000002 = document.createElement("p");
$n422304331000002.setAttribute("class", "g-hidden");
if (__components["GuardBadge"] == null) throw new Error("Component \"GuardBadge\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n422304331000003 = toDomNode(__components["GuardBadge"]({ "latest": null }));
$n422304331000002.appendChild($n422304331000003);
	$root.appendChild($n422304331000002);
const $n422304331000004 = document.createElement("p");
$n422304331000004.setAttribute("class", "g-shown");
if (__components["GuardBadge"] == null) throw new Error("Component \"GuardBadge\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n422304331000005 = toDomNode(__components["GuardBadge"]({ "latest": { version: '0.2.33' } }));
$n422304331000004.appendChild($n422304331000005);
	$root.appendChild($n422304331000004);
const $n422304331000006 = document.createElement("button");
$n422304331000006.setAttribute("type", "button");
$n422304331000006.setAttribute("id", "icon-btn");
$n422304331000006.setAttribute("class", "btn-icon");
const $n422304331000007 = document.createComment('if');
$n422304331000006.appendChild($n422304331000007);
let $n422304331000009 = [];
const $n422304331000008 = document.createComment('if-end');
const $n422304331000010 = () => {
	const __p = $n422304331000007.parentNode;
	const $n422304331000011 = document.createDocumentFragment();
const $n422304331000012 = document.createElement("span");
$n422304331000012.setAttribute("class", "icon-check");
const $n422304331000013 = document.createTextNode("✓");
$n422304331000012.appendChild($n422304331000013);
	$n422304331000011.appendChild($n422304331000012);
	__p.insertBefore($n422304331000011, $n422304331000008);
};
const $n422304331000014 = () => {
	const __p = $n422304331000007.parentNode;
	const $n422304331000015 = document.createDocumentFragment();
const $n422304331000016 = document.createElement("span");
$n422304331000016.setAttribute("class", "icon-cross");
const $n422304331000017 = document.createTextNode("✗");
$n422304331000016.appendChild($n422304331000017);
	$n422304331000015.appendChild($n422304331000016);
	__p.insertBefore($n422304331000015, $n422304331000008);
};
$n422304331000006.appendChild($n422304331000008);
const $n422304331000018 = get(open);
if ($n422304331000018) { $n422304331000010(); } else { $n422304331000014(); }
$n422304331000006.__evh_click = () => {
	set(open, !get(open));
};
$n422304331000006.setAttribute('data-vsk-ev', '');
	$root.appendChild($n422304331000006);
	{
	    let __iv = $n422304331000018;
	    effect(() => {
	      const __nv = get(open);
	      if (__nv !== __iv) {
	        for (const e of $n422304331000009) destroy_block(e);
	        $n422304331000009.length = 0;
	        __cleanup($n422304331000007, $n422304331000008);
	        if (__nv) { $n422304331000010(); } else { $n422304331000014(); }
	        __iv = __nv;
	      }
	    });
	  }
	__vesk_ensure_delegate("click");
	return __pendingChild || $root;
	});
};

__components["GuardBadge"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n422304331000019 = document.createComment('if');
$root.appendChild($n422304331000019);
let $n422304331000021 = [];
const $n422304331000020 = document.createComment('if-end');
const $n422304331000022 = () => {
	const __p = $n422304331000019.parentNode;
	const $n422304331000023 = document.createDocumentFragment();
	__p.insertBefore($n422304331000023, $n422304331000020);
};
const $n422304331000024 = () => {
	const __p = $n422304331000019.parentNode;
	const $n422304331000025 = document.createDocumentFragment();
const $n422304331000026 = document.createElement("span");
$n422304331000026.setAttribute("class", "badge-shown");
const $n422304331000027 = document.createTextNode("v");
$n422304331000026.appendChild($n422304331000027);
const $n422304331000028 = document.createTextNode('');
$n422304331000021.push(effect(() => { const __v = props.latest.version; $n422304331000028.data = __v == null ? '' : String(__v); }));
$n422304331000026.appendChild($n422304331000028);
	$n422304331000025.appendChild($n422304331000026);
	__p.insertBefore($n422304331000025, $n422304331000020);
};
$root.appendChild($n422304331000020);
const $n422304331000029 = props.latest === null;
if ($n422304331000029) { $n422304331000022(); } else { $n422304331000024(); }
	{
	    let __iv = $n422304331000029;
	    effect(() => {
	      const __nv = props.latest === null;
	      if (__nv !== __iv) {
	        for (const e of $n422304331000021) destroy_block(e);
	        $n422304331000021.length = 0;
	        __cleanup($n422304331000019, $n422304331000020);
	        if (__nv) { $n422304331000022(); } else { $n422304331000024(); }
	        __iv = __nv;
	      }
	    });
	  }
	return __pendingChild || $root;
	});
};
__hydrators["GuardTest"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
const open = track(false);
let $n422304331000030 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
document.title = "GuardTest — bare return guard clause";
const $n422304331000032 = __hydrate.nextElement("p", $n422304331000030 + 1, {"class":"g-hidden"});
$n422304331000030 = 0;
$n422304331000032.setAttribute("class", "g-hidden");
const $n422304331000033 = __hydrate.subWalker($n422304331000032);
if (__hydrators["GuardBadge"] == null) throw new Error("Component \"GuardBadge\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
let $n422304331000034 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n422304331000034 = toDomNode(__hydrators["GuardBadge"]({ "latest": null }, __registry, $n422304331000033)); } finally { if (__hydrate) __hydrate.childFrame--; }
if ($n422304331000034.parentNode !== $n422304331000032) { if (!$n422304331000032 || $n422304331000034.parentNode == null || !$n422304331000032.contains($n422304331000034)) $n422304331000032.appendChild($n422304331000034); }
	if ($mount === null) $mount = $n422304331000032;
	if ($n422304331000032 !== $mount && $n422304331000032.parentNode == null) $mount.appendChild($n422304331000032);
const $n422304331000035 = __hydrate.nextElement("p", 0);
$n422304331000035.setAttribute("class", "g-shown");
const $n422304331000036 = __hydrate.subWalker($n422304331000035);
if (__hydrators["GuardBadge"] == null) throw new Error("Component \"GuardBadge\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
let $n422304331000037 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n422304331000037 = toDomNode(__hydrators["GuardBadge"]({ "latest": { version: '0.2.33' } }, __registry, $n422304331000036)); } finally { if (__hydrate) __hydrate.childFrame--; }
if ($n422304331000037.parentNode !== $n422304331000035) { if (!$n422304331000035 || $n422304331000037.parentNode == null || !$n422304331000035.contains($n422304331000037)) $n422304331000035.appendChild($n422304331000037); }
	if ($mount === null) $mount = $n422304331000035;
	if ($n422304331000035 !== $mount && $n422304331000035.parentNode == null) $mount.appendChild($n422304331000035);
const $n422304331000038 = __hydrate.nextElement("button", 0);
$n422304331000038.setAttribute("type", "button");
$n422304331000038.setAttribute("id", "icon-btn");
$n422304331000038.setAttribute("class", "btn-icon");
const $n422304331000039 = __hydrate.subWalker($n422304331000038);
const $n422304331000040 = document.createComment('if');
let $n422304331000042 = [];
const $n422304331000041 = document.createComment('if-end');
const $n422304331000043 = () => {
	const __cl = [];
const $n422304331000045 = $n422304331000039.nextElement("span", 0, {"class":"icon-check"});
$n422304331000045.setAttribute("class", "icon-check");
const $n422304331000046 = document.createTextNode("✓");
if ($n422304331000046.parentNode !== $n422304331000045) { const __ssr = $n422304331000045.__vsk_ssrEls || []; if (0 < __ssr.length) $n422304331000045.insertBefore($n422304331000046, __ssr[0]); else $n422304331000045.appendChild($n422304331000046); }
	__cl.push($n422304331000045);
	__place($n422304331000040, $n422304331000041, __cl, $n422304331000038);
};
const $n422304331000047 = () => {
	const __cl = [];
const $n422304331000049 = $n422304331000039.nextElement("span", 0, {"class":"icon-cross"});
$n422304331000049.setAttribute("class", "icon-cross");
const $n422304331000050 = document.createTextNode("✗");
if ($n422304331000050.parentNode !== $n422304331000049) { const __ssr = $n422304331000049.__vsk_ssrEls || []; if (0 < __ssr.length) $n422304331000049.insertBefore($n422304331000050, __ssr[0]); else $n422304331000049.appendChild($n422304331000050); }
	__cl.push($n422304331000049);
	__place($n422304331000040, $n422304331000041, __cl, $n422304331000038);
};
const $n422304331000051 = get(open);
if ($n422304331000039 && typeof $n422304331000039.discardStructuralRegion === 'function' && $n422304331000039.discardStructuralRegion([{ tag: "span", descriptor: {"class":"icon-check"}, count: 1 }, { tag: "span", descriptor: {"class":"icon-cross"}, count: 1 }], ($n422304331000051 ? 0 : 1))) {}
if ($n422304331000051) { $n422304331000043(); } else { $n422304331000047(); }
$n422304331000038.__evh_click = () => {
	set(open, !get(open));
};
$n422304331000038.setAttribute('data-vsk-ev', '');
	if ($mount === null) $mount = $n422304331000038;
	if ($n422304331000038 !== $mount && $n422304331000038.parentNode == null) $mount.appendChild($n422304331000038);
	{
	    let __iv = $n422304331000051;
	    effect(() => {
	      const __nv = get(open);
	      if (__nv !== __iv) {
	        for (const e of $n422304331000042) destroy_block(e);
	        $n422304331000042.length = 0;
	        __cleanup($n422304331000040, $n422304331000041);
	        if (__nv) { $n422304331000043(); } else { $n422304331000047(); }
	        __iv = __nv;
	      }
	    });
	  }
	__vesk_ensure_delegate("click");
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};

__hydrators["GuardBadge"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n422304331000052 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n422304331000053 = document.createComment('if');
let $n422304331000055 = [];
const $n422304331000054 = document.createComment('if-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n422304331000053, $n422304331000052);
	__hydrate.insertBeforeNextClaim($n422304331000054, $n422304331000052);
}
const $n422304331000056 = () => {
	const __cl = [];
	__place($n422304331000053, $n422304331000054, __cl, $root);
};
const $n422304331000058 = () => {
	const __cl = [];
const $n422304331000060 = __hydrate.nextElement("span", $n422304331000052, {"class":"badge-shown"});
$n422304331000052 = 0;
$n422304331000060.setAttribute("class", "badge-shown");
const $n422304331000061 = document.createTextNode("v");
if ($n422304331000061.parentNode !== $n422304331000060) { const __ssr = $n422304331000060.__vsk_ssrEls || []; if (0 < __ssr.length) $n422304331000060.insertBefore($n422304331000061, __ssr[0]); else $n422304331000060.appendChild($n422304331000061); }
const $n422304331000062 = document.createTextNode('');
$n422304331000055.push(effect(() => { const __v = props.latest.version; $n422304331000062.data = __v == null ? '' : String(__v); }));
if ($n422304331000062.parentNode !== $n422304331000060) { const __ssr = $n422304331000060.__vsk_ssrEls || []; if (0 < __ssr.length) $n422304331000060.insertBefore($n422304331000062, __ssr[0]); else $n422304331000060.appendChild($n422304331000062); }
	__cl.push($n422304331000060);
	__place($n422304331000053, $n422304331000054, __cl, $root);
};
const $n422304331000063 = props.latest === null;
if (__hydrate && typeof __hydrate.discardStructuralRegion === 'function' && __hydrate.discardStructuralRegion([{ tag: undefined, descriptor: null, count: 0 }, { tag: "span", descriptor: {"class":"badge-shown"}, count: 1 }], ($n422304331000063 ? 0 : 1), $n422304331000052)) { $n422304331000052 = 0;}
if ($n422304331000063) { $n422304331000056(); } else { $n422304331000058(); }
	{
	    let __iv = $n422304331000063;
	    effect(() => {
	      const __nv = props.latest === null;
	      if (__nv !== __iv) {
	        for (const e of $n422304331000055) destroy_block(e);
	        $n422304331000055.length = 0;
	        __cleanup($n422304331000053, $n422304331000054);
	        if (__nv) { $n422304331000056(); } else { $n422304331000058(); }
	        __iv = __nv;
	      }
	    });
	  }
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Guardtest", { get: () => __components["GuardTest"], configurable: true });

Object.defineProperty(__hydrators, "Page_Guardtest", { get: () => __hydrators["GuardTest"], configurable: true });
})();
