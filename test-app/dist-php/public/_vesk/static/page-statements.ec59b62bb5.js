(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["Statements"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
document.title = "Statements — every JS construct";
const items = ['alpha', 'beta', 'gamma'];
const obj = { name: 'Vesk', year: 2026, tags: ['fast', 'reactive'] };
const score = 7;
let n = 0;
const $n2039447598000000 = document.createElement("h1");
$n2039447598000000.setAttribute("class", "text-3xl font-bold mb-4");
const $n2039447598000001 = document.createTextNode("JS Statement Demo");
$n2039447598000000.appendChild($n2039447598000001);
	$root.appendChild($n2039447598000000);
const $n2039447598000002 = document.createElement("h2");
$n2039447598000002.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n2039447598000003 = document.createTextNode("if / else");
$n2039447598000002.appendChild($n2039447598000003);
	$root.appendChild($n2039447598000002);
const $n2039447598000004 = document.createComment('if');
$root.appendChild($n2039447598000004);
let $n2039447598000006 = [];
const $n2039447598000005 = document.createComment('if-end');
const $n2039447598000007 = () => {
	const __p = $n2039447598000004.parentNode;
	const $n2039447598000008 = document.createDocumentFragment();
const $n2039447598000009 = document.createElement("p");
$n2039447598000009.setAttribute("class", "text-green-600");
const $n2039447598000010 = document.createTextNode("Score ");
$n2039447598000009.appendChild($n2039447598000010);
const $n2039447598000011 = document.createTextNode(String((score) ?? ''));
$n2039447598000009.appendChild($n2039447598000011);
const $n2039447598000012 = document.createTextNode(" is above the threshold");
$n2039447598000009.appendChild($n2039447598000012);
	$n2039447598000008.appendChild($n2039447598000009);
	__p.insertBefore($n2039447598000008, $n2039447598000005);
};
const $n2039447598000013 = () => {
	const __p = $n2039447598000004.parentNode;
	const $n2039447598000014 = document.createDocumentFragment();
const $n2039447598000015 = document.createElement("p");
$n2039447598000015.setAttribute("class", "text-red-600");
const $n2039447598000016 = document.createTextNode("Score ");
$n2039447598000015.appendChild($n2039447598000016);
const $n2039447598000017 = document.createTextNode(String((score) ?? ''));
$n2039447598000015.appendChild($n2039447598000017);
const $n2039447598000018 = document.createTextNode(" is low");
$n2039447598000015.appendChild($n2039447598000018);
	$n2039447598000014.appendChild($n2039447598000015);
	__p.insertBefore($n2039447598000014, $n2039447598000005);
};
$root.appendChild($n2039447598000005);
const $n2039447598000019 = score > 5;
if ($n2039447598000019) { $n2039447598000007(); } else { $n2039447598000013(); }
const $n2039447598000020 = document.createElement("h2");
$n2039447598000020.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n2039447598000021 = document.createTextNode("ternary");
$n2039447598000020.appendChild($n2039447598000021);
	$root.appendChild($n2039447598000020);
const $n2039447598000022 = document.createElement("p");
const $n2039447598000023 = document.createComment('if');
$n2039447598000022.appendChild($n2039447598000023);
let $n2039447598000025 = [];
const $n2039447598000024 = document.createComment('if-end');
const $n2039447598000026 = () => {
	const __p = $n2039447598000023.parentNode;
	const $n2039447598000027 = document.createDocumentFragment();
const $n2039447598000028 = document.createTextNode(String(('even') ?? ''));
	$n2039447598000027.appendChild($n2039447598000028);
	__p.insertBefore($n2039447598000027, $n2039447598000024);
};
const $n2039447598000029 = () => {
	const __p = $n2039447598000023.parentNode;
	const $n2039447598000030 = document.createDocumentFragment();
const $n2039447598000031 = document.createTextNode(String(('odd') ?? ''));
	$n2039447598000030.appendChild($n2039447598000031);
	__p.insertBefore($n2039447598000030, $n2039447598000024);
};
$n2039447598000022.appendChild($n2039447598000024);
const $n2039447598000032 = score % 2 === 0;
if ($n2039447598000032) { $n2039447598000026(); } else { $n2039447598000029(); }
	$root.appendChild($n2039447598000022);
const $n2039447598000033 = document.createElement("h2");
$n2039447598000033.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n2039447598000034 = document.createTextNode("switch");
$n2039447598000033.appendChild($n2039447598000034);
	$root.appendChild($n2039447598000033);
const $n2039447598000035 = document.createComment('switch');
$root.appendChild($n2039447598000035);
let $n2039447598000037 = [];
const $n2039447598000036 = document.createComment('switch-end');
const $n2039447598000038 = () => {
	const __p = $n2039447598000035.parentNode;
	const __c = document.createDocumentFragment();
	switch (score) {
	case 1:
const $n2039447598000039 = document.createElement("p");
const $n2039447598000040 = document.createTextNode("One");
$n2039447598000039.appendChild($n2039447598000040);
	__c.appendChild($n2039447598000039);
	break;
	case 7:
const $n2039447598000041 = document.createElement("p");
const $n2039447598000042 = document.createTextNode("Seven");
$n2039447598000041.appendChild($n2039447598000042);
	__c.appendChild($n2039447598000041);
	break;
	default:
const $n2039447598000043 = document.createElement("p");
const $n2039447598000044 = document.createTextNode("Something else");
$n2039447598000043.appendChild($n2039447598000044);
	__c.appendChild($n2039447598000043);
	break;
	}
	__p.insertBefore(__c, $n2039447598000036);
};
$root.appendChild($n2039447598000036);
$n2039447598000038();
const $n2039447598000045 = document.createElement("h2");
$n2039447598000045.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n2039447598000046 = document.createTextNode("for loop");
$n2039447598000045.appendChild($n2039447598000046);
	$root.appendChild($n2039447598000045);
const $n2039447598000047 = document.createComment('for');
$root.appendChild($n2039447598000047);
let $n2039447598000049 = [];
const $n2039447598000048 = document.createComment('for-end');
const $n2039447598000050 = () => {
	const __p = $n2039447598000047.parentNode;
	const __b = document.createDocumentFragment();
	for (let i = 0; i < 3; i++) {
const $n2039447598000051 = document.createElement("span");
$n2039447598000051.setAttribute("class", "mr-2");
const $n2039447598000052 = document.createTextNode("i=");
$n2039447598000051.appendChild($n2039447598000052);
const $n2039447598000053 = document.createTextNode(String((i) ?? ''));
$n2039447598000051.appendChild($n2039447598000053);
	__b.appendChild($n2039447598000051);
	}
	__p.insertBefore(__b, $n2039447598000048);
};
$root.appendChild($n2039447598000048);
$n2039447598000050();
const $n2039447598000054 = document.createElement("h2");
$n2039447598000054.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n2039447598000055 = document.createTextNode("for-of (array values)");
$n2039447598000054.appendChild($n2039447598000055);
	$root.appendChild($n2039447598000054);
const $n2039447598000056 = document.createComment('map');
$root.appendChild($n2039447598000056);
let $n2039447598000058 = [];
const $n2039447598000057 = document.createComment('map-end');
const $n2039447598000059 = (item, __e, __r) => {
	__r = __r || $n2039447598000057;
	const __p = $n2039447598000056.parentNode;
	const __it = document.createDocumentFragment();
const $n2039447598000060 = document.createElement("span");
$n2039447598000060.setAttribute("class", "mr-2");
const $n2039447598000061 = document.createTextNode(String((item) ?? ''));
$n2039447598000060.appendChild($n2039447598000061);
	__it.appendChild($n2039447598000060);
	if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);
};
$root.appendChild($n2039447598000057);
const $n2039447598000062 = () => { const __l = items; return __l != null && __l.length > 0; };
for (const item of items) {
	$n2039447598000059(item, $n2039447598000058);
}
const $n2039447598000063 = document.createElement("h2");
$n2039447598000063.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n2039447598000064 = document.createTextNode("for-in (object keys)");
$n2039447598000063.appendChild($n2039447598000064);
	$root.appendChild($n2039447598000063);
const $n2039447598000065 = document.createComment('for');
$root.appendChild($n2039447598000065);
let $n2039447598000067 = [];
const $n2039447598000066 = document.createComment('for-end');
const $n2039447598000068 = () => {
	const __p = $n2039447598000065.parentNode;
	const __b = document.createDocumentFragment();
	for (const key of (Array.isArray(obj) ? obj : (obj == null ? [] : Object.keys(obj)))) {
const $n2039447598000069 = document.createElement("span");
$n2039447598000069.setAttribute("class", "mr-2");
const $n2039447598000070 = document.createTextNode(String((key) ?? ''));
$n2039447598000069.appendChild($n2039447598000070);
const $n2039447598000071 = document.createTextNode(":");
$n2039447598000069.appendChild($n2039447598000071);
const $n2039447598000072 = document.createTextNode(String((obj[key]) ?? ''));
$n2039447598000069.appendChild($n2039447598000072);
	__b.appendChild($n2039447598000069);
	}
	__p.insertBefore(__b, $n2039447598000066);
};
$root.appendChild($n2039447598000066);
$n2039447598000068();
const $n2039447598000073 = document.createElement("h2");
$n2039447598000073.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n2039447598000074 = document.createTextNode("while");
$n2039447598000073.appendChild($n2039447598000074);
	$root.appendChild($n2039447598000073);
const $n2039447598000075 = document.createComment('while');
$root.appendChild($n2039447598000075);
let $n2039447598000077 = [];
const $n2039447598000076 = document.createComment('while-end');
const $n2039447598000078 = () => {
	const __p = $n2039447598000075.parentNode;
	const __b = document.createDocumentFragment();
	while (n < 3) {
const $n2039447598000079 = document.createElement("span");
$n2039447598000079.setAttribute("class", "mr-2");
const $n2039447598000080 = document.createTextNode(String((n) ?? ''));
$n2039447598000079.appendChild($n2039447598000080);
	__b.appendChild($n2039447598000079);
n = n + 1;
	}
	__p.insertBefore(__b, $n2039447598000076);
};
$root.appendChild($n2039447598000076);
$n2039447598000078();
const $n2039447598000081 = document.createElement("h2");
$n2039447598000081.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n2039447598000082 = document.createTextNode("do-while");
$n2039447598000081.appendChild($n2039447598000082);
	$root.appendChild($n2039447598000081);
const $n2039447598000083 = document.createComment('while');
$root.appendChild($n2039447598000083);
let $n2039447598000085 = [];
const $n2039447598000084 = document.createComment('while-end');
const $n2039447598000086 = () => {
	const __p = $n2039447598000083.parentNode;
	const __b = document.createDocumentFragment();
	do {
const $n2039447598000087 = document.createElement("span");
$n2039447598000087.setAttribute("class", "mr-2");
const $n2039447598000088 = document.createTextNode(String((n) ?? ''));
$n2039447598000087.appendChild($n2039447598000088);
	__b.appendChild($n2039447598000087);
n = n + 1;
	} while (n < 5);
	__p.insertBefore(__b, $n2039447598000084);
};
$root.appendChild($n2039447598000084);
$n2039447598000086();
const $n2039447598000089 = document.createElement("h2");
$n2039447598000089.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n2039447598000090 = document.createTextNode("try / catch / throw");
$n2039447598000089.appendChild($n2039447598000090);
	$root.appendChild($n2039447598000089);
const $n2039447598000091 = document.createComment('try');
$root.appendChild($n2039447598000091);
let $n2039447598000093 = [];
const $n2039447598000092 = document.createComment('try-end');
const $n2039447598000094 = () => {
	const __p = $n2039447598000091.parentNode;
throw new Error('Boom!');
};
const $n2039447598000095 = (e) => {
	const __p = $n2039447598000091.parentNode;
const $n2039447598000096 = document.createElement("p");
$n2039447598000096.setAttribute("class", "text-red-600");
const $n2039447598000097 = document.createTextNode("Caught: ");
$n2039447598000096.appendChild($n2039447598000097);
const $n2039447598000098 = document.createTextNode(String((e.message) ?? ''));
$n2039447598000096.appendChild($n2039447598000098);
	__p.insertBefore($n2039447598000096, $n2039447598000092);
};
$root.appendChild($n2039447598000092);
try { $n2039447598000094(); } catch(e) { $n2039447598000095(e); }
const $n2039447598000099 = () => {
	const __p = $n2039447598000091.parentNode;
throw new Error('Boom!');
};
const $n2039447598000100 = (e) => {
	const __p = $n2039447598000091.parentNode;
const $n2039447598000101 = document.createElement("p");
$n2039447598000101.setAttribute("class", "text-red-600");
const $n2039447598000102 = document.createTextNode("Caught: ");
$n2039447598000101.appendChild($n2039447598000102);
const $n2039447598000103 = document.createTextNode(String((e.message) ?? ''));
$n2039447598000101.appendChild($n2039447598000103);
	__p.insertBefore($n2039447598000101, $n2039447598000092);
};
const $n2039447598000104 = document.createElement("h2");
$n2039447598000104.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n2039447598000105 = document.createTextNode("labeled block");
$n2039447598000104.appendChild($n2039447598000105);
	$root.appendChild($n2039447598000104);
const $n2039447598000106 = document.createElement("p");
$n2039447598000106.setAttribute("class", "text-gray-500");
const $n2039447598000107 = document.createTextNode("This whole paragraph lives inside a labeled block.");
$n2039447598000106.appendChild($n2039447598000107);
	$root.appendChild($n2039447598000106);
const $n2039447598000108 = document.createElement("h2");
$n2039447598000108.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n2039447598000109 = document.createTextNode("guard clause (bare return)");
$n2039447598000108.appendChild($n2039447598000109);
	$root.appendChild($n2039447598000108);
const $n2039447598000110 = document.createElement("p");
$n2039447598000110.setAttribute("class", "guarded-hidden");
if (__components["StatementGuardBadge"] == null) throw new Error("Component \"StatementGuardBadge\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n2039447598000111 = toDomNode(__components["StatementGuardBadge"]({ "latest": null }));
$n2039447598000110.appendChild($n2039447598000111);
	$root.appendChild($n2039447598000110);
const $n2039447598000112 = document.createElement("p");
$n2039447598000112.setAttribute("class", "guarded-shown");
if (__components["StatementGuardBadge"] == null) throw new Error("Component \"StatementGuardBadge\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
const $n2039447598000113 = toDomNode(__components["StatementGuardBadge"]({ "latest": { version: '0.2.33' } }));
$n2039447598000112.appendChild($n2039447598000113);
	$root.appendChild($n2039447598000112);
const $n2039447598000114 = document.createElement("h2");
$n2039447598000114.setAttribute("class", "text-xl font-semibold mt-6 mb-2");
const $n2039447598000115 = document.createTextNode("runtime statements");
$n2039447598000114.appendChild($n2039447598000115);
	$root.appendChild($n2039447598000114);
const total = items.length * 2;
const $n2039447598000116 = document.createElement("p");
const $n2039447598000117 = document.createTextNode("items.length * 2 = ");
$n2039447598000116.appendChild($n2039447598000117);
const $n2039447598000118 = document.createTextNode(String((total) ?? ''));
$n2039447598000116.appendChild($n2039447598000118);
	$root.appendChild($n2039447598000116);
	{
	  let __busy = false;
	  let __iv = (score);
	  let __first = true;
	  effect(() => {
	    if (__first) { __first = false; __iv = (score); return; }
	    if (__busy) return;
	    const __nv = (score);
	    if (__nv !== __iv) {
	      for (const e of $n2039447598000037) destroy_block(e);
	      $n2039447598000037.length = 0;
	      __cleanup($n2039447598000035, $n2039447598000036);
	      __busy = true;
	      $n2039447598000038();
	      __busy = false;
	      __iv = (score);
	    }
	  });
	}
	{
	  let __busy = false;
	  let __iv = (n < 3);
	  let __first = true;
	  effect(() => {
	    if (__first) { __first = false; __iv = (n < 3); return; }
	    if (__busy) return;
	    const __nv = (n < 3);
	    if (__nv !== __iv) {
	      for (const e of $n2039447598000077) destroy_block(e);
	      $n2039447598000077.length = 0;
	      __cleanup($n2039447598000075, $n2039447598000076);
	      __busy = true;
	      $n2039447598000078();
	      __busy = false;
	      __iv = (n < 3);
	    }
	  });
	}
	{
	  let __busy = false;
	  let __iv = (n < 5);
	  let __first = true;
	  effect(() => {
	    if (__first) { __first = false; __iv = (n < 5); return; }
	    if (__busy) return;
	    const __nv = (n < 5);
	    if (__nv !== __iv) {
	      for (const e of $n2039447598000085) destroy_block(e);
	      $n2039447598000085.length = 0;
	      __cleanup($n2039447598000083, $n2039447598000084);
	      __busy = true;
	      $n2039447598000086();
	      __busy = false;
	      __iv = (n < 5);
	    }
	  });
	}
	{
	    effect(() => {
	      for (const e of $n2039447598000093) destroy_block(e);
	      $n2039447598000093.length = 0;
	      __cleanup($n2039447598000091, $n2039447598000092);
	      try { $n2039447598000099(); } catch(e) { $n2039447598000100(e); }
	    });
	  }
	return __pendingChild || $root;
	});
};

__components["StatementGuardBadge"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n2039447598000119 = document.createComment('if');
$root.appendChild($n2039447598000119);
let $n2039447598000121 = [];
const $n2039447598000120 = document.createComment('if-end');
const $n2039447598000122 = () => {
	const __p = $n2039447598000119.parentNode;
	const $n2039447598000123 = document.createDocumentFragment();
	__p.insertBefore($n2039447598000123, $n2039447598000120);
};
const $n2039447598000124 = () => {
	const __p = $n2039447598000119.parentNode;
	const $n2039447598000125 = document.createDocumentFragment();
const $n2039447598000126 = document.createElement("span");
$n2039447598000126.setAttribute("class", "badge-shown");
const $n2039447598000127 = document.createTextNode("v");
$n2039447598000126.appendChild($n2039447598000127);
const $n2039447598000128 = document.createTextNode('');
$n2039447598000121.push(effect(() => { const __v = props.latest.version; $n2039447598000128.data = __v == null ? '' : String(__v); }));
$n2039447598000126.appendChild($n2039447598000128);
	$n2039447598000125.appendChild($n2039447598000126);
	__p.insertBefore($n2039447598000125, $n2039447598000120);
};
$root.appendChild($n2039447598000120);
const $n2039447598000129 = props.latest === null;
if ($n2039447598000129) { $n2039447598000122(); } else { $n2039447598000124(); }
	{
	    let __iv = $n2039447598000129;
	    effect(() => {
	      const __nv = props.latest === null;
	      if (__nv !== __iv) {
	        for (const e of $n2039447598000121) destroy_block(e);
	        $n2039447598000121.length = 0;
	        __cleanup($n2039447598000119, $n2039447598000120);
	        if (__nv) { $n2039447598000122(); } else { $n2039447598000124(); }
	        __iv = __nv;
	      }
	    });
	  }
	return __pendingChild || $root;
	});
};
__hydrators["Statements"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n2039447598000130 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
document.title = "Statements — every JS construct";
const items = ['alpha', 'beta', 'gamma'];
const obj = { name: 'Vesk', year: 2026, tags: ['fast', 'reactive'] };
const score = 7;
let n = 0;
let $n2039447598000133 = 2; // first-claim budget: region SSR sits 2 slot(s) past the walker cursor
const $n2039447598000134 = document.createComment('if');
let $n2039447598000136 = [];
const $n2039447598000135 = document.createComment('if-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n2039447598000134, $n2039447598000133);
	__hydrate.insertBeforeNextClaim($n2039447598000135, $n2039447598000133);
}
const $n2039447598000137 = () => {
	const __cl = [];
const $n2039447598000139 = __hydrate.nextElement("p", $n2039447598000133, {"class":"text-green-600"});
$n2039447598000133 = 0;
$n2039447598000139.setAttribute("class", "text-green-600");
const $n2039447598000140 = document.createTextNode("Score ");
if ($n2039447598000140.parentNode !== $n2039447598000139) { const __ssr = $n2039447598000139.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000139.insertBefore($n2039447598000140, __ssr[0]); else $n2039447598000139.appendChild($n2039447598000140); }
const $n2039447598000141 = document.createTextNode(String((score) ?? ''));
if ($n2039447598000141.parentNode !== $n2039447598000139) { const __ssr = $n2039447598000139.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000139.insertBefore($n2039447598000141, __ssr[0]); else $n2039447598000139.appendChild($n2039447598000141); }
const $n2039447598000142 = document.createTextNode(" is above the threshold");
if ($n2039447598000142.parentNode !== $n2039447598000139) { const __ssr = $n2039447598000139.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000139.insertBefore($n2039447598000142, __ssr[0]); else $n2039447598000139.appendChild($n2039447598000142); }
	__cl.push($n2039447598000139);
	__place($n2039447598000134, $n2039447598000135, __cl, $root);
};
const $n2039447598000143 = () => {
	const __cl = [];
const $n2039447598000145 = __hydrate.nextElement("p", $n2039447598000133, {"class":"text-red-600"});
$n2039447598000133 = 0;
$n2039447598000145.setAttribute("class", "text-red-600");
const $n2039447598000146 = document.createTextNode("Score ");
if ($n2039447598000146.parentNode !== $n2039447598000145) { const __ssr = $n2039447598000145.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000145.insertBefore($n2039447598000146, __ssr[0]); else $n2039447598000145.appendChild($n2039447598000146); }
const $n2039447598000147 = document.createTextNode(String((score) ?? ''));
if ($n2039447598000147.parentNode !== $n2039447598000145) { const __ssr = $n2039447598000145.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000145.insertBefore($n2039447598000147, __ssr[0]); else $n2039447598000145.appendChild($n2039447598000147); }
const $n2039447598000148 = document.createTextNode(" is low");
if ($n2039447598000148.parentNode !== $n2039447598000145) { const __ssr = $n2039447598000145.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000145.insertBefore($n2039447598000148, __ssr[0]); else $n2039447598000145.appendChild($n2039447598000148); }
	__cl.push($n2039447598000145);
	__place($n2039447598000134, $n2039447598000135, __cl, $root);
};
const $n2039447598000149 = score > 5;
if (__hydrate && typeof __hydrate.discardStructuralRegion === 'function' && __hydrate.discardStructuralRegion([{ tag: "p", descriptor: {"class":"text-green-600"}, count: 1 }, { tag: "p", descriptor: {"class":"text-red-600"}, count: 1 }], ($n2039447598000149 ? 0 : 1), $n2039447598000133)) { $n2039447598000133 = 0;}
if ($n2039447598000149) { $n2039447598000137(); } else { $n2039447598000143(); }
const $n2039447598000151 = __hydrate.nextElement("p", 1);
const $n2039447598000152 = __hydrate.subWalker($n2039447598000151);
const $n2039447598000153 = document.createComment('if');
let $n2039447598000155 = [];
const $n2039447598000154 = document.createComment('if-end');
const $n2039447598000156 = () => {
	const __cl = [];
const $n2039447598000158 = document.createTextNode(String(('even') ?? ''));
	__cl.push($n2039447598000158);
	__place($n2039447598000153, $n2039447598000154, __cl, $n2039447598000151);
};
const $n2039447598000159 = () => {
	const __cl = [];
const $n2039447598000161 = document.createTextNode(String(('odd') ?? ''));
	__cl.push($n2039447598000161);
	__place($n2039447598000153, $n2039447598000154, __cl, $n2039447598000151);
};
const $n2039447598000162 = score % 2 === 0;
if ($n2039447598000152 && typeof $n2039447598000152.discardStructuralRegion === 'function' && $n2039447598000152.discardStructuralRegion([{ tag: undefined, descriptor: null, count: 0 }, { tag: undefined, descriptor: null, count: 0 }], ($n2039447598000162 ? 0 : 1))) {}
if ($n2039447598000162) { $n2039447598000156(); } else { $n2039447598000159(); }
	if ($mount === null) $mount = $n2039447598000151;
	if ($n2039447598000151 !== $mount && $n2039447598000151.parentNode == null) $mount.appendChild($n2039447598000151);
let $n2039447598000167 = 1; // first-claim budget: region SSR sits 1 slot(s) past the walker cursor
const $n2039447598000164 = document.createComment('switch');
let $n2039447598000166 = [];
const $n2039447598000165 = document.createComment('switch-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n2039447598000164, $n2039447598000167);
	__hydrate.insertBeforeNextClaim($n2039447598000165, $n2039447598000167);
}
const $n2039447598000168 = () => {
	const __cl = [];
	switch (score) {
	case 1:
	break;
	case 7:
	break;
	default:
	break;
	}
	__place($n2039447598000164, $n2039447598000165, __cl, $root);
};
$n2039447598000168();
let $n2039447598000176 = 1; // first-claim budget: region SSR sits 1 slot(s) past the walker cursor
const $n2039447598000173 = document.createComment('for');
let $n2039447598000175 = [];
const $n2039447598000174 = document.createComment('for-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n2039447598000173, $n2039447598000176);
	__hydrate.insertBeforeNextClaim($n2039447598000174, $n2039447598000176);
}
const $n2039447598000177 = () => {
	const __cl = [];
	for (let i = 0; i < 3; i++) {
const $n2039447598000178 = __hydrate.nextElement("span", $n2039447598000176);
$n2039447598000176 = 0;
$n2039447598000178.setAttribute("class", "mr-2");
const $n2039447598000179 = document.createTextNode("i=");
if ($n2039447598000179.parentNode !== $n2039447598000178) { const __ssr = $n2039447598000178.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000178.insertBefore($n2039447598000179, __ssr[0]); else $n2039447598000178.appendChild($n2039447598000179); }
const $n2039447598000180 = document.createTextNode(String((i) ?? ''));
if ($n2039447598000180.parentNode !== $n2039447598000178) { const __ssr = $n2039447598000178.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000178.insertBefore($n2039447598000180, __ssr[0]); else $n2039447598000178.appendChild($n2039447598000180); }
	__cl.push($n2039447598000178);
	}
	__place($n2039447598000173, $n2039447598000174, __cl, $root);
};
$n2039447598000177();
let $n2039447598000185 = 1; // first-claim budget: region SSR sits 1 slot(s) past the walker cursor
const $n2039447598000182 = document.createComment('map');
let $n2039447598000184 = [];
const $n2039447598000183 = document.createComment('map-end');
const $n2039447598000186 = (item, __e, __r, __cl) => {
	__r = __r || $n2039447598000183;
	const __p = $n2039447598000182.parentNode;
const $n2039447598000187 = __hydrate.nextElement("span", $n2039447598000185);
$n2039447598000185 = 0;
$n2039447598000187.setAttribute("class", "mr-2");
const $n2039447598000188 = document.createTextNode(String((item) ?? ''));
if ($n2039447598000188.parentNode !== $n2039447598000187) { const __ssr = $n2039447598000187.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000187.insertBefore($n2039447598000188, __ssr[0]); else $n2039447598000187.appendChild($n2039447598000188); }
	if (__cl) __cl.push($n2039447598000187); else __p.insertBefore($n2039447598000187, __r);
};
const $n2039447598000189 = () => { const __l = items; return __l != null && __l.length > 0; };
const $n2039447598000190 = [];
for (const item of items) {
	$n2039447598000186(item, $n2039447598000184, null, $n2039447598000190);
}
__place($n2039447598000182, $n2039447598000183, $n2039447598000190, $root);
let $n2039447598000195 = 1; // first-claim budget: region SSR sits 1 slot(s) past the walker cursor
const $n2039447598000192 = document.createComment('for');
let $n2039447598000194 = [];
const $n2039447598000193 = document.createComment('for-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n2039447598000192, $n2039447598000195);
	__hydrate.insertBeforeNextClaim($n2039447598000193, $n2039447598000195);
}
const $n2039447598000196 = () => {
	const __cl = [];
	for (const key of (Array.isArray(obj) ? obj : (obj == null ? [] : Object.keys(obj)))) {
const $n2039447598000197 = __hydrate.nextElement("span", $n2039447598000195);
$n2039447598000195 = 0;
$n2039447598000197.setAttribute("class", "mr-2");
const $n2039447598000198 = document.createTextNode(String((key) ?? ''));
if ($n2039447598000198.parentNode !== $n2039447598000197) { const __ssr = $n2039447598000197.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000197.insertBefore($n2039447598000198, __ssr[0]); else $n2039447598000197.appendChild($n2039447598000198); }
const $n2039447598000199 = document.createTextNode(":");
if ($n2039447598000199.parentNode !== $n2039447598000197) { const __ssr = $n2039447598000197.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000197.insertBefore($n2039447598000199, __ssr[0]); else $n2039447598000197.appendChild($n2039447598000199); }
const $n2039447598000200 = document.createTextNode(String((obj[key]) ?? ''));
if ($n2039447598000200.parentNode !== $n2039447598000197) { const __ssr = $n2039447598000197.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000197.insertBefore($n2039447598000200, __ssr[0]); else $n2039447598000197.appendChild($n2039447598000200); }
	__cl.push($n2039447598000197);
	}
	__place($n2039447598000192, $n2039447598000193, __cl, $root);
};
$n2039447598000196();
let $n2039447598000205 = 1; // first-claim budget: region SSR sits 1 slot(s) past the walker cursor
const $n2039447598000202 = document.createComment('while');
let $n2039447598000204 = [];
const $n2039447598000203 = document.createComment('while-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n2039447598000202, $n2039447598000205);
	__hydrate.insertBeforeNextClaim($n2039447598000203, $n2039447598000205);
}
const $n2039447598000206 = () => {
	const __cl = [];
	while (n < 3) {
const $n2039447598000207 = __hydrate.nextElement("span", $n2039447598000205);
$n2039447598000205 = 0;
$n2039447598000207.setAttribute("class", "mr-2");
const $n2039447598000208 = document.createTextNode(String((n) ?? ''));
if ($n2039447598000208.parentNode !== $n2039447598000207) { const __ssr = $n2039447598000207.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000207.insertBefore($n2039447598000208, __ssr[0]); else $n2039447598000207.appendChild($n2039447598000208); }
	__cl.push($n2039447598000207);
n = n + 1;
	}
	__place($n2039447598000202, $n2039447598000203, __cl, $root);
};
$n2039447598000206();
let $n2039447598000213 = 1; // first-claim budget: region SSR sits 1 slot(s) past the walker cursor
const $n2039447598000210 = document.createComment('while');
let $n2039447598000212 = [];
const $n2039447598000211 = document.createComment('while-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n2039447598000210, $n2039447598000213);
	__hydrate.insertBeforeNextClaim($n2039447598000211, $n2039447598000213);
}
const $n2039447598000214 = () => {
	const __cl = [];
	do {
const $n2039447598000215 = __hydrate.nextElement("span", $n2039447598000213);
$n2039447598000213 = 0;
$n2039447598000215.setAttribute("class", "mr-2");
const $n2039447598000216 = document.createTextNode(String((n) ?? ''));
if ($n2039447598000216.parentNode !== $n2039447598000215) { const __ssr = $n2039447598000215.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000215.insertBefore($n2039447598000216, __ssr[0]); else $n2039447598000215.appendChild($n2039447598000216); }
	__cl.push($n2039447598000215);
n = n + 1;
	} while (n < 5);
	__place($n2039447598000210, $n2039447598000211, __cl, $root);
};
$n2039447598000214();
let $n2039447598000221 = 1; // first-claim budget: region SSR sits 1 slot(s) past the walker cursor
const $n2039447598000218 = document.createComment('try');
let $n2039447598000220 = [];
const $n2039447598000219 = document.createComment('try-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n2039447598000218, $n2039447598000221);
	__hydrate.insertBeforeNextClaim($n2039447598000219, $n2039447598000221);
}
const $n2039447598000222 = () => {
	const __p = $n2039447598000218.parentNode;
	const __cl = [];
throw new Error('Boom!');
	__place($n2039447598000218, $n2039447598000219, __cl, $root);
};
const $n2039447598000223 = (e) => {
	const __p = $n2039447598000218.parentNode;
	const __cl = [];
const $n2039447598000224 = __hydrate.nextElement("p", $n2039447598000221);
$n2039447598000221 = 0;
$n2039447598000224.setAttribute("class", "text-red-600");
const $n2039447598000225 = document.createTextNode("Caught: ");
if ($n2039447598000225.parentNode !== $n2039447598000224) { const __ssr = $n2039447598000224.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000224.insertBefore($n2039447598000225, __ssr[0]); else $n2039447598000224.appendChild($n2039447598000225); }
const $n2039447598000226 = document.createTextNode(String((e.message) ?? ''));
if ($n2039447598000226.parentNode !== $n2039447598000224) { const __ssr = $n2039447598000224.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000224.insertBefore($n2039447598000226, __ssr[0]); else $n2039447598000224.appendChild($n2039447598000226); }
	__cl.push($n2039447598000224);
	__place($n2039447598000218, $n2039447598000219, __cl, $root);
};
try { $n2039447598000222(); } catch(e) { $n2039447598000223(e); }
const $n2039447598000227 = () => {
	const __p = $n2039447598000218.parentNode;
throw new Error('Boom!');
};
const $n2039447598000228 = (e) => {
	const __p = $n2039447598000218.parentNode;
const $n2039447598000229 = document.createElement("p");
$n2039447598000229.setAttribute("class", "text-red-600");
const $n2039447598000230 = document.createTextNode("Caught: ");
$n2039447598000229.appendChild($n2039447598000230);
const $n2039447598000231 = document.createTextNode(String((e.message) ?? ''));
$n2039447598000229.appendChild($n2039447598000231);
	__p.insertBefore($n2039447598000229, $n2039447598000219);
};
const $n2039447598000235 = __hydrate.nextElement("p", 3);
$n2039447598000235.setAttribute("class", "guarded-hidden");
const $n2039447598000236 = __hydrate.subWalker($n2039447598000235);
if (__hydrators["StatementGuardBadge"] == null) throw new Error("Component \"StatementGuardBadge\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
let $n2039447598000237 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n2039447598000237 = toDomNode(__hydrators["StatementGuardBadge"]({ "latest": null }, __registry, $n2039447598000236)); } finally { if (__hydrate) __hydrate.childFrame--; }
if ($n2039447598000237.parentNode !== $n2039447598000235) { if (!$n2039447598000235 || $n2039447598000237.parentNode == null || !$n2039447598000235.contains($n2039447598000237)) $n2039447598000235.appendChild($n2039447598000237); }
	if ($mount === null) $mount = $n2039447598000235;
	if ($n2039447598000235 !== $mount && $n2039447598000235.parentNode == null) $mount.appendChild($n2039447598000235);
const $n2039447598000238 = __hydrate.nextElement("p", 0);
$n2039447598000238.setAttribute("class", "guarded-shown");
const $n2039447598000239 = __hydrate.subWalker($n2039447598000238);
if (__hydrators["StatementGuardBadge"] == null) throw new Error("Component \"StatementGuardBadge\" was not found while rendering. Declare it with the `component` keyword, import it, or register it in the component registry.");
let $n2039447598000240 = undefined;
if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;
try { $n2039447598000240 = toDomNode(__hydrators["StatementGuardBadge"]({ "latest": { version: '0.2.33' } }, __registry, $n2039447598000239)); } finally { if (__hydrate) __hydrate.childFrame--; }
if ($n2039447598000240.parentNode !== $n2039447598000238) { if (!$n2039447598000238 || $n2039447598000240.parentNode == null || !$n2039447598000238.contains($n2039447598000240)) $n2039447598000238.appendChild($n2039447598000240); }
	if ($mount === null) $mount = $n2039447598000238;
	if ($n2039447598000238 !== $mount && $n2039447598000238.parentNode == null) $mount.appendChild($n2039447598000238);
const total = items.length * 2;
const $n2039447598000242 = __hydrate.nextElement("p", 1);
const $n2039447598000243 = document.createTextNode("items.length * 2 = ");
if ($n2039447598000243.parentNode !== $n2039447598000242) { const __ssr = $n2039447598000242.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000242.insertBefore($n2039447598000243, __ssr[0]); else $n2039447598000242.appendChild($n2039447598000243); }
const $n2039447598000244 = document.createTextNode(String((total) ?? ''));
if ($n2039447598000244.parentNode !== $n2039447598000242) { const __ssr = $n2039447598000242.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000242.insertBefore($n2039447598000244, __ssr[0]); else $n2039447598000242.appendChild($n2039447598000244); }
	if ($mount === null) $mount = $n2039447598000242;
	if ($n2039447598000242 !== $mount && $n2039447598000242.parentNode == null) $mount.appendChild($n2039447598000242);
	{
	  let __busy = false;
	  let __iv = (score);
	  let __first = true;
	  effect(() => {
	    if (__first) { __first = false; __iv = (score); return; }
	    if (__busy) return;
	    const __nv = (score);
	    if (__nv !== __iv) {
	      for (const e of $n2039447598000166) destroy_block(e);
	      $n2039447598000166.length = 0;
	      __cleanup($n2039447598000164, $n2039447598000165);
	      __busy = true;
	      $n2039447598000168();
	      __busy = false;
	      __iv = (score);
	    }
	  });
	}
	{
	  let __busy = false;
	  let __iv = (n < 3);
	  let __first = true;
	  effect(() => {
	    if (__first) { __first = false; __iv = (n < 3); return; }
	    if (__busy) return;
	    const __nv = (n < 3);
	    if (__nv !== __iv) {
	      for (const e of $n2039447598000204) destroy_block(e);
	      $n2039447598000204.length = 0;
	      __cleanup($n2039447598000202, $n2039447598000203);
	      __busy = true;
	      $n2039447598000206();
	      __busy = false;
	      __iv = (n < 3);
	    }
	  });
	}
	{
	  let __busy = false;
	  let __iv = (n < 5);
	  let __first = true;
	  effect(() => {
	    if (__first) { __first = false; __iv = (n < 5); return; }
	    if (__busy) return;
	    const __nv = (n < 5);
	    if (__nv !== __iv) {
	      for (const e of $n2039447598000212) destroy_block(e);
	      $n2039447598000212.length = 0;
	      __cleanup($n2039447598000210, $n2039447598000211);
	      __busy = true;
	      $n2039447598000214();
	      __busy = false;
	      __iv = (n < 5);
	    }
	  });
	}
	{
	    effect(() => {
	      for (const e of $n2039447598000220) destroy_block(e);
	      $n2039447598000220.length = 0;
	      __cleanup($n2039447598000218, $n2039447598000219);
	      try { $n2039447598000227(); } catch(e) { $n2039447598000228(e); }
	    });
	  }
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};

__hydrators["StatementGuardBadge"] = (props, __registry, __hydrate) => {
	return __vesk_component(props, (props) => {
	const $root = __hydrate.root;
	let $mount = null;
	let __pendingChild = null;
let $n2039447598000245 = (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0); // first-claim budget: inherited from the caller's walker residue
const $n2039447598000246 = document.createComment('if');
let $n2039447598000248 = [];
const $n2039447598000247 = document.createComment('if-end');
// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.
if (__hydrate && __hydrate.insertBeforeNextClaim) {
	__hydrate.insertBeforeNextClaim($n2039447598000246, $n2039447598000245);
	__hydrate.insertBeforeNextClaim($n2039447598000247, $n2039447598000245);
}
const $n2039447598000249 = () => {
	const __cl = [];
	__place($n2039447598000246, $n2039447598000247, __cl, $root);
};
const $n2039447598000251 = () => {
	const __cl = [];
const $n2039447598000253 = __hydrate.nextElement("span", $n2039447598000245, {"class":"badge-shown"});
$n2039447598000245 = 0;
$n2039447598000253.setAttribute("class", "badge-shown");
const $n2039447598000254 = document.createTextNode("v");
if ($n2039447598000254.parentNode !== $n2039447598000253) { const __ssr = $n2039447598000253.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000253.insertBefore($n2039447598000254, __ssr[0]); else $n2039447598000253.appendChild($n2039447598000254); }
const $n2039447598000255 = document.createTextNode('');
$n2039447598000248.push(effect(() => { const __v = props.latest.version; $n2039447598000255.data = __v == null ? '' : String(__v); }));
if ($n2039447598000255.parentNode !== $n2039447598000253) { const __ssr = $n2039447598000253.__vsk_ssrEls || []; if (0 < __ssr.length) $n2039447598000253.insertBefore($n2039447598000255, __ssr[0]); else $n2039447598000253.appendChild($n2039447598000255); }
	__cl.push($n2039447598000253);
	__place($n2039447598000246, $n2039447598000247, __cl, $root);
};
const $n2039447598000256 = props.latest === null;
if (__hydrate && typeof __hydrate.discardStructuralRegion === 'function' && __hydrate.discardStructuralRegion([{ tag: undefined, descriptor: null, count: 0 }, { tag: "span", descriptor: {"class":"badge-shown"}, count: 1 }], ($n2039447598000256 ? 0 : 1), $n2039447598000245)) { $n2039447598000245 = 0;}
if ($n2039447598000256) { $n2039447598000249(); } else { $n2039447598000251(); }
	{
	    let __iv = $n2039447598000256;
	    effect(() => {
	      const __nv = props.latest === null;
	      if (__nv !== __iv) {
	        for (const e of $n2039447598000248) destroy_block(e);
	        $n2039447598000248.length = 0;
	        __cleanup($n2039447598000246, $n2039447598000247);
	        if (__nv) { $n2039447598000249(); } else { $n2039447598000251(); }
	        __iv = __nv;
	      }
	    });
	  }
	if ($mount === null) $mount = document.createDocumentFragment();
	return __pendingChild || $mount;
	});
};
}

Object.defineProperty(__components, "Page_Statements", { get: () => __components["Statements"], configurable: true });

Object.defineProperty(__hydrators, "Page_Statements", { get: () => __hydrators["Statements"], configurable: true });
})();
