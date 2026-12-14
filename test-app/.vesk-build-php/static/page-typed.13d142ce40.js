(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
const typedPosts = [
	{
		title: 'Vesk goes typed',
		tags: ['ts', 'compiler'],
		likes: 42
	},
	{ title: 'Islands in the stream', likes: 17 }
];
function pick(arr, i) {
	return arr[i];
}


__components["Typed"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const liked = track(false);
const totalLikes = typedPosts.reduce((sum, p) => sum + p.likes, 0);
const first = typedPosts[0];
const firstTitle = first.title;
const maybeTag = first?.tags?.[0];
const label = props.label;
const sorted = typedPosts.filter((p) => p.likes > 0).sort((a, b) => b.likes - a.likes);
const chosen = pick(['a', 'b', 'c'], 1);
const id = 7;
const config = { mode: 'ssr' };
const coords = [1, 2];
document.title = "Typed — full TS in .vsk";
const $n756213580000000 = document.createElement("h1");
$n756213580000000.setAttribute("class", "text-3xl font-bold mb-4");
const $n756213580000001 = document.createTextNode(String((label) ?? ''));
$n756213580000000.appendChild($n756213580000001);
	$root.appendChild($n756213580000000);
const $n756213580000002 = document.createElement("p");
$n756213580000002.setAttribute("class", "mb-2");
const $n756213580000003 = document.createTextNode(" Total likes: ");
$n756213580000002.appendChild($n756213580000003);
const $n756213580000004 = document.createElement("strong");
const $n756213580000005 = document.createTextNode(String((totalLikes) ?? ''));
$n756213580000004.appendChild($n756213580000005);
$n756213580000002.appendChild($n756213580000004);
const $n756213580000006 = document.createTextNode(" · first post: ");
$n756213580000002.appendChild($n756213580000006);
const $n756213580000007 = document.createElement("em");
const $n756213580000008 = document.createTextNode(String((firstTitle) ?? ''));
$n756213580000007.appendChild($n756213580000008);
$n756213580000002.appendChild($n756213580000007);
const $n756213580000009 = document.createTextNode(" · tags[0]: ");
$n756213580000002.appendChild($n756213580000009);
const $n756213580000010 = document.createTextNode(String((maybeTag ?? 'none') ?? ''));
$n756213580000002.appendChild($n756213580000010);
	$root.appendChild($n756213580000002);
const $n756213580000011 = document.createElement("p");
$n756213580000011.setAttribute("class", "mb-2");
const $n756213580000012 = document.createTextNode("Type guard filter → ");
$n756213580000011.appendChild($n756213580000012);
const $n756213580000013 = document.createTextNode(String((sorted.length) ?? ''));
$n756213580000011.appendChild($n756213580000013);
const $n756213580000014 = document.createTextNode(" posts · pick → ");
$n756213580000011.appendChild($n756213580000014);
const $n756213580000015 = document.createTextNode(String((chosen) ?? ''));
$n756213580000011.appendChild($n756213580000015);
const $n756213580000016 = document.createTextNode(" · id → ");
$n756213580000011.appendChild($n756213580000016);
const $n756213580000017 = document.createTextNode(String((id) ?? ''));
$n756213580000011.appendChild($n756213580000017);
	$root.appendChild($n756213580000011);
const $n756213580000018 = document.createElement("p");
$n756213580000018.setAttribute("class", "mb-2");
const $n756213580000019 = document.createTextNode("satisfies → ");
$n756213580000018.appendChild($n756213580000019);
const $n756213580000020 = document.createTextNode(String((config.mode) ?? ''));
$n756213580000018.appendChild($n756213580000020);
const $n756213580000021 = document.createTextNode(" · as const → (");
$n756213580000018.appendChild($n756213580000021);
const $n756213580000022 = document.createTextNode(String((coords[0]) ?? ''));
$n756213580000018.appendChild($n756213580000022);
const $n756213580000023 = document.createTextNode(",");
$n756213580000018.appendChild($n756213580000023);
const $n756213580000024 = document.createTextNode(String((coords[1]) ?? ''));
$n756213580000018.appendChild($n756213580000024);
const $n756213580000025 = document.createTextNode(")");
$n756213580000018.appendChild($n756213580000025);
	$root.appendChild($n756213580000018);
const $n756213580000026 = document.createElement("ul");
$n756213580000026.setAttribute("class", "mb-4 space-y-1");
const $n756213580000027 = document.createComment('map');
$n756213580000026.appendChild($n756213580000027);
let $n756213580000029 = [];
const $n756213580000028 = document.createComment('map-end');
const $n756213580000030 = (post, __e, __r) => {
	__r = __r || $n756213580000028;
	const __p = $n756213580000027.parentNode;
	const __it = document.createDocumentFragment();
const $n756213580000031 = document.createElement("li");
$n756213580000031.setAttribute("class", "flex items-center gap-2");
const $n756213580000032 = document.createElement("span");
const $n756213580000033 = document.createTextNode(String((post.title) ?? ''));
$n756213580000032.appendChild($n756213580000033);
$n756213580000031.appendChild($n756213580000032);
const $n756213580000034 = document.createElement("span");
$n756213580000034.setAttribute("class", "text-xs text-zinc-500");
const $n756213580000035 = document.createTextNode('');
__e.push(effect(() => { const __v = post.tags?.join(', ') ?? 'no tags'; $n756213580000035.data = __v == null ? '' : String(__v); }));
$n756213580000034.appendChild($n756213580000035);
$n756213580000031.appendChild($n756213580000034);
const $n756213580000036 = document.createElement("span");
$n756213580000036.setAttribute("class", "text-amber-600");
const $n756213580000037 = document.createTextNode(String((post.likes) ?? ''));
$n756213580000036.appendChild($n756213580000037);
const $n756213580000038 = document.createTextNode(" ♥");
$n756213580000036.appendChild($n756213580000038);
$n756213580000031.appendChild($n756213580000036);
	__it.appendChild($n756213580000031);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
$n756213580000026.appendChild($n756213580000028);
const $n756213580000039 = () => { const __l = typedPosts; return __l != null && __l.length > 0; };
for (const post of typedPosts) {
	$n756213580000030(post, $n756213580000029);
}
	$root.appendChild($n756213580000026);
const $n756213580000040 = document.createElement("button");
$n756213580000040.setAttribute("class", "rounded bg-blue-600 text-white px-3 py-1");
const $n756213580000041 = document.createComment('if');
$n756213580000040.appendChild($n756213580000041);
let $n756213580000043 = [];
const $n756213580000042 = document.createComment('if-end');
const $n756213580000044 = () => {
	const __p = $n756213580000041.parentNode;
	const $n756213580000045 = document.createDocumentFragment();
const $n756213580000046 = document.createTextNode(String(('Liked ♥') ?? ''));
	$n756213580000045.appendChild($n756213580000046);
	__p.insertBefore($n756213580000045, $n756213580000042);
};
const $n756213580000047 = () => {
	const __p = $n756213580000041.parentNode;
	const $n756213580000048 = document.createDocumentFragment();
const $n756213580000049 = document.createTextNode(String(('Like') ?? ''));
	$n756213580000048.appendChild($n756213580000049);
	__p.insertBefore($n756213580000048, $n756213580000042);
};
$n756213580000040.appendChild($n756213580000042);
const $n756213580000050 = get(liked);
if ($n756213580000050) { $n756213580000044(); } else { $n756213580000047(); }
$n756213580000040.__evh_click = () => set(liked, !get(liked));
$n756213580000040.setAttribute('data-vsk-ev', '');
	$root.appendChild($n756213580000040);
	{
	    let __iv = $n756213580000050;
	    effect(() => {
	      const __nv = get(liked);
	      if (__nv !== __iv) {
	        for (const e of $n756213580000043) destroy_block(e);
	        $n756213580000043.length = 0;
	        __cleanup($n756213580000041, $n756213580000042);
	        if (__nv) { $n756213580000044(); } else { $n756213580000047(); }
	        __iv = __nv;
	      }
	    });
	  }
	__vesk_ensure_delegate("click");
	return __pendingChild || $root;
	});
};
__hydrators["Typed"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
const liked = track(false);
let $n756213580000051 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const totalLikes = typedPosts.reduce((sum, p) => sum + p.likes, 0);
const first = typedPosts[0];
const firstTitle = first.title;
const maybeTag = first?.tags?.[0];
const label = props.label;
const sorted = typedPosts.filter((p) => p.likes > 0).sort((a, b) => b.likes - a.likes);
const chosen = pick(['a', 'b', 'c'], 1);
const id = 7;
const config = { mode: 'ssr' };
const coords = [1, 2];
document.title = "Typed — full TS in .vsk";
const $n756213580000052 = __hydrate.nextElement("h1", $n756213580000051, {"class":"text-3xl font-bold mb-4"});
$n756213580000051 = 0;
$n756213580000052.setAttribute("class", "text-3xl font-bold mb-4");
const $n756213580000053 = document.createTextNode(String((label) ?? ''));
if ($n756213580000053.parentNode !== $n756213580000052) { const __ssr = $n756213580000052.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000052.insertBefore($n756213580000053, __ssr[0]); else $n756213580000052.appendChild($n756213580000053); }
	if ($mount === null) $mount = $n756213580000052;
	if ($n756213580000052 !== $mount && $n756213580000052.parentNode == null) $mount.appendChild($n756213580000052);
const $n756213580000054 = __hydrate.nextElement("p", 0);
$n756213580000054.setAttribute("class", "mb-2");
const $n756213580000055 = __hydrate.subWalker($n756213580000054);
const $n756213580000056 = document.createTextNode(" Total likes: ");
if ($n756213580000056.parentNode !== $n756213580000054) { const __ssr = $n756213580000054.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000054.insertBefore($n756213580000056, __ssr[0]); else $n756213580000054.appendChild($n756213580000056); }
const $n756213580000057 = $n756213580000055.nextElement("strong", 0);
const $n756213580000058 = document.createTextNode(String((totalLikes) ?? ''));
if ($n756213580000058.parentNode !== $n756213580000057) { const __ssr = $n756213580000057.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000057.insertBefore($n756213580000058, __ssr[0]); else $n756213580000057.appendChild($n756213580000058); }
if ($n756213580000057.parentNode !== $n756213580000054) { if (!$n756213580000054 || $n756213580000057.parentNode == null || !$n756213580000054.contains($n756213580000057)) $n756213580000054.appendChild($n756213580000057); }
const $n756213580000059 = document.createTextNode(" · first post: ");
if ($n756213580000059.parentNode !== $n756213580000054) { const __ssr = $n756213580000054.__vsk_ssrEls || []; if (1 < __ssr.length) $n756213580000054.insertBefore($n756213580000059, __ssr[1]); else $n756213580000054.appendChild($n756213580000059); }
const $n756213580000060 = $n756213580000055.nextElement("em", 0);
const $n756213580000061 = document.createTextNode(String((firstTitle) ?? ''));
if ($n756213580000061.parentNode !== $n756213580000060) { const __ssr = $n756213580000060.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000060.insertBefore($n756213580000061, __ssr[0]); else $n756213580000060.appendChild($n756213580000061); }
if ($n756213580000060.parentNode !== $n756213580000054) { if (!$n756213580000054 || $n756213580000060.parentNode == null || !$n756213580000054.contains($n756213580000060)) $n756213580000054.appendChild($n756213580000060); }
const $n756213580000062 = document.createTextNode(" · tags[0]: ");
if ($n756213580000062.parentNode !== $n756213580000054) { const __ssr = $n756213580000054.__vsk_ssrEls || []; if (2 < __ssr.length) $n756213580000054.insertBefore($n756213580000062, __ssr[2]); else $n756213580000054.appendChild($n756213580000062); }
const $n756213580000063 = document.createTextNode(String((maybeTag ?? 'none') ?? ''));
if ($n756213580000063.parentNode !== $n756213580000054) { const __ssr = $n756213580000054.__vsk_ssrEls || []; if (2 < __ssr.length) $n756213580000054.insertBefore($n756213580000063, __ssr[2]); else $n756213580000054.appendChild($n756213580000063); }
	if ($mount === null) $mount = $n756213580000054;
	if ($n756213580000054 !== $mount && $n756213580000054.parentNode == null) $mount.appendChild($n756213580000054);
const $n756213580000064 = __hydrate.nextElement("p", 0);
$n756213580000064.setAttribute("class", "mb-2");
const $n756213580000065 = document.createTextNode("Type guard filter → ");
if ($n756213580000065.parentNode !== $n756213580000064) { const __ssr = $n756213580000064.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000064.insertBefore($n756213580000065, __ssr[0]); else $n756213580000064.appendChild($n756213580000065); }
const $n756213580000066 = document.createTextNode(String((sorted.length) ?? ''));
if ($n756213580000066.parentNode !== $n756213580000064) { const __ssr = $n756213580000064.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000064.insertBefore($n756213580000066, __ssr[0]); else $n756213580000064.appendChild($n756213580000066); }
const $n756213580000067 = document.createTextNode(" posts · pick → ");
if ($n756213580000067.parentNode !== $n756213580000064) { const __ssr = $n756213580000064.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000064.insertBefore($n756213580000067, __ssr[0]); else $n756213580000064.appendChild($n756213580000067); }
const $n756213580000068 = document.createTextNode(String((chosen) ?? ''));
if ($n756213580000068.parentNode !== $n756213580000064) { const __ssr = $n756213580000064.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000064.insertBefore($n756213580000068, __ssr[0]); else $n756213580000064.appendChild($n756213580000068); }
const $n756213580000069 = document.createTextNode(" · id → ");
if ($n756213580000069.parentNode !== $n756213580000064) { const __ssr = $n756213580000064.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000064.insertBefore($n756213580000069, __ssr[0]); else $n756213580000064.appendChild($n756213580000069); }
const $n756213580000070 = document.createTextNode(String((id) ?? ''));
if ($n756213580000070.parentNode !== $n756213580000064) { const __ssr = $n756213580000064.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000064.insertBefore($n756213580000070, __ssr[0]); else $n756213580000064.appendChild($n756213580000070); }
	if ($mount === null) $mount = $n756213580000064;
	if ($n756213580000064 !== $mount && $n756213580000064.parentNode == null) $mount.appendChild($n756213580000064);
const $n756213580000071 = __hydrate.nextElement("p", 0);
$n756213580000071.setAttribute("class", "mb-2");
const $n756213580000072 = document.createTextNode("satisfies → ");
if ($n756213580000072.parentNode !== $n756213580000071) { const __ssr = $n756213580000071.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000071.insertBefore($n756213580000072, __ssr[0]); else $n756213580000071.appendChild($n756213580000072); }
const $n756213580000073 = document.createTextNode(String((config.mode) ?? ''));
if ($n756213580000073.parentNode !== $n756213580000071) { const __ssr = $n756213580000071.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000071.insertBefore($n756213580000073, __ssr[0]); else $n756213580000071.appendChild($n756213580000073); }
const $n756213580000074 = document.createTextNode(" · as const → (");
if ($n756213580000074.parentNode !== $n756213580000071) { const __ssr = $n756213580000071.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000071.insertBefore($n756213580000074, __ssr[0]); else $n756213580000071.appendChild($n756213580000074); }
const $n756213580000075 = document.createTextNode(String((coords[0]) ?? ''));
if ($n756213580000075.parentNode !== $n756213580000071) { const __ssr = $n756213580000071.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000071.insertBefore($n756213580000075, __ssr[0]); else $n756213580000071.appendChild($n756213580000075); }
const $n756213580000076 = document.createTextNode(",");
if ($n756213580000076.parentNode !== $n756213580000071) { const __ssr = $n756213580000071.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000071.insertBefore($n756213580000076, __ssr[0]); else $n756213580000071.appendChild($n756213580000076); }
const $n756213580000077 = document.createTextNode(String((coords[1]) ?? ''));
if ($n756213580000077.parentNode !== $n756213580000071) { const __ssr = $n756213580000071.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000071.insertBefore($n756213580000077, __ssr[0]); else $n756213580000071.appendChild($n756213580000077); }
const $n756213580000078 = document.createTextNode(")");
if ($n756213580000078.parentNode !== $n756213580000071) { const __ssr = $n756213580000071.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000071.insertBefore($n756213580000078, __ssr[0]); else $n756213580000071.appendChild($n756213580000078); }
	if ($mount === null) $mount = $n756213580000071;
	if ($n756213580000071 !== $mount && $n756213580000071.parentNode == null) $mount.appendChild($n756213580000071);
const $n756213580000079 = __hydrate.nextElement("ul", 0);
$n756213580000079.setAttribute("class", "mb-4 space-y-1");
const $n756213580000080 = __hydrate.subWalker($n756213580000079);
const $n756213580000081 = document.createComment('map');
let $n756213580000083 = [];
const $n756213580000082 = document.createComment('map-end');
const $n756213580000084 = (post, __e, __r, __cl) => {
	__r = __r || $n756213580000082;
	const __p = $n756213580000081.parentNode;
const $n756213580000085 = $n756213580000080.nextElement("li", 0);
$n756213580000085.setAttribute("class", "flex items-center gap-2");
const $n756213580000086 = $n756213580000080.subWalker($n756213580000085);
const $n756213580000087 = $n756213580000086.nextElement("span", 0);
const $n756213580000088 = document.createTextNode(String((post.title) ?? ''));
if ($n756213580000088.parentNode !== $n756213580000087) { const __ssr = $n756213580000087.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000087.insertBefore($n756213580000088, __ssr[0]); else $n756213580000087.appendChild($n756213580000088); }
if ($n756213580000087.parentNode !== $n756213580000085) { if (!$n756213580000085 || $n756213580000087.parentNode == null || !$n756213580000085.contains($n756213580000087)) $n756213580000085.appendChild($n756213580000087); }
const $n756213580000089 = $n756213580000086.nextElement("span", 0);
$n756213580000089.setAttribute("class", "text-xs text-zinc-500");
const $n756213580000090 = document.createTextNode(String($n756213580000089.__vsk_ssrText ?? ''));
__e.push(effect(() => { const __v = post.tags?.join(', ') ?? 'no tags'; $n756213580000090.data = __v == null ? '' : String(__v); }));
if ($n756213580000090.parentNode !== $n756213580000089) { const __ssr = $n756213580000089.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000089.insertBefore($n756213580000090, __ssr[0]); else $n756213580000089.appendChild($n756213580000090); }
if ($n756213580000089.parentNode !== $n756213580000085) { if (!$n756213580000085 || $n756213580000089.parentNode == null || !$n756213580000085.contains($n756213580000089)) $n756213580000085.appendChild($n756213580000089); }
const $n756213580000091 = $n756213580000086.nextElement("span", 0);
$n756213580000091.setAttribute("class", "text-amber-600");
const $n756213580000092 = document.createTextNode(String((post.likes) ?? ''));
if ($n756213580000092.parentNode !== $n756213580000091) { const __ssr = $n756213580000091.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000091.insertBefore($n756213580000092, __ssr[0]); else $n756213580000091.appendChild($n756213580000092); }
const $n756213580000093 = document.createTextNode(" ♥");
if ($n756213580000093.parentNode !== $n756213580000091) { const __ssr = $n756213580000091.__vsk_ssrEls || []; if (0 < __ssr.length) $n756213580000091.insertBefore($n756213580000093, __ssr[0]); else $n756213580000091.appendChild($n756213580000093); }
if ($n756213580000091.parentNode !== $n756213580000085) { if (!$n756213580000085 || $n756213580000091.parentNode == null || !$n756213580000085.contains($n756213580000091)) $n756213580000085.appendChild($n756213580000091); }
	if (__cl) __cl.push($n756213580000085); else __p.insertBefore($n756213580000085, __r);
};
const $n756213580000094 = () => { const __l = typedPosts; return __l != null && __l.length > 0; };
const $n756213580000095 = [];
for (const post of typedPosts) {
	$n756213580000084(post, $n756213580000083, null, $n756213580000095);
}
__place($n756213580000081, $n756213580000082, $n756213580000095, $n756213580000079);
	if ($mount === null) $mount = $n756213580000079;
	if ($n756213580000079 !== $mount && $n756213580000079.parentNode == null) $mount.appendChild($n756213580000079);
const $n756213580000096 = __hydrate.nextElement("button", 0);
$n756213580000096.setAttribute("class", "rounded bg-blue-600 text-white px-3 py-1");
const $n756213580000097 = __hydrate.subWalker($n756213580000096);
const $n756213580000098 = document.createComment('if');
let $n756213580000100 = [];
const $n756213580000099 = document.createComment('if-end');
const $n756213580000101 = () => {
	const __cl = [];
const $n756213580000103 = document.createTextNode(String(('Liked ♥') ?? ''));
	__cl.push($n756213580000103);
	__place($n756213580000098, $n756213580000099, __cl, $n756213580000096);
};
const $n756213580000104 = () => {
	const __cl = [];
const $n756213580000106 = document.createTextNode(String(('Like') ?? ''));
	__cl.push($n756213580000106);
	__place($n756213580000098, $n756213580000099, __cl, $n756213580000096);
};
const $n756213580000107 = get(liked);
if ($n756213580000097 && typeof $n756213580000097.discardStructuralRegion === 'function' && $n756213580000097.discardStructuralRegion([{ tag: undefined, descriptor: null, count: 0 }, { tag: undefined, descriptor: null, count: 0 }], ($n756213580000107 ? 0 : 1))) {}
if ($n756213580000107) { $n756213580000101(); } else { $n756213580000104(); }
$n756213580000096.__evh_click = () => set(liked, !get(liked));
$n756213580000096.setAttribute('data-vsk-ev', '');
	if ($mount === null) $mount = $n756213580000096;
	if ($n756213580000096 !== $mount && $n756213580000096.parentNode == null) $mount.appendChild($n756213580000096);
	{
	    let __iv = $n756213580000107;
	    effect(() => {
	      const __nv = get(liked);
	      if (__nv !== __iv) {
	        for (const e of $n756213580000100) destroy_block(e);
	        $n756213580000100.length = 0;
	        __cleanup($n756213580000098, $n756213580000099);
	        if (__nv) { $n756213580000101(); } else { $n756213580000104(); }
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

Object.defineProperty(__components, "Page_Typed", { get: () => __components["Typed"], configurable: true });

Object.defineProperty(__hydrators, "Page_Typed", { get: () => __hydrators["Typed"], configurable: true });
})();
