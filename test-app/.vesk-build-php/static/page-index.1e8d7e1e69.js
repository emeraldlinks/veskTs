(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["Home"] = async (props) => {
	return __vesk_component(props, async (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const count = track(10);
const postCe = track([]);
useFetch("/api/posts", { key: "posts", into: postCe });
document.title = " VeskTS test app ";
const $n2754711321000000 = document.createElement("div");
$n2754711321000000.setAttribute("class", '');
const $n2754711321000001 = document.createComment('map');
$n2754711321000000.appendChild($n2754711321000001);
let $n2754711321000003 = [];
const $n2754711321000002 = document.createComment('map-end');
const $n2754711321000004 = async (p, __e, __r) => {
	__r = __r || $n2754711321000002;
	const __p = $n2754711321000001.parentNode;
	const __it = document.createDocumentFragment();
const $n2754711321000005 = document.createElement("p");
const $n2754711321000006 = document.createTextNode(String((p.title) ?? ''));
$n2754711321000005.appendChild($n2754711321000006);
	__it.appendChild($n2754711321000005);
const $n2754711321000007 = document.createElement("p");
const $n2754711321000008 = document.createTextNode(String((p.slug) ?? ''));
$n2754711321000007.appendChild($n2754711321000008);
	__it.appendChild($n2754711321000007);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
$n2754711321000000.appendChild($n2754711321000002);
const $n2754711321000009 = () => { const __l = get(postCe); return __l != null && __l.length > 0; };
for (const p of get(postCe)) {
	await $n2754711321000004(p, $n2754711321000003);
}
	$root.appendChild($n2754711321000000);
const $n2754711321000010 = document.createElement("h1");
$n2754711321000010.setAttribute("class", "text-4xl font-bold mb-2");
const $n2754711321000011 = document.createTextNode("Welcome to Vesk");
$n2754711321000010.appendChild($n2754711321000011);
	$root.appendChild($n2754711321000010);
const $n2754711321000012 = document.createElement("p");
$n2754711321000012.setAttribute("class", "text-gray-500 mb-4 text-purple-500");
const $n2754711321000013 = document.createTextNode(" A compiler-first reactive UI framework for the post-VDOM web. I love to build technology people use everyday ");
$n2754711321000012.appendChild($n2754711321000013);
	$root.appendChild($n2754711321000012);
const $n2754711321000014 = document.createElement("p");
const $n2754711321000015 = document.createTextNode('');
$n2754711321000014.appendChild($n2754711321000015);
	$root.appendChild($n2754711321000014);
const $n2754711321000016 = document.createComment('if');
$root.appendChild($n2754711321000016);
let $n2754711321000018 = [];
const $n2754711321000017 = document.createComment('if-end');
const $n2754711321000019 = async () => {
	const __p = $n2754711321000016.parentNode;
	const $n2754711321000020 = document.createDocumentFragment();
const $n2754711321000021 = document.createElement("p");
const $n2754711321000022 = document.createTextNode(" 2 is higher");
$n2754711321000021.appendChild($n2754711321000022);
	$n2754711321000020.appendChild($n2754711321000021);
	__p.insertBefore($n2754711321000020, $n2754711321000017);
};
const $n2754711321000023 = async () => {
	const __p = $n2754711321000016.parentNode;
	const $n2754711321000024 = document.createDocumentFragment();
const $n2754711321000025 = document.createElement("p");
const $n2754711321000026 = document.createTextNode(" Hurray 3 people won");
$n2754711321000025.appendChild($n2754711321000026);
	$n2754711321000024.appendChild($n2754711321000025);
	__p.insertBefore($n2754711321000024, $n2754711321000017);
};
$root.appendChild($n2754711321000017);
const $n2754711321000027 = 2 > 3;
if ($n2754711321000027) { await $n2754711321000019(); } else { await $n2754711321000023(); }
const $n2754711321000028 = document.createElement("button");
const $n2754711321000029 = document.createTextNode(" + ");
$n2754711321000028.appendChild($n2754711321000029);
$n2754711321000028.__evh_click = () => set(count, get(count) + 1);
$n2754711321000028.setAttribute('data-vsk-ev', '');
	$root.appendChild($n2754711321000028);
const $n2754711321000030 = document.createElement("div");
$n2754711321000030.setAttribute("class", "bg-white gg rounded-xl p-6 shadow-sm border border-gray-100");
const $n2754711321000031 = document.createElement("h2");
$n2754711321000031.setAttribute("class", "text-xl  font-semibold mb-2");
const $n2754711321000032 = document.createTextNode("Getting Started");
$n2754711321000031.appendChild($n2754711321000032);
$n2754711321000030.appendChild($n2754711321000031);
const $n2754711321000033 = document.createElement("p");
const $n2754711321000034 = document.createTextNode("Edit ");
$n2754711321000033.appendChild($n2754711321000034);
const $n2754711321000035 = document.createElement("code");
$n2754711321000035.setAttribute("class", "bg-gray-100 px-1.5 py-0.5 rounded text-sm font-mono");
const $n2754711321000036 = document.createTextNode("app/page.vsk");
$n2754711321000035.appendChild($n2754711321000036);
$n2754711321000033.appendChild($n2754711321000035);
const $n2754711321000037 = document.createTextNode(" to change this page.");
$n2754711321000033.appendChild($n2754711321000037);
$n2754711321000030.appendChild($n2754711321000033);
const $n2754711321000038 = document.createElement("style");
const $n2754711321000039 = document.createTextNode(" .gg { color: red; background: 3; border: 4px; }  ");
$n2754711321000038.appendChild($n2754711321000039);
$n2754711321000030.appendChild($n2754711321000038);
if (__components["Appx"] == null) throw new Error("Component \"Appx\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n2754711321000040 = toDomNode(await __components["Appx"]({  }));
$n2754711321000030.appendChild($n2754711321000040);
if (__components["Appxx"] == null) throw new Error("Component \"Appxx\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n2754711321000041 = toDomNode(await __components["Appxx"]({ "count": count }));
$n2754711321000030.appendChild($n2754711321000041);
	$root.appendChild($n2754711321000030);
	{
	  let __first = true;
	  effect(async () => {
	    const __nv = get(postCe);
	    if (__first) { __first = false; __nv; return; }
	    for (const e of $n2754711321000003) destroy_block(e);
	    $n2754711321000003.length = 0;
	    __cleanup($n2754711321000001, $n2754711321000002);
	    for (const p of get(postCe)) {
	    	await $n2754711321000004(p, $n2754711321000003);
	    }
	  });
	}
	effect(() => { const __v = get(count); $n2754711321000015.data = __v == null ? '' : String(__v); });
	__vesk_ensure_delegate("click");
	return __pendingChild || $root;
	});
};

__components["Throws"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
if (props.fail) throw new Error(props.msg);
const $n2754711321000042 = document.createElement("p");
const $n2754711321000043 = document.createTextNode("OK");
$n2754711321000042.appendChild($n2754711321000043);
	$root.appendChild($n2754711321000042);
	return __pendingChild || $root;
	});
};

__components["Appx"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n2754711321000044 = document.createComment('try');
$root.appendChild($n2754711321000044);
let $n2754711321000046 = [];
const $n2754711321000045 = document.createComment('try-end');
const $n2754711321000047 = () => {
	const __p = $n2754711321000044.parentNode;
if (__components["Throws"] == null) throw new Error("Component \"Throws\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n2754711321000048 = toDomNode(__components["Throws"]({ "fail": true, "count": 0, "msg": "Boom!" }));
	__p.insertBefore($n2754711321000048, $n2754711321000045);
};
const $n2754711321000049 = (e) => {
	const __p = $n2754711321000044.parentNode;
const $n2754711321000050 = document.createElement("p");
$n2754711321000050.setAttribute("class", "error");
const $n2754711321000051 = document.createTextNode("Error: ");
$n2754711321000050.appendChild($n2754711321000051);
const $n2754711321000052 = document.createTextNode(String((e.message) ?? ''));
$n2754711321000050.appendChild($n2754711321000052);
	__p.insertBefore($n2754711321000050, $n2754711321000045);
};
$root.appendChild($n2754711321000045);
try { $n2754711321000047(); } catch(e) { $n2754711321000049(e); }
const $n2754711321000053 = () => {
	const __p = $n2754711321000044.parentNode;
if (__runtime_comps["Throws"] == null) throw new Error("Component \"Throws\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n2754711321000054 = toDomNode(__runtime_comps["Throws"]({ "fail": true, "count": 0, "msg": "Boom!" }));
	__p.insertBefore($n2754711321000054, $n2754711321000045);
};
const $n2754711321000055 = (e) => {
	const __p = $n2754711321000044.parentNode;
const $n2754711321000056 = document.createElement("p");
$n2754711321000056.setAttribute("class", "error");
const $n2754711321000057 = document.createTextNode("Error: ");
$n2754711321000056.appendChild($n2754711321000057);
const $n2754711321000058 = document.createTextNode(String((e.message) ?? ''));
$n2754711321000056.appendChild($n2754711321000058);
	__p.insertBefore($n2754711321000056, $n2754711321000045);
};
	{
	    effect(() => {
	      for (const e of $n2754711321000046) destroy_block(e);
	      $n2754711321000046.length = 0;
	      __cleanup($n2754711321000044, $n2754711321000045);
	      try { $n2754711321000053(); } catch(e) { $n2754711321000055(e); }
	    });
	  }
	return __pendingChild || $root;
	});
};

__components["Throw"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
if (props.count < 15) throw new Error(props.msg);
const $n2754711321000059 = document.createElement("p");
const $n2754711321000060 = document.createTextNode("OK ");
$n2754711321000059.appendChild($n2754711321000060);
const $n2754711321000061 = document.createTextNode('');
$n2754711321000059.appendChild($n2754711321000061);
	$root.appendChild($n2754711321000059);
	effect(() => { const __v = props.count; $n2754711321000061.data = __v == null ? '' : String(__v); });
	return __pendingChild || $root;
	});
};

__components["Appxx"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n2754711321000062 = document.createElement("p");
const $n2754711321000063 = document.createTextNode(" Count: ");
$n2754711321000062.appendChild($n2754711321000063);
const $n2754711321000064 = document.createTextNode('');
$n2754711321000062.appendChild($n2754711321000064);
	$root.appendChild($n2754711321000062);
const $n2754711321000065 = document.createComment('try');
$root.appendChild($n2754711321000065);
let $n2754711321000067 = [];
const $n2754711321000066 = document.createComment('try-end');
const $n2754711321000068 = () => {
	const __p = $n2754711321000065.parentNode;
if (__components["Throw"] == null) throw new Error("Component \"Throw\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n2754711321000069 = toDomNode(__components["Throw"]({ "count": props.count, "fail": true, "msg": `Insufficient! ${props.count} ` }));
	__p.insertBefore($n2754711321000069, $n2754711321000066);
};
const $n2754711321000070 = (e) => {
	const __p = $n2754711321000065.parentNode;
const $n2754711321000071 = document.createElement("p");
$n2754711321000071.setAttribute("class", "error");
const $n2754711321000072 = document.createTextNode("Error: ");
$n2754711321000071.appendChild($n2754711321000072);
const $n2754711321000073 = document.createTextNode(String((e.message) ?? ''));
$n2754711321000071.appendChild($n2754711321000073);
	__p.insertBefore($n2754711321000071, $n2754711321000066);
};
$root.appendChild($n2754711321000066);
try { $n2754711321000068(); } catch(e) { $n2754711321000070(e); }
const $n2754711321000074 = () => {
	const __p = $n2754711321000065.parentNode;
if (__runtime_comps["Throw"] == null) throw new Error("Component \"Throw\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n2754711321000075 = toDomNode(__runtime_comps["Throw"]({ "count": props.count, "fail": true, "msg": `Insufficient! ${props.count} ` }));
	__p.insertBefore($n2754711321000075, $n2754711321000066);
};
const $n2754711321000076 = (e) => {
	const __p = $n2754711321000065.parentNode;
const $n2754711321000077 = document.createElement("p");
$n2754711321000077.setAttribute("class", "error");
const $n2754711321000078 = document.createTextNode("Error: ");
$n2754711321000077.appendChild($n2754711321000078);
const $n2754711321000079 = document.createTextNode(String((e.message) ?? ''));
$n2754711321000077.appendChild($n2754711321000079);
	__p.insertBefore($n2754711321000077, $n2754711321000066);
};
	effect(() => { const __v = props.count; $n2754711321000064.data = __v == null ? '' : String(__v); });
	{
	    effect(() => {
	      for (const e of $n2754711321000067) destroy_block(e);
	      $n2754711321000067.length = 0;
	      __cleanup($n2754711321000065, $n2754711321000066);
	      try { $n2754711321000074(); } catch(e) { $n2754711321000076(e); }
	    });
	  }
	return __pendingChild || $root;
	});
};
__hydrators["Home"] = async (props, __registry, __hydrate) => {
	return __vesk_component(props, async (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
const count = track(10);
const postCe = track([]);
let $n2754711321000080 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
useFetch("/api/posts", { key: "posts", into: postCe });
document.title = " VeskTS test app ";
const $n2754711321000081 = __hydrate.nextElement("div", $n2754711321000080);
$n2754711321000080 = 0;
$n2754711321000081.setAttribute("class", '');
const $n2754711321000082 = __hydrate.subWalker($n2754711321000081);
const $n2754711321000083 = document.createComment('map');
let $n2754711321000085 = [];
const $n2754711321000084 = document.createComment('map-end');
const $n2754711321000086 = async (p, __e, __r, __cl) => {
	__r = __r || $n2754711321000084;
	const __p = $n2754711321000083.parentNode;
const $n2754711321000087 = $n2754711321000082.nextElement("p", 0);
const $n2754711321000088 = document.createTextNode(String((p.title) ?? ''));
if ($n2754711321000088.parentNode !== $n2754711321000087) { const __ssr = $n2754711321000087.__vsk_ssrEls || []; if (0 < __ssr.length) $n2754711321000087.insertBefore($n2754711321000088, __ssr[0]); else $n2754711321000087.appendChild($n2754711321000088); }
	if (__cl) __cl.push($n2754711321000087); else __p.insertBefore($n2754711321000087, __r);
const $n2754711321000089 = $n2754711321000082.nextElement("p", 0);
const $n2754711321000090 = document.createTextNode(String((p.slug) ?? ''));
if ($n2754711321000090.parentNode !== $n2754711321000089) { const __ssr = $n2754711321000089.__vsk_ssrEls || []; if (0 < __ssr.length) $n2754711321000089.insertBefore($n2754711321000090, __ssr[0]); else $n2754711321000089.appendChild($n2754711321000090); }
	if (__cl) __cl.push($n2754711321000089); else __p.insertBefore($n2754711321000089, __r);
};
const $n2754711321000091 = () => { const __l = get(postCe); return __l != null && __l.length > 0; };
const $n2754711321000092 = [];
for (const p of get(postCe)) {
	await $n2754711321000086(p, $n2754711321000085, null, $n2754711321000092);
}
__place($n2754711321000083, $n2754711321000084, $n2754711321000092, $n2754711321000081);
	if ($mount === null) $mount = $n2754711321000081;
	if ($n2754711321000081 !== $mount && $n2754711321000081.parentNode == null) $mount.appendChild($n2754711321000081);
const $n2754711321000095 = __hydrate.nextElement("p", 2);
const $n2754711321000096 = document.createTextNode(String($n2754711321000095.__vsk_ssrText ?? ''));
if ($n2754711321000096.parentNode !== $n2754711321000095) { const __ssr = $n2754711321000095.__vsk_ssrEls || []; if (0 < __ssr.length) $n2754711321000095.insertBefore($n2754711321000096, __ssr[0]); else $n2754711321000095.appendChild($n2754711321000096); }
	if ($mount === null) $mount = $n2754711321000095;
	if ($n2754711321000095 !== $mount && $n2754711321000095.parentNode == null) $mount.appendChild($n2754711321000095);
const $n2754711321000097 = document.createComment('if');
let $n2754711321000099 = [];
const $n2754711321000098 = document.createComment('if-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n2754711321000097);
	__hydrate.insertBeforeNextClaim($n2754711321000098);
}
const $n2754711321000100 = async () => {
	const __cl = [];
const $n2754711321000102 = __hydrate.nextElement("p", 0);
const $n2754711321000103 = document.createTextNode(" 2 is higher");
if ($n2754711321000103.parentNode !== $n2754711321000102) { const __ssr = $n2754711321000102.__vsk_ssrEls || []; if (0 < __ssr.length) $n2754711321000102.insertBefore($n2754711321000103, __ssr[0]); else $n2754711321000102.appendChild($n2754711321000103); }
	__cl.push($n2754711321000102);
	__place($n2754711321000097, $n2754711321000098, __cl, $root);
};
const $n2754711321000104 = async () => {
	const __cl = [];
const $n2754711321000106 = __hydrate.nextElement("p", 0);
const $n2754711321000107 = document.createTextNode(" Hurray 3 people won");
if ($n2754711321000107.parentNode !== $n2754711321000106) { const __ssr = $n2754711321000106.__vsk_ssrEls || []; if (0 < __ssr.length) $n2754711321000106.insertBefore($n2754711321000107, __ssr[0]); else $n2754711321000106.appendChild($n2754711321000107); }
	__cl.push($n2754711321000106);
	__place($n2754711321000097, $n2754711321000098, __cl, $root);
};
const $n2754711321000108 = 2 > 3;
if (__hydrate && typeof __hydrate.discardStructuralRegion === 'function' && __hydrate.discardStructuralRegion([{ tag: "p", descriptor: null, count: 1 }, { tag: "p", descriptor: null, count: 1 }], ($n2754711321000108 ? 0 : 1))) {}
if ($n2754711321000108) { await $n2754711321000100(); } else { await $n2754711321000104(); }
const $n2754711321000109 = __hydrate.nextElement("button", 0);
const $n2754711321000110 = document.createTextNode(" + ");
if ($n2754711321000110.parentNode !== $n2754711321000109) { const __ssr = $n2754711321000109.__vsk_ssrEls || []; if (0 < __ssr.length) $n2754711321000109.insertBefore($n2754711321000110, __ssr[0]); else $n2754711321000109.appendChild($n2754711321000110); }
$n2754711321000109.__evh_click = () => set(count, get(count) + 1);
$n2754711321000109.setAttribute('data-vsk-ev', '');
	if ($mount === null) $mount = $n2754711321000109;
	if ($n2754711321000109 !== $mount && $n2754711321000109.parentNode == null) $mount.appendChild($n2754711321000109);
const $n2754711321000111 = __hydrate.nextElement("div", 0);
$n2754711321000111.setAttribute("class", "bg-white gg rounded-xl p-6 shadow-sm border border-gray-100");
const $n2754711321000112 = __hydrate.subWalker($n2754711321000111);
const $n2754711321000115 = $n2754711321000111.__vsk_ssrEls ? $n2754711321000111.__vsk_ssrEls[0] : (() => {
	const $n2754711321000113 = document.createElement("h2");
	$n2754711321000113.setAttribute("class", "text-xl  font-semibold mb-2");
	const $n2754711321000114 = document.createTextNode("Getting Started");
	$n2754711321000113.appendChild($n2754711321000114);
	return $n2754711321000113;
})();
if ($n2754711321000115.parentNode !== $n2754711321000111) { if (!$n2754711321000111 || $n2754711321000115.parentNode == null || !$n2754711321000111.contains($n2754711321000115)) $n2754711321000111.appendChild($n2754711321000115); }
const $n2754711321000121 = $n2754711321000111.__vsk_ssrEls ? $n2754711321000111.__vsk_ssrEls[1] : (() => {
	const $n2754711321000116 = document.createElement("p");
	const $n2754711321000117 = document.createTextNode("Edit ");
	$n2754711321000116.appendChild($n2754711321000117);
	const $n2754711321000118 = document.createElement("code");
	$n2754711321000118.setAttribute("class", "bg-gray-100 px-1.5 py-0.5 rounded text-sm font-mono");
	const $n2754711321000119 = document.createTextNode("app/page.vsk");
	$n2754711321000118.appendChild($n2754711321000119);
	$n2754711321000116.appendChild($n2754711321000118);
	const $n2754711321000120 = document.createTextNode(" to change this page.");
	$n2754711321000116.appendChild($n2754711321000120);
	return $n2754711321000116;
})();
if ($n2754711321000121.parentNode !== $n2754711321000111) { if (!$n2754711321000111 || $n2754711321000121.parentNode == null || !$n2754711321000111.contains($n2754711321000121)) $n2754711321000111.appendChild($n2754711321000121); }
const $n2754711321000124 = $n2754711321000111.__vsk_ssrEls ? $n2754711321000111.__vsk_ssrEls[2] : (() => {
	const $n2754711321000122 = document.createElement("style");
	const $n2754711321000123 = document.createTextNode(" .gg { color: red; background: 3; border: 4px; }  ");
	$n2754711321000122.appendChild($n2754711321000123);
	return $n2754711321000122;
})();
if ($n2754711321000124.parentNode !== $n2754711321000111) { if (!$n2754711321000111 || $n2754711321000124.parentNode == null || !$n2754711321000111.contains($n2754711321000124)) $n2754711321000111.appendChild($n2754711321000124); }
if (__hydrators["Appx"] == null) throw new Error("Component \"Appx\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
$n2754711321000112.injectSkipK(3);
let $n2754711321000125 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n2754711321000125 = toDomNode(await __hydrators["Appx"]({  }, __registry, $n2754711321000112)); } finally { if (__hydrate) __hydrate.childFrame--; }
if ($n2754711321000125.parentNode !== $n2754711321000111) { if (!$n2754711321000111 || $n2754711321000125.parentNode == null || !$n2754711321000111.contains($n2754711321000125)) $n2754711321000111.appendChild($n2754711321000125); }
if (__hydrators["Appxx"] == null) throw new Error("Component \"Appxx\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
let $n2754711321000126 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n2754711321000126 = toDomNode(await __hydrators["Appxx"]({ "count": count }, __registry, $n2754711321000112)); } finally { if (__hydrate) __hydrate.childFrame--; }
if ($n2754711321000126.parentNode !== $n2754711321000111) { if (!$n2754711321000111 || $n2754711321000126.parentNode == null || !$n2754711321000111.contains($n2754711321000126)) $n2754711321000111.appendChild($n2754711321000126); }
	if ($mount === null) $mount = $n2754711321000111;
	if ($n2754711321000111 !== $mount && $n2754711321000111.parentNode == null) $mount.appendChild($n2754711321000111);
	{
	  let __first = true;
	  effect(async () => {
	    const __nv = get(postCe);
	    if (__first) { __first = false; __nv; return; }
	    for (const e of $n2754711321000085) destroy_block(e);
	    $n2754711321000085.length = 0;
	    __cleanup($n2754711321000083, $n2754711321000084);
	    for (const p of get(postCe)) {
	    	await $n2754711321000086(p, $n2754711321000085);
	    }
	  });
	}
	effect(() => { const __v = get(count); $n2754711321000096.data = __v == null ? '' : String(__v); });
	__vesk_ensure_delegate("click");
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};

__hydrators["Throws"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n2754711321000127 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
	__hydrate.claimOnly(undefined, $n2754711321000127);
	$n2754711321000127 = 0;
if (props.fail) throw new Error(props.msg);
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};

__hydrators["Appx"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n2754711321000129 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n2754711321000130 = document.createComment('try');
let $n2754711321000132 = [];
const $n2754711321000131 = document.createComment('try-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n2754711321000130, $n2754711321000129);
	__hydrate.insertBeforeNextClaim($n2754711321000131, $n2754711321000129);
}
const $n2754711321000133 = () => {
	const __p = $n2754711321000130.parentNode;
	const __cl = [];
if (__hydrators["Throws"] == null) throw new Error("Component \"Throws\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
__hydrate.injectSkipK($n2754711321000129);
let $n2754711321000134 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n2754711321000134 = toDomNode(__hydrators["Throws"]({ "fail": true, "count": 0, "msg": "Boom!" }, __registry, __hydrate)); } finally { if (__hydrate) __hydrate.childFrame--; }
$n2754711321000129 = 0;
	__cl.push($n2754711321000134);
	__place($n2754711321000130, $n2754711321000131, __cl, $root);
};
const $n2754711321000135 = (e) => {
	const __p = $n2754711321000130.parentNode;
	const __cl = [];
const $n2754711321000136 = __hydrate.nextElement("p", $n2754711321000129);
$n2754711321000129 = 0;
$n2754711321000136.setAttribute("class", "error");
const $n2754711321000137 = document.createTextNode("Error: ");
if ($n2754711321000137.parentNode !== $n2754711321000136) { const __ssr = $n2754711321000136.__vsk_ssrEls || []; if (0 < __ssr.length) $n2754711321000136.insertBefore($n2754711321000137, __ssr[0]); else $n2754711321000136.appendChild($n2754711321000137); }
const $n2754711321000138 = document.createTextNode(String((e.message) ?? ''));
if ($n2754711321000138.parentNode !== $n2754711321000136) { const __ssr = $n2754711321000136.__vsk_ssrEls || []; if (0 < __ssr.length) $n2754711321000136.insertBefore($n2754711321000138, __ssr[0]); else $n2754711321000136.appendChild($n2754711321000138); }
	__cl.push($n2754711321000136);
	__place($n2754711321000130, $n2754711321000131, __cl, $root);
};
try { $n2754711321000133(); } catch(e) { $n2754711321000135(e); }
const $n2754711321000139 = () => {
	const __p = $n2754711321000130.parentNode;
if (__runtime_comps["Throws"] == null) throw new Error("Component \"Throws\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n2754711321000140 = toDomNode(__runtime_comps["Throws"]({ "fail": true, "count": 0, "msg": "Boom!" }));
	__p.insertBefore($n2754711321000140, $n2754711321000131);
};
const $n2754711321000141 = (e) => {
	const __p = $n2754711321000130.parentNode;
const $n2754711321000142 = document.createElement("p");
$n2754711321000142.setAttribute("class", "error");
const $n2754711321000143 = document.createTextNode("Error: ");
$n2754711321000142.appendChild($n2754711321000143);
const $n2754711321000144 = document.createTextNode(String((e.message) ?? ''));
$n2754711321000142.appendChild($n2754711321000144);
	__p.insertBefore($n2754711321000142, $n2754711321000131);
};
	{
	    effect(() => {
	      for (const e of $n2754711321000132) destroy_block(e);
	      $n2754711321000132.length = 0;
	      __cleanup($n2754711321000130, $n2754711321000131);
	      try { $n2754711321000139(); } catch(e) { $n2754711321000141(e); }
	    });
	  }
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};

__hydrators["Throw"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n2754711321000145 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
if (props.count < 15) throw new Error(props.msg);
const $n2754711321000146 = __hydrate.nextElement("p", $n2754711321000145);
$n2754711321000145 = 0;
const $n2754711321000147 = document.createTextNode("OK ");
if ($n2754711321000147.parentNode !== $n2754711321000146) { const __ssr = $n2754711321000146.__vsk_ssrEls || []; if (0 < __ssr.length) $n2754711321000146.insertBefore($n2754711321000147, __ssr[0]); else $n2754711321000146.appendChild($n2754711321000147); }
const $n2754711321000148 = document.createTextNode('');
if ($n2754711321000148.parentNode !== $n2754711321000146) { const __ssr = $n2754711321000146.__vsk_ssrEls || []; if (0 < __ssr.length) $n2754711321000146.insertBefore($n2754711321000148, __ssr[0]); else $n2754711321000146.appendChild($n2754711321000148); }
	if ($mount === null) $mount = $n2754711321000146;
	if ($n2754711321000146 !== $mount && $n2754711321000146.parentNode == null) $mount.appendChild($n2754711321000146);
	effect(() => { const __v = props.count; $n2754711321000148.data = __v == null ? '' : String(__v); });
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};

__hydrators["Appxx"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n2754711321000149 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n2754711321000150 = __hydrate.nextElement("p", $n2754711321000149);
$n2754711321000149 = 0;
const $n2754711321000151 = document.createTextNode(" Count: ");
if ($n2754711321000151.parentNode !== $n2754711321000150) { const __ssr = $n2754711321000150.__vsk_ssrEls || []; if (0 < __ssr.length) $n2754711321000150.insertBefore($n2754711321000151, __ssr[0]); else $n2754711321000150.appendChild($n2754711321000151); }
const $n2754711321000152 = document.createTextNode('');
if ($n2754711321000152.parentNode !== $n2754711321000150) { const __ssr = $n2754711321000150.__vsk_ssrEls || []; if (0 < __ssr.length) $n2754711321000150.insertBefore($n2754711321000152, __ssr[0]); else $n2754711321000150.appendChild($n2754711321000152); }
	if ($mount === null) $mount = $n2754711321000150;
	if ($n2754711321000150 !== $mount && $n2754711321000150.parentNode == null) $mount.appendChild($n2754711321000150);
const $n2754711321000153 = document.createComment('try');
let $n2754711321000155 = [];
const $n2754711321000154 = document.createComment('try-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n2754711321000153);
	__hydrate.insertBeforeNextClaim($n2754711321000154);
}
const $n2754711321000156 = () => {
	const __p = $n2754711321000153.parentNode;
	const __cl = [];
if (__hydrators["Throw"] == null) throw new Error("Component \"Throw\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
let $n2754711321000157 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n2754711321000157 = toDomNode(__hydrators["Throw"]({ "count": props.count, "fail": true, "msg": `Insufficient! ${props.count} ` }, __registry, __hydrate)); } finally { if (__hydrate) __hydrate.childFrame--; }
	__cl.push($n2754711321000157);
	__place($n2754711321000153, $n2754711321000154, __cl, $root);
};
const $n2754711321000158 = (e) => {
	const __p = $n2754711321000153.parentNode;
	const __cl = [];
const $n2754711321000159 = __hydrate.nextElement("p", 0);
$n2754711321000159.setAttribute("class", "error");
const $n2754711321000160 = document.createTextNode("Error: ");
if ($n2754711321000160.parentNode !== $n2754711321000159) { const __ssr = $n2754711321000159.__vsk_ssrEls || []; if (0 < __ssr.length) $n2754711321000159.insertBefore($n2754711321000160, __ssr[0]); else $n2754711321000159.appendChild($n2754711321000160); }
const $n2754711321000161 = document.createTextNode(String((e.message) ?? ''));
if ($n2754711321000161.parentNode !== $n2754711321000159) { const __ssr = $n2754711321000159.__vsk_ssrEls || []; if (0 < __ssr.length) $n2754711321000159.insertBefore($n2754711321000161, __ssr[0]); else $n2754711321000159.appendChild($n2754711321000161); }
	__cl.push($n2754711321000159);
	__place($n2754711321000153, $n2754711321000154, __cl, $root);
};
try { $n2754711321000156(); } catch(e) { $n2754711321000158(e); }
const $n2754711321000162 = () => {
	const __p = $n2754711321000153.parentNode;
if (__runtime_comps["Throw"] == null) throw new Error("Component \"Throw\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n2754711321000163 = toDomNode(__runtime_comps["Throw"]({ "count": props.count, "fail": true, "msg": `Insufficient! ${props.count} ` }));
	__p.insertBefore($n2754711321000163, $n2754711321000154);
};
const $n2754711321000164 = (e) => {
	const __p = $n2754711321000153.parentNode;
const $n2754711321000165 = document.createElement("p");
$n2754711321000165.setAttribute("class", "error");
const $n2754711321000166 = document.createTextNode("Error: ");
$n2754711321000165.appendChild($n2754711321000166);
const $n2754711321000167 = document.createTextNode(String((e.message) ?? ''));
$n2754711321000165.appendChild($n2754711321000167);
	__p.insertBefore($n2754711321000165, $n2754711321000154);
};
	effect(() => { const __v = props.count; $n2754711321000152.data = __v == null ? '' : String(__v); });
	{
	    effect(() => {
	      for (const e of $n2754711321000155) destroy_block(e);
	      $n2754711321000155.length = 0;
	      __cleanup($n2754711321000153, $n2754711321000154);
	      try { $n2754711321000162(); } catch(e) { $n2754711321000164(e); }
	    });
	  }
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Index", { get: () => __components["Home"], configurable: true });

Object.defineProperty(__hydrators, "Page_Index", { get: () => __hydrators["Home"], configurable: true });

{
const navItems = [
	{ label: 'Home', href: '/' },
	{ label: 'About', href: '/about' },
	{ label: 'Blog', href: '/blog' },
	{ label: 'Posts', href: '/posts' },
	{ label: 'Statements', href: '/statements' },
	{ label: 'GuardTest', href: '/guardtest' },
	{ label: 'Async', href: '/async' },
	{ label: 'Map', href: '/map' },
	{ label: 'Empty', href: '/empty' },
	{ label: 'Md', href: '/md' },
	{ label: 'Md HTML', href: '/md-html' },
	{ label: 'Docs Forms', href: '/docs-forms' },
	{ label: 'Broken', href: '/broken' },
	{ label: 'StandaloneDep', href: '/standalonedep' },
	{ label: 'Portal', href: '/portal' },
	{ label: 'StoreApi', href: '/store-api' }
];


__components["Layout"] = (props) => {
	return __vesk_component(props, (props) => {
	if (!document.getElementById("vesk-Layout")) {
			const s = document.createElement('style'); s.id = "vesk-Layout"; s.textContent = "  .nav { margin-left: 20px; display: flex; gap: 10px; } "; document.head.appendChild(s);
	}
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
{ let el = document.querySelector("link[href=\"/favicon.svg\"]"); if (!el) { el = document.createElement("link"); document.head.appendChild(el); }
el.setAttribute("rel", "shortcut icon");
el.setAttribute("href", "/favicon.svg");
el.setAttribute("type", "image/x-icon");
}
const $n626616240000000 = toDomNode(LoadingIndicator({ "height": 3, "throttle": 0, "duration": 1500 }));
	$root.appendChild($n626616240000000);
const $n626616240000001 = document.createElement("nav");
$n626616240000001.setAttribute("class", "flex nav gap-6 px-8 py-4 border-b border-gray-200 bg-white");
const $n626616240000002 = document.createComment('map');
$n626616240000001.appendChild($n626616240000002);
let $n626616240000004 = [];
const $n626616240000003 = document.createComment('map-end');
const $n626616240000005 = (item, __e, __r) => {
	__r = __r || $n626616240000003;
	const __p = $n626616240000002.parentNode;
	const __it = document.createDocumentFragment();
const $n626616240000007 = (() => { const $f = document.createDocumentFragment();
const $n626616240000008 = document.createTextNode(String((item.label) ?? ''));
$f.appendChild($n626616240000008);
return $f; })();
const $n626616240000006 = toDomNode(NavLink({ "href": item.href, "class": "text-gray-500 hover:text-black font-medium no-underline", children: $n626616240000007 }));
	__it.appendChild($n626616240000006);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
$n626616240000001.appendChild($n626616240000003);
const $n626616240000009 = () => { const __l = navItems; return __l != null && __l.length > 0; };
for (const item of navItems) {
	$n626616240000005(item, $n626616240000004);
}
	$root.appendChild($n626616240000001);
const $n626616240000010 = document.createElement("main");
$n626616240000010.setAttribute("class", "max-w-3xl mx-auto my-8 px-4");
if (props.children !== undefined && props.children !== null) $n626616240000010.appendChild(props.children);
	$root.appendChild($n626616240000010);
const $n626616240000011 = document.createElement("footer");
$n626616240000011.setAttribute("class", "text-center py-8 text-gray-400 text-sm");
const $n626616240000012 = document.createElement("p");
const $n626616240000013 = document.createTextNode("Powered by Vesk");
$n626616240000012.appendChild($n626616240000013);
$n626616240000011.appendChild($n626616240000012);
	$root.appendChild($n626616240000011);
	return __pendingChild || $root;
	});
};
__hydrators["Layout"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	if (!document.getElementById("vesk-Layout")) {
			const s = document.createElement('style'); s.id = "vesk-Layout"; s.textContent = "  .nav { margin-left: 20px; display: flex; gap: 10px; } "; document.head.appendChild(s);
	}
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n626616240000014 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
__hydrate.injectSkipK($n626616240000014);
let $n626616240000015 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n626616240000015 = toDomNode(LoadingIndicator({ "height": 3, "throttle": 0, "duration": 1500 }, __registry, __hydrate)); } finally { if (__hydrate) __hydrate.childFrame--; }
$n626616240000014 = 0;
__hydrate.retireDetached();
	if ($mount === null) $mount = $n626616240000015;
	if ($n626616240000015 !== $mount && $n626616240000015.parentNode == null) $mount.appendChild($n626616240000015);
const $n626616240000016 = __hydrate.nextElement("nav", 0);
$n626616240000016.setAttribute("class", "flex nav gap-6 px-8 py-4 border-b border-gray-200 bg-white");
const $n626616240000017 = __hydrate.subWalker($n626616240000016);
const $n626616240000018 = document.createComment('map');
let $n626616240000020 = [];
const $n626616240000019 = document.createComment('map-end');
const $n626616240000021 = (item, __e, __r, __cl) => {
	__r = __r || $n626616240000019;
	const __p = $n626616240000018.parentNode;
const $n626616240000023 = (() => { const $f = document.createDocumentFragment();
const $n626616240000024 = document.createTextNode(String((item.label) ?? ''));
$f.appendChild($n626616240000024);
return $f; })();
let $n626616240000022 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n626616240000022 = toDomNode(NavLink({ "href": item.href, "class": "text-gray-500 hover:text-black font-medium no-underline", children: $n626616240000023 }, __registry, $n626616240000017)); } finally { if (__hydrate) __hydrate.childFrame--; }
$n626616240000017.retireDetached();
	if (__cl) __cl.push($n626616240000022); else __p.insertBefore($n626616240000022, __r);
};
const $n626616240000025 = () => { const __l = navItems; return __l != null && __l.length > 0; };
const $n626616240000026 = [];
for (const item of navItems) {
	$n626616240000021(item, $n626616240000020, null, $n626616240000026);
}
__place($n626616240000018, $n626616240000019, $n626616240000026, $n626616240000016);
	if ($mount === null) $mount = $n626616240000016;
	if ($n626616240000016 !== $mount && $n626616240000016.parentNode == null) $mount.appendChild($n626616240000016);
const $n626616240000027 = __hydrate.nextElement("main", 0);
$n626616240000027.setAttribute("class", "max-w-3xl mx-auto my-8 px-4");
const $n626616240000028 = __hydrate.subWalker($n626616240000027);
if (props.children !== undefined && props.children !== null) {
  if (typeof props.children === 'function') {
    const __slot = createLayoutSlot($n626616240000028, $n626616240000027);
    const __child = props.children(__slot.walker);
    if (__child && typeof __child.then === 'function') __pendingChild = __slot.track(__child);
    else if (__child && __child.nodeType === 11) { if (typeof __slot.place !== 'function' || !__slot.place(__child)) $n626616240000027.appendChild(__child); }
  } else {
    $n626616240000027.appendChild(props.children);
  }
}
	if ($mount === null) $mount = $n626616240000027;
	if ($n626616240000027 !== $mount && $n626616240000027.parentNode == null) $mount.appendChild($n626616240000027);
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Layout_Index", { get: () => __components["Layout"], configurable: true });

Object.defineProperty(__hydrators, "Layout_Index", { get: () => __hydrators["Layout"], configurable: true });

{
__components["ErrorPage"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n174903600000000 = document.createElement("div");
$n174903600000000.setAttribute("class", "min-h-screen flex items-center justify-center bg-gray-50");
const $n174903600000001 = document.createElement("div");
$n174903600000001.setAttribute("class", "max-w-2xl mx-auto p-8 bg-white rounded-xl shadow-sm border border-gray-200");
const $n174903600000002 = document.createElement("h1");
$n174903600000002.setAttribute("class", "text-4xl font-bold text-red-600 mb-4");
const $n174903600000003 = document.createTextNode("Error ");
$n174903600000002.appendChild($n174903600000003);
const $n174903600000004 = document.createTextNode('');
$n174903600000002.appendChild($n174903600000004);
$n174903600000001.appendChild($n174903600000002);
const $n174903600000005 = document.createElement("p");
$n174903600000005.setAttribute("class", "text-lg text-gray-700 mb-6");
const $n174903600000006 = document.createTextNode('');
$n174903600000005.appendChild($n174903600000006);
$n174903600000001.appendChild($n174903600000005);
const $n174903600000007 = document.createElement("pre");
$n174903600000007.setAttribute("class", "bg-gray-100 p-4 rounded-lg text-sm font-mono overflow-x-auto max-h-64 overflow-y-auto");
const $n174903600000008 = document.createTextNode('');
$n174903600000007.appendChild($n174903600000008);
$n174903600000001.appendChild($n174903600000007);
const $n174903600000009 = document.createElement("p");
$n174903600000009.setAttribute("class", "mt-6 text-gray-500 text-sm");
const $n174903600000010 = document.createTextNode('');
$n174903600000009.appendChild($n174903600000010);
$n174903600000001.appendChild($n174903600000009);
const $n174903600000012 = (() => { const $f = document.createDocumentFragment();
const $n174903600000013 = document.createTextNode("← Go home");
$f.appendChild($n174903600000013);
return $f; })();
const $n174903600000011 = toDomNode(Link({ "href": "/", "class": "error-home-link text-blue-600 no-underline hover:underline font-medium", children: $n174903600000012 }));
$n174903600000001.appendChild($n174903600000011);
$n174903600000000.appendChild($n174903600000001);
	$root.appendChild($n174903600000000);
	effect(() => { const __v = props.statusCode; $n174903600000004.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = props.error; $n174903600000006.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = props.stack; $n174903600000008.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = props.url; $n174903600000010.data = __v == null ? '' : String(__v); });
	return __pendingChild || $root;
	});
};
__hydrators["ErrorPage"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n174903600000014 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n174903600000015 = __hydrate.nextElement("div", $n174903600000014, {"class":"min-h-screen flex items-center justify-center bg-gray-50"});
$n174903600000014 = 0;
$n174903600000015.setAttribute("class", "min-h-screen flex items-center justify-center bg-gray-50");
const $n174903600000016 = __hydrate.subWalker($n174903600000015);
const $n174903600000017 = $n174903600000016.nextElement("div", 0);
$n174903600000017.setAttribute("class", "max-w-2xl mx-auto p-8 bg-white rounded-xl shadow-sm border border-gray-200");
const $n174903600000018 = $n174903600000016.subWalker($n174903600000017);
const $n174903600000019 = $n174903600000018.nextElement("h1", 0);
$n174903600000019.setAttribute("class", "text-4xl font-bold text-red-600 mb-4");
const $n174903600000020 = document.createTextNode("Error ");
if ($n174903600000020.parentNode !== $n174903600000019) { const __ssr = $n174903600000019.__vsk_ssrEls || []; if (0 < __ssr.length) $n174903600000019.insertBefore($n174903600000020, __ssr[0]); else $n174903600000019.appendChild($n174903600000020); }
const $n174903600000021 = document.createTextNode('');
if ($n174903600000021.parentNode !== $n174903600000019) { const __ssr = $n174903600000019.__vsk_ssrEls || []; if (0 < __ssr.length) $n174903600000019.insertBefore($n174903600000021, __ssr[0]); else $n174903600000019.appendChild($n174903600000021); }
if ($n174903600000019.parentNode !== $n174903600000017) { if (!$n174903600000017 || $n174903600000019.parentNode == null || !$n174903600000017.contains($n174903600000019)) $n174903600000017.appendChild($n174903600000019); }
const $n174903600000022 = $n174903600000018.nextElement("p", 0);
$n174903600000022.setAttribute("class", "text-lg text-gray-700 mb-6");
const $n174903600000023 = document.createTextNode(String($n174903600000022.__vsk_ssrText ?? ''));
if ($n174903600000023.parentNode !== $n174903600000022) { const __ssr = $n174903600000022.__vsk_ssrEls || []; if (0 < __ssr.length) $n174903600000022.insertBefore($n174903600000023, __ssr[0]); else $n174903600000022.appendChild($n174903600000023); }
if ($n174903600000022.parentNode !== $n174903600000017) { if (!$n174903600000017 || $n174903600000022.parentNode == null || !$n174903600000017.contains($n174903600000022)) $n174903600000017.appendChild($n174903600000022); }
const $n174903600000024 = $n174903600000018.nextElement("pre", 0);
$n174903600000024.setAttribute("class", "bg-gray-100 p-4 rounded-lg text-sm font-mono overflow-x-auto max-h-64 overflow-y-auto");
const $n174903600000025 = document.createTextNode(String($n174903600000024.__vsk_ssrText ?? ''));
if ($n174903600000025.parentNode !== $n174903600000024) { const __ssr = $n174903600000024.__vsk_ssrEls || []; if (0 < __ssr.length) $n174903600000024.insertBefore($n174903600000025, __ssr[0]); else $n174903600000024.appendChild($n174903600000025); }
if ($n174903600000024.parentNode !== $n174903600000017) { if (!$n174903600000017 || $n174903600000024.parentNode == null || !$n174903600000017.contains($n174903600000024)) $n174903600000017.appendChild($n174903600000024); }
const $n174903600000026 = $n174903600000018.nextElement("p", 0);
$n174903600000026.setAttribute("class", "mt-6 text-gray-500 text-sm");
const $n174903600000027 = document.createTextNode(String($n174903600000026.__vsk_ssrText ?? ''));
if ($n174903600000027.parentNode !== $n174903600000026) { const __ssr = $n174903600000026.__vsk_ssrEls || []; if (0 < __ssr.length) $n174903600000026.insertBefore($n174903600000027, __ssr[0]); else $n174903600000026.appendChild($n174903600000027); }
if ($n174903600000026.parentNode !== $n174903600000017) { if (!$n174903600000017 || $n174903600000026.parentNode == null || !$n174903600000017.contains($n174903600000026)) $n174903600000017.appendChild($n174903600000026); }
const $n174903600000029 = (() => { const $f = document.createDocumentFragment();
const $n174903600000030 = document.createTextNode("← Go home");
$f.appendChild($n174903600000030);
return $f; })();
let $n174903600000028 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n174903600000028 = toDomNode(Link({ "href": "/", "class": "error-home-link text-blue-600 no-underline hover:underline font-medium", children: $n174903600000029 }, __registry, $n174903600000018)); } finally { if (__hydrate) __hydrate.childFrame--; }
$n174903600000018.retireDetached();
if ($n174903600000028.parentNode !== $n174903600000017) { if (!$n174903600000017 || $n174903600000028.parentNode == null || !$n174903600000017.contains($n174903600000028)) $n174903600000017.appendChild($n174903600000028); }
if ($n174903600000017.parentNode !== $n174903600000015) { if (!$n174903600000015 || $n174903600000017.parentNode == null || !$n174903600000015.contains($n174903600000017)) $n174903600000015.appendChild($n174903600000017); }
	if ($mount === null) $mount = $n174903600000015;
	if ($n174903600000015 !== $mount && $n174903600000015.parentNode == null) $mount.appendChild($n174903600000015);
	effect(() => { const __v = props.statusCode; $n174903600000021.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = props.error; $n174903600000023.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = props.stack; $n174903600000025.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = props.url; $n174903600000027.data = __v == null ? '' : String(__v); });
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Error_Index", { get: () => __components["ErrorPage"], configurable: true });

Object.defineProperty(__hydrators, "Error_Index", { get: () => __hydrators["ErrorPage"], configurable: true });

{
__components["NotFound404"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n3965392962000000 = document.createElement("main");
$n3965392962000000.setAttribute("class", "max-w-3xl mx-auto my-16 px-4 text-center");
const $n3965392962000001 = document.createElement("h1");
$n3965392962000001.setAttribute("class", "text-6xl font-bold text-gray-200 mb-4");
const $n3965392962000002 = document.createTextNode("404");
$n3965392962000001.appendChild($n3965392962000002);
$n3965392962000000.appendChild($n3965392962000001);
const $n3965392962000003 = document.createElement("h2");
$n3965392962000003.setAttribute("class", "text-2xl font-semibold mb-2");
const $n3965392962000004 = document.createTextNode("Page Not Found");
$n3965392962000003.appendChild($n3965392962000004);
$n3965392962000000.appendChild($n3965392962000003);
const $n3965392962000005 = document.createElement("p");
$n3965392962000005.setAttribute("class", "text-gray-500 mb-8");
const $n3965392962000006 = document.createTextNode("Sorry, we couldn't find ");
$n3965392962000005.appendChild($n3965392962000006);
const $n3965392962000007 = document.createElement("code");
$n3965392962000007.setAttribute("class", "bg-gray-100 px-1.5 py-0.5 rounded text-sm font-mono");
const $n3965392962000008 = document.createTextNode('');
$n3965392962000007.appendChild($n3965392962000008);
$n3965392962000005.appendChild($n3965392962000007);
$n3965392962000000.appendChild($n3965392962000005);
const $n3965392962000010 = (() => { const $f = document.createDocumentFragment();
const $n3965392962000011 = document.createTextNode("← Go home");
$f.appendChild($n3965392962000011);
return $f; })();
const $n3965392962000009 = toDomNode(Link({ "href": "/", "class": "text-blue-600 no-underline hover:underline font-medium", children: $n3965392962000010 }));
$n3965392962000000.appendChild($n3965392962000009);
	$root.appendChild($n3965392962000000);
	effect(() => { const __v = props.url; $n3965392962000008.data = __v == null ? '' : String(__v); });
	return __pendingChild || $root;
	});
};
__hydrators["NotFound404"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n3965392962000012 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n3965392962000013 = __hydrate.nextElement("main", $n3965392962000012, {"class":"max-w-3xl mx-auto my-16 px-4 text-center"});
$n3965392962000012 = 0;
$n3965392962000013.setAttribute("class", "max-w-3xl mx-auto my-16 px-4 text-center");
const $n3965392962000014 = __hydrate.subWalker($n3965392962000013);
const $n3965392962000017 = $n3965392962000013.__vsk_ssrEls ? $n3965392962000013.__vsk_ssrEls[0] : (() => {
	const $n3965392962000015 = document.createElement("h1");
	$n3965392962000015.setAttribute("class", "text-6xl font-bold text-gray-200 mb-4");
	const $n3965392962000016 = document.createTextNode("404");
	$n3965392962000015.appendChild($n3965392962000016);
	return $n3965392962000015;
})();
if ($n3965392962000017.parentNode !== $n3965392962000013) { if (!$n3965392962000013 || $n3965392962000017.parentNode == null || !$n3965392962000013.contains($n3965392962000017)) $n3965392962000013.appendChild($n3965392962000017); }
const $n3965392962000020 = $n3965392962000013.__vsk_ssrEls ? $n3965392962000013.__vsk_ssrEls[1] : (() => {
	const $n3965392962000018 = document.createElement("h2");
	$n3965392962000018.setAttribute("class", "text-2xl font-semibold mb-2");
	const $n3965392962000019 = document.createTextNode("Page Not Found");
	$n3965392962000018.appendChild($n3965392962000019);
	return $n3965392962000018;
})();
if ($n3965392962000020.parentNode !== $n3965392962000013) { if (!$n3965392962000013 || $n3965392962000020.parentNode == null || !$n3965392962000013.contains($n3965392962000020)) $n3965392962000013.appendChild($n3965392962000020); }
const $n3965392962000021 = $n3965392962000014.nextElement("p", 2);
$n3965392962000021.setAttribute("class", "text-gray-500 mb-8");
const $n3965392962000022 = $n3965392962000014.subWalker($n3965392962000021);
const $n3965392962000023 = document.createTextNode("Sorry, we couldn't find ");
if ($n3965392962000023.parentNode !== $n3965392962000021) { const __ssr = $n3965392962000021.__vsk_ssrEls || []; if (0 < __ssr.length) $n3965392962000021.insertBefore($n3965392962000023, __ssr[0]); else $n3965392962000021.appendChild($n3965392962000023); }
const $n3965392962000024 = $n3965392962000022.nextElement("code", 0);
$n3965392962000024.setAttribute("class", "bg-gray-100 px-1.5 py-0.5 rounded text-sm font-mono");
const $n3965392962000025 = document.createTextNode(String($n3965392962000024.__vsk_ssrText ?? ''));
if ($n3965392962000025.parentNode !== $n3965392962000024) { const __ssr = $n3965392962000024.__vsk_ssrEls || []; if (0 < __ssr.length) $n3965392962000024.insertBefore($n3965392962000025, __ssr[0]); else $n3965392962000024.appendChild($n3965392962000025); }
if ($n3965392962000024.parentNode !== $n3965392962000021) { if (!$n3965392962000021 || $n3965392962000024.parentNode == null || !$n3965392962000021.contains($n3965392962000024)) $n3965392962000021.appendChild($n3965392962000024); }
if ($n3965392962000021.parentNode !== $n3965392962000013) { if (!$n3965392962000013 || $n3965392962000021.parentNode == null || !$n3965392962000013.contains($n3965392962000021)) $n3965392962000013.appendChild($n3965392962000021); }
const $n3965392962000027 = (() => { const $f = document.createDocumentFragment();
const $n3965392962000028 = document.createTextNode("← Go home");
$f.appendChild($n3965392962000028);
return $f; })();
let $n3965392962000026 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n3965392962000026 = toDomNode(Link({ "href": "/", "class": "text-blue-600 no-underline hover:underline font-medium", children: $n3965392962000027 }, __registry, $n3965392962000014)); } finally { if (__hydrate) __hydrate.childFrame--; }
$n3965392962000014.retireDetached();
if ($n3965392962000026.parentNode !== $n3965392962000013) { if (!$n3965392962000013 || $n3965392962000026.parentNode == null || !$n3965392962000013.contains($n3965392962000026)) $n3965392962000013.appendChild($n3965392962000026); }
	if ($mount === null) $mount = $n3965392962000013;
	if ($n3965392962000013 !== $mount && $n3965392962000013.parentNode == null) $mount.appendChild($n3965392962000013);
	effect(() => { const __v = props.url; $n3965392962000025.data = __v == null ? '' : String(__v); });
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "NotFound_Index", { get: () => __components["NotFound404"], configurable: true });

Object.defineProperty(__hydrators, "NotFound_Index", { get: () => __hydrators["NotFound404"], configurable: true });

{
__components["Offline"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n700093205000000 = document.createElement("div");
$n700093205000000.setAttribute("class", "max-w-xl mx-auto my-16 p-8 bg-slate-50 border-l-4 border-slate-500 rounded-r-lg text-center");
$n700093205000000.setAttribute("data-offline-boundary", '');
const $n700093205000001 = document.createElement("h1");
$n700093205000001.setAttribute("class", "text-2xl font-bold text-slate-800 mb-2");
const $n700093205000002 = document.createTextNode("You're offline");
$n700093205000001.appendChild($n700093205000002);
$n700093205000000.appendChild($n700093205000001);
const $n700093205000003 = document.createElement("p");
$n700093205000003.setAttribute("class", "text-slate-600 mb-6");
const $n700093205000004 = document.createTextNode("We couldn't load ");
$n700093205000003.appendChild($n700093205000004);
const $n700093205000005 = document.createElement("code");
$n700093205000005.setAttribute("class", "bg-slate-100 px-1.5 py-0.5 rounded text-sm font-mono");
const $n700093205000006 = document.createTextNode('');
$n700093205000005.appendChild($n700093205000006);
$n700093205000003.appendChild($n700093205000005);
const $n700093205000007 = document.createTextNode(". Check your connection and try again.");
$n700093205000003.appendChild($n700093205000007);
$n700093205000000.appendChild($n700093205000003);
const $n700093205000008 = document.createElement("button");
$n700093205000008.setAttribute("type", "button");
$n700093205000008.setAttribute("class", "bg-slate-800 text-white px-5 py-2 rounded-lg font-medium");
const $n700093205000009 = document.createTextNode("Retry now");
$n700093205000008.appendChild($n700093205000009);
$n700093205000008.__evh_click = () => props.retry?.();
$n700093205000008.setAttribute('data-vsk-ev', '');
$n700093205000000.appendChild($n700093205000008);
	$root.appendChild($n700093205000000);
	effect(() => { const __v = props.url; $n700093205000006.data = __v == null ? '' : String(__v); });
	__vesk_ensure_delegate("click");
	return __pendingChild || $root;
	});
};
__hydrators["Offline"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n700093205000010 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n700093205000011 = __hydrate.nextElement("div", $n700093205000010, {"class":"max-w-xl mx-auto my-16 p-8 bg-slate-50 border-l-4 border-slate-500 rounded-r-lg text-center"});
$n700093205000010 = 0;
$n700093205000011.setAttribute("class", "max-w-xl mx-auto my-16 p-8 bg-slate-50 border-l-4 border-slate-500 rounded-r-lg text-center");
$n700093205000011.setAttribute("data-offline-boundary", '');
const $n700093205000012 = __hydrate.subWalker($n700093205000011);
const $n700093205000015 = $n700093205000011.__vsk_ssrEls ? $n700093205000011.__vsk_ssrEls[0] : (() => {
	const $n700093205000013 = document.createElement("h1");
	$n700093205000013.setAttribute("class", "text-2xl font-bold text-slate-800 mb-2");
	const $n700093205000014 = document.createTextNode("You're offline");
	$n700093205000013.appendChild($n700093205000014);
	return $n700093205000013;
})();
if ($n700093205000015.parentNode !== $n700093205000011) { if (!$n700093205000011 || $n700093205000015.parentNode == null || !$n700093205000011.contains($n700093205000015)) $n700093205000011.appendChild($n700093205000015); }
const $n700093205000016 = $n700093205000012.nextElement("p", 1);
$n700093205000016.setAttribute("class", "text-slate-600 mb-6");
const $n700093205000017 = $n700093205000012.subWalker($n700093205000016);
const $n700093205000018 = document.createTextNode("We couldn't load ");
if ($n700093205000018.parentNode !== $n700093205000016) { const __ssr = $n700093205000016.__vsk_ssrEls || []; if (0 < __ssr.length) $n700093205000016.insertBefore($n700093205000018, __ssr[0]); else $n700093205000016.appendChild($n700093205000018); }
const $n700093205000019 = $n700093205000017.nextElement("code", 0);
$n700093205000019.setAttribute("class", "bg-slate-100 px-1.5 py-0.5 rounded text-sm font-mono");
const $n700093205000020 = document.createTextNode(String($n700093205000019.__vsk_ssrText ?? ''));
if ($n700093205000020.parentNode !== $n700093205000019) { const __ssr = $n700093205000019.__vsk_ssrEls || []; if (0 < __ssr.length) $n700093205000019.insertBefore($n700093205000020, __ssr[0]); else $n700093205000019.appendChild($n700093205000020); }
if ($n700093205000019.parentNode !== $n700093205000016) { if (!$n700093205000016 || $n700093205000019.parentNode == null || !$n700093205000016.contains($n700093205000019)) $n700093205000016.appendChild($n700093205000019); }
const $n700093205000021 = document.createTextNode(". Check your connection and try again.");
if ($n700093205000021.parentNode !== $n700093205000016) { const __ssr = $n700093205000016.__vsk_ssrEls || []; if (1 < __ssr.length) $n700093205000016.insertBefore($n700093205000021, __ssr[1]); else $n700093205000016.appendChild($n700093205000021); }
if ($n700093205000016.parentNode !== $n700093205000011) { if (!$n700093205000011 || $n700093205000016.parentNode == null || !$n700093205000011.contains($n700093205000016)) $n700093205000011.appendChild($n700093205000016); }
const $n700093205000022 = $n700093205000012.nextElement("button", 0);
$n700093205000022.setAttribute("type", "button");
$n700093205000022.setAttribute("class", "bg-slate-800 text-white px-5 py-2 rounded-lg font-medium");
const $n700093205000023 = document.createTextNode("Retry now");
if ($n700093205000023.parentNode !== $n700093205000022) { const __ssr = $n700093205000022.__vsk_ssrEls || []; if (0 < __ssr.length) $n700093205000022.insertBefore($n700093205000023, __ssr[0]); else $n700093205000022.appendChild($n700093205000023); }
$n700093205000022.__evh_click = () => props.retry?.();
$n700093205000022.setAttribute('data-vsk-ev', '');
if ($n700093205000022.parentNode !== $n700093205000011) { if (!$n700093205000011 || $n700093205000022.parentNode == null || !$n700093205000011.contains($n700093205000022)) $n700093205000011.appendChild($n700093205000022); }
	if ($mount === null) $mount = $n700093205000011;
	if ($n700093205000011 !== $mount && $n700093205000011.parentNode == null) $mount.appendChild($n700093205000011);
	effect(() => { const __v = props.url; $n700093205000020.data = __v == null ? '' : String(__v); });
	__vesk_ensure_delegate("click");
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Offline_Index", { get: () => __components["Offline"], configurable: true });

Object.defineProperty(__hydrators, "Offline_Index", { get: () => __hydrators["Offline"], configurable: true });
})();
