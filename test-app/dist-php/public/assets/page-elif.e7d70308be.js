(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["Page"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const target = track("ssr");
const $n4015436022000000 = document.createElement("section");
$n4015436022000000.setAttribute("class", "elif-chain");
$n4015436022000000.setAttribute("data-test", "elif");
const $n4015436022000001 = document.createElement("h1");
const $n4015436022000002 = document.createTextNode("Else-if chain hydration");
$n4015436022000001.appendChild($n4015436022000002);
$n4015436022000000.appendChild($n4015436022000001);
const $n4015436022000003 = document.createElement("button");
$n4015436022000003.setAttribute("type", "button");
$n4015436022000003.setAttribute("id", "elif-ssr");
const $n4015436022000004 = document.createTextNode("ssr");
$n4015436022000003.appendChild($n4015436022000004);
$n4015436022000003.__evh_click = () => {
	set(target, "ssr");
};
$n4015436022000003.setAttribute('data-vsk-ev', '');
$n4015436022000000.appendChild($n4015436022000003);
const $n4015436022000005 = document.createElement("button");
$n4015436022000005.setAttribute("type", "button");
$n4015436022000005.setAttribute("id", "elif-web");
const $n4015436022000006 = document.createTextNode("web");
$n4015436022000005.appendChild($n4015436022000006);
$n4015436022000005.__evh_click = () => {
	set(target, "web");
};
$n4015436022000005.setAttribute('data-vsk-ev', '');
$n4015436022000000.appendChild($n4015436022000005);
const $n4015436022000007 = document.createElement("button");
$n4015436022000007.setAttribute("type", "button");
$n4015436022000007.setAttribute("id", "elif-native");
const $n4015436022000008 = document.createTextNode("native");
$n4015436022000007.appendChild($n4015436022000008);
$n4015436022000007.__evh_click = () => {
	set(target, "native");
};
$n4015436022000007.setAttribute('data-vsk-ev', '');
$n4015436022000000.appendChild($n4015436022000007);
const $n4015436022000009 = document.createComment('if');
$n4015436022000000.appendChild($n4015436022000009);
let $n4015436022000011 = [];
const $n4015436022000010 = document.createComment('if-end');
const $n4015436022000012 = () => {
	const __p = $n4015436022000009.parentNode;
	const $n4015436022000013 = document.createDocumentFragment();
const $n4015436022000014 = document.createElement("pre");
$n4015436022000014.setAttribute("id", "elif-out");
const $n4015436022000015 = document.createTextNode("SSR");
$n4015436022000014.appendChild($n4015436022000015);
	$n4015436022000013.appendChild($n4015436022000014);
	__p.insertBefore($n4015436022000013, $n4015436022000010);
};
const $n4015436022000016 = () => {
	const __p = $n4015436022000009.parentNode;
	const $n4015436022000017 = document.createDocumentFragment();
const $n4015436022000018 = document.createComment('if');
$n4015436022000017.appendChild($n4015436022000018);
let $n4015436022000020 = [];
const $n4015436022000019 = document.createComment('if-end');
const $n4015436022000021 = () => {
	const __p = $n4015436022000018.parentNode;
	const $n4015436022000022 = document.createDocumentFragment();
const $n4015436022000023 = document.createElement("pre");
$n4015436022000023.setAttribute("id", "elif-out");
const $n4015436022000024 = document.createTextNode("WEB");
$n4015436022000023.appendChild($n4015436022000024);
	$n4015436022000022.appendChild($n4015436022000023);
	__p.insertBefore($n4015436022000022, $n4015436022000019);
};
const $n4015436022000025 = () => {
	const __p = $n4015436022000018.parentNode;
	const $n4015436022000026 = document.createDocumentFragment();
const $n4015436022000027 = document.createComment('if');
$n4015436022000026.appendChild($n4015436022000027);
let $n4015436022000029 = [];
const $n4015436022000028 = document.createComment('if-end');
const $n4015436022000030 = () => {
	const __p = $n4015436022000027.parentNode;
	const $n4015436022000031 = document.createDocumentFragment();
const $n4015436022000032 = document.createElement("pre");
$n4015436022000032.setAttribute("id", "elif-out");
const $n4015436022000033 = document.createTextNode("NATIVE");
$n4015436022000032.appendChild($n4015436022000033);
	$n4015436022000031.appendChild($n4015436022000032);
	__p.insertBefore($n4015436022000031, $n4015436022000028);
};
$n4015436022000026.appendChild($n4015436022000028);
const $n4015436022000034 = get(target) === "native";
if ($n4015436022000034) { $n4015436022000030(); }
$n4015436022000020.push((() => {
    let __iv = $n4015436022000034;
    return effect(() => {
      const __nv = get(target) === "native";
      if (__nv !== __iv) {
        for (const e of $n4015436022000029) destroy_block(e);
        $n4015436022000029.length = 0;
        __cleanup($n4015436022000027, $n4015436022000028);
        if (__nv) { $n4015436022000030(); }
        __iv = __nv;
      }
    });
  })());
	__p.insertBefore($n4015436022000026, $n4015436022000019);
};
$n4015436022000017.appendChild($n4015436022000019);
const $n4015436022000035 = get(target) === "web";
if ($n4015436022000035) { $n4015436022000021(); } else { $n4015436022000025(); }
$n4015436022000011.push((() => {
    let __iv = $n4015436022000035;
    return effect(() => {
      const __nv = get(target) === "web";
      if (__nv !== __iv) {
        for (const e of $n4015436022000020) destroy_block(e);
        $n4015436022000020.length = 0;
        __cleanup($n4015436022000018, $n4015436022000019);
        if (__nv) { $n4015436022000021(); } else { $n4015436022000025(); }
        __iv = __nv;
      }
    });
  })());
	__p.insertBefore($n4015436022000017, $n4015436022000010);
};
$n4015436022000000.appendChild($n4015436022000010);
const $n4015436022000036 = get(target) === "ssr";
if ($n4015436022000036) { $n4015436022000012(); } else { $n4015436022000016(); }
	$root.appendChild($n4015436022000000);
	{
	    let __iv = $n4015436022000036;
	    effect(() => {
	      const __nv = get(target) === "ssr";
	      if (__nv !== __iv) {
	        for (const e of $n4015436022000011) destroy_block(e);
	        $n4015436022000011.length = 0;
	        __cleanup($n4015436022000009, $n4015436022000010);
	        if (__nv) { $n4015436022000012(); } else { $n4015436022000016(); }
	        __iv = __nv;
	      }
	    });
	  }
	__vesk_ensure_delegate("click");
	return __pendingChild || $root;
	});
};
__hydrators["Page"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
const target = track("ssr");
let $n4015436022000037 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n4015436022000038 = __hydrate.nextElement("section", $n4015436022000037, {"class":"elif-chain"});
$n4015436022000037 = 0;
$n4015436022000038.setAttribute("class", "elif-chain");
$n4015436022000038.setAttribute("data-test", "elif");
const $n4015436022000039 = __hydrate.subWalker($n4015436022000038);
const $n4015436022000042 = $n4015436022000038.__vsk_ssrEls ? $n4015436022000038.__vsk_ssrEls[0] : (() => {
	const $n4015436022000040 = document.createElement("h1");
	const $n4015436022000041 = document.createTextNode("Else-if chain hydration");
	$n4015436022000040.appendChild($n4015436022000041);
	return $n4015436022000040;
})();
if ($n4015436022000042.parentNode !== $n4015436022000038) { if (!$n4015436022000038 || $n4015436022000042.parentNode == null || !$n4015436022000038.contains($n4015436022000042)) $n4015436022000038.appendChild($n4015436022000042); }
const $n4015436022000043 = $n4015436022000039.nextElement("button", 1);
$n4015436022000043.setAttribute("type", "button");
$n4015436022000043.setAttribute("id", "elif-ssr");
const $n4015436022000044 = document.createTextNode("ssr");
if ($n4015436022000044.parentNode !== $n4015436022000043) { const __ssr = $n4015436022000043.__vsk_ssrEls || []; if (0 < __ssr.length) $n4015436022000043.insertBefore($n4015436022000044, __ssr[0]); else $n4015436022000043.appendChild($n4015436022000044); }
$n4015436022000043.__evh_click = () => {
	set(target, "ssr");
};
$n4015436022000043.setAttribute('data-vsk-ev', '');
if ($n4015436022000043.parentNode !== $n4015436022000038) { if (!$n4015436022000038 || $n4015436022000043.parentNode == null || !$n4015436022000038.contains($n4015436022000043)) $n4015436022000038.appendChild($n4015436022000043); }
const $n4015436022000045 = $n4015436022000039.nextElement("button", 0);
$n4015436022000045.setAttribute("type", "button");
$n4015436022000045.setAttribute("id", "elif-web");
const $n4015436022000046 = document.createTextNode("web");
if ($n4015436022000046.parentNode !== $n4015436022000045) { const __ssr = $n4015436022000045.__vsk_ssrEls || []; if (0 < __ssr.length) $n4015436022000045.insertBefore($n4015436022000046, __ssr[0]); else $n4015436022000045.appendChild($n4015436022000046); }
$n4015436022000045.__evh_click = () => {
	set(target, "web");
};
$n4015436022000045.setAttribute('data-vsk-ev', '');
if ($n4015436022000045.parentNode !== $n4015436022000038) { if (!$n4015436022000038 || $n4015436022000045.parentNode == null || !$n4015436022000038.contains($n4015436022000045)) $n4015436022000038.appendChild($n4015436022000045); }
const $n4015436022000047 = $n4015436022000039.nextElement("button", 0);
$n4015436022000047.setAttribute("type", "button");
$n4015436022000047.setAttribute("id", "elif-native");
const $n4015436022000048 = document.createTextNode("native");
if ($n4015436022000048.parentNode !== $n4015436022000047) { const __ssr = $n4015436022000047.__vsk_ssrEls || []; if (0 < __ssr.length) $n4015436022000047.insertBefore($n4015436022000048, __ssr[0]); else $n4015436022000047.appendChild($n4015436022000048); }
$n4015436022000047.__evh_click = () => {
	set(target, "native");
};
$n4015436022000047.setAttribute('data-vsk-ev', '');
if ($n4015436022000047.parentNode !== $n4015436022000038) { if (!$n4015436022000038 || $n4015436022000047.parentNode == null || !$n4015436022000038.contains($n4015436022000047)) $n4015436022000038.appendChild($n4015436022000047); }
const $n4015436022000049 = document.createComment('if');
let $n4015436022000051 = [];
const $n4015436022000050 = document.createComment('if-end');
const $n4015436022000052 = () => {
	const $n4015436022000053 = [];
const $n4015436022000054 = $n4015436022000039.nextElement("pre", 0);
$n4015436022000054.setAttribute("id", "elif-out");
const $n4015436022000055 = document.createTextNode("SSR");
if ($n4015436022000055.parentNode !== $n4015436022000054) { const __ssr = $n4015436022000054.__vsk_ssrEls || []; if (0 < __ssr.length) $n4015436022000054.insertBefore($n4015436022000055, __ssr[0]); else $n4015436022000054.appendChild($n4015436022000055); }
	$n4015436022000053.push($n4015436022000054);
	__place($n4015436022000049, $n4015436022000050, $n4015436022000053, $n4015436022000038);
};
const $n4015436022000056 = () => {
	const $n4015436022000057 = [];
const $n4015436022000058 = $n4015436022000039.nextElement("pre", 0);
$n4015436022000058.setAttribute("id", "elif-out");
const $n4015436022000059 = document.createTextNode("WEB");
if ($n4015436022000059.parentNode !== $n4015436022000058) { const __ssr = $n4015436022000058.__vsk_ssrEls || []; if (0 < __ssr.length) $n4015436022000058.insertBefore($n4015436022000059, __ssr[0]); else $n4015436022000058.appendChild($n4015436022000059); }
	$n4015436022000057.push($n4015436022000058);
	__place($n4015436022000049, $n4015436022000050, $n4015436022000057, $n4015436022000038);
};
const $n4015436022000060 = () => {
	const $n4015436022000061 = [];
const $n4015436022000062 = $n4015436022000039.nextElement("pre", 0);
$n4015436022000062.setAttribute("id", "elif-out");
const $n4015436022000063 = document.createTextNode("NATIVE");
if ($n4015436022000063.parentNode !== $n4015436022000062) { const __ssr = $n4015436022000062.__vsk_ssrEls || []; if (0 < __ssr.length) $n4015436022000062.insertBefore($n4015436022000063, __ssr[0]); else $n4015436022000062.appendChild($n4015436022000063); }
	$n4015436022000061.push($n4015436022000062);
	__place($n4015436022000049, $n4015436022000050, $n4015436022000061, $n4015436022000038);
};
const $n4015436022000064 = ((get(target) === "ssr" ? 0 : (get(target) === "web" ? 1 : (get(target) === "native" ? 2 : -1))));
if ($n4015436022000039 && typeof $n4015436022000039.discardStructuralRegion === 'function' && $n4015436022000039.discardStructuralRegion([{ tag: "pre", descriptor: null, count: 1 }, { tag: "pre", descriptor: null, count: 1 }, { tag: "pre", descriptor: null, count: 1 }], $n4015436022000064)) {}
if ($n4015436022000064 === 0) { $n4015436022000052(); } else if ($n4015436022000064 === 1) { $n4015436022000056(); } else if ($n4015436022000064 === 2) { $n4015436022000060(); }
	if ($mount === null) $mount = $n4015436022000038;
	if ($n4015436022000038 !== $mount && $n4015436022000038.parentNode == null) $mount.appendChild($n4015436022000038);
	{
	      let __iv = $n4015436022000064;
	      effect(() => {
	        const __new = ((get(target) === "ssr" ? 0 : (get(target) === "web" ? 1 : (get(target) === "native" ? 2 : -1))));
	        if (__new !== __iv) {
	          for (const e of $n4015436022000051) destroy_block(e);
	          $n4015436022000051.length = 0;
	          __cleanup($n4015436022000049, $n4015436022000050);
	          if (__new === 0) { $n4015436022000052(); } else if (__new === 1) { $n4015436022000056(); } else if (__new === 2) { $n4015436022000060(); }
	          __iv = __new;
	        }
	      });
	    }
	__vesk_ensure_delegate("click");
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Elif", { get: () => __components["Page"], configurable: true });

Object.defineProperty(__hydrators, "Page_Elif", { get: () => __hydrators["Page"], configurable: true });
})();
