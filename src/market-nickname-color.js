export const NICK_COLORS=Object.freeze({
 "nick-petrol":{label:"Neon-Türkis",hex:"#45f5ff",ink:"#007f92",glow:"#42f5ff"},
 "nick-fir":{label:"Leuchtlimette",hex:"#c2ff59",ink:"#537600",glow:"#b4ff47"},
 "nick-plum":{label:"Neon-Pink",hex:"#ff87e0",ink:"#bc087b",glow:"#ff51d0"},
});
export const nickColorFor=p=>Object.hasOwn(NICK_COLORS,p?.market_nickname_color)?NICK_COLORS[p.market_nickname_color]:null;
export const nickColorProps=p=>nickColorFor(p)?{"data-ec-nick-color":p.market_nickname_color}:{};
// Only the three fixed SKU identifiers may enter generated HTML.
export const nickColorAttr=p=>nickColorFor(p)?` data-ec-nick-color="${p.market_nickname_color}"`:"";
export function applyNickColor(node,p){
 if(!node)return;
 if(nickColorFor(p)){if(node.dataset.ecNickColor!==p.market_nickname_color)node.dataset.ecNickColor=p.market_nickname_color;}
 else if(node.hasAttribute("data-ec-nick-color"))node.removeAttribute("data-ec-nick-color");
}
