(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["StoreItem"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n1443817061000000 = document.createComment('if');
$root.appendChild($n1443817061000000);
let $n1443817061000002 = [];
const $n1443817061000001 = document.createComment('if-end');
const $n1443817061000003 = () => {
	const __p = $n1443817061000000.parentNode;
	const $n1443817061000004 = document.createDocumentFragment();
throw new NotFoundError();
	__p.insertBefore($n1443817061000004, $n1443817061000001);
};
$root.appendChild($n1443817061000001);
const $n1443817061000005 = props.params.item === 'missing';
if ($n1443817061000005) { $n1443817061000003(); }
const $n1443817061000006 = document.createComment('if');
$root.appendChild($n1443817061000006);
let $n1443817061000008 = [];
const $n1443817061000007 = document.createComment('if-end');
const $n1443817061000009 = () => {
	const __p = $n1443817061000006.parentNode;
	const $n1443817061000010 = document.createDocumentFragment();
throw new Error('Store exploded: stock API unavailable');
	__p.insertBefore($n1443817061000010, $n1443817061000007);
};
$root.appendChild($n1443817061000007);
const $n1443817061000011 = props.params.item === 'boom';
if ($n1443817061000011) { $n1443817061000009(); }
const $n1443817061000012 = document.createElement("h1");
$n1443817061000012.setAttribute("class", "text-3xl font-bold mb-2");
const $n1443817061000013 = document.createTextNode("Item: ");
$n1443817061000012.appendChild($n1443817061000013);
const $n1443817061000014 = document.createTextNode('');
$n1443817061000012.appendChild($n1443817061000014);
	$root.appendChild($n1443817061000012);
const $n1443817061000015 = document.createElement("p");
$n1443817061000015.setAttribute("class", "text-gray-600");
const $n1443817061000016 = document.createTextNode("Rendered normally at the store item route.");
$n1443817061000015.appendChild($n1443817061000016);
	$root.appendChild($n1443817061000015);
	{
	    let __iv = $n1443817061000005;
	    effect(() => {
	      const __nv = props.params.item === 'missing';
	      if (__nv !== __iv) {
	        for (const e of $n1443817061000002) destroy_block(e);
	        $n1443817061000002.length = 0;
	        __cleanup($n1443817061000000, $n1443817061000001);
	        if (__nv) { $n1443817061000003(); }
	        __iv = __nv;
	      }
	    });
	  }
	{
	    let __iv = $n1443817061000011;
	    effect(() => {
	      const __nv = props.params.item === 'boom';
	      if (__nv !== __iv) {
	        for (const e of $n1443817061000008) destroy_block(e);
	        $n1443817061000008.length = 0;
	        __cleanup($n1443817061000006, $n1443817061000007);
	        if (__nv) { $n1443817061000009(); }
	        __iv = __nv;
	      }
	    });
	  }
	effect(() => { const __v = props.params.item; $n1443817061000014.data = __v == null ? '' : String(__v); });
	return __pendingChild || $root;
	});
};
__hydrators["StoreItem"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n1443817061000017 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n1443817061000018 = document.createComment('if');
let $n1443817061000020 = [];
const $n1443817061000019 = document.createComment('if-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n1443817061000018, $n1443817061000017);
	__hydrate.insertBeforeNextClaim($n1443817061000019, $n1443817061000017);
}
const $n1443817061000021 = () => {
	const __cl = [];
throw new NotFoundError();
	__place($n1443817061000018, $n1443817061000019, __cl, $root);
};
const $n1443817061000023 = props.params.item === 'missing';
if (__hydrate && typeof __hydrate.discardStructuralRegion === 'function' && __hydrate.discardStructuralRegion([{ tag: undefined, descriptor: null, count: 0 }, { tag: undefined, descriptor: null, count: 0 }], ($n1443817061000023 ? 0 : -1), $n1443817061000017)) { $n1443817061000017 = 0;}
if ($n1443817061000023) { $n1443817061000021(); }
const $n1443817061000024 = document.createComment('if');
let $n1443817061000026 = [];
const $n1443817061000025 = document.createComment('if-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n1443817061000024, $n1443817061000017);
	__hydrate.insertBeforeNextClaim($n1443817061000025, $n1443817061000017);
}
const $n1443817061000027 = () => {
	const __cl = [];
throw new Error('Store exploded: stock API unavailable');
	__place($n1443817061000024, $n1443817061000025, __cl, $root);
};
const $n1443817061000029 = props.params.item === 'boom';
if (__hydrate && typeof __hydrate.discardStructuralRegion === 'function' && __hydrate.discardStructuralRegion([{ tag: undefined, descriptor: null, count: 0 }, { tag: undefined, descriptor: null, count: 0 }], ($n1443817061000029 ? 0 : -1), $n1443817061000017)) { $n1443817061000017 = 0;}
if ($n1443817061000029) { $n1443817061000027(); }
const $n1443817061000030 = __hydrate.nextElement("h1", $n1443817061000017, {"class":"text-3xl font-bold mb-2"});
$n1443817061000017 = 0;
$n1443817061000030.setAttribute("class", "text-3xl font-bold mb-2");
const $n1443817061000031 = document.createTextNode("Item: ");
if ($n1443817061000031.parentNode !== $n1443817061000030) { const __ssr = $n1443817061000030.__vsk_ssrEls || []; if (0 < __ssr.length) $n1443817061000030.insertBefore($n1443817061000031, __ssr[0]); else $n1443817061000030.appendChild($n1443817061000031); }
const $n1443817061000032 = document.createTextNode('');
if ($n1443817061000032.parentNode !== $n1443817061000030) { const __ssr = $n1443817061000030.__vsk_ssrEls || []; if (0 < __ssr.length) $n1443817061000030.insertBefore($n1443817061000032, __ssr[0]); else $n1443817061000030.appendChild($n1443817061000032); }
	if ($mount === null) $mount = $n1443817061000030;
	if ($n1443817061000030 !== $mount && $n1443817061000030.parentNode == null) $mount.appendChild($n1443817061000030);
	{
	    let __iv = $n1443817061000023;
	    effect(() => {
	      const __nv = props.params.item === 'missing';
	      if (__nv !== __iv) {
	        for (const e of $n1443817061000020) destroy_block(e);
	        $n1443817061000020.length = 0;
	        __cleanup($n1443817061000018, $n1443817061000019);
	        if (__nv) { $n1443817061000021(); }
	        __iv = __nv;
	      }
	    });
	  }
	{
	    let __iv = $n1443817061000029;
	    effect(() => {
	      const __nv = props.params.item === 'boom';
	      if (__nv !== __iv) {
	        for (const e of $n1443817061000026) destroy_block(e);
	        $n1443817061000026.length = 0;
	        __cleanup($n1443817061000024, $n1443817061000025);
	        if (__nv) { $n1443817061000027(); }
	        __iv = __nv;
	      }
	    });
	  }
	effect(() => { const __v = props.params.item; $n1443817061000032.data = __v == null ? '' : String(__v); });
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Store_item", { get: () => __components["StoreItem"], configurable: true });

Object.defineProperty(__hydrators, "Page_Store_item", { get: () => __hydrators["StoreItem"], configurable: true });
})();
