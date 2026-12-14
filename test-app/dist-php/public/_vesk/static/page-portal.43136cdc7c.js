(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["PortalPage"] = async (props) => {
	return __vesk_component(props, async (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
document.title = "Portal — layout hydration fixture";
const posts = await useFetch('/api/posts');
const $n1623885226000000 = document.createElement("h1");
$n1623885226000000.setAttribute("class", "portal-h1 text-3xl font-bold mb-4");
const $n1623885226000001 = document.createTextNode("Portal");
$n1623885226000000.appendChild($n1623885226000001);
	$root.appendChild($n1623885226000000);
const $n1623885226000002 = document.createElement("p");
$n1623885226000002.setAttribute("class", "text-gray-500 mb-6");
const $n1623885226000003 = document.createTextNode(" Async page inside an async layout with an async footer badge — the shape that used to twin footers and misorder slots after hydration. ");
$n1623885226000002.appendChild($n1623885226000003);
	$root.appendChild($n1623885226000002);
const $n1623885226000004 = document.createComment('if');
$root.appendChild($n1623885226000004);
let $n1623885226000006 = [];
const $n1623885226000005 = document.createComment('if-end');
const $n1623885226000007 = async () => {
	const __p = $n1623885226000004.parentNode;
	const $n1623885226000008 = document.createDocumentFragment();
const $n1623885226000009 = document.createElement("p");
$n1623885226000009.setAttribute("class", "portal-empty");
const $n1623885226000010 = document.createTextNode("No posts.");
$n1623885226000009.appendChild($n1623885226000010);
	$n1623885226000008.appendChild($n1623885226000009);
	__p.insertBefore($n1623885226000008, $n1623885226000005);
};
const $n1623885226000011 = async () => {
	const __p = $n1623885226000004.parentNode;
	const $n1623885226000012 = document.createDocumentFragment();
const $n1623885226000013 = document.createElement("h2");
$n1623885226000013.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n1623885226000014 = document.createTextNode("Portal posts");
$n1623885226000013.appendChild($n1623885226000014);
	$n1623885226000012.appendChild($n1623885226000013);
const $n1623885226000015 = document.createComment('map');
$n1623885226000012.appendChild($n1623885226000015);
let $n1623885226000017 = [];
const $n1623885226000016 = document.createComment('map-end');
const $n1623885226000018 = async (post, __e, __r) => {
	__r = __r || $n1623885226000016;
	const __p = $n1623885226000015.parentNode;
	const __it = document.createDocumentFragment();
const $n1623885226000019 = document.createElement("div");
$n1623885226000019.setAttribute("class", "bg-white rounded-lg p-4 mb-3 shadow-sm border border-gray-100");
const $n1623885226000020 = document.createElement("h3");
$n1623885226000020.setAttribute("class", "font-semibold");
const $n1623885226000021 = document.createTextNode(String((post.title) ?? ''));
$n1623885226000020.appendChild($n1623885226000021);
$n1623885226000019.appendChild($n1623885226000020);
const $n1623885226000022 = document.createElement("p");
$n1623885226000022.setAttribute("class", "text-gray-500 text-sm");
const $n1623885226000023 = document.createTextNode(String((post.excerpt) ?? ''));
$n1623885226000022.appendChild($n1623885226000023);
$n1623885226000019.appendChild($n1623885226000022);
	__it.appendChild($n1623885226000019);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
$n1623885226000012.appendChild($n1623885226000016);
const $n1623885226000024 = () => { const __l = posts; return __l != null && __l.length > 0; };
for (const post of posts) {
	await $n1623885226000018(post, $n1623885226000017);
}
	__p.insertBefore($n1623885226000012, $n1623885226000005);
};
$root.appendChild($n1623885226000005);
const $n1623885226000025 = posts.length === 0;
if ($n1623885226000025) { await $n1623885226000007(); } else { await $n1623885226000011(); }
	return __pendingChild || $root;
	});
};
__hydrators["PortalPage"] = async (props, __registry, __hydrate) => {
	return __vesk_component(props, async (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n1623885226000026 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
document.title = "Portal — layout hydration fixture";
const posts = await useFetch('/api/posts');
let $n1623885226000029 = 2; // first-claim budget: region SSR sits 2 slot(s) past the walker cursor
const $n1623885226000030 = document.createComment('if');
let $n1623885226000032 = [];
const $n1623885226000031 = document.createComment('if-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n1623885226000030, $n1623885226000029);
	__hydrate.insertBeforeNextClaim($n1623885226000031, $n1623885226000029);
}
const $n1623885226000033 = async () => {
	const __cl = [];
const $n1623885226000035 = __hydrate.nextElement("p", $n1623885226000029, {"class":"portal-empty"});
$n1623885226000029 = 0;
$n1623885226000035.setAttribute("class", "portal-empty");
const $n1623885226000036 = document.createTextNode("No posts.");
if ($n1623885226000036.parentNode !== $n1623885226000035) { const __ssr = $n1623885226000035.__vsk_ssrEls || []; if (0 < __ssr.length) $n1623885226000035.insertBefore($n1623885226000036, __ssr[0]); else $n1623885226000035.appendChild($n1623885226000036); }
	__cl.push($n1623885226000035);
	__place($n1623885226000030, $n1623885226000031, __cl, $root);
};
const $n1623885226000037 = async () => {
	const __cl = [];
const $n1623885226000039 = __hydrate.nextElement("h2", $n1623885226000029, {"class":"text-xl font-semibold mt-6 mb-2"});
$n1623885226000029 = 0;
$n1623885226000039.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n1623885226000040 = document.createTextNode("Portal posts");
if ($n1623885226000040.parentNode !== $n1623885226000039) { const __ssr = $n1623885226000039.__vsk_ssrEls || []; if (0 < __ssr.length) $n1623885226000039.insertBefore($n1623885226000040, __ssr[0]); else $n1623885226000039.appendChild($n1623885226000040); }
	__cl.push($n1623885226000039);
const $n1623885226000041 = document.createComment('map');
let $n1623885226000043 = [];
const $n1623885226000042 = document.createComment('map-end');
const $n1623885226000044 = async (post, __e, __r, __cl) => {
	__r = __r || $n1623885226000042;
	const __p = $n1623885226000041.parentNode;
const $n1623885226000045 = __hydrate.nextElement("div", $n1623885226000029);
$n1623885226000029 = 0;
$n1623885226000045.setAttribute("class", "bg-white rounded-lg p-4 mb-3 shadow-sm border border-gray-100");
const $n1623885226000046 = __hydrate.subWalker($n1623885226000045);
const $n1623885226000047 = $n1623885226000046.nextElement("h3", 0);
$n1623885226000047.setAttribute("class", "font-semibold");
const $n1623885226000048 = document.createTextNode(String((post.title) ?? ''));
if ($n1623885226000048.parentNode !== $n1623885226000047) { const __ssr = $n1623885226000047.__vsk_ssrEls || []; if (0 < __ssr.length) $n1623885226000047.insertBefore($n1623885226000048, __ssr[0]); else $n1623885226000047.appendChild($n1623885226000048); }
if ($n1623885226000047.parentNode !== $n1623885226000045) { if (!$n1623885226000045 || $n1623885226000047.parentNode == null || !$n1623885226000045.contains($n1623885226000047)) $n1623885226000045.appendChild($n1623885226000047); }
const $n1623885226000049 = $n1623885226000046.nextElement("p", 0);
$n1623885226000049.setAttribute("class", "text-gray-500 text-sm");
const $n1623885226000050 = document.createTextNode(String((post.excerpt) ?? ''));
if ($n1623885226000050.parentNode !== $n1623885226000049) { const __ssr = $n1623885226000049.__vsk_ssrEls || []; if (0 < __ssr.length) $n1623885226000049.insertBefore($n1623885226000050, __ssr[0]); else $n1623885226000049.appendChild($n1623885226000050); }
if ($n1623885226000049.parentNode !== $n1623885226000045) { if (!$n1623885226000045 || $n1623885226000049.parentNode == null || !$n1623885226000045.contains($n1623885226000049)) $n1623885226000045.appendChild($n1623885226000049); }
	if (__cl) __cl.push($n1623885226000045); else __p.insertBefore($n1623885226000045, __r);
};
const $n1623885226000051 = () => { const __l = posts; return __l != null && __l.length > 0; };
const $n1623885226000052 = [];
for (const post of posts) {
	await $n1623885226000044(post, $n1623885226000043, null, $n1623885226000052);
}
__place($n1623885226000041, $n1623885226000042, $n1623885226000052, $root);
	__place($n1623885226000030, $n1623885226000031, __cl, $root);
};
const $n1623885226000053 = posts.length === 0;
if (__hydrate && typeof __hydrate.discardStructuralRegion === 'function' && __hydrate.discardStructuralRegion([{ tag: "p", descriptor: {"class":"portal-empty"}, count: 1 }, { tag: "h2", descriptor: {"class":"text-xl font-semibold mt-6 mb-2"}, count: 2 }], ($n1623885226000053 ? 0 : 1), $n1623885226000029)) { $n1623885226000029 = 0;}
if ($n1623885226000053) { await $n1623885226000033(); } else { await $n1623885226000037(); }
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Portal", { get: () => __components["PortalPage"], configurable: true });

Object.defineProperty(__hydrators, "Page_Portal", { get: () => __hydrators["PortalPage"], configurable: true });

{
const portalLinks = [
	{ label: 'overview', href: '/portal' },
	{ label: 'guides', href: '/portal/guides' },
	{ label: 'async', href: '/async' },
	{ label: 'map', href: '/map' }
];


__components["PortalNav"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const open = track(false);
const $n3173135781000000 = document.createElement("header");
$n3173135781000000.setAttribute("class", "portal-nav sticky top-0 z-40 border-b border-gray-200 bg-white/90");
const $n3173135781000001 = document.createElement("div");
$n3173135781000001.setAttribute("class", "mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-3");
const $n3173135781000003 = (() => { const $f = document.createDocumentFragment();
const $n3173135781000004 = document.createElement("span");
$n3173135781000004.setAttribute("class", "grid size-6 place-items-center bg-black text-[11px] font-bold text-white");
const $n3173135781000005 = document.createTextNode("P");
$n3173135781000004.appendChild($n3173135781000005);
$f.appendChild($n3173135781000004);
const $n3173135781000006 = document.createElement("span");
$n3173135781000006.setAttribute("class", "text-sm font-semibold tracking-tight text-black");
const $n3173135781000007 = document.createTextNode("portal");
$n3173135781000006.appendChild($n3173135781000007);
$f.appendChild($n3173135781000006);
const $n3173135781000008 = document.createElement("span");
$n3173135781000008.setAttribute("class", "hidden font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 sm:inline");
const $n3173135781000009 = document.createTextNode("layout-stress");
$n3173135781000008.appendChild($n3173135781000009);
$f.appendChild($n3173135781000008);
return $f; })();
const $n3173135781000002 = toDomNode(Link({ "href": "/portal", "class": "flex items-center gap-2 no-underline", children: $n3173135781000003 }));
$n3173135781000001.appendChild($n3173135781000002);
const $n3173135781000010 = document.createElement("nav");
$n3173135781000010.setAttribute("class", "hidden items-center gap-6 font-mono text-[11px] text-gray-500 md:flex");
const $n3173135781000011 = document.createComment('map');
$n3173135781000010.appendChild($n3173135781000011);
let $n3173135781000013 = [];
const $n3173135781000012 = document.createComment('map-end');
const $n3173135781000014 = (l, __e, __r) => {
	__r = __r || $n3173135781000012;
	const __p = $n3173135781000011.parentNode;
	const __it = document.createDocumentFragment();
const $n3173135781000016 = (() => { const $f = document.createDocumentFragment();
const $n3173135781000017 = document.createTextNode(String((l.label) ?? ''));
$f.appendChild($n3173135781000017);
return $f; })();
const $n3173135781000015 = toDomNode(Link({ "href": l.href, "class": "transition-colors hover:text-black no-underline text-gray-500", children: $n3173135781000016 }));
	__it.appendChild($n3173135781000015);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
$n3173135781000010.appendChild($n3173135781000012);
const $n3173135781000018 = () => { const __l = portalLinks; return __l != null && __l.length > 0; };
for (const l of portalLinks) {
	$n3173135781000014(l, $n3173135781000013);
}
const $n3173135781000020 = (() => { const $f = document.createDocumentFragment();
const $n3173135781000021 = document.createTextNode("Guides");
$f.appendChild($n3173135781000021);
return $f; })();
const $n3173135781000019 = toDomNode(NavLink({ "href": "/portal/guides", "class": "px-3 py-1.5 text-[11px] no-underline", children: $n3173135781000020 }));
$n3173135781000010.appendChild($n3173135781000019);
$n3173135781000001.appendChild($n3173135781000010);
const $n3173135781000022 = document.createElement("button");
$n3173135781000022.setAttribute("type", "button");
$n3173135781000022.setAttribute("class", "portal-menu-btn grid size-8 place-items-center border border-gray-200 md:hidden bg-transparent text-black");
const $n3173135781000023 = document.createComment('if');
$n3173135781000022.appendChild($n3173135781000023);
let $n3173135781000025 = [];
const $n3173135781000024 = document.createComment('if-end');
const $n3173135781000026 = () => {
	const __p = $n3173135781000023.parentNode;
	const $n3173135781000027 = document.createDocumentFragment();
const $n3173135781000028 = document.createElement("span");
const $n3173135781000029 = document.createTextNode("X");
$n3173135781000028.appendChild($n3173135781000029);
	$n3173135781000027.appendChild($n3173135781000028);
	__p.insertBefore($n3173135781000027, $n3173135781000024);
};
const $n3173135781000030 = () => {
	const __p = $n3173135781000023.parentNode;
	const $n3173135781000031 = document.createDocumentFragment();
const $n3173135781000032 = document.createElement("span");
const $n3173135781000033 = document.createTextNode("M");
$n3173135781000032.appendChild($n3173135781000033);
	$n3173135781000031.appendChild($n3173135781000032);
	__p.insertBefore($n3173135781000031, $n3173135781000024);
};
$n3173135781000022.appendChild($n3173135781000024);
const $n3173135781000034 = get(open);
if ($n3173135781000034) { $n3173135781000026(); } else { $n3173135781000030(); }
$n3173135781000022.__evh_click = () => set(open, !get(open));
$n3173135781000022.setAttribute('data-vsk-ev', '');
$n3173135781000001.appendChild($n3173135781000022);
$n3173135781000000.appendChild($n3173135781000001);
const $n3173135781000035 = document.createComment('if');
$n3173135781000000.appendChild($n3173135781000035);
let $n3173135781000037 = [];
const $n3173135781000036 = document.createComment('if-end');
const $n3173135781000038 = () => {
	const __p = $n3173135781000035.parentNode;
	const $n3173135781000039 = document.createDocumentFragment();
const $n3173135781000040 = document.createElement("nav");
$n3173135781000040.setAttribute("class", "portal-mobile-nav border-t border-gray-200 bg-white px-5 py-3 font-mono text-[12px] md:hidden");
const $n3173135781000041 = document.createComment('map');
$n3173135781000040.appendChild($n3173135781000041);
let $n3173135781000043 = [];
const $n3173135781000042 = document.createComment('map-end');
const $n3173135781000044 = (l, __e, __r) => {
	__r = __r || $n3173135781000042;
	const __p = $n3173135781000041.parentNode;
	const __it = document.createDocumentFragment();
const $n3173135781000046 = (() => { const $f = document.createDocumentFragment();
const $n3173135781000047 = document.createTextNode(String((l.label) ?? ''));
$f.appendChild($n3173135781000047);
return $f; })();
const $n3173135781000045 = toDomNode(Link({ "href": l.href, "onClick": () => set(open, false), "class": "block border-b border-gray-100 py-2.5 text-gray-500 no-underline", children: $n3173135781000046 }));
	__it.appendChild($n3173135781000045);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
$n3173135781000040.appendChild($n3173135781000042);
const $n3173135781000048 = () => { const __l = portalLinks; return __l != null && __l.length > 0; };
for (const l of portalLinks) {
	$n3173135781000044(l, $n3173135781000043);
}
	$n3173135781000039.appendChild($n3173135781000040);
	__p.insertBefore($n3173135781000039, $n3173135781000036);
};
$n3173135781000000.appendChild($n3173135781000036);
const $n3173135781000049 = get(open);
if ($n3173135781000049) { $n3173135781000038(); }
	$root.appendChild($n3173135781000000);
	{
	    let __iv = $n3173135781000034;
	    effect(() => {
	      const __nv = get(open);
	      if (__nv !== __iv) {
	        for (const e of $n3173135781000025) destroy_block(e);
	        $n3173135781000025.length = 0;
	        __cleanup($n3173135781000023, $n3173135781000024);
	        if (__nv) { $n3173135781000026(); } else { $n3173135781000030(); }
	        __iv = __nv;
	      }
	    });
	  }
	effect(() => { const __v = get(open) ? "Close menu" : "Open menu"; if (__v == null || __v === false) $n3173135781000022.removeAttribute("aria-label"); else $n3173135781000022.setAttribute("aria-label", __v === true ? 'true' : String(__v)); });
	{
	    let __iv = $n3173135781000049;
	    effect(() => {
	      const __nv = get(open);
	      if (__nv !== __iv) {
	        for (const e of $n3173135781000037) destroy_block(e);
	        $n3173135781000037.length = 0;
	        __cleanup($n3173135781000035, $n3173135781000036);
	        if (__nv) { $n3173135781000038(); }
	        __iv = __nv;
	      }
	    });
	  }
	__vesk_ensure_delegate("click");
	return __pendingChild || $root;
	});
};
__hydrators["PortalNav"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
const open = track(false);
let $n3173135781000050 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n3173135781000051 = __hydrate.nextElement("header", $n3173135781000050, {"class":"portal-nav sticky top-0 z-40 border-b border-gray-200 bg-white/90"});
$n3173135781000050 = 0;
$n3173135781000051.setAttribute("class", "portal-nav sticky top-0 z-40 border-b border-gray-200 bg-white/90");
const $n3173135781000052 = __hydrate.subWalker($n3173135781000051);
const $n3173135781000053 = $n3173135781000052.nextElement("div", 0);
$n3173135781000053.setAttribute("class", "mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-3");
const $n3173135781000054 = $n3173135781000052.subWalker($n3173135781000053);
const $n3173135781000056 = (() => { const $f = document.createDocumentFragment();
const $n3173135781000057 = document.createElement("span");
$n3173135781000057.setAttribute("class", "grid size-6 place-items-center bg-black text-[11px] font-bold text-white");
const $n3173135781000058 = document.createTextNode("P");
$n3173135781000057.appendChild($n3173135781000058);
$f.appendChild($n3173135781000057);
const $n3173135781000059 = document.createElement("span");
$n3173135781000059.setAttribute("class", "text-sm font-semibold tracking-tight text-black");
const $n3173135781000060 = document.createTextNode("portal");
$n3173135781000059.appendChild($n3173135781000060);
$f.appendChild($n3173135781000059);
const $n3173135781000061 = document.createElement("span");
$n3173135781000061.setAttribute("class", "hidden font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 sm:inline");
const $n3173135781000062 = document.createTextNode("layout-stress");
$n3173135781000061.appendChild($n3173135781000062);
$f.appendChild($n3173135781000061);
return $f; })();
let $n3173135781000055 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n3173135781000055 = toDomNode(Link({ "href": "/portal", "class": "flex items-center gap-2 no-underline", children: $n3173135781000056 }, __registry, $n3173135781000054)); } finally { if (__hydrate) __hydrate.childFrame--; }
$n3173135781000054.retireDetached();
if ($n3173135781000055.parentNode !== $n3173135781000053) { if (!$n3173135781000053 || $n3173135781000055.parentNode == null || !$n3173135781000053.contains($n3173135781000055)) $n3173135781000053.appendChild($n3173135781000055); }
const $n3173135781000063 = $n3173135781000054.nextElement("nav", 0);
$n3173135781000063.setAttribute("class", "hidden items-center gap-6 font-mono text-[11px] text-gray-500 md:flex");
const $n3173135781000064 = $n3173135781000054.subWalker($n3173135781000063);
const $n3173135781000065 = document.createComment('map');
let $n3173135781000067 = [];
const $n3173135781000066 = document.createComment('map-end');
const $n3173135781000068 = (l, __e, __r, __cl) => {
	__r = __r || $n3173135781000066;
	const __p = $n3173135781000065.parentNode;
const $n3173135781000070 = (() => { const $f = document.createDocumentFragment();
const $n3173135781000071 = document.createTextNode(String((l.label) ?? ''));
$f.appendChild($n3173135781000071);
return $f; })();
let $n3173135781000069 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n3173135781000069 = toDomNode(Link({ "href": l.href, "class": "transition-colors hover:text-black no-underline text-gray-500", children: $n3173135781000070 }, __registry, $n3173135781000064)); } finally { if (__hydrate) __hydrate.childFrame--; }
$n3173135781000064.retireDetached();
	if (__cl) __cl.push($n3173135781000069); else __p.insertBefore($n3173135781000069, __r);
};
const $n3173135781000072 = () => { const __l = portalLinks; return __l != null && __l.length > 0; };
const $n3173135781000073 = [];
for (const l of portalLinks) {
	$n3173135781000068(l, $n3173135781000067, null, $n3173135781000073);
}
__place($n3173135781000065, $n3173135781000066, $n3173135781000073, $n3173135781000063);
const $n3173135781000075 = (() => { const $f = document.createDocumentFragment();
const $n3173135781000076 = document.createTextNode("Guides");
$f.appendChild($n3173135781000076);
return $f; })();
let $n3173135781000074 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n3173135781000074 = toDomNode(NavLink({ "href": "/portal/guides", "class": "px-3 py-1.5 text-[11px] no-underline", children: $n3173135781000075 }, __registry, $n3173135781000064)); } finally { if (__hydrate) __hydrate.childFrame--; }
$n3173135781000064.retireDetached();
if ($n3173135781000074.parentNode !== $n3173135781000063) { if (!$n3173135781000063 || $n3173135781000074.parentNode == null || !$n3173135781000063.contains($n3173135781000074)) $n3173135781000063.appendChild($n3173135781000074); }
if ($n3173135781000063.parentNode !== $n3173135781000053) { if (!$n3173135781000053 || $n3173135781000063.parentNode == null || !$n3173135781000053.contains($n3173135781000063)) $n3173135781000053.appendChild($n3173135781000063); }
const $n3173135781000077 = $n3173135781000054.nextElement("button", 0);
$n3173135781000077.setAttribute("type", "button");
$n3173135781000077.setAttribute("class", "portal-menu-btn grid size-8 place-items-center border border-gray-200 md:hidden bg-transparent text-black");
const $n3173135781000078 = $n3173135781000054.subWalker($n3173135781000077);
const $n3173135781000079 = document.createComment('if');
let $n3173135781000081 = [];
const $n3173135781000080 = document.createComment('if-end');
const $n3173135781000082 = () => {
	const __cl = [];
const $n3173135781000084 = $n3173135781000078.nextElement("span", 0);
const $n3173135781000085 = document.createTextNode("X");
if ($n3173135781000085.parentNode !== $n3173135781000084) { const __ssr = $n3173135781000084.__vsk_ssrEls || []; if (0 < __ssr.length) $n3173135781000084.insertBefore($n3173135781000085, __ssr[0]); else $n3173135781000084.appendChild($n3173135781000085); }
	__cl.push($n3173135781000084);
	__place($n3173135781000079, $n3173135781000080, __cl, $n3173135781000077);
};
const $n3173135781000086 = () => {
	const __cl = [];
const $n3173135781000088 = $n3173135781000078.nextElement("span", 0);
const $n3173135781000089 = document.createTextNode("M");
if ($n3173135781000089.parentNode !== $n3173135781000088) { const __ssr = $n3173135781000088.__vsk_ssrEls || []; if (0 < __ssr.length) $n3173135781000088.insertBefore($n3173135781000089, __ssr[0]); else $n3173135781000088.appendChild($n3173135781000089); }
	__cl.push($n3173135781000088);
	__place($n3173135781000079, $n3173135781000080, __cl, $n3173135781000077);
};
const $n3173135781000090 = get(open);
if ($n3173135781000078 && typeof $n3173135781000078.discardStructuralRegion === 'function' && $n3173135781000078.discardStructuralRegion([{ tag: "span", descriptor: null, count: 1 }, { tag: "span", descriptor: null, count: 1 }], ($n3173135781000090 ? 0 : 1))) {}
if ($n3173135781000090) { $n3173135781000082(); } else { $n3173135781000086(); }
$n3173135781000077.__evh_click = () => set(open, !get(open));
$n3173135781000077.setAttribute('data-vsk-ev', '');
if ($n3173135781000077.parentNode !== $n3173135781000053) { if (!$n3173135781000053 || $n3173135781000077.parentNode == null || !$n3173135781000053.contains($n3173135781000077)) $n3173135781000053.appendChild($n3173135781000077); }
if ($n3173135781000053.parentNode !== $n3173135781000051) { if (!$n3173135781000051 || $n3173135781000053.parentNode == null || !$n3173135781000051.contains($n3173135781000053)) $n3173135781000051.appendChild($n3173135781000053); }
const $n3173135781000091 = document.createComment('if');
let $n3173135781000093 = [];
const $n3173135781000092 = document.createComment('if-end');
const $n3173135781000094 = () => {
	const __cl = [];
const $n3173135781000096 = $n3173135781000052.nextElement("nav", 0, {"class":"portal-mobile-nav border-t border-gray-200 bg-white px-5 py-3 font-mono text-[12px] md:hidden"});
$n3173135781000096.setAttribute("class", "portal-mobile-nav border-t border-gray-200 bg-white px-5 py-3 font-mono text-[12px] md:hidden");
const $n3173135781000097 = $n3173135781000052.subWalker($n3173135781000096);
const $n3173135781000098 = document.createComment('map');
let $n3173135781000100 = [];
const $n3173135781000099 = document.createComment('map-end');
const $n3173135781000101 = (l, __e, __r, __cl) => {
	__r = __r || $n3173135781000099;
	const __p = $n3173135781000098.parentNode;
const $n3173135781000103 = (() => { const $f = document.createDocumentFragment();
const $n3173135781000104 = document.createTextNode(String((l.label) ?? ''));
$f.appendChild($n3173135781000104);
return $f; })();
let $n3173135781000102 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n3173135781000102 = toDomNode(Link({ "href": l.href, "onClick": () => set(open, false), "class": "block border-b border-gray-100 py-2.5 text-gray-500 no-underline", children: $n3173135781000103 }, __registry, $n3173135781000097)); } finally { if (__hydrate) __hydrate.childFrame--; }
$n3173135781000097.retireDetached();
	if (__cl) __cl.push($n3173135781000102); else __p.insertBefore($n3173135781000102, __r);
};
const $n3173135781000105 = () => { const __l = portalLinks; return __l != null && __l.length > 0; };
const $n3173135781000106 = [];
for (const l of portalLinks) {
	$n3173135781000101(l, $n3173135781000100, null, $n3173135781000106);
}
__place($n3173135781000098, $n3173135781000099, $n3173135781000106, $n3173135781000096);
	__cl.push($n3173135781000096);
	__place($n3173135781000091, $n3173135781000092, __cl, $n3173135781000051);
};
const $n3173135781000107 = get(open);
if ($n3173135781000052 && typeof $n3173135781000052.discardStructuralRegion === 'function' && $n3173135781000052.discardStructuralRegion([{ tag: "nav", descriptor: {"class":"portal-mobile-nav border-t border-gray-200 bg-white px-5 py-3 font-mono text-[12px] md:hidden"}, count: 1 }, { tag: undefined, descriptor: null, count: 0 }], ($n3173135781000107 ? 0 : -1))) {}
if ($n3173135781000107) { $n3173135781000094(); }
	if ($mount === null) $mount = $n3173135781000051;
	if ($n3173135781000051 !== $mount && $n3173135781000051.parentNode == null) $mount.appendChild($n3173135781000051);
	{
	    let __iv = $n3173135781000090;
	    effect(() => {
	      const __nv = get(open);
	      if (__nv !== __iv) {
	        for (const e of $n3173135781000081) destroy_block(e);
	        $n3173135781000081.length = 0;
	        __cleanup($n3173135781000079, $n3173135781000080);
	        if (__nv) { $n3173135781000082(); } else { $n3173135781000086(); }
	        __iv = __nv;
	      }
	    });
	  }
	effect(() => { const __v = get(open) ? "Close menu" : "Open menu"; if (__v == null || __v === false) $n3173135781000077.removeAttribute("aria-label"); else $n3173135781000077.setAttribute("aria-label", __v === true ? 'true' : String(__v)); });
	{
	    let __iv = $n3173135781000107;
	    effect(() => {
	      const __nv = get(open);
	      if (__nv !== __iv) {
	        for (const e of $n3173135781000093) destroy_block(e);
	        $n3173135781000093.length = 0;
	        __cleanup($n3173135781000091, $n3173135781000092);
	        if (__nv) { $n3173135781000094(); }
	        __iv = __nv;
	      }
	    });
	  }
	__vesk_ensure_delegate("click");
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

{
__components["BuildBadge"] = async (props) => {
	return __vesk_component(props, async (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const posts = await useFetch('/api/posts?limit=1');
const $n3609048297000000 = document.createElement("span");
$n3609048297000000.setAttribute("class", "portal-build-badge");
const $n3609048297000001 = document.createTextNode("build ");
$n3609048297000000.appendChild($n3609048297000001);
const $n3609048297000002 = document.createComment('if');
$n3609048297000000.appendChild($n3609048297000002);
let $n3609048297000004 = [];
const $n3609048297000003 = document.createComment('if-end');
const $n3609048297000005 = async () => {
	const __p = $n3609048297000002.parentNode;
	const $n3609048297000006 = document.createDocumentFragment();
const $n3609048297000007 = document.createTextNode(String((posts[0].title) ?? ''));
	$n3609048297000006.appendChild($n3609048297000007);
	__p.insertBefore($n3609048297000006, $n3609048297000003);
};
const $n3609048297000008 = async () => {
	const __p = $n3609048297000002.parentNode;
	const $n3609048297000009 = document.createDocumentFragment();
const $n3609048297000010 = document.createTextNode(String(('empty') ?? ''));
	$n3609048297000009.appendChild($n3609048297000010);
	__p.insertBefore($n3609048297000009, $n3609048297000003);
};
$n3609048297000000.appendChild($n3609048297000003);
const $n3609048297000011 = posts.length > 0;
if ($n3609048297000011) { await $n3609048297000005(); } else { await $n3609048297000008(); }
	$root.appendChild($n3609048297000000);
	return __pendingChild || $root;
	});
};
__hydrators["BuildBadge"] = async (props, __registry, __hydrate) => {
	return __vesk_component(props, async (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n3609048297000012 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const posts = await useFetch('/api/posts?limit=1');
const $n3609048297000013 = __hydrate.nextElement("span", $n3609048297000012, {"class":"portal-build-badge"});
$n3609048297000012 = 0;
$n3609048297000013.setAttribute("class", "portal-build-badge");
const $n3609048297000014 = __hydrate.subWalker($n3609048297000013);
const $n3609048297000015 = document.createTextNode("build ");
if ($n3609048297000015.parentNode !== $n3609048297000013) { const __ssr = $n3609048297000013.__vsk_ssrEls || []; if (0 < __ssr.length) $n3609048297000013.insertBefore($n3609048297000015, __ssr[0]); else $n3609048297000013.appendChild($n3609048297000015); }
const $n3609048297000016 = document.createComment('if');
let $n3609048297000018 = [];
const $n3609048297000017 = document.createComment('if-end');
const $n3609048297000019 = async () => {
	const __cl = [];
const $n3609048297000021 = document.createTextNode(String((posts[0].title) ?? ''));
	__cl.push($n3609048297000021);
	__place($n3609048297000016, $n3609048297000017, __cl, $n3609048297000013);
};
const $n3609048297000022 = async () => {
	const __cl = [];
const $n3609048297000024 = document.createTextNode(String(('empty') ?? ''));
	__cl.push($n3609048297000024);
	__place($n3609048297000016, $n3609048297000017, __cl, $n3609048297000013);
};
const $n3609048297000025 = posts.length > 0;
if ($n3609048297000014 && typeof $n3609048297000014.discardStructuralRegion === 'function' && $n3609048297000014.discardStructuralRegion([{ tag: undefined, descriptor: null, count: 0 }, { tag: undefined, descriptor: null, count: 0 }], ($n3609048297000025 ? 0 : 1))) {}
if ($n3609048297000025) { await $n3609048297000019(); } else { await $n3609048297000022(); }
	if ($mount === null) $mount = $n3609048297000013;
	if ($n3609048297000013 !== $mount && $n3609048297000013.parentNode == null) $mount.appendChild($n3609048297000013);
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

{
const columns = [
	{
		title: "Product",
		links: [
			{ label: "Overview", href: "/portal" },
			{ label: "Guides", href: "/portal/guides" },
			{ label: "Async", href: "/async" }
		]
	},

	{
		title: "Developers",
		links: [
			{ label: "Map", href: "/map" },
			{ label: "Posts", href: "/posts" },
			{
				label: "Docs",
				href: "https://example.com/docs",
				external: true
			}
		]
	},

	{
		title: "Company",
		links: [
			{ label: "About", href: "/about" },
			{ label: "Blog", href: "/blog" }
		]
	}
];


__components["PortalFooter"] = async (props) => {
	return __vesk_component(props, async (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n2737013607000000 = document.createElement("footer");
$n2737013607000000.setAttribute("class", "portal-footer bg-white");
const $n2737013607000001 = document.createElement("div");
$n2737013607000001.setAttribute("class", "mx-auto w-full max-w-6xl px-5 py-12");
const $n2737013607000002 = document.createElement("div");
$n2737013607000002.setAttribute("class", "grid gap-10 lg:grid-cols-[1.2fr_2fr]");
const $n2737013607000003 = document.createElement("div");
const $n2737013607000004 = document.createElement("div");
$n2737013607000004.setAttribute("class", "flex items-center gap-2");
const $n2737013607000005 = document.createElement("span");
$n2737013607000005.setAttribute("class", "grid size-6 place-items-center bg-black font-display text-[11px] font-bold text-white");
const $n2737013607000006 = document.createTextNode(" P ");
$n2737013607000005.appendChild($n2737013607000006);
$n2737013607000004.appendChild($n2737013607000005);
const $n2737013607000007 = document.createElement("span");
$n2737013607000007.setAttribute("class", "font-display text-sm font-semibold tracking-tight");
const $n2737013607000008 = document.createTextNode("portal");
$n2737013607000007.appendChild($n2737013607000008);
$n2737013607000004.appendChild($n2737013607000007);
$n2737013607000003.appendChild($n2737013607000004);
const $n2737013607000009 = document.createElement("p");
$n2737013607000009.setAttribute("class", "mt-4 max-w-[34ch] font-mono text-[11.5px] leading-relaxed text-gray-500");
const $n2737013607000010 = document.createTextNode(" A layout-stress fixture mirroring a real documentation site footer. ");
$n2737013607000009.appendChild($n2737013607000010);
$n2737013607000003.appendChild($n2737013607000009);
$n2737013607000002.appendChild($n2737013607000003);
const $n2737013607000011 = document.createElement("div");
$n2737013607000011.setAttribute("class", "grid grid-cols-2 gap-8 sm:grid-cols-3");
const $n2737013607000012 = document.createComment('map');
$n2737013607000011.appendChild($n2737013607000012);
let $n2737013607000014 = [];
const $n2737013607000013 = document.createComment('map-end');
const $n2737013607000015 = async (col, __e, __r) => {
	__r = __r || $n2737013607000013;
	const __p = $n2737013607000012.parentNode;
	const __it = document.createDocumentFragment();
const $n2737013607000016 = document.createElement("div");
$n2737013607000016.setAttribute("class", "portal-col");
const $n2737013607000017 = document.createElement("p");
$n2737013607000017.setAttribute("class", "eyebrow mb-3");
const $n2737013607000018 = document.createTextNode(String((col.title) ?? ''));
$n2737013607000017.appendChild($n2737013607000018);
$n2737013607000016.appendChild($n2737013607000017);
const $n2737013607000019 = document.createElement("ul");
$n2737013607000019.setAttribute("class", "font-mono text-[12px] list-none m-0 p-0");
const $n2737013607000020 = document.createComment('map');
$n2737013607000019.appendChild($n2737013607000020);
let $n2737013607000022 = [];
const $n2737013607000021 = document.createComment('map-end');
const $n2737013607000023 = async (link, __e, __r) => {
	__r = __r || $n2737013607000021;
	const __p = $n2737013607000020.parentNode;
	const __it = document.createDocumentFragment();
const $n2737013607000024 = document.createElement("li");
const $n2737013607000025 = document.createComment('if');
$n2737013607000024.appendChild($n2737013607000025);
let $n2737013607000027 = [];
const $n2737013607000026 = document.createComment('if-end');
const $n2737013607000028 = async () => {
	const __p = $n2737013607000025.parentNode;
	const $n2737013607000029 = document.createDocumentFragment();
const $n2737013607000031 = (() => { const $f = document.createDocumentFragment();
const $n2737013607000032 = document.createTextNode(String((link.label) ?? ''));
$f.appendChild($n2737013607000032);
const $n2737013607000033 = document.createElement("span");
$n2737013607000033.setAttribute("class", "text-[10px]");
const $n2737013607000034 = document.createTextNode("↗");
$n2737013607000033.appendChild($n2737013607000034);
$f.appendChild($n2737013607000033);
return $f; })();
const $n2737013607000030 = toDomNode(await Link({ "href": link.href, "target": "_blank", "rel": "noopener", "class": "block py-1 text-gray-500 transition-colors hover:text-black no-underline", children: $n2737013607000031 }));
	$n2737013607000029.appendChild($n2737013607000030);
	__p.insertBefore($n2737013607000029, $n2737013607000026);
};
const $n2737013607000035 = async () => {
	const __p = $n2737013607000025.parentNode;
	const $n2737013607000036 = document.createDocumentFragment();
const $n2737013607000038 = (() => { const $f = document.createDocumentFragment();
const $n2737013607000039 = document.createTextNode(String((link.label) ?? ''));
$f.appendChild($n2737013607000039);
return $f; })();
const $n2737013607000037 = toDomNode(await Link({ "href": link.href, "class": "block py-1 text-gray-500 transition-colors hover:text-black no-underline", children: $n2737013607000038 }));
	$n2737013607000036.appendChild($n2737013607000037);
	__p.insertBefore($n2737013607000036, $n2737013607000026);
};
$n2737013607000024.appendChild($n2737013607000026);
const $n2737013607000040 = link.external;
if ($n2737013607000040) { await $n2737013607000028(); } else { await $n2737013607000035(); }
	__it.appendChild($n2737013607000024);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
$n2737013607000019.appendChild($n2737013607000021);
const $n2737013607000041 = () => { const __l = col.links; return __l != null && __l.length > 0; };
for (const link of col.links) {
	await $n2737013607000023(link, $n2737013607000022);
}
$n2737013607000016.appendChild($n2737013607000019);
	__it.appendChild($n2737013607000016);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
$n2737013607000011.appendChild($n2737013607000013);
const $n2737013607000042 = () => { const __l = columns; return __l != null && __l.length > 0; };
for (const col of columns) {
	await $n2737013607000015(col, $n2737013607000014);
}
$n2737013607000002.appendChild($n2737013607000011);
$n2737013607000001.appendChild($n2737013607000002);
const $n2737013607000043 = document.createElement("div");
$n2737013607000043.setAttribute("class", "mt-12 flex flex-col gap-2 border-t border-gray-200 pt-5 font-mono text-[11px] text-gray-500 sm:flex-row sm:items-center sm:justify-between");
const $n2737013607000044 = document.createElement("span");
const $n2737013607000045 = document.createTextNode("© 2026 Portal · a layout hydration fixture");
$n2737013607000044.appendChild($n2737013607000045);
$n2737013607000043.appendChild($n2737013607000044);
const $n2737013607000046 = document.createElement("span");
const $n2737013607000047 = document.createTextNode("portal ");
$n2737013607000046.appendChild($n2737013607000047);
if (__components["BuildBadge"] == null) throw new Error("Component \"BuildBadge\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n2737013607000048 = toDomNode(await __components["BuildBadge"]({  }));
$n2737013607000046.appendChild($n2737013607000048);
$n2737013607000043.appendChild($n2737013607000046);
const $n2737013607000049 = document.createElement("p");
const $n2737013607000050 = document.createTextNode("Test Author (vesk-fixture)");
$n2737013607000049.appendChild($n2737013607000050);
$n2737013607000043.appendChild($n2737013607000049);
$n2737013607000001.appendChild($n2737013607000043);
$n2737013607000000.appendChild($n2737013607000001);
	$root.appendChild($n2737013607000000);
	return __pendingChild || $root;
	});
};
__hydrators["PortalFooter"] = async (props, __registry, __hydrate) => {
	return __vesk_component(props, async (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n2737013607000051 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n2737013607000052 = __hydrate.nextElement("footer", $n2737013607000051, {"class":"portal-footer bg-white"});
$n2737013607000051 = 0;
$n2737013607000052.setAttribute("class", "portal-footer bg-white");
const $n2737013607000053 = __hydrate.subWalker($n2737013607000052);
const $n2737013607000054 = $n2737013607000053.nextElement("div", 0);
$n2737013607000054.setAttribute("class", "mx-auto w-full max-w-6xl px-5 py-12");
const $n2737013607000055 = $n2737013607000053.subWalker($n2737013607000054);
const $n2737013607000056 = $n2737013607000055.nextElement("div", 0);
$n2737013607000056.setAttribute("class", "grid gap-10 lg:grid-cols-[1.2fr_2fr]");
const $n2737013607000057 = $n2737013607000055.subWalker($n2737013607000056);
const $n2737013607000066 = $n2737013607000056.__vsk_ssrEls ? $n2737013607000056.__vsk_ssrEls[0] : (() => {
	const $n2737013607000058 = document.createElement("div");
	const $n2737013607000059 = document.createElement("div");
	$n2737013607000059.setAttribute("class", "flex items-center gap-2");
	const $n2737013607000060 = document.createElement("span");
	$n2737013607000060.setAttribute("class", "grid size-6 place-items-center bg-black font-display text-[11px] font-bold text-white");
	const $n2737013607000061 = document.createTextNode(" P ");
	$n2737013607000060.appendChild($n2737013607000061);
	$n2737013607000059.appendChild($n2737013607000060);
	const $n2737013607000062 = document.createElement("span");
	$n2737013607000062.setAttribute("class", "font-display text-sm font-semibold tracking-tight");
	const $n2737013607000063 = document.createTextNode("portal");
	$n2737013607000062.appendChild($n2737013607000063);
	$n2737013607000059.appendChild($n2737013607000062);
	$n2737013607000058.appendChild($n2737013607000059);
	const $n2737013607000064 = document.createElement("p");
	$n2737013607000064.setAttribute("class", "mt-4 max-w-[34ch] font-mono text-[11.5px] leading-relaxed text-gray-500");
	const $n2737013607000065 = document.createTextNode(" A layout-stress fixture mirroring a real documentation site footer. ");
	$n2737013607000064.appendChild($n2737013607000065);
	$n2737013607000058.appendChild($n2737013607000064);
	return $n2737013607000058;
})();
if ($n2737013607000066.parentNode !== $n2737013607000056) { if (!$n2737013607000056 || $n2737013607000066.parentNode == null || !$n2737013607000056.contains($n2737013607000066)) $n2737013607000056.appendChild($n2737013607000066); }
const $n2737013607000067 = $n2737013607000057.nextElement("div", 1);
$n2737013607000067.setAttribute("class", "grid grid-cols-2 gap-8 sm:grid-cols-3");
const $n2737013607000068 = $n2737013607000057.subWalker($n2737013607000067);
const $n2737013607000069 = document.createComment('map');
let $n2737013607000071 = [];
const $n2737013607000070 = document.createComment('map-end');
const $n2737013607000072 = async (col, __e, __r, __cl) => {
	__r = __r || $n2737013607000070;
	const __p = $n2737013607000069.parentNode;
const $n2737013607000073 = $n2737013607000068.nextElement("div", 0);
$n2737013607000073.setAttribute("class", "portal-col");
const $n2737013607000074 = $n2737013607000068.subWalker($n2737013607000073);
const $n2737013607000075 = $n2737013607000074.nextElement("p", 0);
$n2737013607000075.setAttribute("class", "eyebrow mb-3");
const $n2737013607000076 = document.createTextNode(String((col.title) ?? ''));
if ($n2737013607000076.parentNode !== $n2737013607000075) { const __ssr = $n2737013607000075.__vsk_ssrEls || []; if (0 < __ssr.length) $n2737013607000075.insertBefore($n2737013607000076, __ssr[0]); else $n2737013607000075.appendChild($n2737013607000076); }
if ($n2737013607000075.parentNode !== $n2737013607000073) { if (!$n2737013607000073 || $n2737013607000075.parentNode == null || !$n2737013607000073.contains($n2737013607000075)) $n2737013607000073.appendChild($n2737013607000075); }
const $n2737013607000077 = $n2737013607000074.nextElement("ul", 0);
$n2737013607000077.setAttribute("class", "font-mono text-[12px] list-none m-0 p-0");
const $n2737013607000078 = $n2737013607000074.subWalker($n2737013607000077);
const $n2737013607000079 = document.createComment('map');
let $n2737013607000081 = [];
const $n2737013607000080 = document.createComment('map-end');
const $n2737013607000082 = async (link, __e, __r, __cl) => {
	__r = __r || $n2737013607000080;
	const __p = $n2737013607000079.parentNode;
const $n2737013607000083 = $n2737013607000078.nextElement("li", 0);
const $n2737013607000084 = $n2737013607000078.subWalker($n2737013607000083);
const $n2737013607000085 = document.createComment('if');
let $n2737013607000087 = [];
const $n2737013607000086 = document.createComment('if-end');
const $n2737013607000088 = async () => {
	const __cl = [];
const $n2737013607000091 = (() => { const $f = document.createDocumentFragment();
const $n2737013607000092 = document.createTextNode(String((link.label) ?? ''));
$f.appendChild($n2737013607000092);
const $n2737013607000093 = document.createElement("span");
$n2737013607000093.setAttribute("class", "text-[10px]");
const $n2737013607000094 = document.createTextNode("↗");
$n2737013607000093.appendChild($n2737013607000094);
$f.appendChild($n2737013607000093);
return $f; })();
let $n2737013607000090 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n2737013607000090 = toDomNode(await Link({ "href": link.href, "target": "_blank", "rel": "noopener", "class": "block py-1 text-gray-500 transition-colors hover:text-black no-underline", children: $n2737013607000091 }, __registry, $n2737013607000084)); } finally { if (__hydrate) __hydrate.childFrame--; }
$n2737013607000084.retireDetached();
	__cl.push($n2737013607000090);
	__place($n2737013607000085, $n2737013607000086, __cl, $n2737013607000083);
};
const $n2737013607000095 = async () => {
	const __cl = [];
const $n2737013607000098 = (() => { const $f = document.createDocumentFragment();
const $n2737013607000099 = document.createTextNode(String((link.label) ?? ''));
$f.appendChild($n2737013607000099);
return $f; })();
let $n2737013607000097 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n2737013607000097 = toDomNode(await Link({ "href": link.href, "class": "block py-1 text-gray-500 transition-colors hover:text-black no-underline", children: $n2737013607000098 }, __registry, $n2737013607000084)); } finally { if (__hydrate) __hydrate.childFrame--; }
$n2737013607000084.retireDetached();
	__cl.push($n2737013607000097);
	__place($n2737013607000085, $n2737013607000086, __cl, $n2737013607000083);
};
const $n2737013607000100 = link.external;
if ($n2737013607000084 && typeof $n2737013607000084.discardStructuralRegion === 'function' && $n2737013607000084.discardStructuralRegion([{ tag: undefined, descriptor: null, count: 1 }, { tag: undefined, descriptor: null, count: 1 }], ($n2737013607000100 ? 0 : 1))) {}
if ($n2737013607000100) { await $n2737013607000088(); } else { await $n2737013607000095(); }
	if (__cl) __cl.push($n2737013607000083); else __p.insertBefore($n2737013607000083, __r);
};
const $n2737013607000101 = () => { const __l = col.links; return __l != null && __l.length > 0; };
const $n2737013607000102 = [];
for (const link of col.links) {
	await $n2737013607000082(link, $n2737013607000081, null, $n2737013607000102);
}
__place($n2737013607000079, $n2737013607000080, $n2737013607000102, $n2737013607000077);
if ($n2737013607000077.parentNode !== $n2737013607000073) { if (!$n2737013607000073 || $n2737013607000077.parentNode == null || !$n2737013607000073.contains($n2737013607000077)) $n2737013607000073.appendChild($n2737013607000077); }
	if (__cl) __cl.push($n2737013607000073); else __p.insertBefore($n2737013607000073, __r);
};
const $n2737013607000103 = () => { const __l = columns; return __l != null && __l.length > 0; };
const $n2737013607000104 = [];
for (const col of columns) {
	await $n2737013607000072(col, $n2737013607000071, null, $n2737013607000104);
}
__place($n2737013607000069, $n2737013607000070, $n2737013607000104, $n2737013607000067);
if ($n2737013607000067.parentNode !== $n2737013607000056) { if (!$n2737013607000056 || $n2737013607000067.parentNode == null || !$n2737013607000056.contains($n2737013607000067)) $n2737013607000056.appendChild($n2737013607000067); }
if ($n2737013607000056.parentNode !== $n2737013607000054) { if (!$n2737013607000054 || $n2737013607000056.parentNode == null || !$n2737013607000054.contains($n2737013607000056)) $n2737013607000054.appendChild($n2737013607000056); }
const $n2737013607000105 = $n2737013607000055.nextElement("div", 0);
$n2737013607000105.setAttribute("class", "mt-12 flex flex-col gap-2 border-t border-gray-200 pt-5 font-mono text-[11px] text-gray-500 sm:flex-row sm:items-center sm:justify-between");
const $n2737013607000106 = $n2737013607000055.subWalker($n2737013607000105);
const $n2737013607000109 = $n2737013607000105.__vsk_ssrEls ? $n2737013607000105.__vsk_ssrEls[0] : (() => {
	const $n2737013607000107 = document.createElement("span");
	const $n2737013607000108 = document.createTextNode("© 2026 Portal · a layout hydration fixture");
	$n2737013607000107.appendChild($n2737013607000108);
	return $n2737013607000107;
})();
if ($n2737013607000109.parentNode !== $n2737013607000105) { if (!$n2737013607000105 || $n2737013607000109.parentNode == null || !$n2737013607000105.contains($n2737013607000109)) $n2737013607000105.appendChild($n2737013607000109); }
const $n2737013607000110 = $n2737013607000106.nextElement("span", 1);
const $n2737013607000111 = $n2737013607000106.subWalker($n2737013607000110);
const $n2737013607000112 = document.createTextNode("portal ");
if ($n2737013607000112.parentNode !== $n2737013607000110) { const __ssr = $n2737013607000110.__vsk_ssrEls || []; if (0 < __ssr.length) $n2737013607000110.insertBefore($n2737013607000112, __ssr[0]); else $n2737013607000110.appendChild($n2737013607000112); }
if (__hydrators["BuildBadge"] == null) throw new Error("Component \"BuildBadge\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
let $n2737013607000113 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n2737013607000113 = toDomNode(await __hydrators["BuildBadge"]({  }, __registry, $n2737013607000111)); } finally { if (__hydrate) __hydrate.childFrame--; }
if ($n2737013607000113.parentNode !== $n2737013607000110) { if (!$n2737013607000110 || $n2737013607000113.parentNode == null || !$n2737013607000110.contains($n2737013607000113)) $n2737013607000110.appendChild($n2737013607000113); }
if ($n2737013607000110.parentNode !== $n2737013607000105) { if (!$n2737013607000105 || $n2737013607000110.parentNode == null || !$n2737013607000105.contains($n2737013607000110)) $n2737013607000105.appendChild($n2737013607000110); }
const $n2737013607000116 = $n2737013607000105.__vsk_ssrEls ? $n2737013607000105.__vsk_ssrEls[2] : (() => {
	const $n2737013607000114 = document.createElement("p");
	const $n2737013607000115 = document.createTextNode("Test Author (vesk-fixture)");
	$n2737013607000114.appendChild($n2737013607000115);
	return $n2737013607000114;
})();
if ($n2737013607000116.parentNode !== $n2737013607000105) { if (!$n2737013607000105 || $n2737013607000116.parentNode == null || !$n2737013607000105.contains($n2737013607000116)) $n2737013607000105.appendChild($n2737013607000116); }
if ($n2737013607000105.parentNode !== $n2737013607000054) { if (!$n2737013607000054 || $n2737013607000105.parentNode == null || !$n2737013607000054.contains($n2737013607000105)) $n2737013607000054.appendChild($n2737013607000105); }
if ($n2737013607000054.parentNode !== $n2737013607000052) { if (!$n2737013607000052 || $n2737013607000054.parentNode == null || !$n2737013607000052.contains($n2737013607000054)) $n2737013607000052.appendChild($n2737013607000054); }
	if ($mount === null) $mount = $n2737013607000052;
	if ($n2737013607000052 !== $mount && $n2737013607000052.parentNode == null) $mount.appendChild($n2737013607000052);
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

{
__components["PortalLayout"] = async (props) => {
	return __vesk_component(props, async (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n2819262071000000 = document.createElement("div");
$n2819262071000000.setAttribute("class", "portal-layout min-h-screen bg-white text-black antialiased");
if (__components["PortalNav"] == null) throw new Error("Component \"PortalNav\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n2819262071000001 = toDomNode(await __components["PortalNav"]({  }));
$n2819262071000000.appendChild($n2819262071000001);
const $n2819262071000002 = document.createElement("main");
$n2819262071000002.setAttribute("class", "portal-main mx-auto w-full max-w-6xl px-5 py-8");
if (props.children !== undefined && props.children !== null) $n2819262071000002.appendChild(props.children);
$n2819262071000000.appendChild($n2819262071000002);
if (__components["PortalFooter"] == null) throw new Error("Component \"PortalFooter\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n2819262071000003 = toDomNode(await __components["PortalFooter"]({  }));
$n2819262071000000.appendChild($n2819262071000003);
	$root.appendChild($n2819262071000000);
	return __pendingChild || $root;
	});
};
__hydrators["PortalLayout"] = async (props, __registry, __hydrate) => {
	return __vesk_component(props, async (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n2819262071000004 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n2819262071000005 = __hydrate.nextElement("div", $n2819262071000004, {"class":"portal-layout min-h-screen bg-white text-black antialiased"});
$n2819262071000004 = 0;
$n2819262071000005.setAttribute("class", "portal-layout min-h-screen bg-white text-black antialiased");
const $n2819262071000006 = __hydrate.subWalker($n2819262071000005);
if (__hydrators["PortalNav"] == null) throw new Error("Component \"PortalNav\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
let $n2819262071000007 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n2819262071000007 = toDomNode(await __hydrators["PortalNav"]({  }, __registry, $n2819262071000006)); } finally { if (__hydrate) __hydrate.childFrame--; }
if ($n2819262071000007.parentNode !== $n2819262071000005) { if (!$n2819262071000005 || $n2819262071000007.parentNode == null || !$n2819262071000005.contains($n2819262071000007)) $n2819262071000005.appendChild($n2819262071000007); }
const $n2819262071000008 = $n2819262071000006.nextElement("main", 0);
$n2819262071000008.setAttribute("class", "portal-main mx-auto w-full max-w-6xl px-5 py-8");
const $n2819262071000009 = $n2819262071000006.subWalker($n2819262071000008);
if (props.children !== undefined && props.children !== null) {
  if (typeof props.children === 'function') {
    const __slot = createLayoutSlot($n2819262071000009, $n2819262071000008);
    const __child = props.children(__slot.walker);
    if (__child && typeof __child.then === 'function') __pendingChild = __slot.track(__child);
    else if (__child && __child.nodeType === 11) { if (typeof __slot.place !== 'function' || !__slot.place(__child)) $n2819262071000008.appendChild(__child); }
  } else {
    $n2819262071000008.appendChild(props.children);
  }
}
if ($n2819262071000008.parentNode !== $n2819262071000005) { if (!$n2819262071000005 || $n2819262071000008.parentNode == null || !$n2819262071000005.contains($n2819262071000008)) $n2819262071000005.appendChild($n2819262071000008); }
if (__hydrators["PortalFooter"] == null) throw new Error("Component \"PortalFooter\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
let $n2819262071000010 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n2819262071000010 = toDomNode(await __hydrators["PortalFooter"]({  }, __registry, $n2819262071000006)); } finally { if (__hydrate) __hydrate.childFrame--; }
if ($n2819262071000010.parentNode !== $n2819262071000005) { if (!$n2819262071000005 || $n2819262071000010.parentNode == null || !$n2819262071000005.contains($n2819262071000010)) $n2819262071000005.appendChild($n2819262071000010); }
	if ($mount === null) $mount = $n2819262071000005;
	if ($n2819262071000005 !== $mount && $n2819262071000005.parentNode == null) $mount.appendChild($n2819262071000005);
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Layout_Portal", { get: () => __components["PortalLayout"], configurable: true });

Object.defineProperty(__hydrators, "Layout_Portal", { get: () => __hydrators["PortalLayout"], configurable: true });
})();
