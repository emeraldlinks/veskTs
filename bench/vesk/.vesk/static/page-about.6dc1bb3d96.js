(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["About"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n2676372661000000 = document.createElement("h1");
$n2676372661000000.setAttribute("class", "text-3xl font-bold mb-4");
const $n2676372661000001 = document.createTextNode("About Vesk");
$n2676372661000000.appendChild($n2676372661000001);
	$root.appendChild($n2676372661000000);
const $n2676372661000002 = document.createElement("p");
const $n2676372661000003 = document.createTextNode("A compiler-first benchmark route with fine-grained hydration.");
$n2676372661000002.appendChild($n2676372661000003);
	$root.appendChild($n2676372661000002);
	return __pendingChild || $root;
	});
};
__hydrators["About"] = (props, __registry, __hydrate) => { let __root; for (let __i = 0; __i < 2; __i++) { const __claimed = __i === 0 ? __hydrate.claimOnly(undefined, (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0)) : __hydrate.claimOnly(undefined, 0); if (__i === 0) __root = __claimed; } return __root; };
}

Object.defineProperty(__components, "Page_About", { get: () => __components["About"], configurable: true });

Object.defineProperty(__hydrators, "Page_About", { get: () => __hydrators["About"], configurable: true });
})();
