(()=>{
const __components = globalThis.__components;
const __hydrators = globalThis.__hydrators;
{
__components["LobbyDeep"] = (props) => {
	return __vesk_component(props, (props) => {
	const $root = document.createDocumentFragment();
	let __pendingChild = null;
const $n1970593321000000 = document.createElement("h1");
$n1970593321000000.setAttribute("class", "text-3xl font-bold mb-4");
const $n1970593321000001 = document.createTextNode("Lobby Deep");
$n1970593321000000.appendChild($n1970593321000001);
	$root.appendChild($n1970593321000000);
const $n1970593321000002 = document.createElement("p");
$n1970593321000002.setAttribute("class", "text-gray-600");
const $n1970593321000003 = document.createTextNode("Nested under the standalone lobby layout.");
$n1970593321000002.appendChild($n1970593321000003);
	$root.appendChild($n1970593321000002);
	return __pendingChild || $root;
	});
};
__hydrators["LobbyDeep"] = (props, __registry, __hydrate) => { let __root; for (let __i = 0; __i < 2; __i++) { const __claimed = __i === 0 ? __hydrate.claimOnly(undefined, (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0)) : __hydrate.claimOnly(undefined, 0); if (__i === 0) __root = __claimed; } return __root; };
}

Object.defineProperty(__components, "Page_Lobby_deep", { get: () => __components["LobbyDeep"], configurable: true });

Object.defineProperty(__hydrators, "Page_Lobby_deep", { get: () => __hydrators["LobbyDeep"], configurable: true });
})();
