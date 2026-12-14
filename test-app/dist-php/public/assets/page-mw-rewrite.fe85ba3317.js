(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["MwRewriteSource"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n1449249679000000 = document.createElement("h1");
const $n1449249679000001 = document.createTextNode("Middleware rewrite source");
$n1449249679000000.appendChild($n1449249679000001);
	$root.appendChild($n1449249679000000);
	return __pendingChild || $root;
	});
};
__hydrators["MwRewriteSource"] = (props, __registry, __hydrate) => { return __hydrate.claimOnly(undefined, (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0)); };
}

Object.defineProperty(__components, "Page_Mw-rewrite", { get: () => __components["MwRewriteSource"], configurable: true });

Object.defineProperty(__hydrators, "Page_Mw-rewrite", { get: () => __hydrators["MwRewriteSource"], configurable: true });
})();
