(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["MwRewriteTarget"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n590938011000000 = document.createElement("h1");
const $n590938011000001 = document.createTextNode("Middleware rewrite target");
$n590938011000000.appendChild($n590938011000001);
	$root.appendChild($n590938011000000);
	return __pendingChild || $root;
	});
};
__hydrators["MwRewriteTarget"] = (props, __registry, __hydrate) => { return __hydrate.claimOnly(undefined, (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0)); };
}

Object.defineProperty(__components, "Page_Mw-rewrite-target", { get: () => __components["MwRewriteTarget"], configurable: true });

Object.defineProperty(__hydrators, "Page_Mw-rewrite-target", { get: () => __hydrators["MwRewriteTarget"], configurable: true });
})();
