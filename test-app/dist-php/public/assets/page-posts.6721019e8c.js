(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["PostCard"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n1582813765000000 = document.createElement("article");
$n1582813765000000.setAttribute("class", "bg-white rounded-lg p-6 mb-4 shadow-sm border border-gray-100");
const $n1582813765000001 = document.createElement("div");
$n1582813765000001.setAttribute("class", "flex items-center justify-between mb-2");
const $n1582813765000002 = document.createElement("h2");
$n1582813765000002.setAttribute("class", "text-xl font-semibold");
const $n1582813765000003 = document.createTextNode('');
$n1582813765000002.appendChild($n1582813765000003);
$n1582813765000001.appendChild($n1582813765000002);
const $n1582813765000004 = document.createElement("span");
$n1582813765000004.setAttribute("class", "text-gray-400 text-sm");
const $n1582813765000005 = document.createTextNode('');
$n1582813765000004.appendChild($n1582813765000005);
$n1582813765000001.appendChild($n1582813765000004);
$n1582813765000000.appendChild($n1582813765000001);
const $n1582813765000006 = document.createElement("p");
$n1582813765000006.setAttribute("class", "text-gray-500 mb-3");
const $n1582813765000007 = document.createTextNode('');
$n1582813765000006.appendChild($n1582813765000007);
$n1582813765000000.appendChild($n1582813765000006);
const $n1582813765000008 = document.createElement("div");
$n1582813765000008.setAttribute("class", "flex gap-2 mb-3");
const $n1582813765000009 = document.createComment('for');
$n1582813765000008.appendChild($n1582813765000009);
let $n1582813765000011 = [];
const $n1582813765000010 = document.createComment('for-end');
const $n1582813765000012 = () => {
	const __p = $n1582813765000009.parentNode;
	const __b = document.createDocumentFragment();
	for (const tag of (Array.isArray(props.post.tags) ? props.post.tags : (props.post.tags == null ? [] : Object.keys(props.post.tags)))) {
const $n1582813765000013 = document.createElement("span");
$n1582813765000013.setAttribute("class", "bg-blue-50 text-blue-600 text-xs px-2 py-1 rounded-full");
const $n1582813765000014 = document.createTextNode(String((tag) ?? ''));
$n1582813765000013.appendChild($n1582813765000014);
	__b.appendChild($n1582813765000013);
	}
	__p.insertBefore(__b, $n1582813765000010);
};
$n1582813765000008.appendChild($n1582813765000010);
$n1582813765000012();
$n1582813765000000.appendChild($n1582813765000008);
const $n1582813765000015 = document.createElement("p");
$n1582813765000015.setAttribute("class", "text-gray-400 text-sm");
const $n1582813765000016 = document.createTextNode("By ");
$n1582813765000015.appendChild($n1582813765000016);
const $n1582813765000017 = document.createTextNode('');
$n1582813765000015.appendChild($n1582813765000017);
$n1582813765000000.appendChild($n1582813765000015);
	$root.appendChild($n1582813765000000);
	effect(() => { const __v = props.post.title; $n1582813765000003.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = props.post.date; $n1582813765000005.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = props.post.excerpt; $n1582813765000007.data = __v == null ? '' : String(__v); });
	{
	  let __busy = false;
	  let __iv = undefined;
	  let __first = true;
	  effect(() => {
	    if (__first) { __first = false; __iv = (props.post.tags); return; }
	    if (__busy) return;
	    const __nv = (props.post.tags);
	    if (__nv !== __iv) {
	      for (const e of $n1582813765000011) destroy_block(e);
	      $n1582813765000011.length = 0;
	      __cleanup($n1582813765000009, $n1582813765000010);
	      __busy = true;
	      $n1582813765000012();
	      __busy = false;
	      __iv = (props.post.tags);
	    }
	  });
	}
	effect(() => { const __v = props.post.author; $n1582813765000017.data = __v == null ? '' : String(__v); });
	return __pendingChild || $root;
	});
};

__components["Posts"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const postsCell = track([]);
document.title = "Posts — useFetch demo";
const postsResource = useFetch('/api/posts', {
	key: 'posts',
	into: postsCell,
	staleTime: 30000,
	keepPreviousData: true,
	retry: 2,
	retryDelay: 400,
	timeout: 8000
});
const $n1582813765000018 = document.createElement("div");
$n1582813765000018.setAttribute("class", "flex items-center justify-between mb-6");
const $n1582813765000019 = document.createElement("div");
const $n1582813765000020 = document.createElement("h1");
$n1582813765000020.setAttribute("class", "text-3xl font-bold mb-1");
const $n1582813765000021 = document.createTextNode("Posts");
$n1582813765000020.appendChild($n1582813765000021);
$n1582813765000019.appendChild($n1582813765000020);
const $n1582813765000022 = document.createElement("p");
$n1582813765000022.setAttribute("class", "text-gray-500");
const $n1582813765000023 = document.createTextNode(" Fetched with useFetch — deduped, cached with staleTime, retried with backoff, timed out, and written into a tracked cell. ");
$n1582813765000022.appendChild($n1582813765000023);
$n1582813765000019.appendChild($n1582813765000022);
$n1582813765000018.appendChild($n1582813765000019);
const $n1582813765000024 = document.createElement("div");
$n1582813765000024.setAttribute("class", "flex items-center gap-3");
const $n1582813765000025 = document.createElement("span");
$n1582813765000025.setAttribute("class", "text-sm text-gray-400");
const $n1582813765000026 = document.createComment('if');
$n1582813765000025.appendChild($n1582813765000026);
let $n1582813765000028 = [];
const $n1582813765000027 = document.createComment('if-end');
const $n1582813765000029 = () => {
	const __p = $n1582813765000026.parentNode;
	const $n1582813765000030 = document.createDocumentFragment();
const $n1582813765000031 = document.createComment('if');
$n1582813765000030.appendChild($n1582813765000031);
let $n1582813765000033 = [];
const $n1582813765000032 = document.createComment('if-end');
const $n1582813765000034 = () => {
	const __p = $n1582813765000031.parentNode;
	const $n1582813765000035 = document.createDocumentFragment();
const $n1582813765000036 = document.createTextNode(String(('Refreshing…') ?? ''));
	$n1582813765000035.appendChild($n1582813765000036);
	__p.insertBefore($n1582813765000035, $n1582813765000032);
};
const $n1582813765000037 = () => {
	const __p = $n1582813765000031.parentNode;
	const $n1582813765000038 = document.createDocumentFragment();
const $n1582813765000039 = document.createTextNode(String(('Loading…') ?? ''));
	$n1582813765000038.appendChild($n1582813765000039);
	__p.insertBefore($n1582813765000038, $n1582813765000032);
};
$n1582813765000030.appendChild($n1582813765000032);
const $n1582813765000040 = get(postsCell).length > 0;
if ($n1582813765000040) { $n1582813765000034(); } else { $n1582813765000037(); }
$n1582813765000028.push((() => {
    let __iv = $n1582813765000040;
    return effect(() => {
      const __nv = get(postsCell).length > 0;
      if (__nv !== __iv) {
        for (const e of $n1582813765000033) destroy_block(e);
        $n1582813765000033.length = 0;
        __cleanup($n1582813765000031, $n1582813765000032);
        if (__nv) { $n1582813765000034(); } else { $n1582813765000037(); }
        __iv = __nv;
      }
    });
  })());
	__p.insertBefore($n1582813765000030, $n1582813765000027);
};
const $n1582813765000041 = () => {
	const __p = $n1582813765000026.parentNode;
	const $n1582813765000042 = document.createDocumentFragment();
const $n1582813765000043 = document.createTextNode(String(('Fresh') ?? ''));
	$n1582813765000042.appendChild($n1582813765000043);
	__p.insertBefore($n1582813765000042, $n1582813765000027);
};
$n1582813765000025.appendChild($n1582813765000027);
const $n1582813765000044 = postsResource.loading;
if ($n1582813765000044) { $n1582813765000029(); } else { $n1582813765000041(); }
$n1582813765000024.appendChild($n1582813765000025);
const $n1582813765000045 = document.createElement("button");
$n1582813765000045.setAttribute("class", "bg-blue-600 hover:bg-blue-700 text-white text-sm px-4 py-2 rounded-lg");
const $n1582813765000046 = document.createTextNode("Refresh");
$n1582813765000045.appendChild($n1582813765000046);
$n1582813765000045.__evh_click = () => postsResource.refresh();
$n1582813765000045.setAttribute('data-vsk-ev', '');
$n1582813765000024.appendChild($n1582813765000045);
$n1582813765000018.appendChild($n1582813765000024);
	$root.appendChild($n1582813765000018);
const $n1582813765000047 = document.createElement("div");
$n1582813765000047.setAttribute("class", "min-h-[24rem]");
const $n1582813765000048 = document.createComment('if');
$n1582813765000047.appendChild($n1582813765000048);
let $n1582813765000050 = [];
const $n1582813765000049 = document.createComment('if-end');
const $n1582813765000051 = () => {
	const __p = $n1582813765000048.parentNode;
	const $n1582813765000052 = document.createDocumentFragment();
const $n1582813765000053 = document.createElement("div");
$n1582813765000053.setAttribute("class", "bg-red-50 border border-red-200 text-red-700 rounded-lg p-4 mb-4");
const $n1582813765000054 = document.createElement("p");
$n1582813765000054.setAttribute("class", "mb-2");
const $n1582813765000055 = document.createTextNode("Failed to load posts: ");
$n1582813765000054.appendChild($n1582813765000055);
const $n1582813765000056 = document.createTextNode(String((postsResource.error.message) ?? ''));
$n1582813765000054.appendChild($n1582813765000056);
$n1582813765000053.appendChild($n1582813765000054);
const $n1582813765000057 = document.createElement("button");
$n1582813765000057.setAttribute("class", "bg-red-600 hover:bg-red-700 text-white text-sm px-4 py-2 rounded-lg");
const $n1582813765000058 = document.createTextNode("Retry");
$n1582813765000057.appendChild($n1582813765000058);
$n1582813765000057.__evh_click = () => postsResource.refresh();
$n1582813765000057.setAttribute('data-vsk-ev', '');
$n1582813765000053.appendChild($n1582813765000057);
	$n1582813765000052.appendChild($n1582813765000053);
	__p.insertBefore($n1582813765000052, $n1582813765000049);
};
$n1582813765000047.appendChild($n1582813765000049);
const $n1582813765000059 = postsResource.error;
if ($n1582813765000059) { $n1582813765000051(); }
const $n1582813765000060 = document.createComment('if');
$n1582813765000047.appendChild($n1582813765000060);
let $n1582813765000062 = [];
const $n1582813765000061 = document.createComment('if-end');
const $n1582813765000063 = () => {
	const __p = $n1582813765000060.parentNode;
	const $n1582813765000064 = document.createDocumentFragment();
const $n1582813765000065 = document.createElement("div");
$n1582813765000065.setAttribute("class", "space-y-4 animate-pulse");
const $n1582813765000066 = document.createElement("div");
$n1582813765000066.setAttribute("class", "bg-white rounded-lg p-6 shadow-sm border border-gray-100 h-40");
$n1582813765000065.appendChild($n1582813765000066);
const $n1582813765000067 = document.createElement("div");
$n1582813765000067.setAttribute("class", "bg-white rounded-lg p-6 shadow-sm border border-gray-100 h-40");
$n1582813765000065.appendChild($n1582813765000067);
const $n1582813765000068 = document.createElement("div");
$n1582813765000068.setAttribute("class", "bg-white rounded-lg p-6 shadow-sm border border-gray-100 h-40");
$n1582813765000065.appendChild($n1582813765000068);
	$n1582813765000064.appendChild($n1582813765000065);
	__p.insertBefore($n1582813765000064, $n1582813765000061);
};
$n1582813765000047.appendChild($n1582813765000061);
const $n1582813765000069 = postsResource.loading && get(postsCell).length === 0;
if ($n1582813765000069) { $n1582813765000063(); }
const $n1582813765000070 = document.createComment('map');
$n1582813765000047.appendChild($n1582813765000070);
let $n1582813765000072 = [];
const $n1582813765000071 = document.createComment('map-end');
const $n1582813765000073 = (post, __e, __r) => {
	__r = __r || $n1582813765000071;
	const __p = $n1582813765000070.parentNode;
	const __it = document.createDocumentFragment();
if (__components["PostCard"] == null) throw new Error("Component \"PostCard\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n1582813765000074 = toDomNode(__components["PostCard"]({ "post": post }));
	__it.appendChild($n1582813765000074);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
$n1582813765000047.appendChild($n1582813765000071);
const $n1582813765000075 = () => { const __l = get(postsCell); return __l != null && __l.length > 0; };
for (const post of get(postsCell)) {
	$n1582813765000073(post, $n1582813765000072);
}
	$root.appendChild($n1582813765000047);
	{
	    let __iv = $n1582813765000069;
	    effect(() => {
	      const __nv = postsResource.loading && get(postsCell).length === 0;
	      if (__nv !== __iv) {
	        for (const e of $n1582813765000062) destroy_block(e);
	        $n1582813765000062.length = 0;
	        __cleanup($n1582813765000060, $n1582813765000061);
	        if (__nv) { $n1582813765000063(); }
	        __iv = __nv;
	      }
	    });
	  }
	{
	  let __first = true;
	  effect(() => {
	    const __nv = get(postsCell);
	    if (__first) { __first = false; __nv; return; }
	    for (const e of $n1582813765000072) destroy_block(e);
	    $n1582813765000072.length = 0;
	    __cleanup($n1582813765000070, $n1582813765000071);
	    for (const post of get(postsCell)) {
	    	$n1582813765000073(post, $n1582813765000072);
	    }
	  });
	}
	effect(() => { const __v = postsResource.loading ? 'true' : 'false'; if (__v == null || __v === false) $n1582813765000047.removeAttribute("aria-busy"); else $n1582813765000047.setAttribute("aria-busy", __v === true ? 'true' : String(__v)); });
	__vesk_ensure_delegate("click");
	return __pendingChild || $root;
	});
};
__hydrators["PostCard"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n1582813765000076 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n1582813765000077 = __hydrate.nextElement("article", $n1582813765000076, {"class":"bg-white rounded-lg p-6 mb-4 shadow-sm border border-gray-100"});
$n1582813765000076 = 0;
$n1582813765000077.setAttribute("class", "bg-white rounded-lg p-6 mb-4 shadow-sm border border-gray-100");
const $n1582813765000078 = __hydrate.subWalker($n1582813765000077);
const $n1582813765000079 = $n1582813765000078.nextElement("div", 0);
$n1582813765000079.setAttribute("class", "flex items-center justify-between mb-2");
const $n1582813765000080 = $n1582813765000078.subWalker($n1582813765000079);
const $n1582813765000081 = $n1582813765000080.nextElement("h2", 0);
$n1582813765000081.setAttribute("class", "text-xl font-semibold");
const $n1582813765000082 = document.createTextNode(String($n1582813765000081.__vsk_ssrText ?? ''));
if ($n1582813765000082.parentNode !== $n1582813765000081) { const __ssr = $n1582813765000081.__vsk_ssrEls || []; if (0 < __ssr.length) $n1582813765000081.insertBefore($n1582813765000082, __ssr[0]); else $n1582813765000081.appendChild($n1582813765000082); }
if ($n1582813765000081.parentNode !== $n1582813765000079) { if (!$n1582813765000079 || $n1582813765000081.parentNode == null || !$n1582813765000079.contains($n1582813765000081)) $n1582813765000079.appendChild($n1582813765000081); }
const $n1582813765000083 = $n1582813765000080.nextElement("span", 0);
$n1582813765000083.setAttribute("class", "text-gray-400 text-sm");
const $n1582813765000084 = document.createTextNode(String($n1582813765000083.__vsk_ssrText ?? ''));
if ($n1582813765000084.parentNode !== $n1582813765000083) { const __ssr = $n1582813765000083.__vsk_ssrEls || []; if (0 < __ssr.length) $n1582813765000083.insertBefore($n1582813765000084, __ssr[0]); else $n1582813765000083.appendChild($n1582813765000084); }
if ($n1582813765000083.parentNode !== $n1582813765000079) { if (!$n1582813765000079 || $n1582813765000083.parentNode == null || !$n1582813765000079.contains($n1582813765000083)) $n1582813765000079.appendChild($n1582813765000083); }
if ($n1582813765000079.parentNode !== $n1582813765000077) { if (!$n1582813765000077 || $n1582813765000079.parentNode == null || !$n1582813765000077.contains($n1582813765000079)) $n1582813765000077.appendChild($n1582813765000079); }
const $n1582813765000085 = $n1582813765000078.nextElement("p", 0);
$n1582813765000085.setAttribute("class", "text-gray-500 mb-3");
const $n1582813765000086 = document.createTextNode(String($n1582813765000085.__vsk_ssrText ?? ''));
if ($n1582813765000086.parentNode !== $n1582813765000085) { const __ssr = $n1582813765000085.__vsk_ssrEls || []; if (0 < __ssr.length) $n1582813765000085.insertBefore($n1582813765000086, __ssr[0]); else $n1582813765000085.appendChild($n1582813765000086); }
if ($n1582813765000085.parentNode !== $n1582813765000077) { if (!$n1582813765000077 || $n1582813765000085.parentNode == null || !$n1582813765000077.contains($n1582813765000085)) $n1582813765000077.appendChild($n1582813765000085); }
const $n1582813765000087 = $n1582813765000078.nextElement("div", 0);
$n1582813765000087.setAttribute("class", "flex gap-2 mb-3");
const $n1582813765000088 = $n1582813765000078.subWalker($n1582813765000087);
const $n1582813765000089 = document.createComment('for');
let $n1582813765000091 = [];
const $n1582813765000090 = document.createComment('for-end');
const $n1582813765000092 = () => {
	const __cl = [];
	for (const tag of (Array.isArray(props.post.tags) ? props.post.tags : (props.post.tags == null ? [] : Object.keys(props.post.tags)))) {
const $n1582813765000093 = $n1582813765000088.nextElement("span", 0);
$n1582813765000093.setAttribute("class", "bg-blue-50 text-blue-600 text-xs px-2 py-1 rounded-full");
const $n1582813765000094 = document.createTextNode(String((tag) ?? ''));
if ($n1582813765000094.parentNode !== $n1582813765000093) { const __ssr = $n1582813765000093.__vsk_ssrEls || []; if (0 < __ssr.length) $n1582813765000093.insertBefore($n1582813765000094, __ssr[0]); else $n1582813765000093.appendChild($n1582813765000094); }
	__cl.push($n1582813765000093);
	}
	__place($n1582813765000089, $n1582813765000090, __cl, $n1582813765000087);
};
$n1582813765000092();
if ($n1582813765000087.parentNode !== $n1582813765000077) { if (!$n1582813765000077 || $n1582813765000087.parentNode == null || !$n1582813765000077.contains($n1582813765000087)) $n1582813765000077.appendChild($n1582813765000087); }
const $n1582813765000095 = $n1582813765000078.nextElement("p", 0);
$n1582813765000095.setAttribute("class", "text-gray-400 text-sm");
const $n1582813765000096 = document.createTextNode("By ");
if ($n1582813765000096.parentNode !== $n1582813765000095) { const __ssr = $n1582813765000095.__vsk_ssrEls || []; if (0 < __ssr.length) $n1582813765000095.insertBefore($n1582813765000096, __ssr[0]); else $n1582813765000095.appendChild($n1582813765000096); }
const $n1582813765000097 = document.createTextNode('');
if ($n1582813765000097.parentNode !== $n1582813765000095) { const __ssr = $n1582813765000095.__vsk_ssrEls || []; if (0 < __ssr.length) $n1582813765000095.insertBefore($n1582813765000097, __ssr[0]); else $n1582813765000095.appendChild($n1582813765000097); }
if ($n1582813765000095.parentNode !== $n1582813765000077) { if (!$n1582813765000077 || $n1582813765000095.parentNode == null || !$n1582813765000077.contains($n1582813765000095)) $n1582813765000077.appendChild($n1582813765000095); }
	if ($mount === null) $mount = $n1582813765000077;
	if ($n1582813765000077 !== $mount && $n1582813765000077.parentNode == null) $mount.appendChild($n1582813765000077);
	effect(() => { const __v = props.post.title; $n1582813765000082.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = props.post.date; $n1582813765000084.data = __v == null ? '' : String(__v); });
	effect(() => { const __v = props.post.excerpt; $n1582813765000086.data = __v == null ? '' : String(__v); });
	{
	  let __busy = false;
	  let __iv = undefined;
	  let __first = true;
	  effect(() => {
	    if (__first) { __first = false; __iv = (props.post.tags); return; }
	    if (__busy) return;
	    const __nv = (props.post.tags);
	    if (__nv !== __iv) {
	      for (const e of $n1582813765000091) destroy_block(e);
	      $n1582813765000091.length = 0;
	      __cleanup($n1582813765000089, $n1582813765000090);
	      __busy = true;
	      $n1582813765000092();
	      __busy = false;
	      __iv = (props.post.tags);
	    }
	  });
	}
	effect(() => { const __v = props.post.author; $n1582813765000097.data = __v == null ? '' : String(__v); });
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};

__hydrators["Posts"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
const postsCell = track([]);
let $n1582813765000098 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
document.title = "Posts — useFetch demo";
const postsResource = useFetch('/api/posts', {
	key: 'posts',
	into: postsCell,
	staleTime: 30000,
	keepPreviousData: true,
	retry: 2,
	retryDelay: 400,
	timeout: 8000
});
const $n1582813765000099 = __hydrate.nextElement("div", $n1582813765000098, {"class":"flex items-center justify-between mb-6"});
$n1582813765000098 = 0;
$n1582813765000099.setAttribute("class", "flex items-center justify-between mb-6");
const $n1582813765000100 = __hydrate.subWalker($n1582813765000099);
const $n1582813765000106 = $n1582813765000099.__vsk_ssrEls ? $n1582813765000099.__vsk_ssrEls[0] : (() => {
	const $n1582813765000101 = document.createElement("div");
	const $n1582813765000102 = document.createElement("h1");
	$n1582813765000102.setAttribute("class", "text-3xl font-bold mb-1");
	const $n1582813765000103 = document.createTextNode("Posts");
	$n1582813765000102.appendChild($n1582813765000103);
	$n1582813765000101.appendChild($n1582813765000102);
	const $n1582813765000104 = document.createElement("p");
	$n1582813765000104.setAttribute("class", "text-gray-500");
	const $n1582813765000105 = document.createTextNode(" Fetched with useFetch — deduped, cached with staleTime, retried with backoff, timed out, and written into a tracked cell. ");
	$n1582813765000104.appendChild($n1582813765000105);
	$n1582813765000101.appendChild($n1582813765000104);
	return $n1582813765000101;
})();
if ($n1582813765000106.parentNode !== $n1582813765000099) { if (!$n1582813765000099 || $n1582813765000106.parentNode == null || !$n1582813765000099.contains($n1582813765000106)) $n1582813765000099.appendChild($n1582813765000106); }
const $n1582813765000107 = $n1582813765000100.nextElement("div", 1);
$n1582813765000107.setAttribute("class", "flex items-center gap-3");
const $n1582813765000108 = $n1582813765000100.subWalker($n1582813765000107);
const $n1582813765000109 = $n1582813765000108.nextElement("span", 0);
$n1582813765000109.setAttribute("class", "text-sm text-gray-400");
const $n1582813765000110 = $n1582813765000108.subWalker($n1582813765000109);
const $n1582813765000111 = document.createComment('if');
let $n1582813765000113 = [];
const $n1582813765000112 = document.createComment('if-end');
const $n1582813765000114 = () => {
	const __cl = [];
const $n1582813765000116 = document.createComment('if');
let $n1582813765000118 = [];
const $n1582813765000117 = document.createComment('if-end');
const $n1582813765000119 = () => {
	const __cl = [];
const $n1582813765000121 = document.createTextNode(String(('Refreshing…') ?? ''));
	__cl.push($n1582813765000121);
	__place($n1582813765000116, $n1582813765000117, __cl, $n1582813765000109);
};
const $n1582813765000122 = () => {
	const __cl = [];
const $n1582813765000124 = document.createTextNode(String(('Loading…') ?? ''));
	__cl.push($n1582813765000124);
	__place($n1582813765000116, $n1582813765000117, __cl, $n1582813765000109);
};
const $n1582813765000125 = get(postsCell).length > 0;
if ($n1582813765000110 && typeof $n1582813765000110.discardStructuralRegion === 'function' && $n1582813765000110.discardStructuralRegion([{ tag: undefined, descriptor: null, count: 0 }, { tag: undefined, descriptor: null, count: 0 }], ($n1582813765000125 ? 0 : 1))) {}
if ($n1582813765000125) { $n1582813765000119(); } else { $n1582813765000122(); }
$n1582813765000113.push((() => {
    let __iv = $n1582813765000125;
    return effect(() => {
      const __nv = get(postsCell).length > 0;
      if (__nv !== __iv) {
        for (const e of $n1582813765000118) destroy_block(e);
        $n1582813765000118.length = 0;
        __cleanup($n1582813765000116, $n1582813765000117);
        if (__nv) { $n1582813765000119(); } else { $n1582813765000122(); }
        __iv = __nv;
      }
    });
  })());
	__place($n1582813765000111, $n1582813765000112, __cl, $n1582813765000109);
};
const $n1582813765000126 = () => {
	const __cl = [];
const $n1582813765000128 = document.createTextNode(String(('Fresh') ?? ''));
	__cl.push($n1582813765000128);
	__place($n1582813765000111, $n1582813765000112, __cl, $n1582813765000109);
};
const $n1582813765000129 = postsResource.loading;
if ($n1582813765000110 && typeof $n1582813765000110.discardStructuralRegion === 'function' && $n1582813765000110.discardStructuralRegion([{ tag: undefined, descriptor: null, count: 0 }, { tag: undefined, descriptor: null, count: 0 }], ($n1582813765000129 ? 0 : 1))) {}
if ($n1582813765000129) { $n1582813765000114(); } else { $n1582813765000126(); }
if ($n1582813765000109.parentNode !== $n1582813765000107) { if (!$n1582813765000107 || $n1582813765000109.parentNode == null || !$n1582813765000107.contains($n1582813765000109)) $n1582813765000107.appendChild($n1582813765000109); }
const $n1582813765000130 = $n1582813765000108.nextElement("button", 0);
$n1582813765000130.setAttribute("class", "bg-blue-600 hover:bg-blue-700 text-white text-sm px-4 py-2 rounded-lg");
const $n1582813765000131 = document.createTextNode("Refresh");
if ($n1582813765000131.parentNode !== $n1582813765000130) { const __ssr = $n1582813765000130.__vsk_ssrEls || []; if (0 < __ssr.length) $n1582813765000130.insertBefore($n1582813765000131, __ssr[0]); else $n1582813765000130.appendChild($n1582813765000131); }
$n1582813765000130.__evh_click = () => postsResource.refresh();
$n1582813765000130.setAttribute('data-vsk-ev', '');
if ($n1582813765000130.parentNode !== $n1582813765000107) { if (!$n1582813765000107 || $n1582813765000130.parentNode == null || !$n1582813765000107.contains($n1582813765000130)) $n1582813765000107.appendChild($n1582813765000130); }
if ($n1582813765000107.parentNode !== $n1582813765000099) { if (!$n1582813765000099 || $n1582813765000107.parentNode == null || !$n1582813765000099.contains($n1582813765000107)) $n1582813765000099.appendChild($n1582813765000107); }
	if ($mount === null) $mount = $n1582813765000099;
	if ($n1582813765000099 !== $mount && $n1582813765000099.parentNode == null) $mount.appendChild($n1582813765000099);
const $n1582813765000132 = __hydrate.nextElement("div", 0);
$n1582813765000132.setAttribute("class", "min-h-[24rem]");
const $n1582813765000133 = __hydrate.subWalker($n1582813765000132);
const $n1582813765000134 = document.createComment('if');
let $n1582813765000136 = [];
const $n1582813765000135 = document.createComment('if-end');
const $n1582813765000137 = () => {
	const __cl = [];
const $n1582813765000139 = $n1582813765000133.nextElement("div", 0, {"class":"bg-red-50 border border-red-200 text-red-700 rounded-lg p-4 mb-4"});
$n1582813765000139.setAttribute("class", "bg-red-50 border border-red-200 text-red-700 rounded-lg p-4 mb-4");
const $n1582813765000140 = $n1582813765000133.subWalker($n1582813765000139);
const $n1582813765000141 = $n1582813765000140.nextElement("p", 0);
$n1582813765000141.setAttribute("class", "mb-2");
const $n1582813765000142 = document.createTextNode("Failed to load posts: ");
if ($n1582813765000142.parentNode !== $n1582813765000141) { const __ssr = $n1582813765000141.__vsk_ssrEls || []; if (0 < __ssr.length) $n1582813765000141.insertBefore($n1582813765000142, __ssr[0]); else $n1582813765000141.appendChild($n1582813765000142); }
const $n1582813765000143 = document.createTextNode(String((postsResource.error.message) ?? ''));
if ($n1582813765000143.parentNode !== $n1582813765000141) { const __ssr = $n1582813765000141.__vsk_ssrEls || []; if (0 < __ssr.length) $n1582813765000141.insertBefore($n1582813765000143, __ssr[0]); else $n1582813765000141.appendChild($n1582813765000143); }
if ($n1582813765000141.parentNode !== $n1582813765000139) { if (!$n1582813765000139 || $n1582813765000141.parentNode == null || !$n1582813765000139.contains($n1582813765000141)) $n1582813765000139.appendChild($n1582813765000141); }
const $n1582813765000144 = $n1582813765000140.nextElement("button", 0);
$n1582813765000144.setAttribute("class", "bg-red-600 hover:bg-red-700 text-white text-sm px-4 py-2 rounded-lg");
const $n1582813765000145 = document.createTextNode("Retry");
if ($n1582813765000145.parentNode !== $n1582813765000144) { const __ssr = $n1582813765000144.__vsk_ssrEls || []; if (0 < __ssr.length) $n1582813765000144.insertBefore($n1582813765000145, __ssr[0]); else $n1582813765000144.appendChild($n1582813765000145); }
$n1582813765000144.__evh_click = () => postsResource.refresh();
$n1582813765000144.setAttribute('data-vsk-ev', '');
if ($n1582813765000144.parentNode !== $n1582813765000139) { if (!$n1582813765000139 || $n1582813765000144.parentNode == null || !$n1582813765000139.contains($n1582813765000144)) $n1582813765000139.appendChild($n1582813765000144); }
	__cl.push($n1582813765000139);
	__place($n1582813765000134, $n1582813765000135, __cl, $n1582813765000132);
};
const $n1582813765000146 = postsResource.error;
if ($n1582813765000133 && typeof $n1582813765000133.discardStructuralRegion === 'function' && $n1582813765000133.discardStructuralRegion([{ tag: "div", descriptor: {"class":"bg-red-50 border border-red-200 text-red-700 rounded-lg p-4 mb-4"}, count: 1 }, { tag: undefined, descriptor: null, count: 0 }], ($n1582813765000146 ? 0 : -1))) {}
if ($n1582813765000146) { $n1582813765000137(); }
const $n1582813765000147 = document.createComment('if');
let $n1582813765000149 = [];
const $n1582813765000148 = document.createComment('if-end');
const $n1582813765000150 = () => {
	const __cl = [];
const $n1582813765000152 = $n1582813765000133.nextElement("div", 0, {"class":"space-y-4 animate-pulse"});
$n1582813765000152.setAttribute("class", "space-y-4 animate-pulse");
const $n1582813765000154 = $n1582813765000152.__vsk_ssrEls ? $n1582813765000152.__vsk_ssrEls[0] : (() => {
	const $n1582813765000153 = document.createElement("div");
	$n1582813765000153.setAttribute("class", "bg-white rounded-lg p-6 shadow-sm border border-gray-100 h-40");
	return $n1582813765000153;
})();
if ($n1582813765000154.parentNode !== $n1582813765000152) { if (!$n1582813765000152 || $n1582813765000154.parentNode == null || !$n1582813765000152.contains($n1582813765000154)) $n1582813765000152.appendChild($n1582813765000154); }
const $n1582813765000156 = $n1582813765000152.__vsk_ssrEls ? $n1582813765000152.__vsk_ssrEls[1] : (() => {
	const $n1582813765000155 = document.createElement("div");
	$n1582813765000155.setAttribute("class", "bg-white rounded-lg p-6 shadow-sm border border-gray-100 h-40");
	return $n1582813765000155;
})();
if ($n1582813765000156.parentNode !== $n1582813765000152) { if (!$n1582813765000152 || $n1582813765000156.parentNode == null || !$n1582813765000152.contains($n1582813765000156)) $n1582813765000152.appendChild($n1582813765000156); }
const $n1582813765000158 = $n1582813765000152.__vsk_ssrEls ? $n1582813765000152.__vsk_ssrEls[2] : (() => {
	const $n1582813765000157 = document.createElement("div");
	$n1582813765000157.setAttribute("class", "bg-white rounded-lg p-6 shadow-sm border border-gray-100 h-40");
	return $n1582813765000157;
})();
if ($n1582813765000158.parentNode !== $n1582813765000152) { if (!$n1582813765000152 || $n1582813765000158.parentNode == null || !$n1582813765000152.contains($n1582813765000158)) $n1582813765000152.appendChild($n1582813765000158); }
	__cl.push($n1582813765000152);
	__place($n1582813765000147, $n1582813765000148, __cl, $n1582813765000132);
};
const $n1582813765000159 = postsResource.loading && get(postsCell).length === 0;
if ($n1582813765000133 && typeof $n1582813765000133.discardStructuralRegion === 'function' && $n1582813765000133.discardStructuralRegion([{ tag: "div", descriptor: {"class":"space-y-4 animate-pulse"}, count: 1 }, { tag: undefined, descriptor: null, count: 0 }], ($n1582813765000159 ? 0 : -1))) {}
if ($n1582813765000159) { $n1582813765000150(); }
const $n1582813765000160 = document.createComment('map');
let $n1582813765000162 = [];
const $n1582813765000161 = document.createComment('map-end');
const $n1582813765000163 = (post, __e, __r, __cl) => {
	__r = __r || $n1582813765000161;
	const __p = $n1582813765000160.parentNode;
if (__hydrators["PostCard"] == null) throw new Error("Component \"PostCard\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
let $n1582813765000164 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n1582813765000164 = toDomNode(__hydrators["PostCard"]({ "post": post }, __registry, $n1582813765000133)); } finally { if (__hydrate) __hydrate.childFrame--; }
	if (__cl) __cl.push($n1582813765000164); else __p.insertBefore($n1582813765000164, __r);
};
const $n1582813765000165 = () => { const __l = get(postsCell); return __l != null && __l.length > 0; };
const $n1582813765000166 = [];
for (const post of get(postsCell)) {
	$n1582813765000163(post, $n1582813765000162, null, $n1582813765000166);
}
__place($n1582813765000160, $n1582813765000161, $n1582813765000166, $n1582813765000132);
	if ($mount === null) $mount = $n1582813765000132;
	if ($n1582813765000132 !== $mount && $n1582813765000132.parentNode == null) $mount.appendChild($n1582813765000132);
	{
	    let __iv = $n1582813765000159;
	    effect(() => {
	      const __nv = postsResource.loading && get(postsCell).length === 0;
	      if (__nv !== __iv) {
	        for (const e of $n1582813765000149) destroy_block(e);
	        $n1582813765000149.length = 0;
	        __cleanup($n1582813765000147, $n1582813765000148);
	        if (__nv) { $n1582813765000150(); }
	        __iv = __nv;
	      }
	    });
	  }
	{
	  let __first = true;
	  effect(() => {
	    const __nv = get(postsCell);
	    if (__first) { __first = false; __nv; return; }
	    for (const e of $n1582813765000162) destroy_block(e);
	    $n1582813765000162.length = 0;
	    __cleanup($n1582813765000160, $n1582813765000161);
	    for (const post of get(postsCell)) {
	    	$n1582813765000163(post, $n1582813765000162);
	    }
	  });
	}
	effect(() => { const __v = postsResource.loading ? 'true' : 'false'; if (__v == null || __v === false) $n1582813765000132.removeAttribute("aria-busy"); else $n1582813765000132.setAttribute("aria-busy", __v === true ? 'true' : String(__v)); });
	__vesk_ensure_delegate("click");
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Posts", { get: () => __components["Posts"], configurable: true });

Object.defineProperty(__hydrators, "Page_Posts", { get: () => __hydrators["Posts"], configurable: true });
})();
