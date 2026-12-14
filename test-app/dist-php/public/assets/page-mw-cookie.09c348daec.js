(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["MwCookie"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n2446749615000000 = document.createElement("h1");
$n2446749615000000.setAttribute("id", "mw");
const $n2446749615000001 = document.createTextNode("middleware-cookie");
$n2446749615000000.appendChild($n2446749615000001);
	$root.appendChild($n2446749615000000);
	return __pendingChild || $root;
	});
};
__hydrators["MwCookie"] = (props, __registry, __hydrate) => { return __hydrate.claimOnly(undefined, (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0)); };
}

Object.defineProperty(__components, "Page_Mw-cookie", { get: () => __components["MwCookie"], configurable: true });

Object.defineProperty(__hydrators, "Page_Mw-cookie", { get: () => __hydrators["MwCookie"], configurable: true });
})();
